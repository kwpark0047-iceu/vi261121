import type { CatalogProject, ProjectActivityRecord } from '../types/vibeatlas';

export type VibeScoreGrade = 'electric' | 'vibrant' | 'steady' | 'emerging';

export interface VibeScoreComponent {
  score: number;
  maxScore: number;
  ratio: number;
}

export interface ProjectVibeScoreResult {
  score: number;
  grade: VibeScoreGrade;
  effectiveLikes: number;
  effectiveBookmarks: number;
  recentEventCount: number;
  recentEventsPerWeek: number;
  activeDaysLast14d: number;
  components: {
    likes: VibeScoreComponent;
    bookmarks: VibeScoreComponent;
    activityFrequency: VibeScoreComponent;
  };
}

export interface CalculateProjectVibeScoreInput {
  project: Pick<
    CatalogProject,
    | 'id'
    | 'likesCount'
    | 'bookmarksCount'
    | 'updatedAtIso'
    | 'lastSyncedAt'
    | 'createdAtIso'
    | 'historicalSignals'
    | 'isCuratedSeed'
  >;
  allProjects?: ReadonlyArray<Pick<CatalogProject, 'likesCount' | 'bookmarksCount'>>;
  activities?: ReadonlyArray<ProjectActivityRecord>;
  isLiked?: boolean;
  isBookmarked?: boolean;
  nowMs?: number;
}

const DAY_MS = 86_400_000;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function classifyVibeScoreGrade(score: number): VibeScoreGrade {
  if (score >= 80) return 'electric';
  if (score >= 55) return 'vibrant';
  if (score >= 30) return 'steady';
  return 'emerging';
}

function parseTimestampMs(iso: string | undefined): number | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? null : parsed;
}

/**
 * Calculates a project's Vibe Score (0-100) by combining:
 * 1. Like count (0-35 pts)
 * 2. Bookmark count (0-35 pts)
 * 3. Recent activity frequency across live events, recent 14d signal cadence, and update recency (0-30 pts)
 */
export function calculateProjectVibeScore({
  project,
  allProjects = [],
  activities = [],
  isLiked = false,
  isBookmarked = false,
  nowMs = Date.now(),
}: CalculateProjectVibeScoreInput): ProjectVibeScoreResult {
  const hasLocalLike = activities.some((a) => a.type === 'like' && a.source === 'local');
  const hasLocalBookmark = activities.some((a) => a.type === 'bookmark' && a.source === 'local');

  // Curated seed likes/bookmarks already reflect guest toggle increments in App state
  const extraLike = isLiked && !project.isCuratedSeed && !hasLocalLike ? 1 : 0;
  const extraBookmark = isBookmarked && !project.isCuratedSeed && !hasLocalBookmark ? 1 : 0;

  const effectiveLikes = Math.max(0, (Number(project.likesCount) || 0) + extraLike);
  const effectiveBookmarks = Math.max(0, (Number(project.bookmarksCount) || 0) + extraBookmark);

  const maxPeerLikes = allProjects.reduce(
    (max, item) => Math.max(max, Math.max(0, Number(item.likesCount) || 0)),
    0
  );
  const maxPeerBookmarks = allProjects.reduce(
    (max, item) => Math.max(max, Math.max(0, Number(item.bookmarksCount) || 0)),
    0
  );

  const likesCeiling = Math.max(50, effectiveLikes, maxPeerLikes);
  const bookmarksCeiling = Math.max(80, effectiveBookmarks, maxPeerBookmarks);

  const likesScore = Math.round(
    clamp(Math.log1p(effectiveLikes) / Math.log1p(likesCeiling), 0, 1) * 35
  );
  const bookmarksScore = Math.round(
    clamp(Math.log1p(effectiveBookmarks) / Math.log1p(bookmarksCeiling), 0, 1) * 35
  );

  // Recent Activity Frequency (0-30 pts)
  let recentEventCount = 0;
  let weightedLiveUnits = 0;

  for (const act of activities) {
    if (act.type === 'report') continue;
    const ts = parseTimestampMs(act.createdAtIso);
    if (ts === null) continue;
    const ageDays = Math.max(0, (nowMs - ts) / DAY_MS);
    if (ageDays <= 14) {
      recentEventCount += 1;
      if (ageDays <= 1) weightedLiveUnits += 2.0;
      else if (ageDays <= 7) weightedLiveUnits += 1.25;
      else weightedLiveUnits += 0.65;
    }
  }

  // Immediate live interaction reflection if user liked/bookmarked without an activity record yet
  if (isLiked && !activities.some((a) => a.type === 'like')) {
    recentEventCount += 1;
    weightedLiveUnits += 1.4;
  }
  if (isBookmarked && !activities.some((a) => a.type === 'bookmark')) {
    recentEventCount += 1;
    weightedLiveUnits += 1.4;
  }

  const liveEventScore = clamp(Math.log1p(weightedLiveUnits) / Math.log1p(8), 0, 1) * 14;

  // Historical daily signal frequency over trailing 14-day window
  const sortedSignals = [...(project.historicalSignals ?? [])]
    .filter((pt) => parseTimestampMs(`${pt.date}T00:00:00.000Z`) !== null)
    .sort((a, b) => a.date.localeCompare(b.date));

  let activeDaysLast14d = 0;
  let signalCadenceScore = 0;

  if (sortedSignals.length > 0) {
    const latestSignalMs = parseTimestampMs(`${sortedSignals[sortedSignals.length - 1].date}T00:00:00.000Z`)!;
    const daysSinceLatestSignal = Math.max(0, (nowMs - latestSignalMs) / DAY_MS);
    // Signals remain active within a 21-day recency window, decaying smoothly if stale
    const stalenessMultiplier =
      daysSinceLatestSignal <= 21
        ? 1
        : daysSinceLatestSignal <= 45
          ? 0.45
          : 0.1;

    const recentWindow = sortedSignals.slice(-14);
    for (let i = 0; i < recentWindow.length; i += 1) {
      const pt = recentWindow[i];
      const total = Math.max(0, pt.internalLikes + pt.internalBookmarks + pt.githubStarsDelta);
      const prev = i > 0 ? recentWindow[i - 1] : null;
      const prevTotal = prev
        ? Math.max(0, prev.internalLikes + prev.internalBookmarks + prev.githubStarsDelta)
        : 0;
      if (total > prevTotal || total > 0) {
        activeDaysLast14d += 1;
      }
    }

    const firstTotal = Math.max(
      0,
      recentWindow[0].internalLikes + recentWindow[0].internalBookmarks
    );
    const lastTotal = Math.max(
      0,
      recentWindow[recentWindow.length - 1].internalLikes +
        recentWindow[recentWindow.length - 1].internalBookmarks
    );
    const recentNetGrowth = Math.max(0, lastTotal - firstTotal);

    const activeDayPts = clamp(activeDaysLast14d / 14, 0, 1) * 5;
    const velocityPts = clamp(Math.log1p(recentNetGrowth) / Math.log1p(45), 0, 1) * 5;
    signalCadenceScore = (activeDayPts + velocityPts) * stalenessMultiplier;
  }

  // Update / sync recency pulse (0-6 pts)
  const candidateTimestamps = [
    parseTimestampMs(project.lastSyncedAt),
    parseTimestampMs(project.updatedAtIso),
    parseTimestampMs(project.createdAtIso),
  ].filter((v): v is number => v !== null);

  let recencyPulseScore = 0;
  if (candidateTimestamps.length > 0) {
    const freshestMs = Math.max(...candidateTimestamps);
    const ageDays = Math.max(0, (nowMs - freshestMs) / DAY_MS);
    if (ageDays <= 3) recencyPulseScore = 6;
    else if (ageDays <= 7) recencyPulseScore = 5;
    else if (ageDays <= 14) recencyPulseScore = 3.5;
    else if (ageDays <= 30) recencyPulseScore = 2;
  }

  const activityFrequencyScore = Math.min(
    30,
    Math.round(liveEventScore + signalCadenceScore + recencyPulseScore)
  );

  // Weekly event frequency estimate (live 14d events + active signal week cadence)
  const recentEventsPerWeek = Number(
    ((recentEventCount + activeDaysLast14d * 0.5) / 2).toFixed(1)
  );

  const totalScore = Math.round(clamp(likesScore + bookmarksScore + activityFrequencyScore, 0, 100));

  return {
    score: totalScore,
    grade: classifyVibeScoreGrade(totalScore),
    effectiveLikes,
    effectiveBookmarks,
    recentEventCount,
    recentEventsPerWeek,
    activeDaysLast14d,
    components: {
      likes: {
        score: likesScore,
        maxScore: 35,
        ratio: likesScore / 35,
      },
      bookmarks: {
        score: bookmarksScore,
        maxScore: 35,
        ratio: bookmarksScore / 35,
      },
      activityFrequency: {
        score: activityFrequencyScore,
        maxScore: 30,
        ratio: activityFrequencyScore / 30,
      },
    },
  };
}
