import type {
  CatalogProject,
  GitHubRecentActivityPayload,
  GitHubRepoMetadata,
  ProjectActivityRecord,
} from '../types/vibeatlas';
import {
  computeStarVelocity30d,
  computeStarVelocityTrendingStatus,
  type StarVelocityTrendingStatus,
} from './githubMaintenance';
import { buildThirtyDayStarSparkline } from './starSparkline';
import { loadAllStarSnapshots } from './trendingStars';

export type VibeCheckTier = 'trending' | 'rising' | 'steady' | 'emerging';

export type VibeCheckRepoActivityStatus =
  | 'active'
  | 'steady'
  | 'quiet'
  | 'archived'
  | 'unsynced'
  | 'no_repo';

export type VibeCheckVelocityStatus =
  | 'surging'
  | 'trending'
  | 'growing'
  | 'flat'
  | 'cooling'
  | 'baseline'
  | 'unsynced'
  | 'no_repo';

export interface VibeCheckFactor<TStatus extends string = string> {
  weightPct: number;
  maxPoints: number;
  points: number;
  score100: number;
  ratio: number;
  status: TStatus;
}

export interface VibeCheckResult {
  score: number;
  tier: VibeCheckTier;
  isTrending: boolean;
  weights: {
    repoActivity: number;
    starVelocity: number;
    communityLikes: number;
  };
  factors: {
    repoActivity: VibeCheckFactor<VibeCheckRepoActivityStatus> & {
      updates30d: number;
      daysSincePush: number | null;
      contributorsCount: number | null;
    };
    starVelocity: VibeCheckFactor<VibeCheckVelocityStatus> & {
      starsPerDay: number | null;
      growthPct30d: number | null;
      trendingStatus: StarVelocityTrendingStatus;
    };
    communityLikes: VibeCheckFactor<'high' | 'active' | 'moderate' | 'low'> & {
      effectiveLikes: number;
      recentLikesGain: number;
      reportPenalty: number;
    };
  };
}

export interface CalculateVibeCheckInput {
  project: Pick<
    CatalogProject,
    | 'id'
    | 'githubRepo'
    | 'githubStars'
    | 'likesCount'
    | 'lastSyncedAt'
    | 'updatedAtIso'
    | 'createdAtIso'
    | 'historicalSignals'
    | 'isCuratedSeed'
  >;
  allProjects?: ReadonlyArray<
    Pick<
      CatalogProject,
      | 'id'
      | 'githubRepo'
      | 'githubStars'
      | 'likesCount'
      | 'lastSyncedAt'
      | 'historicalSignals'
    >
  >;
  repoMetadata?: GitHubRepoMetadata | null;
  recentActivity?: GitHubRecentActivityPayload | null;
  activities?: ReadonlyArray<ProjectActivityRecord>;
  snapshotsByRepo?: Record<string, Record<string, number>>;
  storage?: Storage | null;
  isLiked?: boolean;
  nowMs?: number;
}

export const VIBE_CHECK_WEIGHTS = {
  repoActivity: 35,
  starVelocity: 35,
  communityLikes: 30,
} as const;

const DAY_MS = 86_400_000;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function parseTimestampMs(iso: string | null | undefined): number | null {
  if (!iso || typeof iso !== 'string' || !iso.trim()) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

export function classifyVibeCheckTier(
  score: number,
  options: { isVelocityTrending?: boolean; archived?: boolean } = {}
): { tier: VibeCheckTier; isTrending: boolean } {
  if (options.archived) {
    return { tier: score >= 30 ? 'steady' : 'emerging', isTrending: false };
  }
  const isTrending =
    score >= 70 || (Boolean(options.isVelocityTrending) && score >= 52);
  if (isTrending) {
    return { tier: 'trending', isTrending: true };
  }
  if (score >= 50) {
    return { tier: 'rising', isTrending: false };
  }
  if (score >= 28) {
    return { tier: 'steady', isTrending: false };
  }
  return { tier: 'emerging', isTrending: false };
}

export function calculateVibeCheckScore({
  project,
  allProjects = [],
  repoMetadata = null,
  recentActivity = null,
  activities = [],
  snapshotsByRepo,
  storage,
  isLiked = false,
  nowMs = Date.now(),
}: CalculateVibeCheckInput): VibeCheckResult {
  const hasRepo = Boolean(project.githubRepo?.trim());
  const archived = Boolean(repoMetadata?.archived);

  // 1. Repo Activity Factor (35%)
  let repoScore100 = 0;
  let repoStatus: VibeCheckRepoActivityStatus = 'no_repo';
  let updates30d = 0;
  let daysSincePush: number | null = null;
  const contributorsCount =
    repoMetadata &&
    typeof repoMetadata.contributorsCount === 'number' &&
    Number.isFinite(repoMetadata.contributorsCount)
      ? Math.max(0, Math.round(repoMetadata.contributorsCount))
      : null;

  if (archived) {
    repoScore100 = 8;
    repoStatus = 'archived';
    const pushedMs = parseTimestampMs(repoMetadata?.pushedAt);
    if (pushedMs !== null) {
      daysSincePush = Math.max(0, Math.floor((nowMs - pushedMs) / DAY_MS));
    }
  } else if (!hasRepo) {
    const fallbackMs = Math.max(
      parseTimestampMs(project.updatedAtIso) ?? 0,
      parseTimestampMs(project.createdAtIso) ?? 0
    );
    if (fallbackMs > 0) {
      const ageDays = Math.max(0, (nowMs - fallbackMs) / DAY_MS);
      daysSincePush = Math.floor(ageDays);
      if (ageDays <= 7) repoScore100 = 52;
      else if (ageDays <= 30) repoScore100 = 38;
      else if (ageDays <= 90) repoScore100 = 24;
      else repoScore100 = 14;
    } else {
      repoScore100 = 12;
    }
    repoStatus = 'no_repo';
  } else {
    const commitTimestamps: number[] = [];
    if (recentActivity && Array.isArray(recentActivity.commits)) {
      const seenShas = new Set<string>();
      for (const c of recentActivity.commits) {
        if (!c) continue;
        const key = c.sha ? c.sha.trim().toLowerCase() : `${c.committedAtIso}:${c.messageHeadline}`;
        if (seenShas.has(key)) continue;
        seenShas.add(key);
        const ts = parseTimestampMs(c.committedAtIso);
        if (ts !== null) {
          commitTimestamps.push(ts);
          if ((nowMs - ts) / DAY_MS <= 30) {
            updates30d += 1;
          }
        }
      }
    }

    if (recentActivity && Array.isArray(recentActivity.pullRequests)) {
      const seenPrs = new Set<number>();
      for (const pr of recentActivity.pullRequests) {
        if (!pr || seenPrs.has(pr.number)) continue;
        seenPrs.add(pr.number);
        const ts = parseTimestampMs(pr.mergedAtIso || pr.updatedAtIso || pr.createdAtIso);
        if (ts !== null && (nowMs - ts) / DAY_MS <= 30) {
          updates30d += 1;
        }
      }
    }

    const candidateTimestamps = [
      ...commitTimestamps,
      parseTimestampMs(repoMetadata?.pushedAt),
      parseTimestampMs(project.lastSyncedAt),
      parseTimestampMs(project.updatedAtIso),
    ].filter((val): val is number => val !== null);

    if (candidateTimestamps.length === 0 && !project.lastSyncedAt) {
      repoScore100 = 0;
      repoStatus = 'unsynced';
    } else {
      const latestMs =
        candidateTimestamps.length > 0 ? Math.max(...candidateTimestamps) : null;
      const ageDays = latestMs !== null ? Math.max(0, (nowMs - latestMs) / DAY_MS) : null;
      daysSincePush = ageDays !== null ? Math.floor(ageDays) : null;

      let recencyPts = 4;
      if (ageDays !== null) {
        if (ageDays <= 3) recencyPts = 45;
        else if (ageDays <= 7) recencyPts = 38;
        else if (ageDays <= 14) recencyPts = 30;
        else if (ageDays <= 30) recencyPts = 20;
        else if (ageDays <= 90) recencyPts = 10;
      }

      let cadencePts = 0;
      if (recentActivity) {
        cadencePts = clamp(Math.log1p(updates30d) / Math.log1p(20), 0, 1) * 40;
      } else if (ageDays !== null) {
        // Estimate cadence conservatively from metadata push recency before event payload arrives
        if (ageDays <= 7) cadencePts = 24;
        else if (ageDays <= 14) cadencePts = 18;
        else if (ageDays <= 30) cadencePts = 12;
        else cadencePts = 4;
      }

      let contributorPts = 2;
      if (contributorsCount !== null) {
        if (contributorsCount >= 20) contributorPts = 15;
        else if (contributorsCount >= 5) contributorPts = 11;
        else if (contributorsCount >= 2) contributorPts = 7;
        else if (contributorsCount === 1) contributorPts = 4;
      } else if (
        repoMetadata &&
        typeof repoMetadata.openIssues === 'number' &&
        repoMetadata.openIssues > 0
      ) {
        contributorPts = 6;
      }

      repoScore100 = clamp(Math.round(recencyPts + cadencePts + contributorPts), 0, 100);
      repoStatus = repoScore100 >= 70 ? 'active' : repoScore100 >= 40 ? 'steady' : 'quiet';
    }
  }

  // 2. Star Growth Velocity Factor (35%)
  const allSnapshots =
    snapshotsByRepo ??
    (storage !== undefined ? loadAllStarSnapshots(storage) : loadAllStarSnapshots());
  const normalizedRepo = project.githubRepo?.trim().toLowerCase() ?? '';
  const repoSnapshots = normalizedRepo ? allSnapshots[normalizedRepo] ?? {} : {};

  const starVelocity30d = computeStarVelocity30d({
    project,
    repoMetadata,
    snapshots: repoSnapshots,
    nowMs,
  });
  const sparkline30d = buildThirtyDayStarSparkline(project, repoSnapshots, nowMs);
  const trendingStatus = computeStarVelocityTrendingStatus({
    project,
    allProjects,
    repoMetadata,
    snapshotsByRepo: allSnapshots,
    nowMs,
  });

  let velocityScore100 = 0;
  let velocityStatus: VibeCheckVelocityStatus = 'no_repo';
  const starsPerDay = starVelocity30d.starsPerDay;
  const growthPct30d = sparkline30d.growthPct30d;

  if (!hasRepo) {
    velocityScore100 = 0;
    velocityStatus = 'no_repo';
  } else if (starVelocity30d.status === 'unsynced' && sparkline30d.status === 'unsynced') {
    velocityScore100 = 0;
    velocityStatus = 'unsynced';
  } else if (starVelocity30d.status !== 'compared' || starsPerDay === null) {
    velocityScore100 = (starVelocity30d.currentStars ?? sparkline30d.latestStars) > 0 ? 22 : 0;
    velocityStatus = velocityScore100 > 0 ? 'baseline' : 'unsynced';
  } else if (starsPerDay < 0) {
    velocityScore100 = clamp(Math.round(15 + starsPerDay), 0, 15);
    velocityStatus = 'cooling';
  } else if (starsPerDay === 0) {
    velocityScore100 = 24;
    velocityStatus = 'flat';
  } else {
    const ratePts = clamp(Math.log1p(starsPerDay) / Math.log1p(35), 0, 1) * 70;
    const growthBoostPts =
      growthPct30d !== null && growthPct30d > 0
        ? clamp(Math.log1p(growthPct30d) / Math.log1p(40), 0, 1) * 30
        : 0;
    velocityScore100 = clamp(Math.round(ratePts + growthBoostPts), 25, 100);
    if (starsPerDay >= 25) velocityStatus = 'surging';
    else if (trendingStatus.isTrending || starsPerDay >= 5) velocityStatus = 'trending';
    else velocityStatus = 'growing';
  }

  // 3. Community Likes Factor (30%)
  const hasLocalLike = activities.some((a) => a.type === 'like' && a.source === 'local');
  const extraLike = isLiked && !project.isCuratedSeed && !hasLocalLike ? 1 : 0;
  const effectiveLikes = Math.max(0, (Number(project.likesCount) || 0) + extraLike);

  const maxPeerLikes = allProjects.reduce(
    (max, item) => Math.max(max, Math.max(0, Number(item.likesCount) || 0)),
    0
  );
  const likesCeiling = Math.max(40, effectiveLikes, maxPeerLikes);
  const baseLikesPts =
    clamp(Math.log1p(effectiveLikes) / Math.log1p(likesCeiling), 0, 1) * 75;

  let liveLikeEvents = 0;
  for (const act of activities) {
    if (act.type !== 'like') continue;
    const ts = parseTimestampMs(act.createdAtIso);
    if (ts !== null && (nowMs - ts) / DAY_MS <= 14) {
      liveLikeEvents += 1;
    }
  }
  if (isLiked && !activities.some((a) => a.type === 'like')) {
    liveLikeEvents += 1;
  }

  let signalLikesDelta = 0;
  const sortedSignals = [...(project.historicalSignals ?? [])].sort((a, b) =>
    a.date.localeCompare(b.date)
  );
  if (sortedSignals.length >= 2) {
    const first = sortedSignals[0];
    const last = sortedSignals[sortedSignals.length - 1];
    signalLikesDelta = Math.max(0, (last.internalLikes || 0) - (first.internalLikes || 0));
  } else if (sortedSignals.length === 1) {
    signalLikesDelta = Math.max(0, sortedSignals[0].internalLikes || 0);
  }

  const recentLikesGain = liveLikeEvents + signalLikesDelta;
  const likesMomentumPts =
    clamp(Math.log1p(liveLikeEvents * 2 + signalLikesDelta) / Math.log1p(25), 0, 1) * 25;

  const reportCount = activities.filter((a) => a.type === 'report').length;
  const reportPenalty = Math.min(25, reportCount * 6);

  const likesScore100 = clamp(
    Math.round(baseLikesPts + likesMomentumPts - reportPenalty),
    0,
    100
  );
  const likesStatus: 'high' | 'active' | 'moderate' | 'low' =
    likesScore100 >= 75
      ? 'high'
      : likesScore100 >= 50
        ? 'active'
        : likesScore100 >= 25
          ? 'moderate'
          : 'low';

  const repoPoints = Math.round(repoScore100 * (VIBE_CHECK_WEIGHTS.repoActivity / 100));
  const velocityPoints = Math.round(velocityScore100 * (VIBE_CHECK_WEIGHTS.starVelocity / 100));
  const likesPoints = Math.round(likesScore100 * (VIBE_CHECK_WEIGHTS.communityLikes / 100));

  const score = clamp(repoPoints + velocityPoints + likesPoints, 0, 100);
  const { tier, isTrending } = classifyVibeCheckTier(score, {
    isVelocityTrending: trendingStatus.isTrending,
    archived,
  });

  return {
    score,
    tier,
    isTrending,
    weights: {
      repoActivity: VIBE_CHECK_WEIGHTS.repoActivity,
      starVelocity: VIBE_CHECK_WEIGHTS.starVelocity,
      communityLikes: VIBE_CHECK_WEIGHTS.communityLikes,
    },
    factors: {
      repoActivity: {
        weightPct: VIBE_CHECK_WEIGHTS.repoActivity,
        maxPoints: VIBE_CHECK_WEIGHTS.repoActivity,
        points: repoPoints,
        score100: repoScore100,
        ratio: repoPoints / VIBE_CHECK_WEIGHTS.repoActivity,
        status: repoStatus,
        updates30d,
        daysSincePush,
        contributorsCount,
      },
      starVelocity: {
        weightPct: VIBE_CHECK_WEIGHTS.starVelocity,
        maxPoints: VIBE_CHECK_WEIGHTS.starVelocity,
        points: velocityPoints,
        score100: velocityScore100,
        ratio: velocityPoints / VIBE_CHECK_WEIGHTS.starVelocity,
        status: velocityStatus,
        starsPerDay,
        growthPct30d,
        trendingStatus,
      },
      communityLikes: {
        weightPct: VIBE_CHECK_WEIGHTS.communityLikes,
        maxPoints: VIBE_CHECK_WEIGHTS.communityLikes,
        points: likesPoints,
        score100: likesScore100,
        ratio: likesPoints / VIBE_CHECK_WEIGHTS.communityLikes,
        status: likesStatus,
        effectiveLikes,
        recentLikesGain,
        reportPenalty,
      },
    },
  };
}
