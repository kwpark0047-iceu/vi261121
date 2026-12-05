import { useEffect, useMemo, useState } from 'react';
import { BarChart3, RefreshCw, Star } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
  buildStarHistoryBarSeries,
  computeStarBarDomain,
  type StarHistoryBarMetric,
  type StarHistoryBarPoint,
  type StarHistoryBarRange,
} from '../lib/starHistoryBarChart';

interface StarHistoryBarChartProps {
  project: CatalogProject;
  language: AppLanguage;
  isSyncing: boolean;
  snapshotRevision?: number;
  onSyncSingleGithub: (project: CatalogProject) => void;
}

interface TooltipPayloadEntry {
  payload?: StarHistoryBarPoint;
}

interface StarBarTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<TooltipPayloadEntry>;
  starsLabel: string;
  gainLabel: string;
  cumulativeLabel: string;
  snapshotTag: string;
  peakTag: string;
}

function StarHistoryBarTooltip({
  active,
  payload,
  starsLabel,
  gainLabel,
  cumulativeLabel,
  snapshotTag,
  peakTag,
}: StarBarTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const gainPrefix = point.dailyGain > 0 ? '+' : '';
  const cumPrefix = point.cumulativeGrowth > 0 ? '+' : '';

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
        <p className="text-amber-700 dark:text-amber-400">
          {starsLabel}: ★ {point.stars.toLocaleString()}
        </p>
        <p
          className={
            point.dailyGain > 0
              ? 'text-emerald-700 dark:text-emerald-400'
              : point.dailyGain < 0
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-slate-600 dark:text-slate-300'
          }
        >
          {gainLabel}: {gainPrefix}
          {point.dailyGain.toLocaleString()}
        </p>
        <p className="text-blue-700 dark:text-sky-400">
          {cumulativeLabel}: {cumPrefix}
          {point.cumulativeGrowth.toLocaleString()}
        </p>
      </div>
    </div>
  );
}

export function StarHistoryBarChart({
  project,
  language,
  isSyncing,
  snapshotRevision = 0,
  onSyncSingleGithub,
}: StarHistoryBarChartProps) {
  const copy = UI_STRINGS[language].detail;
  const [range, setRange] = useState<StarHistoryBarRange>('30d');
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
    return buildStarHistoryBarSeries(project, { range });
  }, [project, range, snapshotRevision, localBump]);

  const [metric, setMetric] = useState<StarHistoryBarMetric>(() =>
    series.status === 'single_snapshot' || series.netGain === 0 ? 'stars' : 'dailyGain'
  );

  useEffect(() => {
    setMetric(
      series.status === 'single_snapshot' || (series.status === 'trend' && series.netGain === 0)
        ? 'stars'
        : 'dailyGain'
    );
  }, [project.id, series.status, series.netGain]);

  const yDomain = useMemo(
    () => computeStarBarDomain(series.points, metric),
    [series.points, metric]
  );

  const axisTickColor = isDark ? '#94a3b8' : '#64748b';
  const gridStrokeColor = isDark ? 'rgba(51, 65, 85, 0.5)' : 'rgba(148, 163, 184, 0.25)';
  const cursorFillColor = isDark ? 'rgba(30, 41, 59, 0.45)' : 'rgba(241, 245, 249, 0.75)';

  const getBarFill = (point: StarHistoryBarPoint): string => {
    if (metric === 'stars') {
      if (point.isSnapshot) {
        return isDark ? '#fbbf24' : '#d97706';
      }
      return isDark ? 'rgba(251, 191, 36, 0.45)' : '#fcd34d';
    }
    if (point.isPeak && point.dailyGain > 0) {
      return isDark ? '#34d399' : '#059669';
    }
    if (point.dailyGain < 0) {
      return isDark ? '#fb7185' : '#e11d48';
    }
    if (point.dailyGain > 0) {
      return isDark ? '#38bdf8' : '#2563eb';
    }
    return isDark ? '#334155' : '#cbd5e1';
  };

  const netPrefix = series.netGain > 0 ? '+' : '';
  const pacePrefix = series.avgDailyGain > 0 ? '+' : '';

  const rangeOptions: Array<{ id: StarHistoryBarRange; label: string }> = [
    { id: '14d', label: language === 'en' ? '14D' : language === 'ko' ? '14일' : language === 'zh' ? '14天' : '14日間' },
    { id: '30d', label: copy.starGrowthRange30d },
    { id: 'all', label: copy.starGrowthRangeAll },
  ];

  return (
    <section
      aria-labelledby="detail-star-history-bar-heading"
      data-testid="modal-star-history-bar-section"
      className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Header Row */}
      <div className="space-y-1.5">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
            </span>
            <h3
              id="detail-star-history-bar-heading"
              className="shrink-0 text-sm font-bold text-slate-900 dark:text-white"
            >
              {copy.starHistoryBarTitle}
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
                aria-label={copy.starHistoryBarTitle}
                className="inline-flex shrink-0 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-950"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={metric === 'dailyGain'}
                  data-testid="star-history-bar-mode-gain"
                  onClick={() => {
                    playUiSound('tap');
                    setMetric('dailyGain');
                  }}
                  className={`whitespace-nowrap shrink-0 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    metric === 'dailyGain'
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {copy.starHistoryBarModeGain}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={metric === 'stars'}
                  data-testid="star-history-bar-mode-stars"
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
                  {copy.starHistoryBarModeTotal}
                </button>
              </div>

              <div
                role="tablist"
                aria-label={`${copy.starHistoryBarTitle} range`}
                className="inline-flex shrink-0 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-950"
              >
                {rangeOptions.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={range === item.id}
                    data-testid={`star-history-bar-range-${item.id}`}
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
          {copy.starHistoryBarSubtitle}
        </p>
      </div>

      {/* State: No GitHub Repo */}
      {series.status === 'no_repo' && (
        <div
          data-testid="star-history-bar-no-repo"
          className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-400"
        >
          {copy.starHistoryNoRepo}
        </div>
      )}

      {/* State: Unsynced */}
      {series.status === 'unsynced' && (
        <div
          data-testid="star-history-bar-unsynced"
          className="mt-4 flex flex-col items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/80 px-4 py-5 text-center sm:flex-row sm:text-left dark:border-slate-700 dark:bg-slate-950/60"
        >
          <p className="text-xs text-slate-600 dark:text-slate-300">{copy.starHistoryUnsynced}</p>
          <button
            type="button"
            disabled={isSyncing}
            data-testid="star-history-bar-sync-btn"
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
                {copy.starGrowthKpiNet}
              </dt>
              <dd
                data-testid="star-history-bar-kpi-net"
                className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
                  series.netGain > 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : series.netGain < 0
                      ? 'text-rose-700 dark:text-rose-400'
                      : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                {netPrefix}
                {series.netGain.toLocaleString()}
              </dd>
            </div>

            <div className="px-3">
              <dt className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {copy.starHistoryKpiLatest}
              </dt>
              <dd
                data-testid="star-history-bar-kpi-latest"
                className="mt-0.5 inline-flex items-center gap-1 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white"
              >
                <Star className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                <span>{series.latestStars.toLocaleString()}</span>
              </dd>
            </div>

            <div className="border-t border-slate-200 px-3 pt-2 sm:border-t-0 sm:pt-0 dark:border-slate-800">
              <dt className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {copy.starHistoryBarKpiPeak}
              </dt>
              <dd
                data-testid="star-history-bar-kpi-peak"
                className="mt-0.5 font-mono text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400"
              >
                {series.peakGain ? (
                  <>
                    +{series.peakGain.delta.toLocaleString()}
                    <span className="ml-1 font-mono text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      ({series.peakGain.shortDate})
                    </span>
                  </>
                ) : (
                  <span className="text-slate-500 dark:text-slate-400">—</span>
                )}
              </dd>
            </div>

            <div className="border-t border-slate-200 px-3 pt-2 sm:border-t-0 sm:pt-0 dark:border-slate-800">
              <dt className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {copy.starHistoryKpiPace}
              </dt>
              <dd
                data-testid="star-history-bar-kpi-pace"
                className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white"
              >
                {pacePrefix}
                {series.avgDailyGain.toLocaleString()}
                <span className="ml-0.5 font-sans text-[11px] font-normal text-slate-500 dark:text-slate-400">
                  {copy.starGrowthPerDaySuffix}
                </span>
              </dd>
            </div>
          </dl>

          {series.status === 'single_snapshot' && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              <span>{copy.starHistoryBarSingleBaseline}</span>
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

          {/* Recharts BarChart Container */}
          <div
            data-testid="modal-star-history-bar-chart-container"
            className="mt-3 h-56 w-full min-w-0"
          >
            <ResponsiveContainer
              width="100%"
              height={224}
              initialDimension={{ width: 640, height: 224 }}
            >
              <BarChart
                data={series.points}
                margin={{ top: 12, right: 12, left: 0, bottom: 0 }}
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
                  minTickGap={18}
                />
                <YAxis
                  width={52}
                  domain={yDomain}
                  tickFormatter={(val: number) =>
                    metric === 'dailyGain' && val > 0
                      ? `+${formatCompactCount(val)}`
                      : formatCompactCount(val)
                  }
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  tickLine={false}
                  axisLine={false}
                  allowDecimals={false}
                />
                {metric === 'dailyGain' && (
                  <ReferenceLine
                    y={0}
                    stroke={isDark ? '#475569' : '#cbd5e1'}
                    strokeDasharray="3 3"
                  />
                )}
                <Tooltip
                  cursor={{ fill: cursorFillColor }}
                  content={
                    <StarHistoryBarTooltip
                      starsLabel={copy.starHistoryTooltipStars}
                      gainLabel={copy.starHistoryBarModeGain}
                      cumulativeLabel={copy.starGrowthTooltipCumulative}
                      snapshotTag={copy.starHistorySnapshotTag}
                      peakTag={copy.starHistoryBarPeakTag}
                    />
                  }
                />
                <Bar
                  dataKey={metric}
                  name={
                    metric === 'dailyGain'
                      ? copy.starHistoryBarModeGain
                      : copy.starHistoryBarModeTotal
                  }
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                  isAnimationActive={false}
                >
                  {series.points.map((pt) => (
                    <Cell key={pt.date} fill={getBarFill(pt)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-2 flex flex-col gap-1.5 font-mono text-[11px] tabular-nums text-slate-500 sm:flex-row sm:items-center sm:justify-between dark:text-slate-400">
            <div className="flex w-full items-center justify-between sm:contents">
              <span className="sm:order-1">{series.windowStartDate}</span>
              <span className="sm:order-3">{series.windowEndDate}</span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 font-sans sm:order-2">
              {metric === 'dailyGain' ? (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="inline-block h-2 w-2 rounded-xs bg-blue-600 dark:bg-sky-400"
                    />
                    <span>{copy.starHistoryBarModeGain}</span>
                  </span>
                  {series.peakGain && (
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="inline-block h-2 w-2 rounded-xs bg-emerald-600 dark:bg-emerald-400"
                      />
                      <span>{copy.starHistoryBarPeakTag}</span>
                    </span>
                  )}
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="inline-block h-2 w-2 rounded-xs bg-amber-600 dark:bg-amber-400"
                    />
                    <span>{copy.starHistoryBarLegendSteady}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="inline-block h-2 w-2 rounded-xs bg-amber-300 dark:bg-amber-400/45"
                    />
                    <span>{copy.starHistoryBarLegendFilled}</span>
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
