import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AppLanguage,
  ProjectRoadmapMilestone,
  RoadmapMilestonePriority,
} from '../types/vibeatlas';
import { UI_STRINGS } from '../data/i18n';
import {
  buildRoadmapPriorityDistribution,
  type RoadmapPriorityDistributionItem,
} from '../lib/projectRoadmap';

interface RoadmapPriorityChartProps {
  milestones: ReadonlyArray<ProjectRoadmapMilestone>;
  language: AppLanguage;
  priorityLabelMap: Record<RoadmapMilestonePriority, string>;
}

interface PriorityChartDatum extends RoadmapPriorityDistributionItem {
  label: string;
}

interface TooltipPayloadEntry {
  payload?: PriorityChartDatum;
}

function PriorityDistributionTooltip({
  active,
  payload,
  countTemplate,
}: {
  active?: boolean;
  payload?: ReadonlyArray<TooltipPayloadEntry>;
  countTemplate: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white/95 px-2.5 py-2 text-xs shadow-sm backdrop-blur-xs dark:border-slate-700 dark:bg-slate-900/95">
      <div className="flex items-center gap-2">
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-xs"
          style={{ backgroundColor: item.color }}
          aria-hidden="true"
        />
        <span className="font-semibold text-slate-900 dark:text-white">
          {item.label}
        </span>
      </div>
      <div className="mt-1 flex items-center gap-2 font-mono tabular-nums text-slate-600 dark:text-slate-300">
        <span className="font-semibold text-slate-900 dark:text-white">
          {countTemplate.replace('{count}', String(item.count))}
        </span>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
          ·
        </span>
        <span>{item.percent}%</span>
      </div>
    </div>
  );
}

export function RoadmapPriorityChart({
  milestones,
  language,
  priorityLabelMap,
}: RoadmapPriorityChartProps) {
  const copy = UI_STRINGS[language].detail;
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined'
      ? document.documentElement.classList.contains('dark')
      : false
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

  const chartData: PriorityChartDatum[] = useMemo(
    () =>
      buildRoadmapPriorityDistribution(milestones).map((entry) => ({
        ...entry,
        label: priorityLabelMap[entry.priority],
      })),
    [milestones, priorityLabelMap]
  );

  if (milestones.length === 0) {
    return null;
  }

  const gridStrokeColor = isDark ? '#1e293b' : '#e2e8f0';
  const mutedTickColor = isDark ? '#94a3b8' : '#64748b';
  const axisTextColor = isDark ? '#e2e8f0' : '#0f172a';
  const cursorFillColor = isDark
    ? 'rgba(148, 163, 184, 0.12)'
    : 'rgba(15, 23, 42, 0.05)';

  const countsSummaryAttr = chartData
    .map((item) => `${item.priority}:${item.count}`)
    .join(',');

  return (
    <div
      role="region"
      aria-label={copy.roadmapStatsPriorityChartAria}
      data-testid="roadmap-priority-chart"
      data-priority-counts={countsSummaryAttr}
      className="border-t border-slate-200/80 px-3.5 py-3 sm:col-span-3 dark:border-slate-800"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          {copy.roadmapStatsPriorityChartTitle}
        </span>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
          {chartData.map((item, idx) => (
            <span
              key={item.priority}
              data-testid={`roadmap-priority-chart-stat-${item.priority}`}
              className="inline-flex items-center gap-1.5"
            >
              {idx > 0 && (
                <span
                  aria-hidden="true"
                  className="mr-1 text-slate-300 dark:text-slate-700"
                >
                  ·
                </span>
              )}
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-xs"
                style={{ backgroundColor: item.color }}
              />
              <span>{item.label}</span>
              <span className="font-bold text-slate-900 dark:text-white">
                {item.count}
              </span>
            </span>
          ))}
        </div>
      </div>

      <div
        data-testid="roadmap-priority-chart-canvas"
        className="mt-2 h-[126px] w-full min-w-0"
      >
        <ResponsiveContainer width="100%" height="100%" minWidth={180}>
          <BarChart
            data={chartData}
            margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke={gridStrokeColor}
            />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: axisTextColor, fontWeight: 500 }}
              tickLine={false}
              axisLine={{ stroke: gridStrokeColor }}
            />
            <YAxis
              allowDecimals={false}
              domain={[0, (dataMax: number) => Math.max(1, dataMax)]}
              width={40}
              tick={{ fontSize: 11, fill: mutedTickColor }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              cursor={{ fill: cursorFillColor }}
              content={
                <PriorityDistributionTooltip
                  countTemplate={copy.roadmapStatsPriorityChartCountUnit}
                />
              }
            />
            <Bar
              dataKey="count"
              barSize={36}
              radius={[4, 4, 0, 0]}
              isAnimationActive={false}
            >
              {chartData.map((item) => (
                <Cell key={item.priority} fill={item.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
