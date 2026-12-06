import type { CatalogProject, DailySignalPoint } from '../types/vibeatlas';
import { loadStarSnapshots } from './starHistory';

export type StarHistory30dStatus = 'trend' | 'single_snapshot' | 'unsynced' | 'no_repo';
export type StarHistoryLineRange = '7d' | '30d' | 'all';
export type StarHistoryLineMetric = 'growth' | 'stars' | 'dailyDelta';

export interface StarHistory30dPoint {
  date: string;
  shortDate: string;
  stars: number | null;
  growth: number | null;
  dailyDelta: number;
  isSnapshot: boolean;
  isPeak?: boolean;
}

export interface StarHistory30dSeries {
  status: StarHistory30dStatus;
  range: StarHistoryLineRange;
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
const MAX_ALL_CALENDAR_SPAN_DAYS = 45;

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

function hasSignalStarDeltas(signals?: DailySignalPoint[]): boolean {
  return Boolean(
    signals &&
      signals.length > 0 &&
      signals.some((pt) => Number.isFinite(pt.githubStarsDelta) && pt.githubStarsDelta !== 0)
  );
}

function emptySeries(
  status: 'no_repo' | 'unsynced',
  range: StarHistoryLineRange,
  windowStartDate: string | null = null,
  windowEndDate: string | null = null
): StarHistory30dSeries {
  return {
    status,
    range,
    points: [],
    windowStartDate,
    windowEndDate,
    snapshotCount: 0,
    baselineStars: 0,
    latestStars: 0,
    netGrowth30d: 0,
    growthPct30d: null,
    avgDailyGrowth: 0,
    peakGain: null,
  };
}

export function buildLast30DaysStarHistory(
  project: Pick<CatalogProject, 'githubRepo' | 'githubStars' | 'lastSyncedAt'> & {
    historicalSignals?: DailySignalPoint[];
  },
  options?: {
    snapshots?: Record<string, number>;
    range?: StarHistoryLineRange;
    nowIso?: string;
  }
): StarHistory30dSeries {
  const range: StarHistoryLineRange = options?.range ?? '30d';
  const repo = project.githubRepo?.trim() || '';
  if (!repo) {
    return emptySeries('no_repo', range);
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

  // Fallback reconstruction from existing historicalSignals star deltas if < 2 snapshots exist
  if (mergedMap.size < 2 && hasSignalStarDeltas(project.historicalSignals)) {
    const signals = [...(project.historicalSignals ?? [])]
      .filter((pt) => parseIsoDayMs(pt.date) !== null)
      .sort((a, b) => a.date.localeCompare(b.date));

    if (signals.length >= 2) {
      const latestKnownStars =
        mergedMap.size === 1 ? Array.from(mergedMap.values())[0] : syncedStars;
      let runningStars = latestKnownStars;
      const reconstructed: Array<{ date: string; ms: number; stars: number; delta: number }> =
        new Array(signals.length);

      for (let i = signals.length - 1; i >= 0; i -= 1) {
        const delta = Math.round(Number(signals[i]?.githubStarsDelta) || 0);
        reconstructed[i] = {
          date: signals[i].date,
          ms: parseIsoDayMs(signals[i].date)!,
          stars: Math.max(0, runningStars),
          delta: i === 0 ? 0 : delta,
        };
        runningStars = Math.max(0, runningStars - delta);
      }

      const sliceCount = range === '7d' ? 7 : range === '30d' ? 30 : reconstructed.length;
      const sliced = reconstructed.slice(-sliceCount);
      const priorEntry =
        reconstructed.length > sliced.length
          ? reconstructed[reconstructed.length - sliced.length - 1]
          : null;
      const baselineStars = priorEntry ? priorEntry.stars : (sliced[0]?.stars ?? 0);
      const latestStars = sliced[sliced.length - 1]?.stars ?? 0;
      const netGrowth = latestStars - baselineStars;
      const growthPct =
        baselineStars > 0 ? Number(((netGrowth / baselineStars) * 100).toFixed(2)) : null;

      let peakGain: StarHistory30dSeries['peakGain'] = null;
      let peakDate: string | null = null;
      for (let i = 0; i < sliced.length; i += 1) {
        const item = sliced[i];
        const effectiveDelta = i === 0 && !priorEntry ? 0 : item.delta;
        if (effectiveDelta > 0 && (!peakGain || effectiveDelta > peakGain.delta)) {
          peakGain = {
            date: item.date,
            shortDate: formatShortDate(item.date),
            delta: effectiveDelta,
          };
          peakDate = item.date;
        }
      }

      const points: StarHistory30dPoint[] = sliced.map((item, idx) => ({
        date: item.date,
        shortDate: formatShortDate(item.date),
        stars: item.stars,
        growth: item.stars - baselineStars,
        dailyDelta: idx === 0 && !priorEntry ? 0 : item.delta,
        isSnapshot: true,
        isPeak: peakDate === item.date,
      }));

      const spanStartMs = priorEntry ? priorEntry.ms : sliced[0].ms;
      const elapsedDays = Math.max(1, Math.round((sliced[sliced.length - 1].ms - spanStartMs) / DAY_MS));

      return {
        status: 'trend',
        range,
        points,
        windowStartDate: points[0]?.date ?? null,
        windowEndDate: points[points.length - 1]?.date ?? null,
        snapshotCount: points.length,
        baselineStars,
        latestStars,
        netGrowth30d: netGrowth,
        growthPct30d: growthPct,
        avgDailyGrowth: Number((netGrowth / elapsedDays).toFixed(1)),
        peakGain,
      };
    }
  }

  if (mergedMap.size === 0) {
    return emptySeries('unsynced', range);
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
  const earliestSnapshotMs = sortedSnapshots[0].ms;
  const latestSnapshotMs = sortedSnapshots[sortedSnapshots.length - 1].ms;

  const windowEndMs = options?.nowIso ? nowDayMs : Math.max(nowDayMs, latestSnapshotMs);

  let windowStartMs: number;
  let windowDays: number;
  if (range === 'all') {
    windowStartMs = earliestSnapshotMs;
    windowDays = Math.max(1, Math.round((windowEndMs - windowStartMs) / DAY_MS) + 1);
  } else {
    windowDays = range === '7d' ? 7 : 30;
    windowStartMs = windowEndMs - (windowDays - 1) * DAY_MS;
  }

  const snapshotsInWindow = sortedSnapshots.filter(
    (entry) => entry.ms >= windowStartMs && entry.ms <= windowEndMs
  );

  let priorBaseline: { date: string; ms: number; stars: number } | null = null;
  if (range !== 'all') {
    for (const entry of sortedSnapshots) {
      if (entry.ms < windowStartMs) {
        priorBaseline = entry;
      } else {
        break;
      }
    }
  }

  if (snapshotsInWindow.length === 0) {
    return emptySeries(
      'unsynced',
      range,
      formatIsoDay(windowStartMs),
      formatIsoDay(windowEndMs)
    );
  }

  const earliestInWindow = snapshotsInWindow[0];
  const latestInWindow = snapshotsInWindow[snapshotsInWindow.length - 1];
  const baselineStars = priorBaseline ? priorBaseline.stars : earliestInWindow.stars;
  const activeStartMs = priorBaseline ? windowStartMs : earliestInWindow.ms;
  const activeEndMs = latestInWindow.ms;

  const points: StarHistory30dPoint[] = [];
  let peakGain: StarHistory30dSeries['peakGain'] = null;
  let peakDate: string | null = null;

  const useSnapshotAnchoredPoints =
    range === 'all' && windowDays > MAX_ALL_CALENDAR_SPAN_DAYS;

  if (useSnapshotAnchoredPoints) {
    let lastSnapshotStars: number | null = null;
    for (const entry of snapshotsInWindow) {
      const dailyDelta = lastSnapshotStars !== null ? entry.stars - lastSnapshotStars : 0;
      const shortDate = formatShortDate(entry.date);
      if (lastSnapshotStars !== null && (!peakGain || dailyDelta > peakGain.delta)) {
        peakGain = { date: entry.date, shortDate, delta: dailyDelta };
        peakDate = entry.date;
      }
      lastSnapshotStars = entry.stars;
      points.push({
        date: entry.date,
        shortDate,
        stars: entry.stars,
        growth: entry.stars - baselineStars,
        dailyDelta,
        isSnapshot: true,
        isPeak: false,
      });
    }
  } else {
    const snapshotByDate = new Map<string, number>();
    for (const entry of snapshotsInWindow) {
      snapshotByDate.set(entry.date, entry.stars);
    }

    let currentStars: number | null = priorBaseline ? priorBaseline.stars : null;
    let lastSnapshotStars: number | null = priorBaseline ? priorBaseline.stars : null;

    for (let i = 0; i < windowDays; i += 1) {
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
          isPeak: false,
        });
        continue;
      }

      const snapStars = snapshotByDate.get(date);
      if (snapStars !== undefined) {
        const dailyDelta = lastSnapshotStars !== null ? snapStars - lastSnapshotStars : 0;
        if (lastSnapshotStars !== null && (!peakGain || dailyDelta > peakGain.delta)) {
          peakGain = { date, shortDate, delta: dailyDelta };
          peakDate = date;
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
          isPeak: false,
        });
      } else {
        points.push({
          date,
          shortDate,
          stars: currentStars,
          growth: currentStars !== null ? currentStars - baselineStars : null,
          dailyDelta: 0,
          isSnapshot: false,
          isPeak: false,
        });
      }
    }
  }

  if (peakDate && peakGain && peakGain.delta > 0) {
    for (let i = 0; i < points.length; i += 1) {
      if (points[i].date === peakDate) {
        points[i] = { ...points[i], isPeak: true };
        break;
      }
    }
  }

  const latestStars = latestInWindow.stars;
  const netGrowth = latestStars - baselineStars;
  const effectiveSnapshotCount = snapshotsInWindow.length + (priorBaseline ? 1 : 0);
  const growthPct =
    baselineStars > 0 && effectiveSnapshotCount >= 2
      ? Number(((netGrowth / baselineStars) * 100).toFixed(2))
      : null;

  const spanStartMs = priorBaseline ? windowStartMs : earliestInWindow.ms;
  const elapsedDays = Math.max(1, Math.round((activeEndMs - spanStartMs) / DAY_MS));
  const avgDailyGrowth =
    effectiveSnapshotCount >= 2 ? Number((netGrowth / elapsedDays).toFixed(1)) : 0;

  return {
    status: effectiveSnapshotCount >= 2 ? 'trend' : 'single_snapshot',
    range,
    points,
    windowStartDate: useSnapshotAnchoredPoints ? earliestInWindow.date : formatIsoDay(windowStartMs),
    windowEndDate: useSnapshotAnchoredPoints ? latestInWindow.date : formatIsoDay(windowEndMs),
    snapshotCount: snapshotsInWindow.length,
    baselineStars,
    latestStars,
    netGrowth30d: netGrowth,
    growthPct30d: growthPct,
    avgDailyGrowth,
    peakGain,
  };
}

export function computeStarHistoryDomain(
  points: ReadonlyArray<StarHistory30dPoint>,
  metric: StarHistoryLineMetric
): [number, number] {
  const values: number[] = [];
  for (const pt of points) {
    const val =
      metric === 'growth'
        ? pt.growth
        : metric === 'dailyDelta'
          ? pt.stars !== null
            ? pt.dailyDelta
            : null
          : pt.stars;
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
    if ((metric === 'growth' || metric === 'dailyDelta') && min === 0) {
      return [0, 10];
    }
    const pad = Math.max(5, Math.round(Math.abs(max) * 0.08));
    return [metric === 'stars' ? Math.max(0, min - pad) : min - pad, max + pad];
  }

  const span = max - min;
  const pad = Math.max(2, Math.ceil(span * 0.16));
  const lower =
    metric === 'stars'
      ? Math.max(0, min - pad)
      : min >= 0
        ? 0
        : min - pad;
  return [lower, max + pad];
}
