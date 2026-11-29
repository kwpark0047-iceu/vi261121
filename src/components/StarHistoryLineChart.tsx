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
} from '../lib/starHistoryChart';

interface StarHistoryLineChartProps {
  project: CatalogProject;
  language: AppLanguage;
  isSyncing: boolean;
  snapshotRevision?: number;
  onSyncSingleGithub: (project: CatalogProject) => void;
}

type HistoryMetricMode = 'growth' | 'stars';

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
}

function StarHistoryTooltip({
  active,
  payload,
  growthLabel,
  starsLabel,
  deltaLabel,
  snapshotTag,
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
        {point.isSnapshot && (
          <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-950/70 dark:text-blue-300">
            {snapshotTag}
          </span>
        )}
      </div>
      <div className="mt-1 space-y-0.5 font-mono tabular-nums">
        <p className="text-blue-700 dark:text-sky-400">
          {growthLabel}: {growthPrefix}
          {point.growth.toLocaleString()}
        </p>
        <p className="text-amber-700 dark:text-amber-400">
          {starsLabel}: ★ {point.stars.toLocaleString()}
        </p>
        {point.isSnapshot && point.dailyDelta !== 0 && (
          <p
            className={
              point.dailyDelta > 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-rose-700 dark:text-rose-400'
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
}

function SnapshotOnlyDot({ cx, cy, payload, stroke }: SnapshotDotProps) {
  if (
    typeof cx !== 'number' ||
    typeof cy !== 'number' ||
    !payload?.isSnapshot ||
    payload.stars === null
  ) {
    return null;
  }
  return (
    <circle
      cx={cx}
      cy={cy}
      r={3.75}
      fill={stroke}
      stroke="#ffffff"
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
    if (project.githubRepo && project.lastSyncedAt && project.githubStars > 0) {
      recordStarSnapshot(project.githubRepo, project.lastSyncedAt, project.githubStars);
      setLocalBump((v) => v + 1);
    }
  }, [project.githubRepo, project.lastSyncedAt, project.githubStars]);

  const series = useMemo(() => {
    void snapshotRevision;
    void localBump;
    return buildLast30DaysStarHistory(project);
  }, [project, snapshotRevision, localBump]);

  const [metric, setMetric] = useState<HistoryMetricMode>(() =>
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
      : isDark
        ? '#fbbf24'
        : '#d97706';
  const axisTickColor = isDark ? '#94a3b8' : '#64748b';
  const gridStrokeColor = isDark ? 'rgba(51, 65, 85, 0.5)' : 'rgba(148, 163, 184, 0.25)';

  const growthPrefix = series.netGrowth30d > 0 ? '+' : '';
  const pacePrefix = series.avgDailyGrowth > 0 ? '+' : '';

  return (
    <section
      aria-labelledby="detail-star-history-heading"
      data-testid="modal-star-history-section"
      className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-sky-400">
              <LineChartIcon className="h-4 w-4" aria-hidden="true" />
            </span>
            <h3
              id="detail-star-history-heading"
              className="text-sm font-bold text-slate-900 dark:text-white"
            >
              {copy.starHistoryTitle}
            </h3>
            {project.githubRepo && (
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                · {project.githubRepo}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {copy.starHistorySubtitle}
          </p>
        </div>

        {(series.status === 'trend' || series.status === 'single_snapshot') && (
          <div
            role="tablist"
            aria-label={copy.starHistoryTitle}
            className="inline-flex shrink-0 self-start rounded-lg border border-slate-200 bg-slate-100 p-0.5 sm:self-center dark:border-slate-800 dark:bg-slate-950"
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
              className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                metric === 'growth'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {copy.starHistoryModeGrowth}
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
              className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                metric === 'stars'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {copy.starHistoryModeTotal}
            </button>
          </div>
        )}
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

      {/* State: Unsynced / No snapshots in 30d window */}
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
                {copy.starHistoryKpiGrowth30d}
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
                {copy.starHistoryKpiSnapshots}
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
                  tickFormatter={(val: number) =>
                    metric === 'growth' && val > 0
                      ? `+${formatCompactCount(val)}`
                      : formatCompactCount(val)
                  }
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  tickLine={false}
                  axisLine={false}
                  allowDecimals={false}
                />
                {metric === 'growth' && (
                  <ReferenceLine
                    y={0}
                    stroke={isDark ? '#475569' : '#cbd5e1'}
                    strokeDasharray="3 3"
                  />
                )}
                <Tooltip
                  content={
                    <StarHistoryTooltip
                      growthLabel={copy.starHistoryTooltipGrowth}
                      starsLabel={copy.starHistoryTooltipStars}
                      deltaLabel={copy.starHistoryTooltipDelta}
                      snapshotTag={copy.starHistorySnapshotTag}
                    />
                  }
                />
                <Line
                  type="monotone"
                  dataKey={metric}
                  name={
                    metric === 'growth'
                      ? copy.starHistoryTooltipGrowth
                      : copy.starHistoryTooltipStars
                  }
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
                    />
                  )}
                  activeDot={{ r: 5, fill: lineStroke, stroke: '#ffffff', strokeWidth: 1.5 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            <span>{series.windowStartDate}</span>
            <span className="inline-flex items-center gap-1.5 font-sans">
              <span
                aria-hidden="true"
                className={`inline-block h-2 w-2 rounded-full ${
                  metric === 'growth'
                    ? 'bg-blue-600 dark:bg-sky-400'
                    : 'bg-amber-600 dark:bg-amber-400'
                }`}
              />
              <span>
                {metric === 'growth'
                  ? copy.starHistoryModeGrowth
                  : copy.starHistoryModeTotal}
              </span>
            </span>
            <span>{series.windowEndDate}</span>
          </div>
        </div>
      )}
    </section>
  );
}
