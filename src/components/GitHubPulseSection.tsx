import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { Activity, AlertCircle, ExternalLink, RefreshCw, TrendingDown, TrendingUp } from 'lucide-react';
import type {
  AppLanguage,
  CatalogProject,
  GitHubRecentActivityPayload,
  GitHubRepoMetadata,
  GitHubRepoPulsePayload,
} from '../types/vibeatlas';
import { UI_STRINGS } from '../data/i18n';
import { fetchGitHubRepoPulse, GitHubApiClientError } from '../lib/githubApiClient';
import {
  buildRepoPulseChartGeometry,
  computeRepoPulseSummary,
  type PulseActivityTier,
  type PulseTimeframe,
} from '../lib/repoPulse';
import { sanitizeExternalUrl } from '../lib/validation';

interface GitHubPulseSectionProps {
  project: CatalogProject;
  language: AppLanguage;
  repoMetadata?: GitHubRepoMetadata | null;
  recentActivity?: GitHubRecentActivityPayload | null;
  isLoadingMetadata?: boolean;
  refreshTrigger?: number;
  onRefresh?: () => void;
}

const TIER_TEXT_CLASSES: Record<PulseActivityTier, string> = {
  high: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300',
  steady: 'border-cyan-200 bg-cyan-50 text-cyan-700 dark:border-cyan-900/60 dark:bg-cyan-950/40 dark:text-cyan-300',
  low: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300',
  dormant: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  unavailable: 'border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400',
};

export function GitHubPulseSection({
  project,
  language,
  repoMetadata = null,
  recentActivity = null,
  isLoadingMetadata = false,
  refreshTrigger = 0,
  onRefresh,
}: GitHubPulseSectionProps) {
  const copy = UI_STRINGS[language].detail;
  const gradientId = `pulse-area-${useId().replace(/:/g, '')}`;

  const [timeframe, setTimeframe] = useState<PulseTimeframe>('30d');
  const [pulsePayload, setPulsePayload] = useState<GitHubRepoPulsePayload | null>(null);
  const [isLoadingPulse, setIsLoadingPulse] = useState<boolean>(false);
  const [pulseError, setPulseError] = useState<string | null>(null);
  const [isRateLimited, setIsRateLimited] = useState<boolean>(false);
  const [localRefreshTick, setLocalRefreshTick] = useState<number>(0);

  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );

  const xAxisRef = useRef<SVGGElement | null>(null);
  const yAxisRef = useRef<SVGGElement | null>(null);
  const prevTriggerRef = useRef<{ external: number; local: number }>({
    external: refreshTrigger,
    local: 0,
  });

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

  const loadPulse = useCallback(
    async (slug: string, forceRefresh: boolean, signal?: AbortSignal) => {
      setIsLoadingPulse(true);
      setPulseError(null);
      try {
        const result = await fetchGitHubRepoPulse(slug, { forceRefresh, signal });
        if (signal?.aborted) return;
        setPulsePayload(result);
        setIsRateLimited(Boolean(result.rateLimited));
      } catch (err) {
        if (signal?.aborted) return;
        if (err instanceof GitHubApiClientError && err.errorCode === 'RATE_LIMITED') {
          setIsRateLimited(true);
          setPulseError(null);
        } else {
          setPulseError(err instanceof Error ? err.message : copy.pulseErrorUnavailable);
        }
      } finally {
        if (!signal?.aborted) {
          setIsLoadingPulse(false);
        }
      }
    },
    [copy.pulseErrorUnavailable]
  );

  useEffect(() => {
    const slug = project.githubRepo?.trim();
    if (!slug) {
      setPulsePayload(null);
      setPulseError(null);
      setIsLoadingPulse(false);
      setIsRateLimited(false);
      return;
    }

    const force =
      refreshTrigger !== prevTriggerRef.current.external ||
      localRefreshTick !== prevTriggerRef.current.local;
    prevTriggerRef.current = { external: refreshTrigger, local: localRefreshTick };

    const controller = new AbortController();
    void loadPulse(slug, force, controller.signal);
    return () => controller.abort();
  }, [project.githubRepo, refreshTrigger, localRefreshTick, loadPulse]);

  useEffect(() => {
    setHoveredIdx(null);
    setSelectedIdx(null);
  }, [project.id, timeframe]);

  const handleRefreshClick = () => {
    setLocalRefreshTick((t) => t + 1);
    onRefresh?.();
  };

  const summary = useMemo(
    () =>
      computeRepoPulseSummary({
        project,
        repoMetadata,
        pulsePayload,
        recentActivity,
        timeframe,
      }),
    [project, repoMetadata, pulsePayload, recentActivity, timeframe]
  );

  const geometry = useMemo(
    () =>
      buildRepoPulseChartGeometry(summary, {
        width: 620,
        height: 212,
      }),
    [summary]
  );

  const activePointIndex = useMemo(() => {
    const len = geometry.plotPoints.length;
    if (len === 0) return -1;
    if (hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < len) return hoveredIdx;
    if (selectedIdx !== null && selectedIdx >= 0 && selectedIdx < len) return selectedIdx;
    return len - 1;
  }, [geometry.plotPoints.length, hoveredIdx, selectedIdx]);

  const activePoint =
    activePointIndex >= 0 ? (geometry.plotPoints[activePointIndex] ?? null) : null;

  useEffect(() => {
    if (!xAxisRef.current || !yAxisRef.current || geometry.plotPoints.length === 0) {
      return;
    }

    const xAxis = d3
      .axisBottom(geometry.xScale)
      .tickValues(geometry.xTickLabels)
      .tickSizeOuter(0);
    const xg = d3.select(xAxisRef.current);
    xg.call(xAxis);
    xg.select('.domain').attr('stroke', isDark ? '#334155' : '#cbd5e1');
    xg.selectAll('.tick line').attr('stroke', isDark ? '#334155' : '#cbd5e1');
    xg.selectAll('.tick text')
      .attr('fill', isDark ? '#94a3b8' : '#64748b')
      .style('font-family', 'var(--font-mono)')
      .style('font-size', '10.5px');

    const yAxis = d3
      .axisLeft(geometry.yScale)
      .tickValues(geometry.yTicks)
      .tickSizeOuter(0)
      .tickFormat((v) => `${Math.round(Number(v)).toLocaleString()}`);
    const yg = d3.select(yAxisRef.current);
    yg.call(yAxis);
    yg.select('.domain').attr('stroke', isDark ? '#334155' : '#cbd5e1');
    yg.selectAll('.tick line').attr('stroke', isDark ? '#334155' : '#e2e8f0');
    yg.selectAll('.tick text')
      .attr('fill', isDark ? '#94a3b8' : '#64748b')
      .style('font-family', 'var(--font-mono)')
      .style('font-size', '10.5px');
  }, [geometry, isDark]);

  const safeRepoUrl = sanitizeExternalUrl(
    project.githubUrl || (project.githubRepo ? `https://github.com/${project.githubRepo}` : '')
  );

  const tierLabelMap: Record<PulseActivityTier, string> = {
    high: copy.pulseTierHigh,
    steady: copy.pulseTierSteady,
    low: copy.pulseTierLow,
    dormant: copy.pulseTierDormant,
    unavailable: copy.pulseTierUnavailable,
  };

  const momentumText = useMemo(() => {
    if (summary.momentum === 'accelerating') {
      return summary.momentumPct !== null
        ? `${copy.pulseMomentumAccelerating} (+${summary.momentumPct}%)`
        : copy.pulseMomentumAccelerating;
    }
    if (summary.momentum === 'cooling') {
      return summary.momentumPct !== null
        ? `${copy.pulseMomentumCooling} (${summary.momentumPct}%)`
        : copy.pulseMomentumCooling;
    }
    if (summary.momentum === 'steady') {
      return copy.pulseMomentumSteady;
    }
    return copy.pulseMomentumFlat;
  }, [copy, summary.momentum, summary.momentumPct]);

  const lineHex = isDark ? '#22d3ee' : '#0891b2';
  const rollingHex = isDark ? '#818cf8' : '#6366f1';
  const gridHex = isDark ? '#1e293b' : '#f1f5f9';
  const peakRingHex = isDark ? '#fbbf24' : '#d97706';

  const isBusy = isLoadingPulse || (isLoadingMetadata && !pulsePayload);
  const showInitialSkeleton =
    Boolean(project.githubRepo) && isBusy && !pulsePayload && summary.points.length === 0;

  const avgUnitTemplate =
    timeframe === '12w' ? copy.pulseKpiAvgUnitWeek : copy.pulseKpiAvgUnitDay;
  const rollingLegendLabel =
    timeframe === '12w' ? copy.pulseLegendRolling4w : copy.pulseLegendRolling7d;

  const hitBandWidth =
    geometry.plotPoints.length > 1
      ? Math.max(12, geometry.innerWidth / geometry.plotPoints.length)
      : geometry.innerWidth;

  return (
    <section
      aria-labelledby="github-pulse-heading"
      data-testid="github-pulse-section"
      className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Activity
              className="h-4 w-4 shrink-0 text-cyan-600 dark:text-cyan-400"
              aria-hidden="true"
            />
            <h3
              id="github-pulse-heading"
              className="text-sm font-bold text-slate-900 dark:text-white"
            >
              {copy.pulseTitle}
            </h3>

            {project.githubRepo && (
              <span
                data-testid="pulse-activity-tier"
                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${TIER_TEXT_CLASSES[summary.activityTier]}`}
              >
                {tierLabelMap[summary.activityTier]}
              </span>
            )}
          </div>

          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {copy.pulseSubtitle}
          </p>

          {project.githubRepo && (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
              {safeRepoUrl && (
                <a
                  href={safeRepoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-mono font-medium text-slate-700 hover:text-cyan-700 dark:text-slate-300 dark:hover:text-cyan-300"
                >
                  <span className="max-w-[190px] truncate">{project.githubRepo}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                </a>
              )}
              {summary.contributorsCount !== null && (
                <span className="font-mono tabular-nums">
                  · {copy.pulseContributorsMeta.replace('{count}', summary.contributorsCount.toLocaleString())}
                </span>
              )}
              {summary.openIssues !== null && (
                <span className="font-mono tabular-nums">
                  · {copy.pulseOpenIssuesMeta.replace('{count}', summary.openIssues.toLocaleString())}
                </span>
              )}
              {summary.defaultBranch && (
                <span className="font-mono">
                  · {copy.pulseBranchMeta.replace('{branch}', summary.defaultBranch)}
                </span>
              )}
              {summary.archived && (
                <span className="font-semibold text-amber-700 dark:text-amber-400">
                  · {copy.pulseArchivedLabel}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Timeframe Switcher + Refresh */}
        {project.githubRepo && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label={copy.pulseTitle}
              className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-950"
            >
              {(
                [
                  { id: '14d', label: copy.pulseRange14d, testId: 'pulse-range-14d' },
                  { id: '30d', label: copy.pulseRange30d, testId: 'pulse-range-30d' },
                  { id: '12w', label: copy.pulseRange12w, testId: 'pulse-range-12w' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={timeframe === tab.id}
                  data-testid={tab.testId}
                  onClick={() => setTimeframe(tab.id)}
                  className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    timeframe === tab.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              data-testid="pulse-refresh-btn"
              disabled={isBusy}
              onClick={handleRefreshClick}
              aria-label={copy.pulseRefresh}
              title={copy.pulseRefresh}
              className="inline-flex h-[30px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">{copy.pulseRefresh}</span>
            </button>
          </div>
        )}
      </div>

      {/* Body States */}
      {!project.githubRepo ? (
        <div
          data-testid="pulse-no-repo"
          className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400"
        >
          {copy.pulseNoRepo}
        </div>
      ) : showInitialSkeleton ? (
        <div data-testid="pulse-loading" className="mt-4 space-y-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">{copy.pulseLoading}</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-14 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/70"
              />
            ))}
          </div>
          <div className="h-[200px] w-full animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/70" />
        </div>
      ) : summary.dataSource === 'unavailable' && pulseError ? (
        <div
          data-testid="pulse-error"
          className="mt-4 flex flex-col items-start justify-between gap-3 rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-950/40"
        >
          <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>{copy.pulseErrorUnavailable}</span>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={handleRefreshClick}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`} />
            <span>{copy.pulseRefresh}</span>
          </button>
        </div>
      ) : (
        <>
          {/* 4-Column Tabular KPI Strip */}
          <dl className="mt-4 grid grid-cols-2 gap-y-3 divide-slate-200 rounded-lg border border-slate-200 bg-slate-50/70 py-2.5 sm:grid-cols-4 sm:gap-y-0 sm:divide-x dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="px-3">
              <dt className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {copy.pulseKpiTotal}
              </dt>
              <dd
                data-testid="pulse-kpi-total"
                className="mt-0.5 font-mono text-sm font-bold tabular-nums text-cyan-700 dark:text-cyan-300"
              >
                {summary.totalUpdates.toLocaleString()}
                <span className="mt-0.5 block font-sans text-[11px] font-normal text-slate-500 dark:text-slate-400">
                  {avgUnitTemplate.replace('{avg}', summary.avgPerPeriod.toFixed(1))}
                </span>
              </dd>
            </div>

            <div className="px-3">
              <dt className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {copy.pulseKpiCadence}
              </dt>
              <dd
                data-testid="pulse-kpi-cadence"
                className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white"
              >
                {summary.activeCadencePct}%
                <span className="mt-0.5 block font-sans text-[11px] font-normal text-slate-500 dark:text-slate-400">
                  {copy.pulseKpiActiveFraction
                    .replace('{active}', String(summary.activePeriods))
                    .replace('{total}', String(summary.totalPeriods))}
                </span>
              </dd>
            </div>

            <div className="border-t border-slate-200 px-3 pt-2.5 sm:border-t-0 sm:pt-0 dark:border-slate-800">
              <dt className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {timeframe === '12w' ? copy.pulseKpiPeakWeek : copy.pulseKpiPeak}
              </dt>
              <dd
                data-testid="pulse-kpi-peak"
                className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white"
              >
                {summary.peakPoint ? summary.peakPoint.updates.toLocaleString() : '0'}
                <span className="mt-0.5 block font-mono text-[11px] font-normal text-slate-500 dark:text-slate-400">
                  {summary.peakPoint ? summary.peakPoint.shortLabel : '—'}
                </span>
              </dd>
            </div>

            <div className="border-t border-slate-200 px-3 pt-2.5 sm:border-t-0 sm:pt-0 dark:border-slate-800">
              <dt className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {copy.pulseKpiLastPush}
              </dt>
              <dd
                data-testid="pulse-kpi-last-push"
                className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white"
              >
                {summary.daysSinceLastPush === null
                  ? '—'
                  : summary.daysSinceLastPush === 0
                    ? copy.pulseLastPushToday
                    : copy.pulseLastPushDaysAgo.replace(
                        '{days}',
                        String(summary.daysSinceLastPush)
                      )}
                <span className="mt-0.5 flex items-center gap-1 font-sans text-[11px] font-normal text-slate-500 dark:text-slate-400">
                  {summary.momentum === 'accelerating' && (
                    <TrendingUp className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  )}
                  {summary.momentum === 'cooling' && (
                    <TrendingDown className="h-3 w-3 shrink-0 text-amber-600 dark:text-amber-400" />
                  )}
                  <span className="truncate">{momentumText}</span>
                </span>
              </dd>
            </div>
          </dl>

          {/* Status / Fallback Notices */}
          {(summary.statsPending || isRateLimited || summary.dataSource === 'pushed_at_only') && (
            <p
              data-testid="pulse-status-notice"
              className="mt-2.5 text-[11px] leading-relaxed text-amber-700 dark:text-amber-300"
            >
              {isRateLimited
                ? copy.pulseRateLimitNotice
                : summary.dataSource === 'pushed_at_only'
                  ? copy.pulsePushedOnlyNotice
                  : copy.pulsePendingNotice}
            </p>
          )}

          {/* D3 Velocity Line Chart */}
          <div className="mt-3.5">
            <svg
              role="img"
              aria-label={`${copy.pulseTitle} (${timeframe})`}
              data-testid="d3-repo-pulse-chart"
              viewBox={`0 0 ${geometry.width} ${geometry.height}`}
              className="h-auto w-full overflow-visible select-none"
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={lineHex} stopOpacity={isDark ? 0.28 : 0.2} />
                  <stop offset="100%" stopColor={lineHex} stopOpacity={0} />
                </linearGradient>
              </defs>

              <g transform={`translate(${geometry.margin.left},${geometry.margin.top})`}>
                {/* Horizontal gridlines */}
                {geometry.yTicks.map((tickVal) => {
                  const yPos = geometry.yScale(tickVal);
                  return (
                    <line
                      key={tickVal}
                      x1={0}
                      x2={geometry.innerWidth}
                      y1={yPos}
                      y2={yPos}
                      stroke={gridHex}
                      strokeWidth={1}
                    />
                  );
                })}

                {/* Velocity Area + Rolling Avg Line + Primary Velocity Line */}
                {geometry.updatesAreaPath && (
                  <path
                    d={geometry.updatesAreaPath}
                    fill={`url(#${gradientId})`}
                    pointerEvents="none"
                  />
                )}
                {geometry.rollingLinePath && (
                  <path
                    d={geometry.rollingLinePath}
                    fill="none"
                    stroke={rollingHex}
                    strokeWidth={1.75}
                    strokeDasharray="4 4"
                    strokeLinecap="round"
                    pointerEvents="none"
                  />
                )}
                {geometry.updatesLinePath && (
                  <path
                    data-testid="pulse-velocity-line"
                    d={geometry.updatesLinePath}
                    fill="none"
                    stroke={lineHex}
                    strokeWidth={2.25}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    pointerEvents="none"
                  />
                )}

                {/* Vertical Scrub Crosshair */}
                {activePoint && (
                  <line
                    x1={activePoint.x}
                    x2={activePoint.x}
                    y1={0}
                    y2={geometry.innerHeight}
                    stroke={isDark ? '#475569' : '#cbd5e1'}
                    strokeWidth={1}
                    strokeDasharray="3 3"
                    pointerEvents="none"
                  />
                )}

                {/* Peak Point Highlight */}
                {geometry.plotPoints.map((pt) =>
                  pt.isPeak ? (
                    <circle
                      key={`peak-${pt.key}`}
                      cx={pt.x}
                      cy={pt.updatesY}
                      r={4.5}
                      fill="none"
                      stroke={peakRingHex}
                      strokeWidth={1.75}
                      pointerEvents="none"
                    />
                  ) : null
                )}

                {/* Active Point Markers */}
                {activePoint && (
                  <>
                    <circle
                      cx={activePoint.x}
                      cy={activePoint.rollingY}
                      r={3}
                      fill={rollingHex}
                      stroke={isDark ? '#0f172a' : '#ffffff'}
                      strokeWidth={1.5}
                      pointerEvents="none"
                    />
                    <circle
                      cx={activePoint.x}
                      cy={activePoint.updatesY}
                      r={4.5}
                      fill={lineHex}
                      stroke={isDark ? '#0f172a' : '#ffffff'}
                      strokeWidth={2}
                      pointerEvents="none"
                    />
                  </>
                )}

                {/* Accessible Interactive Scrub Columns */}
                {geometry.plotPoints.map((pt, idx) => (
                  <g
                    key={pt.key}
                    role="button"
                    tabIndex={0}
                    aria-label={`${pt.rangeLabel}: ${pt.updates}`}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    onFocus={() => setSelectedIdx(idx)}
                    onClick={() => setSelectedIdx(idx)}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowRight') {
                        e.preventDefault();
                        setSelectedIdx(Math.min(geometry.plotPoints.length - 1, idx + 1));
                      } else if (e.key === 'ArrowLeft') {
                        e.preventDefault();
                        setSelectedIdx(Math.max(0, idx - 1));
                      } else if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedIdx(idx);
                      }
                    }}
                    className="cursor-pointer outline-none"
                  >
                    <rect
                      x={pt.x - hitBandWidth / 2}
                      y={0}
                      width={hitBandWidth}
                      height={geometry.innerHeight}
                      fill="transparent"
                    />
                  </g>
                ))}

                {/* D3 Axes */}
                <g
                  ref={xAxisRef}
                  transform={`translate(0,${geometry.innerHeight})`}
                />
                <g ref={yAxisRef} />
              </g>
            </svg>
          </div>

          {/* Legend & Scrub Inspector Bar */}
          <div
            data-testid="pulse-inspector-bar"
            className="mt-2.5 flex flex-col gap-2 border-t border-slate-100 pt-2.5 text-xs sm:flex-row sm:items-center sm:justify-between dark:border-slate-800/80"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 dark:text-slate-300">
              {activePoint ? (
                <>
                  <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                    {activePoint.rangeLabel}
                  </span>
                  <span className="font-mono tabular-nums text-cyan-700 dark:text-cyan-300">
                    {copy.pulseInspectorUpdates.replace('{count}', activePoint.updates.toLocaleString())}
                  </span>
                  <span className="font-mono tabular-nums text-indigo-700 dark:text-indigo-300">
                    {copy.pulseInspectorRolling.replace('{avg}', activePoint.rollingAvg.toFixed(1))}
                  </span>
                  {activePoint.prUpdates > 0 && (
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      · {copy.pulseInspectorPrUpdates.replace('{count}', String(activePoint.prUpdates))}
                    </span>
                  )}
                  {activePoint.isPeak && (
                    <span className="font-semibold text-amber-700 dark:text-amber-300">
                      · {copy.pulseInspectorPeakTag}
                    </span>
                  )}
                  {activePoint.isPushMetadataDay && !activePoint.isPeak && (
                    <span className="font-medium text-emerald-700 dark:text-emerald-400">
                      · {copy.pulseInspectorPushTag}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-slate-500 dark:text-slate-400">{copy.pulseScrubHint}</span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block h-0.5 w-3.5 rounded-full"
                  style={{ backgroundColor: lineHex }}
                  aria-hidden="true"
                />
                <span>{copy.pulseLegendVelocity}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block w-3.5 border-t-2 border-dashed"
                  style={{ borderColor: rollingHex }}
                  aria-hidden="true"
                />
                <span>{rollingLegendLabel}</span>
              </span>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
