import { useEffect, useId, useMemo, useState } from 'react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, YAxis } from 'recharts';
import type { AppLanguage, CatalogProject } from '../types/vibeatlas';
import { UI_STRINGS } from '../data/i18n';
import { formatCompactCount } from '../lib/catalogEngine';
import { loadStarSnapshots, recordStarSnapshot } from '../lib/starHistory';
import {
  buildThirtyDayStarSparkline,
  computeSparklineYDomain,
  formatStarGrowthPct,
  type SevenDaySparklinePoint,
} from '../lib/starSparkline';

interface DetailStarSparkline30dProps {
  project: CatalogProject;
  language: AppLanguage;
  snapshotRevision?: number;
  className?: string;
}

interface SparklineTooltipItem {
  payload?: SevenDaySparklinePoint;
}

interface SparklineTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<SparklineTooltipItem>;
}

function DetailSparklineTooltip({ active, payload }: SparklineTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1 text-[11px] shadow-md backdrop-blur-xs dark:border-slate-700 dark:bg-slate-900/95">
      <div className="flex items-center gap-2 whitespace-nowrap font-mono tabular-nums">
        <span className="text-slate-500 dark:text-slate-400">{pt.shortDate}</span>
        <span className="font-semibold text-amber-700 dark:text-amber-400">
          ★ {pt.stars.toLocaleString()}
        </span>
        {pt.delta !== 0 && (
          <span
            className={
              pt.delta > 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-rose-700 dark:text-rose-400'
            }
          >
            ({pt.delta > 0 ? `+${pt.delta.toLocaleString()}` : pt.delta.toLocaleString()})
          </span>
        )}
      </div>
    </div>
  );
}

export function DetailStarSparkline30d({
  project,
  language,
  snapshotRevision = 0,
  className = '',
}: DetailStarSparkline30dProps) {
  const copy = UI_STRINGS[language].detail;
  const rawId = useId();
  const gradientId = `detail-star-sparkline-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [localBump, setLocalBump] = useState(0);

  useEffect(() => {
    if (project.githubRepo && project.lastSyncedAt && project.githubStars > 0) {
      recordStarSnapshot(project.githubRepo, project.lastSyncedAt, project.githubStars);
      setLocalBump((prev) => prev + 1);
    }
  }, [project.githubRepo, project.lastSyncedAt, project.githubStars]);

  const sparkline = useMemo(() => {
    void snapshotRevision;
    void localBump;
    if (!project.githubRepo) {
      return buildThirtyDayStarSparkline(project, {});
    }
    const snapshots = loadStarSnapshots(project.githubRepo);
    return buildThirtyDayStarSparkline(project, snapshots);
  }, [project, snapshotRevision, localBump]);

  const yDomain = useMemo(() => computeSparklineYDomain(sparkline.points), [sparkline.points]);

  if (!project.githubRepo) {
    return null;
  }

  const isTrend = sparkline.status === 'trend';
  const isBaseline = sparkline.status === 'baseline';
  const hasChart = (isTrend || isBaseline) && sparkline.points.length > 0;
  const growthPctText = formatStarGrowthPct(sparkline.growthPct30d);

  const summaryText = isTrend
    ? sparkline.netDelta30d > 0
      ? `+${formatCompactCount(sparkline.netDelta30d)}`
      : sparkline.netDelta30d < 0
        ? `-${formatCompactCount(Math.abs(sparkline.netDelta30d))}`
        : '0'
    : isBaseline
      ? copy.starSparklineBaseline
      : copy.starSparklineNoSnapshots;

  const strokeColor = isTrend
    ? sparkline.netDelta30d < 0
      ? '#e11d48'
      : '#d97706'
    : '#94a3b8';

  const growthPctToneClass =
    isTrend && sparkline.growthPct30d !== null && sparkline.growthPct30d > 0
      ? 'text-emerald-700 dark:text-emerald-400'
      : isTrend && sparkline.growthPct30d !== null && sparkline.growthPct30d < 0
        ? 'text-rose-700 dark:text-rose-400'
        : 'text-slate-600 dark:text-slate-300';

  const accessibleSummary = growthPctText
    ? `${copy.starSparkline30d}: ${summaryText} (${copy.starSparklineGrowthPctLabel} ${growthPctText})`
    : `${copy.starSparkline30d}: ${summaryText}`;

  return (
    <div
      data-testid="detail-star-sparkline-30d"
      data-sparkline-status={sparkline.status}
      data-sparkline-points={sparkline.points.length}
      data-growth-pct-30d={sparkline.growthPct30d ?? ''}
      aria-label={accessibleSummary}
      className={`mt-2.5 border-t border-slate-200/80 pt-2 dark:border-slate-800 ${className}`}
    >
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="truncate font-medium text-slate-500 dark:text-slate-400">
          {copy.starSparkline30d}
        </span>
        <span
          data-testid="detail-star-sparkline-delta"
          className={`shrink-0 whitespace-nowrap tabular-nums ${
            isTrend && sparkline.netDelta30d > 0
              ? 'font-mono font-semibold text-emerald-700 dark:text-emerald-400'
              : isTrend && sparkline.netDelta30d < 0
                ? 'font-mono font-semibold text-rose-700 dark:text-rose-400'
                : isTrend
                  ? 'font-mono text-slate-500 dark:text-slate-400'
                  : 'text-slate-400 dark:text-slate-500'
          }`}
        >
          {summaryText}
        </span>
      </div>

      {hasChart && (
        <div className="mt-1.5 flex items-center gap-2.5">
          <div
            data-testid="detail-star-sparkline-chart"
            className="h-8 min-w-0 flex-1"
          >
            <ResponsiveContainer
              width="100%"
              height={32}
              initialDimension={{ width: 120, height: 32 }}
            >
              <AreaChart data={sparkline.points} margin={{ top: 3, right: 3, bottom: 3, left: 3 }}>
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="5%"
                      stopColor={strokeColor}
                      stopOpacity={isTrend ? 0.24 : 0.08}
                    />
                    <stop offset="95%" stopColor={strokeColor} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <YAxis hide domain={yDomain} />
                <Tooltip
                  wrapperStyle={{ zIndex: 40, pointerEvents: 'none' }}
                  content={<DetailSparklineTooltip />}
                  cursor={{ stroke: 'rgba(148, 163, 184, 0.35)', strokeWidth: 1 }}
                />
                <Area
                  type="monotone"
                  dataKey="stars"
                  stroke={strokeColor}
                  strokeWidth={isTrend ? 2 : 1.5}
                  strokeDasharray={isBaseline ? '4 3' : undefined}
                  fill={`url(#${gradientId})`}
                  dot={false}
                  activeDot={{ r: 3, fill: strokeColor, strokeWidth: 0 }}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {growthPctText && (
            <div
              data-testid="detail-star-sparkline-growth-pct"
              className="shrink-0 text-right leading-tight"
            >
              <p className={`font-mono text-xs font-bold tabular-nums ${growthPctToneClass}`}>
                {growthPctText}
              </p>
              <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                {copy.starSparklineGrowthPctLabel}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
