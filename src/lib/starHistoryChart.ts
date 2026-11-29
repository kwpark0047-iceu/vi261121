import type { CatalogProject } from '../types/vibeatlas';
import { loadStarSnapshots } from './starHistory';

export type StarHistory30dStatus = 'trend' | 'single_snapshot' | 'unsynced' | 'no_repo';

export interface StarHistory30dPoint {
  date: string;
  shortDate: string;
  stars: number | null;
  growth: number | null;
  dailyDelta: number;
  isSnapshot: boolean;
}

export interface StarHistory30dSeries {
  status: StarHistory30dStatus;
  points: StarHistory30dPoint[];
  windowStartDate: string | null;
  windowEndDate: string | null;
  snapshotCount: number;
  baselineStars: number;
  latestStars: number;
  netGrowth30d: number;
  growthPct30d: number | null;
  avgDailyGrowth: number;
  peakGain: {
    date: string;
    shortDate: string;
    delta: number;
  } | null;
}

const DAY_MS = 86_400_000;
const WINDOW_DAYS = 30;

function parseIsoDayMs(dayStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayStr)) return null;
  const parsed = Date.parse(`${dayStr}T00:00:00.000Z`);
  return Number.isNaN(parsed) ? null : parsed;
}

function toIsoDay(timestamp: string): string | null {
  if (!timestamp) return null;
  const ms = Date.parse(timestamp);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString().slice(0, 10);
}

function formatIsoDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length === 3) {
    return `${parts[1]}-${parts[2]}`;
  }
  return isoDate.slice(5, 10) || isoDate;
}

export function buildLast30DaysStarHistory(
  project: Pick<CatalogProject, 'githubRepo' | 'githubStars' | 'lastSyncedAt'>,
  options?: {
    snapshots?: Record<string, number>;
    nowIso?: string;
  }
): StarHistory30dSeries {
  const repo = project.githubRepo?.trim() || '';
  if (!repo) {
    return {
      status: 'no_repo',
      points: [],
      windowStartDate: null,
      windowEndDate: null,
      snapshotCount: 0,
      baselineStars: 0,
      latestStars: 0,
      netGrowth30d: 0,
      growthPct30d: null,
      avgDailyGrowth: 0,
      peakGain: null,
    };
  }

  const stored = options?.snapshots ?? loadStarSnapshots(repo);
  const mergedMap = new Map<string, number>();

  for (const [day, count] of Object.entries(stored)) {
    if (parseIsoDayMs(day) !== null && Number.isFinite(count) && count >= 0) {
      mergedMap.set(day, Math.round(count));
    }
  }

  const syncedDay = toIsoDay(project.lastSyncedAt);
  const syncedStars = Math.max(0, Math.round(Number(project.githubStars) || 0));
  if (syncedDay && syncedStars > 0) {
    const existing = mergedMap.get(syncedDay);
    if (existing === undefined || syncedStars > existing) {
      mergedMap.set(syncedDay, syncedStars);
    }
  }

  if (mergedMap.size === 0) {
    return {
      status: 'unsynced',
      points: [],
      windowStartDate: null,
      windowEndDate: null,
      snapshotCount: 0,
      baselineStars: 0,
      latestStars: 0,
      netGrowth30d: 0,
      growthPct30d: null,
      avgDailyGrowth: 0,
      peakGain: null,
    };
  }

  const sortedSnapshots = Array.from(mergedMap.entries())
    .map(([date, stars]) => ({
      date,
      ms: parseIsoDayMs(date)!,
      stars,
    }))
    .sort((a, b) => a.ms - b.ms);

  const nowDateDay = toIsoDay(options?.nowIso ?? new Date().toISOString())!;
  const nowDayMs = parseIsoDayMs(nowDateDay)!;
  const latestSnapshotMs = sortedSnapshots[sortedSnapshots.length - 1].ms;

  const windowEndMs = options?.nowIso
    ? nowDayMs
    : Math.max(nowDayMs, latestSnapshotMs);
  const windowStartMs = windowEndMs - (WINDOW_DAYS - 1) * DAY_MS;

  const snapshotsInWindow = sortedSnapshots.filter(
    (entry) => entry.ms >= windowStartMs && entry.ms <= windowEndMs
  );

  let priorBaseline: { date: string; ms: number; stars: number } | null = null;
  for (const entry of sortedSnapshots) {
    if (entry.ms < windowStartMs) {
      priorBaseline = entry;
    } else {
      break;
    }
  }

  if (snapshotsInWindow.length === 0) {
    return {
      status: 'unsynced',
      points: [],
      windowStartDate: formatIsoDay(windowStartMs),
      windowEndDate: formatIsoDay(windowEndMs),
      snapshotCount: 0,
      baselineStars: 0,
      latestStars: 0,
      netGrowth30d: 0,
      growthPct30d: null,
      avgDailyGrowth: 0,
      peakGain: null,
    };
  }

  const earliestInWindow = snapshotsInWindow[0];
  const latestInWindow = snapshotsInWindow[snapshotsInWindow.length - 1];
  const baselineStars = priorBaseline ? priorBaseline.stars : earliestInWindow.stars;
  const activeStartMs = priorBaseline ? windowStartMs : earliestInWindow.ms;
  const activeEndMs = latestInWindow.ms;

  const snapshotByDate = new Map<string, number>();
  for (const entry of snapshotsInWindow) {
    snapshotByDate.set(entry.date, entry.stars);
  }

  const points: StarHistory30dPoint[] = [];
  let currentStars: number | null = priorBaseline ? priorBaseline.stars : null;
  let lastSnapshotStars: number | null = priorBaseline ? priorBaseline.stars : null;
  let peakGain: StarHistory30dSeries['peakGain'] = null;

  for (let i = 0; i < WINDOW_DAYS; i += 1) {
    const dayMs = windowStartMs + i * DAY_MS;
    const date = formatIsoDay(dayMs);
    const shortDate = formatShortDate(date);

    if (dayMs < activeStartMs || dayMs > activeEndMs) {
      points.push({
        date,
        shortDate,
        stars: null,
        growth: null,
        dailyDelta: 0,
        isSnapshot: false,
      });
      continue;
    }

    const snapStars = snapshotByDate.get(date);
    if (snapStars !== undefined) {
      const dailyDelta = lastSnapshotStars !== null ? snapStars - lastSnapshotStars : 0;
      if (lastSnapshotStars !== null && (!peakGain || dailyDelta > peakGain.delta)) {
        peakGain = { date, shortDate, delta: dailyDelta };
      }
      currentStars = snapStars;
      lastSnapshotStars = snapStars;
      points.push({
        date,
        shortDate,
        stars: snapStars,
        growth: snapStars - baselineStars,
        dailyDelta,
        isSnapshot: true,
      });
    } else {
      points.push({
        date,
        shortDate,
        stars: currentStars,
        growth: currentStars !== null ? currentStars - baselineStars : null,
        dailyDelta: 0,
        isSnapshot: false,
      });
    }
  }

  const latestStars = latestInWindow.stars;
  const netGrowth30d = latestStars - baselineStars;
  const effectiveSnapshotCount = snapshotsInWindow.length + (priorBaseline ? 1 : 0);
  const growthPct30d =
    baselineStars > 0 && effectiveSnapshotCount >= 2
      ? Number(((netGrowth30d / baselineStars) * 100).toFixed(2))
      : null;

  const spanStartMs = priorBaseline ? windowStartMs : earliestInWindow.ms;
  const elapsedDays = Math.max(1, Math.round((activeEndMs - spanStartMs) / DAY_MS));
  const avgDailyGrowth =
    effectiveSnapshotCount >= 2 ? Number((netGrowth30d / elapsedDays).toFixed(1)) : 0;

  return {
    status: effectiveSnapshotCount >= 2 ? 'trend' : 'single_snapshot',
    points,
    windowStartDate: formatIsoDay(windowStartMs),
    windowEndDate: formatIsoDay(windowEndMs),
    snapshotCount: snapshotsInWindow.length,
    baselineStars,
    latestStars,
    netGrowth30d,
    growthPct30d,
    avgDailyGrowth,
    peakGain,
  };
}

export function computeStarHistoryDomain(
  points: ReadonlyArray<StarHistory30dPoint>,
  metric: 'growth' | 'stars'
): [number, number] {
  const values: number[] = [];
  for (const pt of points) {
    const val = metric === 'growth' ? pt.growth : pt.stars;
    if (typeof val === 'number' && Number.isFinite(val)) {
      values.push(val);
    }
  }
  if (values.length === 0) return [0, 100];

  let min = values[0];
  let max = values[0];
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }

  if (min === max) {
    if (metric === 'growth' && min === 0) {
      return [0, 10];
    }
    const pad = Math.max(5, Math.round(Math.abs(max) * 0.08));
    return [metric === 'stars' ? Math.max(0, min - pad) : min - pad, max + pad];
  }

  const span = max - min;
  const pad = Math.max(2, Math.ceil(span * 0.16));
  const lower = metric === 'stars' ? Math.max(0, min - pad) : Math.min(0, min - pad);
  return [lower, max + pad];
}
