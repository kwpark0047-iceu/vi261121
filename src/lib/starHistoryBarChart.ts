import type { CatalogProject, DailySignalPoint } from '../types/vibeatlas';
import { loadStarSnapshots } from './starHistory';

export type StarHistoryBarStatus = 'trend' | 'single_snapshot' | 'unsynced' | 'no_repo';
export type StarHistoryBarRange = '14d' | '30d' | 'all';
export type StarHistoryBarMetric = 'dailyGain' | 'stars';

export interface StarHistoryBarPoint {
  date: string;
  shortDate: string;
  stars: number;
  dailyGain: number;
  cumulativeGrowth: number;
  isSnapshot: boolean;
  isPeak: boolean;
}

export interface StarHistoryBarSeries {
  status: StarHistoryBarStatus;
  points: StarHistoryBarPoint[];
  range: StarHistoryBarRange;
  snapshotCount: number;
  baselineStars: number;
  latestStars: number;
  netGain: number;
  avgDailyGain: number;
  peakGain: {
    date: string;
    shortDate: string;
    delta: number;
  } | null;
  windowStartDate: string | null;
  windowEndDate: string | null;
}

const DAY_MS = 86_400_000;

function parseIsoDayMs(dayStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayStr)) return null;
  const ms = Date.parse(`${dayStr}T00:00:00.000Z`);
  return Number.isNaN(ms) ? null : ms;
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

function emptyBarSeries(
  status: 'no_repo' | 'unsynced',
  range: StarHistoryBarRange
): StarHistoryBarSeries {
  return {
    status,
    points: [],
    range,
    snapshotCount: 0,
    baselineStars: 0,
    latestStars: 0,
    netGain: 0,
    avgDailyGain: 0,
    peakGain: null,
    windowStartDate: null,
    windowEndDate: null,
  };
}

function hasSignalStarDeltas(signals?: DailySignalPoint[]): boolean {
  return Boolean(
    signals &&
      signals.length > 0 &&
      signals.some((pt) => Number.isFinite(pt.githubStarsDelta) && pt.githubStarsDelta !== 0)
  );
}

export function buildStarHistoryBarSeries(
  project: Pick<CatalogProject, 'githubRepo' | 'githubStars' | 'lastSyncedAt' | 'historicalSignals'>,
  options?: {
    snapshots?: Record<string, number>;
    range?: StarHistoryBarRange;
    nowIso?: string;
  }
): StarHistoryBarSeries {
  const range: StarHistoryBarRange = options?.range ?? '30d';
  const repo = project.githubRepo?.trim() || '';
  if (!repo) {
    return emptyBarSeries('no_repo', range);
  }

  const stored = options?.snapshots ?? loadStarSnapshots(repo);
  const snapshotMap = new Map<string, number>();

  for (const [day, count] of Object.entries(stored)) {
    if (parseIsoDayMs(day) !== null && Number.isFinite(count) && count >= 0) {
      snapshotMap.set(day, Math.round(count));
    }
  }

  const syncedDay = toIsoDay(project.lastSyncedAt);
  const syncedStars = Math.max(0, Math.round(Number(project.githubStars) || 0));
  if (syncedDay && syncedStars > 0) {
    const existing = snapshotMap.get(syncedDay);
    if (existing === undefined || syncedStars > existing) {
      snapshotMap.set(syncedDay, syncedStars);
    }
  }

  // If fewer than 2 snapshots exist, check if project carries real historicalSignals star deltas
  if (snapshotMap.size < 2 && hasSignalStarDeltas(project.historicalSignals)) {
    const signals = [...(project.historicalSignals ?? [])]
      .filter((pt) => parseIsoDayMs(pt.date) !== null)
      .sort((a, b) => a.date.localeCompare(b.date));

    if (signals.length >= 2) {
      const latestSignalStars =
        snapshotMap.size === 1
          ? Array.from(snapshotMap.values())[0]
          : syncedStars;
      let runningStars = latestSignalStars;
      const reconstructed: Array<{ date: string; stars: number; gain: number }> = new Array(
        signals.length
      );

      for (let i = signals.length - 1; i >= 0; i -= 1) {
        const delta = Math.round(Number(signals[i]?.githubStarsDelta) || 0);
        reconstructed[i] = {
          date: signals[i].date,
          stars: Math.max(0, runningStars),
          gain: i === 0 ? 0 : delta,
        };
        runningStars = Math.max(0, runningStars - delta);
      }

      const sliceCount = range === '14d' ? 14 : range === '30d' ? 30 : reconstructed.length;
      const sliced = reconstructed.slice(-sliceCount);
      const baselineStars = sliced[0]?.stars ?? 0;
      const latestStars = sliced[sliced.length - 1]?.stars ?? 0;
      const netGain = latestStars - baselineStars;

      let peakIndex = -1;
      let peakValue = 0;
      sliced.forEach((pt, idx) => {
        if (idx > 0 && pt.gain > peakValue) {
          peakValue = pt.gain;
          peakIndex = idx;
        }
      });

      const points: StarHistoryBarPoint[] = sliced.map((pt, idx) => ({
        date: pt.date,
        shortDate: formatShortDate(pt.date),
        stars: pt.stars,
        dailyGain: pt.gain,
        cumulativeGrowth: pt.stars - baselineStars,
        isSnapshot: true,
        isPeak: idx === peakIndex && pt.gain > 0,
      }));

      const peakPt = peakIndex >= 0 ? points[peakIndex] : null;
      const spanDays = Math.max(1, sliced.length - 1);

      return {
        status: 'trend',
        points,
        range,
        snapshotCount: points.length,
        baselineStars,
        latestStars,
        netGain,
        avgDailyGain: Number((netGain / spanDays).toFixed(1)),
        peakGain: peakPt
          ? { date: peakPt.date, shortDate: peakPt.shortDate, delta: peakPt.dailyGain }
          : null,
        windowStartDate: points[0]?.date ?? null,
        windowEndDate: points[points.length - 1]?.date ?? null,
      };
    }
  }

  if (snapshotMap.size === 0) {
    return emptyBarSeries('unsynced', range);
  }

  const allSorted = Array.from(snapshotMap.entries())
    .map(([date, stars]) => ({
      date,
      ms: parseIsoDayMs(date)!,
      stars,
    }))
    .sort((a, b) => a.ms - b.ms);

  const nowDay = toIsoDay(options?.nowIso ?? new Date().toISOString())!;
  const nowDayMs = parseIsoDayMs(nowDay)!;
  const latestSnapMs = allSorted[allSorted.length - 1].ms;
  const windowEndMs = options?.nowIso ? nowDayMs : Math.max(nowDayMs, latestSnapMs);

  let visibleSnapshots = allSorted;
  let priorBaseline: { date: string; ms: number; stars: number } | null = null;

  if (range !== 'all') {
    const windowDays = range === '14d' ? 14 : 30;
    const windowStartMs = windowEndMs - (windowDays - 1) * DAY_MS;
    visibleSnapshots = allSorted.filter(
      (entry) => entry.ms >= windowStartMs && entry.ms <= windowEndMs
    );
    for (const entry of allSorted) {
      if (entry.ms < windowStartMs) {
        priorBaseline = entry;
      } else {
        break;
      }
    }
  }

  if (visibleSnapshots.length === 0) {
    return emptyBarSeries('unsynced', range);
  }

  // Single recorded snapshot and no prior baseline
  if (visibleSnapshots.length === 1 && !priorBaseline) {
    const only = visibleSnapshots[0];
    return {
      status: 'single_snapshot',
      points: [
        {
          date: only.date,
          shortDate: formatShortDate(only.date),
          stars: only.stars,
          dailyGain: 0,
          cumulativeGrowth: 0,
          isSnapshot: true,
          isPeak: false,
        },
      ],
      range,
      snapshotCount: 1,
      baselineStars: only.stars,
      latestStars: only.stars,
      netGain: 0,
      avgDailyGain: 0,
      peakGain: null,
      windowStartDate: only.date,
      windowEndDate: only.date,
    };
  }

  const firstVisible = visibleSnapshots[0];
  const lastVisible = visibleSnapshots[visibleSnapshots.length - 1];
  const baselineStars = priorBaseline ? priorBaseline.stars : firstVisible.stars;

  // Build daily bars between first visible snapshot (or window start if prior baseline exists) and latest visible snapshot,
  // capped cleanly at <= 31 bars when range !== 'all', or snapshot-anchored when span > 31 days in 'all' mode.
  const spanDays = Math.max(1, Math.round((lastVisible.ms - firstVisible.ms) / DAY_MS));
  const useDailyCalendarBars = spanDays <= 35;

  const rawPoints: StarHistoryBarPoint[] = [];

  if (useDailyCalendarBars) {
    const byDate = new Map<string, number>();
    for (const entry of visibleSnapshots) {
      byDate.set(entry.date, entry.stars);
    }

    let runningStars = baselineStars;
    let prevSnapshotStars: number | null = priorBaseline ? priorBaseline.stars : null;

    for (let ms = firstVisible.ms; ms <= lastVisible.ms; ms += DAY_MS) {
      const date = formatIsoDay(ms);
      const shortDate = formatShortDate(date);
      const snapStars = byDate.get(date);

      if (snapStars !== undefined) {
        const dailyGain = prevSnapshotStars !== null ? snapStars - prevSnapshotStars : 0;
        runningStars = snapStars;
        prevSnapshotStars = snapStars;
        rawPoints.push({
          date,
          shortDate,
          stars: snapStars,
          dailyGain,
          cumulativeGrowth: snapStars - baselineStars,
          isSnapshot: true,
          isPeak: false,
        });
      } else {
        rawPoints.push({
          date,
          shortDate,
          stars: runningStars,
          dailyGain: 0,
          cumulativeGrowth: runningStars - baselineStars,
          isSnapshot: false,
          isPeak: false,
        });
      }
    }
  } else {
    let prevStars: number | null = priorBaseline ? priorBaseline.stars : null;
    for (const entry of visibleSnapshots) {
      const dailyGain = prevStars !== null ? entry.stars - prevStars : 0;
      prevStars = entry.stars;
      rawPoints.push({
        date: entry.date,
        shortDate: formatShortDate(entry.date),
        stars: entry.stars,
        dailyGain,
        cumulativeGrowth: entry.stars - baselineStars,
        isSnapshot: true,
        isPeak: false,
      });
    }
  }

  let peakIndex = -1;
  let peakDelta = 0;
  rawPoints.forEach((pt, idx) => {
    if (pt.isSnapshot && pt.dailyGain > peakDelta) {
      peakDelta = pt.dailyGain;
      peakIndex = idx;
    }
  });

  if (peakIndex >= 0) {
    rawPoints[peakIndex] = { ...rawPoints[peakIndex], isPeak: true };
  }

  const peakPt = peakIndex >= 0 ? rawPoints[peakIndex] : null;
  const latestStars = lastVisible.stars;
  const netGain = latestStars - baselineStars;
  const elapsedDays = Math.max(
    1,
    Math.round((lastVisible.ms - (priorBaseline ? firstVisible.ms - DAY_MS : firstVisible.ms)) / DAY_MS)
  );

  return {
    status: 'trend',
    points: rawPoints,
    range,
    snapshotCount: visibleSnapshots.length,
    baselineStars,
    latestStars,
    netGain,
    avgDailyGain: Number((netGain / elapsedDays).toFixed(1)),
    peakGain: peakPt
      ? { date: peakPt.date, shortDate: peakPt.shortDate, delta: peakPt.dailyGain }
      : null,
    windowStartDate: rawPoints[0]?.date ?? null,
    windowEndDate: rawPoints[rawPoints.length - 1]?.date ?? null,
  };
}

export function computeStarBarDomain(
  points: ReadonlyArray<StarHistoryBarPoint>,
  metric: StarHistoryBarMetric
): [number, number] {
  if (points.length === 0) return [0, 10];

  const values = points.map((pt) => (metric === 'dailyGain' ? pt.dailyGain : pt.stars));
  let min = values[0];
  let max = values[0];
  for (const val of values) {
    if (val < min) min = val;
    if (val > max) max = val;
  }

  if (metric === 'stars') {
    if (max <= 0) return [0, 10];
    const pad = Math.max(2, Math.ceil(max * 0.12));
    return [0, max + pad];
  }

  if (min === 0 && max === 0) {
    return [0, 10];
  }

  const span = Math.max(1, max - min);
  const pad = Math.max(2, Math.ceil(span * 0.15));
  return [min < 0 ? min - pad : 0, max > 0 ? max + pad : 0];
}
