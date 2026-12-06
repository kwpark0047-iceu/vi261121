import { useEffect, useMemo, useState } from 'react';
import { LineChart as LineChartIcon, RefreshCw, Star } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AppLanguage, CatalogProject } from '../types/vibeatlas';
import { UI_STRINGS } from '../data/i18n';
import { formatCompactCount } from '../lib/catalogEngine';
import { playUiSound } from '../lib/soundEffects';
import { recordStarSnapshot } from '../lib/starHistory';
import {
  buildLast30DaysStarHistory,
  computeStarHistoryDomain,
  type StarHistory30dPoint,
  type StarHistoryLineMetric,
  type StarHistoryLineRange,
} from '../lib/starHistoryChart';

interface StarHistoryLineChartProps {
  project: CatalogProject;
  language: AppLanguage;
  isSyncing: boolean;
  snapshotRevision?: number;
  onSyncSingleGithub: (project: CatalogProject) => void;
}

interface TooltipPayloadItem {
  payload?: StarHistory30dPoint;
}

interface StarHistoryTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<TooltipPayloadItem>;
  growthLabel: string;
  starsLabel: string;
  deltaLabel: string;
  snapshotTag: string;
  peakTag: string;
}

function StarHistoryTooltip({
  active,
  payload,
  growthLabel,
  starsLabel,
  deltaLabel,
  snapshotTag,
  peakTag,
}: StarHistoryTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point || point.stars === null || point.growth === null) return null;

  const growthPrefix = point.growth > 0 ? '+' : '';
  const deltaPrefix = point.dailyDelta > 0 ? '+' : '';

  return (
    <div className="rounded-lg border border-slate-200 bg-white/95 px-3 py-2 text-xs shadow-sm backdrop-blur-xs dark:border-slate-700 dark:bg-slate-900/95">
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
          {point.date}
        </p>
        <div className="flex items-center gap-1">
          {point.isPeak && (
            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
              {peakTag}
            </span>
          )}
          {point.isSnapshot && (
            <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-950/70 dark:text-blue-300">
              {snapshotTag}
            </span>
          )}
        </div>
      </div>
      <div className="mt-1 space-y-0.5 font-mono tabular-nums">
        <p className="text-blue-700 dark:text-sky-400">
          {growthLabel}: {growthPrefix}
          {point.growth.toLocaleString()}
        </p>
        <p className="text-amber-700 dark:text-amber-400">
          {starsLabel}: ★ {point.stars.toLocaleString()}
        </p>
        {point.isSnapshot && (
          <p
            className={
              point.dailyDelta > 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : point.dailyDelta < 0
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-slate-500 dark:text-slate-400'
            }
          >
            {deltaLabel}: {deltaPrefix}
            {point.dailyDelta.toLocaleString()}
          </p>
        )}
      </div>
    </div>
  );
}

interface SnapshotDotProps {
  cx?: number;
  cy?: number;
  payload?: StarHistory30dPoint;
  stroke: string;
  ringBg: string;
  peakStroke: string;
}

function SnapshotOnlyDot({
  cx,
  cy,
  payload,
  stroke,
  ringBg,
  peakStroke,
}: SnapshotDotProps) {
  if (
    typeof cx !== 'number' ||
    typeof cy !== 'number' ||
    !payload?.isSnapshot ||
    payload.stars === null
  ) {
    return null;
  }
  const isPeakDot = Boolean(payload.isPeak && payload.dailyDelta > 0);
  return (
    <circle
      cx={cx}
      cy={cy}
      r={isPeakDot ? 4.75 : 3.5}
      fill={isPeakDot ? peakStroke : stroke}
      stroke={ringBg}
      strokeWidth={1.5}
    />
  );
}

export function StarHistoryLineChart({
  project,
  language,
  isSyncing,
  snapshotRevision = 0,
  onSyncSingleGithub,
}: StarHistoryLineChartProps) {
  const copy = UI_STRINGS[language].detail;
  const [range, setRange] = useState<StarHistoryLineRange>('30d');
  const [localBump, setLocalBump] = useState(0);
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const syncTheme = () => {
      setIsDark(document.documentElement.classList.contains('dark'));
    };
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setRange('30d');
  }, [project.id]);

  useEffect(() => {
    if (project.githubRepo && project.lastSyncedAt && project.githubStars > 0) {
      recordStarSnapshot(project.githubRepo, project.lastSyncedAt, project.githubStars);
      setLocalBump((v) => v + 1);
    }
  }, [project.githubRepo, project.lastSyncedAt, project.githubStars]);

  const series = useMemo(() => {
    void snapshotRevision;
    void localBump;
    return buildLast30DaysStarHistory(project, { range });
  }, [project, range, snapshotRevision, localBump]);

  const [metric, setMetric] = useState<StarHistoryLineMetric>(() =>
    series.status === 'single_snapshot' ? 'stars' : 'growth'
  );

  useEffect(() => {
    setMetric(series.status === 'single_snapshot' ? 'stars' : 'growth');
  }, [project.id, series.status]);

  const yDomain = useMemo(
    () => computeStarHistoryDomain(series.points, metric),
    [series.points, metric]
  );

  const lineStroke =
    metric === 'growth'
      ? isDark
        ? '#38bdf8'
        : '#2563eb'
      : metric === 'dailyDelta'
        ? isDark
          ? '#34d399'
          : '#059669'
        : isDark
          ? '#fbbf24'
          : '#d97706';
  const peakDotStroke = isDark ? '#34d399' : '#059669';
  const dotStrokeBg = isDark ? '#0f172a' : '#ffffff';
  const axisTickColor = isDark ? '#94a3b8' : '#64748b';
  const gridStrokeColor = isDark ? 'rgba(51, 65, 85, 0.5)' : 'rgba(148, 163, 184, 0.25)';

  const growthPrefix = series.netGrowth30d > 0 ? '+' : '';
  const pacePrefix = series.avgDailyGrowth > 0 ? '+' : '';

  const growthModeLabel =
    range === '30d' ? copy.starHistoryModeGrowth : copy.starGrowthTooltipCumulative;
  const growthKpiLabel =
    range === '30d' ? copy.starHistoryKpiGrowth30d : copy.starGrowthKpiNet;
  const growthTooltipLabel =
    range === '30d' ? copy.starHistoryTooltipGrowth : copy.starGrowthTooltipCumulative;

  const rangeOptions: Array<{ id: StarHistoryLineRange; label: string }> = [
    { id: '7d', label: copy.starGrowthRange7d },
    { id: '30d', label: copy.starGrowthRange30d },
    { id: 'all', label: copy.starGrowthRangeAll },
  ];

  const activeMetricLegend =
    metric === 'growth'
      ? growthModeLabel
      : metric === 'dailyDelta'
        ? copy.starGrowthModeDelta
        : copy.starHistoryModeTotal;

  return (
    <section
      aria-labelledby="detail-star-history-heading"
      data-testid="modal-star-history-section"
      className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Header Row */}
      <div className="space-y-1.5">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-sky-400">
              <LineChartIcon className="h-4 w-4" aria-hidden="true" />
            </span>
            <h3
              id="detail-star-history-heading"
              className="shrink-0 text-sm font-bold text-slate-900 dark:text-white"
            >
              {copy.starHistoryTitle}
            </h3>
            {project.githubRepo && (
              <span className="hidden min-w-0 truncate font-mono text-[11px] text-slate-500 md:inline dark:text-slate-400">
                · {project.githubRepo}
              </span>
            )}
          </div>

          {(series.status === 'trend' || series.status === 'single_snapshot') && (
            <div className="flex flex-wrap items-center gap-1.5 self-start sm:shrink-0 sm:flex-nowrap sm:self-center">
              <div
                role="tablist"
                aria-label={copy.starHistoryTitle}
                className="inline-flex shrink-0 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-950"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={metric === 'growth'}
                  data-testid="star-history-mode-growth"
                  onClick={() => {
                    playUiSound('tap');
                    setMetric('growth');
                  }}
                  className={`whitespace-nowrap shrink-0 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    metric === 'growth'
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {growthModeLabel}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={metric === 'stars'}
                  data-testid="star-history-mode-stars"
                  onClick={() => {
                    playUiSound('tap');
                    setMetric('stars');
                  }}
                  className={`whitespace-nowrap shrink-0 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    metric === 'stars'
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {copy.starHistoryModeTotal}
                </button>
                {series.status === 'trend' && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={metric === 'dailyDelta'}
                    data-testid="star-history-mode-delta"
                    onClick={() => {
                      playUiSound('tap');
                      setMetric('dailyDelta');
                    }}
                    className={`whitespace-nowrap shrink-0 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                      metric === 'dailyDelta'
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {copy.starGrowthModeDelta}
                  </button>
                )}
              </div>

              <div
                role="group"
                aria-label={`${copy.starHistoryTitle} range`}
                className="inline-flex shrink-0 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-950"
              >
                {rangeOptions.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={range === item.id}
                    data-testid={`star-history-range-${item.id}`}
                    onClick={() => {
                      playUiSound('tap');
                      setRange(item.id);
                    }}
                    className={`whitespace-nowrap shrink-0 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                      range === item.id
                        ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {copy.starHistorySubtitle}
        </p>
      </div>

      {/* State: No GitHub Repo */}
      {series.status === 'no_repo' && (
        <div
          data-testid="star-history-no-repo"
          className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-400"
        >
          {copy.starHistoryNoRepo}
        </div>
      )}

      {/* State: Unsynced / No snapshots */}
      {series.status === 'unsynced' && (
        <div
          data-testid="star-history-unsynced"
          className="mt-4 flex flex-col items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/80 px-4 py-5 text-center sm:flex-row sm:text-left dark:border-slate-700 dark:bg-slate-950/60"
        >
          <p className="text-xs text-slate-600 dark:text-slate-300">{copy.starHistoryUnsynced}</p>
          <button
            type="button"
            disabled={isSyncing}
            data-testid="star-history-sync-btn"
            onClick={() => {
              playUiSound('tap');
              onSyncSingleGithub(project);
            }}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 dark:bg-blue-500 dark:hover:bg-blue-600"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? copy.syncing : copy.syncGithubNow}</span>
          </button>
        </div>
      )}

      {/* States: Trend or Single Snapshot */}
      {(series.status === 'trend' || series.status === 'single_snapshot') && (
        <div className="mt-4">
          {/* 4-Column Tabular KPI Strip */}
          <dl className="grid grid-cols-2 gap-y-2.5 divide-slate-200 rounded-xl border border-slate-200/80 bg-slate-50/70 py-2.5 sm:grid-cols-4 sm:gap-y-0 sm:divide-x dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="px-3">
              <dt className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {growthKpiLabel}
              </dt>
              <dd
                data-testid="star-history-kpi-growth"
                className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
                  series.netGrowth30d > 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : series.netGrowth30d < 0
                      ? 'text-rose-700 dark:text-rose-400'
                      : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                <span>
                  {growthPrefix}
                  {series.netGrowth30d.toLocaleString()}
                </span>
                {series.growthPct30d !== null && (
                  <span className="ml-1 text-[11px] font-medium">
                    ({growthPrefix}
                    {series.growthPct30d}%)
                  </span>
                )}
              </dd>
            </div>

            <div className="px-3">
              <dt className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {copy.starHistoryKpiLatest}
              </dt>
              <dd
                data-testid="star-history-kpi-latest"
                className="mt-0.5 inline-flex items-center gap-1 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white"
              >
                <Star className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                <span>{series.latestStars.toLocaleString()}</span>
              </dd>
            </div>

            <div className="border-t border-slate-200 px-3 pt-2 sm:border-t-0 sm:pt-0 dark:border-slate-800">
              <dt className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {copy.starHistoryKpiPace}
              </dt>
              <dd
                data-testid="star-history-kpi-pace"
                className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white"
              >
                {pacePrefix}
                {series.avgDailyGrowth.toLocaleString()}
                <span className="ml-0.5 font-sans text-[11px] font-normal text-slate-500 dark:text-slate-400">
                  {copy.starGrowthPerDaySuffix}
                </span>
              </dd>
            </div>

            <div className="border-t border-slate-200 px-3 pt-2 sm:border-t-0 sm:pt-0 dark:border-slate-800">
              <dt className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {copy.starGrowthKpiSnapshots}
              </dt>
              <dd
                data-testid="star-history-kpi-snapshots"
                className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white"
              >
                {series.snapshotCount}
                <span className="ml-0.5 font-sans text-[11px] font-normal text-slate-500 dark:text-slate-400">
                  {copy.starGrowthDaysSuffix}
                </span>
              </dd>
            </div>
          </dl>

          {series.status === 'single_snapshot' && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              <span>{copy.starHistorySingleBaseline}</span>
              <button
                type="button"
                disabled={isSyncing}
                onClick={() => {
                  playUiSound('tap');
                  onSyncSingleGithub(project);
                }}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-amber-300 bg-white px-2 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-60 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-amber-950"
              >
                <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? copy.syncing : copy.syncGithubNow}</span>
              </button>
            </div>
          )}

          {/* Recharts LineChart Container */}
          <div
            data-testid="modal-star-history-chart-container"
            className="mt-3 h-52 w-full min-w-0"
          >
            <ResponsiveContainer
              width="100%"
              height={208}
              initialDimension={{ width: 640, height: 208 }}
            >
              <LineChart
                data={series.points}
                margin={{ top: 12, right: 14, left: 0, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke={gridStrokeColor}
                />
                <XAxis
                  dataKey="shortDate"
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={22}
                />
                <YAxis
                  width={52}
                  domain={yDomain}
                  tickFormatter={(val: number) => {
                    if (val < 0) {
                      return `-${formatCompactCount(Math.abs(val))}`;
                    }
                    return (metric === 'growth' || metric === 'dailyDelta') && val > 0
                      ? `+${formatCompactCount(val)}`
                      : formatCompactCount(val);
                  }}
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  tickLine={false}
                  axisLine={false}
                  allowDecimals={false}
                />
                {(metric === 'growth' || metric === 'dailyDelta') && (
                  <ReferenceLine
                    y={0}
                    stroke={isDark ? '#475569' : '#cbd5e1'}
                    strokeDasharray="3 3"
                  />
                )}
                <Tooltip
                  content={
                    <StarHistoryTooltip
                      growthLabel={growthTooltipLabel}
                      starsLabel={copy.starHistoryTooltipStars}
                      deltaLabel={copy.starHistoryTooltipDelta}
                      snapshotTag={copy.starHistorySnapshotTag}
                      peakTag={copy.starHistoryBarPeakTag}
                    />
                  }
                />
                <Line
                  type="monotone"
                  dataKey={metric}
                  name={activeMetricLegend}
                  stroke={lineStroke}
                  strokeWidth={2.5}
                  connectNulls={false}
                  dot={(dotProps) => (
                    <SnapshotOnlyDot
                      key={dotProps.payload?.date ?? dotProps.index}
                      cx={dotProps.cx}
                      cy={dotProps.cy}
                      payload={dotProps.payload as StarHistory30dPoint | undefined}
                      stroke={lineStroke}
                      ringBg={dotStrokeBg}
                      peakStroke={peakDotStroke}
                    />
                  )}
                  activeDot={{ r: 5, fill: lineStroke, stroke: dotStrokeBg, strokeWidth: 1.5 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-2 flex flex-col gap-1.5 font-mono text-[11px] tabular-nums text-slate-500 sm:flex-row sm:items-center sm:justify-between dark:text-slate-400">
            <div className="flex w-full items-center justify-between sm:contents">
              <span className="sm:order-1">{series.windowStartDate}</span>
              <span className="sm:order-3">{series.windowEndDate}</span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 font-sans sm:order-2">
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={`inline-block h-2 w-2 rounded-full ${
                    metric === 'growth'
                      ? 'bg-blue-600 dark:bg-sky-400'
                      : metric === 'dailyDelta'
                        ? 'bg-emerald-600 dark:bg-emerald-400'
                        : 'bg-amber-600 dark:bg-amber-400'
                  }`}
                />
                <span>{activeMetricLegend}</span>
              </span>
              {series.peakGain && series.peakGain.delta > 0 && (
                <span className="inline-flex items-center gap-1 font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  <span
                    aria-hidden="true"
                    className="inline-block h-2 w-2 rounded-full bg-emerald-600 dark:bg-emerald-400"
                  />
                  <span className="font-sans text-slate-500 dark:text-slate-400">
                    {copy.starHistoryBarPeakTag}:
                  </span>
                  <span>
                    +{series.peakGain.delta.toLocaleString()} ({series.peakGain.shortDate})
                  </span>
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
