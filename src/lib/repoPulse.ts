import * as d3 from 'd3';
import type {
  CatalogProject,
  GitHubCommitEvent,
  GitHubPullRequestEvent,
  GitHubRecentActivityPayload,
  GitHubRepoMetadata,
  GitHubRepoPulsePayload,
} from '../types/vibeatlas';

export type PulseTimeframe = '14d' | '30d' | '12w';

export type PulseActivityTier = 'high' | 'steady' | 'low' | 'dormant' | 'unavailable';

export type PulseMomentum = 'accelerating' | 'steady' | 'cooling' | 'flat';

export type PulseDataSource =
  | 'commit_stats'
  | 'recent_events'
  | 'pushed_at_only'
  | 'unavailable';

export interface RepoPulsePoint {
  index: number;
  key: string; // YYYY-MM-DD (or week start YYYY-MM-DD for 12w)
  shortLabel: string; // MM-DD
  rangeLabel: string; // YYYY-MM-DD or YYYY-MM-DD – YYYY-MM-DD
  updates: number;
  prUpdates: number;
  rollingAvg: number;
  isPeak: boolean;
  isPushMetadataDay: boolean;
}

export interface RepoPulseSummary {
  timeframe: PulseTimeframe;
  dataSource: PulseDataSource;
  points: RepoPulsePoint[];
  totalUpdates: number;
  avgPerPeriod: number;
  activePeriods: number;
  totalPeriods: number;
  activeCadencePct: number;
  peakPoint: RepoPulsePoint | null;
  latestPushIso: string | null;
  daysSinceLastPush: number | null;
  activityTier: PulseActivityTier;
  momentum: PulseMomentum;
  momentumPct: number | null;
  windowStartDate: string;
  windowEndDate: string;
  contributorsCount: number | null;
  openIssues: number | null;
  defaultBranch: string | null;
  archived: boolean;
  statsPending: boolean;
}

export interface RepoPulsePlotPoint extends RepoPulsePoint {
  x: number;
  updatesY: number;
  rollingY: number;
}

export interface RepoPulseChartGeometry {
  width: number;
  height: number;
  margin: { top: number; right: number; bottom: number; left: number };
  innerWidth: number;
  innerHeight: number;
  xScale: d3.ScalePoint<string>;
  yScale: d3.ScaleLinear<number, number>;
  yTicks: number[];
  xTickLabels: string[];
  maxY: number;
  updatesLinePath: string;
  updatesAreaPath: string;
  rollingLinePath: string;
  plotPoints: RepoPulsePlotPoint[];
}

export interface ComputeRepoPulseInput {
  project: Pick<CatalogProject, 'githubRepo' | 'lastSyncedAt' | 'updatedAtIso' | 'createdAtIso'>;
  repoMetadata?: GitHubRepoMetadata | null;
  pulsePayload?: GitHubRepoPulsePayload | null;
  recentActivity?: GitHubRecentActivityPayload | null;
  timeframe?: PulseTimeframe;
  nowMs?: number;
}

const DAY_MS = 86_400_000;

function toUtcMidnightMs(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function formatUtcYmd(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function formatShortYmd(ymd: string): string {
  const parts = ymd.split('-');
  return parts.length === 3 ? `${parts[1]}-${parts[2]}` : ymd.slice(5, 10) || ymd;
}

function parseTimestampMs(iso: string | null | undefined): number | null {
  if (!iso || typeof iso !== 'string' || !iso.trim()) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function collectUniqueCommits(
  pulseCommits: ReadonlyArray<GitHubCommitEvent>,
  activityCommits: ReadonlyArray<GitHubCommitEvent>
): GitHubCommitEvent[] {
  const bySha = new Map<string, GitHubCommitEvent>();
  for (const c of [...pulseCommits, ...activityCommits]) {
    if (!c || !c.committedAtIso) continue;
    const key = c.sha ? c.sha.trim().toLowerCase() : `${c.committedAtIso}:${c.messageHeadline}`;
    if (!bySha.has(key)) {
      bySha.set(key, c);
    }
  }
  return [...bySha.values()];
}

function collectPullUpdatesByDay(
  pullRequests: ReadonlyArray<GitHubPullRequestEvent>
): Map<string, number> {
  const byDay = new Map<string, Set<number>>();
  for (const pr of pullRequests) {
    const iso = pr.mergedAtIso || pr.updatedAtIso || pr.createdAtIso;
    const ms = parseTimestampMs(iso);
    if (ms === null) continue;
    const ymd = formatUtcYmd(toUtcMidnightMs(ms));
    const set = byDay.get(ymd) ?? new Set<number>();
    set.add(pr.number);
    byDay.set(ymd, set);
  }
  const counts = new Map<string, number>();
  for (const [ymd, set] of byDay.entries()) {
    counts.set(ymd, set.size);
  }
  return counts;
}

export function classifyPulseActivityTier(input: {
  hasRepo: boolean;
  archived: boolean;
  updates14d: number;
  updates30d: number;
  activeDays30d: number;
  daysSinceLastPush: number | null;
}): PulseActivityTier {
  if (!input.hasRepo) return 'unavailable';
  if (input.archived) return 'dormant';
  if (input.updates30d >= 20 || input.updates14d >= 10 || input.activeDays30d >= 12) {
    return 'high';
  }
  if (
    input.updates30d >= 3 ||
    (input.daysSinceLastPush !== null && input.daysSinceLastPush <= 30 && input.updates30d > 0)
  ) {
    return 'steady';
  }
  if (
    input.updates30d >= 1 ||
    (input.daysSinceLastPush !== null && input.daysSinceLastPush <= 90)
  ) {
    return 'low';
  }
  if (input.daysSinceLastPush !== null) {
    return 'dormant';
  }
  return 'unavailable';
}

export function computeRepoPulseSummary({
  project,
  repoMetadata = null,
  pulsePayload = null,
  recentActivity = null,
  timeframe = '30d',
  nowMs = Date.now(),
}: ComputeRepoPulseInput): RepoPulseSummary {
  const hasRepo = Boolean(project.githubRepo?.trim());
  const todayUtcMs = toUtcMidnightMs(nowMs);

  const contributorsCount =
    repoMetadata &&
    typeof repoMetadata.contributorsCount === 'number' &&
    Number.isFinite(repoMetadata.contributorsCount)
      ? Math.max(0, Math.round(repoMetadata.contributorsCount))
      : null;

  const openIssues =
    repoMetadata &&
    typeof repoMetadata.openIssues === 'number' &&
    Number.isFinite(repoMetadata.openIssues)
      ? Math.max(0, Math.round(repoMetadata.openIssues))
      : null;

  const defaultBranch = repoMetadata?.defaultBranch?.trim() || null;
  const archived = Boolean(repoMetadata?.archived);
  const statsPending = Boolean(pulsePayload?.statsPending);

  const statsDailyMap = new Map<string, number>();
  const weeklyBuckets = [...(pulsePayload?.weeklyCommitActivity ?? [])].sort(
    (a, b) => a.weekStartSec - b.weekStartSec
  );

  let latestStatsDayMs: number | null = null;
  for (const bucket of weeklyBuckets) {
    if (!Number.isFinite(bucket.weekStartSec) || bucket.weekStartSec <= 0) continue;
    const weekStartMs = toUtcMidnightMs(bucket.weekStartSec * 1000);
    for (let offset = 0; offset < 7; offset += 1) {
      const dayMs = weekStartMs + offset * DAY_MS;
      if (dayMs > todayUtcMs) continue;
      const ymd = formatUtcYmd(dayMs);
      const count = Math.max(0, Math.round(Number(bucket.days?.[offset] ?? 0) || 0));
      statsDailyMap.set(ymd, count);
      if (latestStatsDayMs === null || dayMs > latestStatsDayMs) {
        latestStatsDayMs = dayMs;
      }
    }
  }

  const uniqueCommits = collectUniqueCommits(
    pulsePayload?.recentCommits ?? [],
    recentActivity?.commits ?? []
  );

  const commitDailyMap = new Map<string, number>();
  let latestCommitMs: number | null = null;
  for (const commit of uniqueCommits) {
    const ms = parseTimestampMs(commit.committedAtIso);
    if (ms === null) continue;
    const dayMs = toUtcMidnightMs(ms);
    if (dayMs > todayUtcMs + DAY_MS) continue;
    const ymd = formatUtcYmd(dayMs);
    commitDailyMap.set(ymd, (commitDailyMap.get(ymd) ?? 0) + 1);
    if (latestCommitMs === null || ms > latestCommitMs) {
      latestCommitMs = ms;
    }
  }

  const prDailyMap = collectPullUpdatesByDay(recentActivity?.pullRequests ?? []);

  const repoPushedMs = parseTimestampMs(repoMetadata?.pushedAt || pulsePayload?.pushedAt);
  const effectivePushMs =
    latestCommitMs !== null && repoPushedMs !== null
      ? Math.max(latestCommitMs, repoPushedMs)
      : latestCommitMs ?? repoPushedMs;

  const latestPushIso = effectivePushMs !== null ? new Date(effectivePushMs).toISOString() : null;
  const daysSinceLastPush =
    effectivePushMs !== null
      ? Math.max(0, Math.floor((todayUtcMs - toUtcMidnightMs(effectivePushMs)) / DAY_MS))
      : null;

  const hasCommitStats = weeklyBuckets.length > 0;
  const hasRecentEvents = uniqueCommits.length > 0 || (recentActivity?.pullRequests?.length ?? 0) > 0;

  let dataSource: PulseDataSource = 'unavailable';
  if (!hasRepo) {
    dataSource = 'unavailable';
  } else if (hasCommitStats) {
    dataSource = 'commit_stats';
  } else if (hasRecentEvents) {
    dataSource = 'recent_events';
  } else if (repoPushedMs !== null) {
    dataSource = 'pushed_at_only';
  }

  const pushedDayYmd = repoPushedMs !== null ? formatUtcYmd(toUtcMidnightMs(repoPushedMs)) : null;

  const getDailyUpdateCount = (ymd: string, dayMs: number): number => {
    const statsCount = statsDailyMap.get(ymd);
    const commitCount = commitDailyMap.get(ymd) ?? 0;
    const prCount = prDailyMap.get(ymd) ?? 0;

    if (statsCount !== undefined) {
      // For the current week tail, merge live commits in case GitHub stats lag a few hours
      if (dayMs >= todayUtcMs - 2 * DAY_MS) {
        return Math.max(statsCount, commitCount);
      }
      return statsCount;
    }

    if (commitCount > 0) return commitCount;
    if (!hasCommitStats && prCount > 0) return prCount;
    if (dataSource === 'pushed_at_only' && pushedDayYmd === ymd) return 1;
    return 0;
  };

  // Compute 14d & 30d baselines regardless of active timeframe for consistent tier classification
  let updates14d = 0;
  let updates30d = 0;
  let activeDays30d = 0;
  for (let i = 29; i >= 0; i -= 1) {
    const dayMs = todayUtcMs - i * DAY_MS;
    const ymd = formatUtcYmd(dayMs);
    const count = hasRepo ? getDailyUpdateCount(ymd, dayMs) : 0;
    updates30d += count;
    if (count > 0) activeDays30d += 1;
    if (i < 14) updates14d += count;
  }

  const activityTier = classifyPulseActivityTier({
    hasRepo,
    archived,
    updates14d,
    updates30d,
    activeDays30d,
    daysSinceLastPush,
  });

  if (!hasRepo || dataSource === 'unavailable') {
    const fallbackEnd = formatUtcYmd(todayUtcMs);
    return {
      timeframe,
      dataSource: 'unavailable',
      points: [],
      totalUpdates: 0,
      avgPerPeriod: 0,
      activePeriods: 0,
      totalPeriods: timeframe === '14d' ? 14 : timeframe === '30d' ? 30 : 12,
      activeCadencePct: 0,
      peakPoint: null,
      latestPushIso,
      daysSinceLastPush,
      activityTier,
      momentum: 'flat',
      momentumPct: null,
      windowStartDate: fallbackEnd,
      windowEndDate: fallbackEnd,
      contributorsCount,
      openIssues,
      defaultBranch,
      archived,
      statsPending,
    };
  }

  let points: RepoPulsePoint[] = [];

  if (timeframe === '12w') {
    const rollingWindow = 4;
    if (weeklyBuckets.length > 0) {
      const sliced = weeklyBuckets.slice(-12);
      points = sliced.map((bucket, idx) => {
        const startMs = toUtcMidnightMs(bucket.weekStartSec * 1000);
        const endMs = Math.min(todayUtcMs, startMs + 6 * DAY_MS);
        const startYmd = formatUtcYmd(startMs);
        const endYmd = formatUtcYmd(endMs);

        // Include live commits on the tail week if stats haven't rolled them in yet
        let weekUpdates = bucket.total;
        let weekPrUpdates = 0;
        for (let offset = 0; offset < 7; offset += 1) {
          const dMs = startMs + offset * DAY_MS;
          if (dMs > todayUtcMs) continue;
          const dYmd = formatUtcYmd(dMs);
          weekPrUpdates += prDailyMap.get(dYmd) ?? 0;
          if (idx === sliced.length - 1) {
            const liveForDay = commitDailyMap.get(dYmd) ?? 0;
            const statsForDay = bucket.days[offset] ?? 0;
            if (liveForDay > statsForDay) {
              weekUpdates += liveForDay - statsForDay;
            }
          }
        }

        return {
          index: idx,
          key: startYmd,
          shortLabel: formatShortYmd(startYmd),
          rangeLabel: `${startYmd} – ${endYmd}`,
          updates: weekUpdates,
          prUpdates: weekPrUpdates,
          rollingAvg: 0,
          isPeak: false,
          isPushMetadataDay:
            pushedDayYmd !== null && pushedDayYmd >= startYmd && pushedDayYmd <= endYmd,
        };
      });
    } else {
      // Group daily commit/PR events into 12 UTC weeks aligned to Sunday
      const todayDow = new Date(todayUtcMs).getUTCDay();
      const currentWeekStartMs = todayUtcMs - todayDow * DAY_MS;
      for (let w = 11; w >= 0; w -= 1) {
        const idx = 11 - w;
        const startMs = currentWeekStartMs - w * 7 * DAY_MS;
        const endMs = Math.min(todayUtcMs, startMs + 6 * DAY_MS);
        let weekUpdates = 0;
        let weekPrUpdates = 0;
        for (let offset = 0; offset < 7; offset += 1) {
          const dMs = startMs + offset * DAY_MS;
          if (dMs > todayUtcMs) continue;
          const dYmd = formatUtcYmd(dMs);
          weekUpdates += getDailyUpdateCount(dYmd, dMs);
          weekPrUpdates += prDailyMap.get(dYmd) ?? 0;
        }
        const startYmd = formatUtcYmd(startMs);
        const endYmd = formatUtcYmd(endMs);
        points.push({
          index: idx,
          key: startYmd,
          shortLabel: formatShortYmd(startYmd),
          rangeLabel: `${startYmd} – ${endYmd}`,
          updates: weekUpdates,
          prUpdates: weekPrUpdates,
          rollingAvg: 0,
          isPeak: false,
          isPushMetadataDay:
            pushedDayYmd !== null && pushedDayYmd >= startYmd && pushedDayYmd <= endYmd,
        });
      }
    }

    for (let i = 0; i < points.length; i += 1) {
      const winStart = Math.max(0, i - (rollingWindow - 1));
      const slice = points.slice(winStart, i + 1);
      const sum = slice.reduce((acc, p) => acc + p.updates, 0);
      points[i].rollingAvg = round1(sum / slice.length);
    }
  } else {
    const dayCount = timeframe === '14d' ? 14 : 30;
    const rollingWindow = 7;

    for (let i = dayCount - 1; i >= 0; i -= 1) {
      const idx = dayCount - 1 - i;
      const dayMs = todayUtcMs - i * DAY_MS;
      const ymd = formatUtcYmd(dayMs);
      const updates = getDailyUpdateCount(ymd, dayMs);
      const prUpdates = prDailyMap.get(ymd) ?? 0;

      points.push({
        index: idx,
        key: ymd,
        shortLabel: formatShortYmd(ymd),
        rangeLabel: ymd,
        updates,
        prUpdates,
        rollingAvg: 0,
        isPeak: false,
        isPushMetadataDay: pushedDayYmd === ymd,
      });
    }

    for (let i = 0; i < points.length; i += 1) {
      const winStart = Math.max(0, i - (rollingWindow - 1));
      const slice = points.slice(winStart, i + 1);
      const sum = slice.reduce((acc, p) => acc + p.updates, 0);
      points[i].rollingAvg = round1(sum / slice.length);
    }
  }

  let totalUpdates = 0;
  let activePeriods = 0;
  let peakPoint: RepoPulsePoint | null = null;

  for (const pt of points) {
    totalUpdates += pt.updates;
    if (pt.updates > 0) activePeriods += 1;
    if (
      pt.updates > 0 &&
      (peakPoint === null ||
        pt.updates > peakPoint.updates ||
        (pt.updates === peakPoint.updates && pt.index > peakPoint.index))
    ) {
      peakPoint = pt;
    }
  }

  if (peakPoint) {
    points[peakPoint.index] = { ...points[peakPoint.index], isPeak: true };
    peakPoint = points[peakPoint.index];
  }

  const totalPeriods = Math.max(1, points.length);
  const avgPerPeriod = round1(totalUpdates / totalPeriods);
  const activeCadencePct = Math.round((activePeriods / totalPeriods) * 100);

  // Compute momentum by comparing second half vs first half of current timeframe
  const splitIdx = Math.floor(points.length / 2);
  const firstHalfSum = points.slice(0, splitIdx).reduce((acc, p) => acc + p.updates, 0);
  const secondHalfSum = points.slice(splitIdx).reduce((acc, p) => acc + p.updates, 0);

  let momentum: PulseMomentum = 'flat';
  let momentumPct: number | null = null;

  if (totalUpdates === 0) {
    momentum = 'flat';
    momentumPct = null;
  } else if (firstHalfSum > 0) {
    momentumPct = Math.round(((secondHalfSum - firstHalfSum) / firstHalfSum) * 100);
    if (momentumPct >= 15) {
      momentum = 'accelerating';
    } else if (momentumPct <= -15) {
      momentum = 'cooling';
    } else {
      momentum = 'steady';
    }
  } else if (secondHalfSum > 0) {
    momentum = 'accelerating';
    momentumPct = null;
  } else {
    momentum = 'steady';
  }

  return {
    timeframe,
    dataSource,
    points,
    totalUpdates,
    avgPerPeriod,
    activePeriods,
    totalPeriods,
    activeCadencePct,
    peakPoint,
    latestPushIso,
    daysSinceLastPush,
    activityTier,
    momentum,
    momentumPct,
    windowStartDate: points[0]?.key ?? formatUtcYmd(todayUtcMs),
    windowEndDate: points[points.length - 1]?.key ?? formatUtcYmd(todayUtcMs),
    contributorsCount,
    openIssues,
    defaultBranch,
    archived,
    statsPending,
  };
}

export function buildRepoPulseChartGeometry(
  summary: RepoPulseSummary,
  dimensions: { width?: number; height?: number } = {}
): RepoPulseChartGeometry {
  const width = dimensions.width ?? 620;
  const height = dimensions.height ?? 220;
  const margin = { top: 20, right: 16, bottom: 28, left: 40 };
  const innerWidth = Math.max(180, width - margin.left - margin.right);
  const innerHeight = Math.max(100, height - margin.top - margin.bottom);

  const pts = summary.points;
  const labels = pts.map((p) => p.shortLabel);

  const xScale = d3
    .scalePoint<string>()
    .domain(labels)
    .range([0, innerWidth])
    .padding(0.25);

  const rawMax = d3.max(pts, (p) => Math.max(p.updates, p.rollingAvg)) ?? 0;
  const paddedMax = rawMax > 0 ? Math.max(4, Math.ceil(rawMax * 1.18)) : 4;

  const yScale = d3
    .scaleLinear()
    .domain([0, paddedMax])
    .nice(4)
    .range([innerHeight, 0]);

  const rawTicks = yScale.ticks(4).filter((v) => Number.isInteger(v) && v >= 0);
  const yTicks =
    rawTicks.length >= 2 ? rawTicks : [0, Math.max(1, Math.round(paddedMax / 2)), paddedMax];

  const plotPoints: RepoPulsePlotPoint[] = pts.map((pt) => {
    const x = xScale(pt.shortLabel) ?? 0;
    return {
      ...pt,
      x,
      updatesY: yScale(pt.updates),
      rollingY: yScale(pt.rollingAvg),
    };
  });

  const updatesLineGen = d3
    .line<RepoPulsePlotPoint>()
    .x((d) => d.x)
    .y((d) => d.updatesY)
    .curve(d3.curveMonotoneX);

  const updatesAreaGen = d3
    .area<RepoPulsePlotPoint>()
    .x((d) => d.x)
    .y0(innerHeight)
    .y1((d) => d.updatesY)
    .curve(d3.curveMonotoneX);

  const rollingLineGen = d3
    .line<RepoPulsePlotPoint>()
    .x((d) => d.x)
    .y((d) => d.rollingY)
    .curve(d3.curveMonotoneX);

  // Select clean evenly spaced X-axis ticks (5–6 ticks max so labels never collide)
  const xTickLabels: string[] = [];
  if (labels.length > 0) {
    const targetTicks = Math.min(6, labels.length);
    const seen = new Set<string>();
    for (let i = 0; i < targetTicks; i += 1) {
      const idx =
        targetTicks === 1
          ? 0
          : Math.round((i * (labels.length - 1)) / (targetTicks - 1));
      const lbl = labels[idx];
      if (lbl && !seen.has(lbl)) {
        seen.add(lbl);
        xTickLabels.push(lbl);
      }
    }
  }

  return {
    width,
    height,
    margin,
    innerWidth,
    innerHeight,
    xScale,
    yScale,
    yTicks,
    xTickLabels,
    maxY: yScale.domain()[1] ?? paddedMax,
    updatesLinePath: updatesLineGen(plotPoints) ?? '',
    updatesAreaPath: updatesAreaGen(plotPoints) ?? '',
    rollingLinePath: rollingLineGen(plotPoints) ?? '',
    plotPoints,
  };
}
