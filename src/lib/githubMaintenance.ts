import type {
  AppLanguage,
  CatalogProject,
  GitHubCommitEvent,
  GitHubRepoMetadata,
} from '../types/vibeatlas';
import { loadStarSnapshots } from './starHistory.ts';
import { loadAllStarSnapshots } from './trendingStars.ts';

export type MaintenanceStatus =
  | 'active'
  | 'moderate'
  | 'stale'
  | 'archived'
  | 'unknown';

export interface GitHubMaintenanceSnapshot {
  openIssues: number | null;
  watchers: number | null;
  contributorsCount: number | null;
  defaultBranch: string | null;
  archived: boolean;
  latestCommitAtIso: string | null;
  latestCommitDateYmd: string | null;
  latestCommitIsPushedAtFallback: boolean;
  daysSinceLastCommit: number | null;
  latestCommitSha: string | null;
  latestCommitHeadline: string | null;
  latestCommitAuthor: string | null;
  latestCommitUrl: string | null;
  pushedAtIso: string | null;
  status: MaintenanceStatus;
}

export function parseGitHubContributorsCount(input: {
  status: number;
  linkHeader?: string | null;
  bodyJson?: unknown;
}): number | null {
  const { status, linkHeader, bodyJson } = input;
  if (status === 204) return 0;
  if (status < 200 || status >= 300) return null;

  if (linkHeader && typeof linkHeader === 'string') {
    const segments = linkHeader.split(',');
    for (const segment of segments) {
      if (!/rel=["']last["']/i.test(segment)) continue;
      const urlMatch = segment.match(/<([^>]+)>/);
      if (!urlMatch) continue;
      const pageMatch = urlMatch[1].match(/[?&]page=(\d+)/);
      if (pageMatch) {
        const parsed = Number(pageMatch[1]);
        if (Number.isFinite(parsed) && parsed >= 0) {
          return Math.floor(parsed);
        }
      }
    }
  }

  if (Array.isArray(bodyJson)) {
    return bodyJson.length;
  }

  return null;
}

const DAY_MS = 86_400_000;

function parseValidTimestampMs(iso: string | null | undefined): number | null {
  if (!iso || typeof iso !== 'string') return null;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? null : parsed;
}

export function classifyMaintenanceStatus(input: {
  latestCommitAt?: string | null;
  pushedAt?: string | null;
  archived?: boolean;
  nowMs?: number;
}): MaintenanceStatus {
  if (input.archived) return 'archived';

  const commitMs = parseValidTimestampMs(input.latestCommitAt);
  const pushedMs = parseValidTimestampMs(input.pushedAt);
  const effectiveMs = commitMs ?? pushedMs;
  if (effectiveMs === null) return 'unknown';

  const nowMs = input.nowMs ?? Date.now();
  const daysAgo = Math.max(0, (nowMs - effectiveMs) / DAY_MS);

  if (daysAgo <= 14) return 'active';
  if (daysAgo <= 60) return 'moderate';
  return 'stale';
}

export function buildMaintenanceSnapshot(input: {
  repoMetadata?: GitHubRepoMetadata | null;
  latestCommit?: GitHubCommitEvent | null;
  nowMs?: number;
}): GitHubMaintenanceSnapshot {
  const { repoMetadata, latestCommit, nowMs = Date.now() } = input;

  const openIssues =
    repoMetadata &&
    typeof repoMetadata.openIssues === 'number' &&
    Number.isFinite(repoMetadata.openIssues) &&
    repoMetadata.openIssues >= 0
      ? Math.round(repoMetadata.openIssues)
      : null;

  const watchers =
    repoMetadata &&
    typeof repoMetadata.watchers === 'number' &&
    Number.isFinite(repoMetadata.watchers) &&
    repoMetadata.watchers >= 0
      ? Math.round(repoMetadata.watchers)
      : null;

  const contributorsCount =
    repoMetadata &&
    typeof repoMetadata.contributorsCount === 'number' &&
    Number.isFinite(repoMetadata.contributorsCount) &&
    repoMetadata.contributorsCount >= 0
      ? Math.round(repoMetadata.contributorsCount)
      : null;

  const defaultBranch = repoMetadata?.defaultBranch?.trim() || null;
  const archived = Boolean(repoMetadata?.archived);

  const commitAtIso = latestCommit?.committedAtIso?.trim() || null;
  const pushedAtIso = repoMetadata?.pushedAt?.trim() || null;

  const commitMs = parseValidTimestampMs(commitAtIso);
  const pushedMs = parseValidTimestampMs(pushedAtIso);

  const effectiveTimestampIso = commitMs !== null ? commitAtIso : pushedMs !== null ? pushedAtIso : null;
  const effectiveMs = commitMs ?? pushedMs;
  const latestCommitIsPushedAtFallback = commitMs === null && pushedMs !== null;

  const latestCommitDateYmd =
    effectiveMs !== null ? new Date(effectiveMs).toISOString().slice(0, 10) : null;
  const daysSinceLastCommit =
    effectiveMs !== null ? Math.max(0, Math.floor((nowMs - effectiveMs) / DAY_MS)) : null;

  const latestCommitAuthor =
    latestCommit?.authorLogin?.trim()
      ? `@${latestCommit.authorLogin.trim()}`
      : latestCommit?.authorName?.trim() || null;

  const status = classifyMaintenanceStatus({
    latestCommitAt: commitAtIso,
    pushedAt: pushedAtIso,
    archived,
    nowMs,
  });

  return {
    openIssues,
    watchers,
    contributorsCount,
    defaultBranch,
    archived,
    latestCommitAtIso: effectiveTimestampIso,
    latestCommitDateYmd,
    latestCommitIsPushedAtFallback,
    daysSinceLastCommit,
    latestCommitSha: latestCommit?.shortSha?.trim() || null,
    latestCommitHeadline: latestCommit?.messageHeadline?.trim() || null,
    latestCommitAuthor,
    latestCommitUrl: latestCommit?.htmlUrl?.trim() || null,
    pushedAtIso,
    status,
  };
}

const LOCALE_BY_LANGUAGE: Record<AppLanguage, string> = {
  ko: 'ko-KR',
  en: 'en-US',
  zh: 'zh-CN',
  ja: 'ja-JP',
};

export function formatMaintenanceDateLabel(
  isoTimestamp: string | null | undefined,
  language: AppLanguage
): string {
  const ms = parseValidTimestampMs(isoTimestamp);
  if (ms === null) return '—';
  const ymd = new Date(ms).toISOString().slice(0, 10);
  if (language === 'ko' || language === 'zh' || language === 'ja') {
    return ymd;
  }
  try {
    return new Intl.DateTimeFormat(LOCALE_BY_LANGUAGE[language], {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(ms));
  } catch {
    return ymd;
  }
}

export function formatMaintenanceRelativeDays(
  daysAgo: number | null,
  language: AppLanguage
): string {
  if (daysAgo === null || !Number.isFinite(daysAgo) || daysAgo < 0) {
    return '';
  }
  const rounded = Math.floor(daysAgo);

  if (rounded === 0) {
    switch (language) {
      case 'ko':
        return '오늘';
      case 'zh':
        return '今天';
      case 'ja':
        return '今日';
      default:
        return 'Today';
    }
  }

  if (rounded === 1) {
    switch (language) {
      case 'ko':
        return '어제';
      case 'zh':
        return '昨天';
      case 'ja':
        return '昨日';
      default:
        return 'Yesterday';
    }
  }

  if (rounded < 30) {
    switch (language) {
      case 'ko':
        return `${rounded}일 전`;
      case 'zh':
        return `${rounded}天前`;
      case 'ja':
        return `${rounded}日前`;
      default:
        return `${rounded}d ago`;
    }
  }

  if (rounded < 365) {
    const months = Math.max(1, Math.floor(rounded / 30));
    switch (language) {
      case 'ko':
        return `${months}개월 전`;
      case 'zh':
        return `${months}个月前`;
      case 'ja':
        return `${months}か月前`;
      default:
        return `${months}mo ago`;
    }
  }

  const years = Math.max(1, Math.floor(rounded / 365));
  switch (language) {
    case 'ko':
      return `${years}년 전`;
    case 'zh':
      return `${years}年前`;
    case 'ja':
      return `${years}年前`;
    default:
      return `${years}y ago`;
  }
}

export type StarGrowthTrendDirection = 'up' | 'down' | 'flat' | 'unavailable';

export interface StarGrowthTrend30d {
  direction: StarGrowthTrendDirection;
  status: 'compared' | 'insufficient_history' | 'unsynced';
  currentStars: number | null;
  baselineStars: number | null;
  baselineDate: string | null;
  comparisonDays: number | null;
  isExact30dWindow: boolean;
  deltaStars: number | null;
  pctChange: number | null;
}

function parseIsoDayStartMs(dayStr: string | null | undefined): number | null {
  if (!dayStr || typeof dayStr !== 'string') return null;
  const trimmed = dayStr.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const parsed = Date.parse(`${trimmed}T00:00:00.000Z`);
  return Number.isNaN(parsed) ? null : parsed;
}

function toUtcMidnightMs(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

export function computeStarGrowthTrend30d(input: {
  project: Pick<CatalogProject, 'githubRepo' | 'githubStars' | 'lastSyncedAt' | 'historicalSignals'>;
  repoMetadata?: GitHubRepoMetadata | null;
  snapshots?: Record<string, number>;
  nowMs?: number;
}): StarGrowthTrend30d {
  const { project, repoMetadata = null, snapshots, nowMs = Date.now() } = input;
  const todayUtcMs = toUtcMidnightMs(nowMs);
  const maxAllowedDayMs = todayUtcMs + DAY_MS;

  const rawSnapshots =
    snapshots ?? (project.githubRepo?.trim() ? loadStarSnapshots(project.githubRepo) : {});

  const sortedSnapshots = Object.entries(rawSnapshots)
    .map(([date, count]) => ({
      date: date.trim().slice(0, 10),
      ms: parseIsoDayStartMs(date),
      stars: typeof count === 'number' && Number.isFinite(count) && count >= 0 ? Math.round(count) : null,
    }))
    .filter(
      (entry): entry is { date: string; ms: number; stars: number } =>
        entry.ms !== null && entry.stars !== null && entry.ms <= maxAllowedDayMs
    )
    .sort((a, b) => a.ms - b.ms);

  let currentStars: number | null = null;
  let currentDayMs = todayUtcMs;

  if (
    repoMetadata &&
    typeof repoMetadata.stars === 'number' &&
    Number.isFinite(repoMetadata.stars) &&
    repoMetadata.stars >= 0
  ) {
    currentStars = Math.round(repoMetadata.stars);
    currentDayMs = parseIsoDayStartMs(repoMetadata.fetchedAt) ?? todayUtcMs;
  } else if (
    project.lastSyncedAt &&
    typeof project.githubStars === 'number' &&
    Number.isFinite(project.githubStars) &&
    project.githubStars >= 0
  ) {
    currentStars = Math.round(project.githubStars);
    currentDayMs = parseIsoDayStartMs(project.lastSyncedAt) ?? todayUtcMs;
  } else if (sortedSnapshots.length > 0) {
    const latest = sortedSnapshots[sortedSnapshots.length - 1];
    currentStars = latest.stars;
    currentDayMs = latest.ms;
  }

  if (currentStars === null) {
    return {
      direction: 'unavailable',
      status: 'unsynced',
      currentStars: null,
      baselineStars: null,
      baselineDate: null,
      comparisonDays: null,
      isExact30dWindow: false,
      deltaStars: null,
      pctChange: null,
    };
  }

  const target30dMs = currentDayMs - 30 * DAY_MS;
  const priorSnapshots = sortedSnapshots.filter((entry) => entry.ms < currentDayMs);

  let baselineStars: number | null = null;
  let baselineDate: string | null = null;
  let baselineMs: number | null = null;

  if (priorSnapshots.length > 0) {
    const near30d = priorSnapshots.filter((entry) => Math.abs(entry.ms - target30dMs) <= 7 * DAY_MS);

    let chosen: { date: string; ms: number; stars: number };
    if (near30d.length > 0) {
      chosen = near30d.reduce((best, candidate) => {
        const bestDiff = Math.abs(best.ms - target30dMs);
        const candidateDiff = Math.abs(candidate.ms - target30dMs);
        if (candidateDiff < bestDiff) return candidate;
        if (candidateDiff === bestDiff && candidate.ms < best.ms) return candidate;
        return best;
      });
    } else {
      const within30d = priorSnapshots.filter((entry) => entry.ms >= target30dMs);
      chosen = within30d.length > 0 ? within30d[0] : priorSnapshots[priorSnapshots.length - 1];
    }

    baselineStars = chosen.stars;
    baselineDate = chosen.date;
    baselineMs = chosen.ms;
  } else if (Array.isArray(project.historicalSignals) && project.historicalSignals.length > 0) {
    const signalsInWindow = project.historicalSignals
      .map((pt) => ({
        date: pt.date,
        ms: parseIsoDayStartMs(pt.date),
        delta: Number(pt.githubStarsDelta) || 0,
      }))
      .filter(
        (pt): pt is { date: string; ms: number; delta: number } =>
          pt.ms !== null && pt.ms >= target30dMs && pt.ms <= currentDayMs
      )
      .sort((a, b) => a.ms - b.ms);

    const hasStarDeltas = signalsInWindow.some((pt) => pt.delta !== 0);
    if (hasStarDeltas && signalsInWindow.length > 0) {
      const totalDelta = signalsInWindow.reduce((sum, pt) => sum + pt.delta, 0);
      baselineStars = Math.max(0, currentStars - totalDelta);
      baselineDate = signalsInWindow[0].date;
      baselineMs = signalsInWindow[0].ms;
    }
  }

  if (baselineStars === null || baselineDate === null || baselineMs === null) {
    return {
      direction: 'unavailable',
      status: 'insufficient_history',
      currentStars,
      baselineStars: null,
      baselineDate: null,
      comparisonDays: null,
      isExact30dWindow: false,
      deltaStars: null,
      pctChange: null,
    };
  }

  const comparisonDays = Math.max(1, Math.round((currentDayMs - baselineMs) / DAY_MS));
  const isExact30dWindow = comparisonDays >= 25 && comparisonDays <= 35;
  const deltaStars = currentStars - baselineStars;
  const direction: StarGrowthTrendDirection =
    deltaStars > 0 ? 'up' : deltaStars < 0 ? 'down' : 'flat';

  let pctChange: number | null = null;
  if (baselineStars > 0) {
    pctChange = Number(((deltaStars / baselineStars) * 100).toFixed(1));
  } else if (deltaStars === 0) {
    pctChange = 0;
  }

  return {
    direction,
    status: 'compared',
    currentStars,
    baselineStars,
    baselineDate,
    comparisonDays,
    isExact30dWindow,
    deltaStars,
    pctChange,
  };
}

export type StarVelocityTier =
  | 'surging'
  | 'trending'
  | 'growing'
  | 'flat'
  | 'cooling'
  | 'unavailable';

export interface StarVelocity30d {
  status: 'compared' | 'insufficient_history' | 'unsynced';
  tier: StarVelocityTier;
  starsPerDay: number | null;
  deltaStars: number | null;
  comparisonDays: number | null;
  isExact30dWindow: boolean;
  baselineDate: string | null;
  baselineStars: number | null;
  currentStars: number | null;
}

export function classifyStarVelocityTier(starsPerDay: number | null): StarVelocityTier {
  if (starsPerDay === null || !Number.isFinite(starsPerDay)) {
    return 'unavailable';
  }
  if (starsPerDay < 0) return 'cooling';
  if (starsPerDay === 0) return 'flat';
  if (starsPerDay >= 25) return 'surging';
  if (starsPerDay >= 5) return 'trending';
  return 'growing';
}

export function formatStarVelocityRate(starsPerDay: number | null): string {
  if (starsPerDay === null || !Number.isFinite(starsPerDay)) {
    return '—';
  }
  if (starsPerDay === 0) {
    return '0.0';
  }
  const absVal = Math.abs(starsPerDay);
  const sign = starsPerDay > 0 ? '+' : '-';
  if (absVal >= 100) {
    return `${sign}${Math.round(absVal).toLocaleString()}`;
  }
  if (absVal < 0.1) {
    return `${sign}${absVal.toFixed(2)}`;
  }
  return `${sign}${absVal.toFixed(1)}`;
}

export function computeStarVelocity30d(input: {
  project: Pick<CatalogProject, 'githubRepo' | 'githubStars' | 'lastSyncedAt' | 'historicalSignals'>;
  repoMetadata?: GitHubRepoMetadata | null;
  snapshots?: Record<string, number>;
  nowMs?: number;
  trend?: StarGrowthTrend30d;
}): StarVelocity30d {
  const trend = input.trend ?? computeStarGrowthTrend30d(input);

  if (trend.status !== 'compared' || trend.deltaStars === null || trend.comparisonDays === null) {
    return {
      status: trend.status,
      tier: 'unavailable',
      starsPerDay: null,
      deltaStars: null,
      comparisonDays: null,
      isExact30dWindow: false,
      baselineDate: null,
      baselineStars: null,
      currentStars: trend.currentStars,
    };
  }

  const days = Math.max(1, trend.comparisonDays);
  const rawPerDay = trend.deltaStars / days;
  const absRaw = Math.abs(rawPerDay);
  const starsPerDay =
    absRaw > 0 && absRaw < 0.1
      ? Number(rawPerDay.toFixed(2))
      : Number(rawPerDay.toFixed(1));

  return {
    status: 'compared',
    tier: classifyStarVelocityTier(starsPerDay),
    starsPerDay,
    deltaStars: trend.deltaStars,
    comparisonDays: days,
    isExact30dWindow: trend.isExact30dWindow,
    baselineDate: trend.baselineDate,
    baselineStars: trend.baselineStars,
    currentStars: trend.currentStars,
  };
}

export type StarVelocityTrendingReason =
  | 'above_catalog_average'
  | 'above_tier_benchmark'
  | 'within_average'
  | 'below_minimum_velocity'
  | 'insufficient_history'
  | 'unsynced';

export interface StarVelocityTrendingStatus {
  isTrending: boolean;
  reason: StarVelocityTrendingReason;
  projectVelocity: number | null;
  averageVelocity: number | null;
  sampleSize: number;
  ratioToAverage: number | null;
}

const DEFAULT_TRENDING_MULTIPLIER = 1.5;
const DEFAULT_MIN_RAPID_VELOCITY = 5;
const DEFAULT_SINGLE_SAMPLE_SURGE_THRESHOLD = 25;

export function computeStarVelocityTrendingStatus(input: {
  project: Pick<CatalogProject, 'id' | 'githubRepo' | 'githubStars' | 'lastSyncedAt' | 'historicalSignals'>;
  allProjects?: ReadonlyArray<
    Pick<CatalogProject, 'id' | 'githubRepo' | 'githubStars' | 'lastSyncedAt' | 'historicalSignals'>
  >;
  repoMetadata?: GitHubRepoMetadata | null;
  snapshotsByRepo?: Record<string, Record<string, number>>;
  storage?: Storage | null;
  nowMs?: number;
  minMultiplier?: number;
  minVelocityStarsPerDay?: number;
  fallbackSurgingThreshold?: number;
}): StarVelocityTrendingStatus {
  const {
    project,
    allProjects = [],
    repoMetadata = null,
    snapshotsByRepo,
    storage,
    nowMs = Date.now(),
    minMultiplier = DEFAULT_TRENDING_MULTIPLIER,
    minVelocityStarsPerDay = DEFAULT_MIN_RAPID_VELOCITY,
    fallbackSurgingThreshold = DEFAULT_SINGLE_SAMPLE_SURGE_THRESHOLD,
  } = input;

  const allSnapshots =
    snapshotsByRepo ??
    (storage !== undefined ? loadAllStarSnapshots(storage) : loadAllStarSnapshots());

  const getRepoSnapshots = (githubRepo: string): Record<string, number> => {
    const repoKey = githubRepo.trim().toLowerCase();
    return repoKey ? allSnapshots[repoKey] ?? {} : {};
  };

  const targetVelocity = computeStarVelocity30d({
    project,
    repoMetadata,
    snapshots: getRepoSnapshots(project.githubRepo),
    nowMs,
  });

  if (targetVelocity.status === 'unsynced') {
    return {
      isTrending: false,
      reason: 'unsynced',
      projectVelocity: null,
      averageVelocity: null,
      sampleSize: 0,
      ratioToAverage: null,
    };
  }

  if (targetVelocity.status !== 'compared' || targetVelocity.starsPerDay === null) {
    return {
      isTrending: false,
      reason: 'insufficient_history',
      projectVelocity: null,
      averageVelocity: null,
      sampleSize: 0,
      ratioToAverage: null,
    };
  }

  const projectVelocity = targetVelocity.starsPerDay;
  const velocitiesById = new Map<string, number>();
  velocitiesById.set(project.id, projectVelocity);

  for (const candidate of allProjects) {
    if (candidate.id === project.id) continue;
    const candidateVel = computeStarVelocity30d({
      project: candidate,
      snapshots: getRepoSnapshots(candidate.githubRepo),
      nowMs,
    });
    if (candidateVel.status === 'compared' && candidateVel.starsPerDay !== null) {
      velocitiesById.set(candidate.id, candidateVel.starsPerDay);
    }
  }

  const sampleValues = [...velocitiesById.values()];
  const sampleSize = sampleValues.length;
  const averageVelocity =
    sampleSize > 0
      ? Number((sampleValues.reduce((sum, v) => sum + v, 0) / sampleSize).toFixed(2))
      : null;

  if (projectVelocity < minVelocityStarsPerDay) {
    const ratioToAverage =
      averageVelocity !== null && averageVelocity > 0
        ? Number((projectVelocity / averageVelocity).toFixed(1))
        : null;
    return {
      isTrending: false,
      reason: 'below_minimum_velocity',
      projectVelocity,
      averageVelocity,
      sampleSize,
      ratioToAverage,
    };
  }

  if (sampleSize >= 2 && averageVelocity !== null) {
    if (averageVelocity <= 0) {
      return {
        isTrending: true,
        reason: 'above_catalog_average',
        projectVelocity,
        averageVelocity,
        sampleSize,
        ratioToAverage: null,
      };
    }

    const ratioToAverage = Number((projectVelocity / averageVelocity).toFixed(1));
    const isSignificantlyHigher = projectVelocity >= averageVelocity * minMultiplier;
    return {
      isTrending: isSignificantlyHigher,
      reason: isSignificantlyHigher ? 'above_catalog_average' : 'within_average',
      projectVelocity,
      averageVelocity,
      sampleSize,
      ratioToAverage,
    };
  }

  const isSurging = projectVelocity >= fallbackSurgingThreshold;
  return {
    isTrending: isSurging,
    reason: isSurging ? 'above_tier_benchmark' : 'within_average',
    projectVelocity,
    averageVelocity,
    sampleSize,
    ratioToAverage: null,
  };
}


