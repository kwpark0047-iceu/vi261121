import { useEffect, useMemo, useState } from 'react';
import { Code2, ExternalLink, RefreshCw } from 'lucide-react';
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
import type { AppLanguage, CatalogProject, GitHubRepoMetadata } from '../types/vibeatlas';
import { UI_STRINGS } from '../data/i18n';
import {
  buildLanguageDistribution,
  getLanguageColor,
  type LanguageShareItem,
} from '../lib/languageDistribution';
import { sanitizeExternalUrl } from '../lib/validation';

interface RepositoryLanguageChartProps {
  project: CatalogProject;
  language: AppLanguage;
  repoMetadata?: GitHubRepoMetadata | null;
  isLoadingMetadata?: boolean;
  onRefresh?: () => void;
}

interface TooltipPayloadEntry {
  payload?: LanguageShareItem;
}

interface LanguageTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<TooltipPayloadEntry>;
  shareLabel: string;
  bytesLabel: string;
}

function LanguageDistributionTooltip({
  active,
  payload,
  shareLabel,
  bytesLabel,
}: LanguageTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white/95 px-3 py-2 text-xs shadow-sm backdrop-blur-xs dark:border-slate-700 dark:bg-slate-900/95">
      <div className="flex items-center gap-2">
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-xs"
          style={{ backgroundColor: item.color }}
          aria-hidden="true"
        />
        <p className="font-semibold text-slate-900 dark:text-white">{item.name}</p>
      </div>
      <div className="mt-1 space-y-0.5 font-mono tabular-nums text-slate-600 dark:text-slate-300">
        <p>
          {shareLabel}: <span className="font-semibold text-slate-900 dark:text-white">{item.percentage.toFixed(1)}%</span>
        </p>
        <p>
          {bytesLabel}: <span className="font-semibold text-slate-900 dark:text-white">{item.formattedBytes}</span>
        </p>
      </div>
    </div>
  );
}

export function RepositoryLanguageChart({
  project,
  language,
  repoMetadata = null,
  isLoadingMetadata = false,
  onRefresh,
}: RepositoryLanguageChartProps) {
  const copy = UI_STRINGS[language].detail;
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

  const distribution = useMemo(
    () =>
      buildLanguageDistribution({
        githubRepo: project.githubRepo,
        repoMetadata,
        maxItems: 7,
        otherLabel: copy.languageChartOther,
      }),
    [project.githubRepo, repoMetadata, copy.languageChartOther]
  );

  const safeRepoUrl = sanitizeExternalUrl(
    project.githubUrl || (project.githubRepo ? `https://github.com/${project.githubRepo}` : '')
  );

  const isLoadingLanguages =
    Boolean(project.githubRepo) &&
    isLoadingMetadata &&
    (repoMetadata === null || repoMetadata.languages === undefined);

  const axisTickColor = isDark ? '#94a3b8' : '#64748b';
  const yAxisTickColor = isDark ? '#e2e8f0' : '#0f172a';
  const gridStrokeColor = isDark ? 'rgba(51, 65, 85, 0.5)' : 'rgba(148, 163, 184, 0.25)';
  const cursorFillColor = isDark ? 'rgba(30, 41, 59, 0.55)' : 'rgba(241, 245, 249, 0.8)';

  const chartHeight = Math.max(168, distribution.items.length * 36 + 26);

  return (
    <section
      aria-labelledby="language-distribution-heading"
      data-testid="language-distribution-section"
      className="rounded-xl border border-slate-200 p-4 sm:p-5 dark:border-slate-800"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3
              id="language-distribution-heading"
              className="inline-flex items-start gap-2 text-sm font-bold leading-snug text-slate-900 dark:text-white"
            >
              <Code2
                className="mt-0.5 h-4 w-4 shrink-0 text-blue-700 dark:text-blue-400"
                aria-hidden="true"
              />
              <span>{copy.languageChartTitle}</span>
            </h3>

            {distribution.status === 'ready' && (
              <span
                data-testid="language-distribution-count"
                className="font-mono text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400"
              >
                ·{' '}
                {language === 'en'
                  ? `${distribution.languageCount} ${copy.languageChartLanguagesUnit}`
                  : `${distribution.languageCount}${copy.languageChartLanguagesUnit}`}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {copy.languageChartSubtitle}
          </p>
        </div>

        {project.githubRepo && (
          <div className="flex shrink-0 items-center gap-2">
            {safeRepoUrl && (
              <a
                href={safeRepoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] font-medium text-slate-700 hover:bg-slate-100 sm:inline-flex dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <span className="max-w-[170px] truncate">{project.githubRepo}</span>
                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
              </a>
            )}
            {onRefresh && (
              <button
                type="button"
                data-testid="language-distribution-refresh-btn"
                disabled={isLoadingMetadata}
                onClick={onRefresh}
                aria-label={copy.languageChartRefresh}
                title={copy.languageChartRefresh}
                className="inline-flex h-[30px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isLoadingMetadata ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{copy.languageChartRefresh}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {distribution.status === 'no_repo' ? (
        <div
          data-testid="language-distribution-no-repo"
          className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400"
        >
          {copy.languageChartNoRepo}
        </div>
      ) : isLoadingLanguages ? (
        <div data-testid="language-distribution-loading" className="mt-4 space-y-2.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {copy.languageChartLoading}
          </p>
          <div className="space-y-2 rounded-lg border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50">
            <div className="h-4 w-3/4 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-4 w-1/2 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-4 w-1/3 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
          </div>
        </div>
      ) : distribution.status === 'empty' ? (
        <div
          data-testid="language-distribution-empty"
          className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400"
        >
          {copy.languageChartEmpty}
        </div>
      ) : distribution.status === 'unavailable' ? (
        <div
          data-testid="language-distribution-unavailable"
          className="mt-4 flex flex-col items-start justify-between gap-3 rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900/40"
        >
          <div className="space-y-1">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {copy.languageChartUnavailable}
            </p>
            {distribution.primaryLanguage && (
              <p className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <span>{copy.languageChartPrimaryLabel}:</span>
                <span
                  className="h-2 w-2 rounded-xs"
                  style={{ backgroundColor: getLanguageColor(distribution.primaryLanguage) }}
                  aria-hidden="true"
                />
                <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                  {distribution.primaryLanguage}
                </span>
              </p>
            )}
          </div>
          {onRefresh && (
            <button
              type="button"
              disabled={isLoadingMetadata}
              onClick={onRefresh}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoadingMetadata ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{copy.languageChartRefresh}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {/* Summary readout bar */}
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200/80 bg-slate-200/80 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-800">
            <div className="col-span-2 bg-slate-50 px-3 py-2.5 sm:col-span-1 dark:bg-slate-900/90">
              <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {copy.languageChartPrimaryLabel}
              </dt>
              <dd
                data-testid="language-distribution-primary"
                className="mt-0.5 flex items-center gap-1.5 truncate text-xs font-bold text-slate-900 sm:text-sm dark:text-white"
              >
                {distribution.primaryLanguage && (
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-xs"
                    style={{ backgroundColor: getLanguageColor(distribution.primaryLanguage) }}
                    aria-hidden="true"
                  />
                )}
                <span className="truncate">{distribution.primaryLanguage || '—'}</span>
              </dd>
            </div>
            <div className="bg-slate-50 px-3 py-2.5 dark:bg-slate-900/90">
              <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {copy.languageChartShareLabel}
              </dt>
              <dd className="mt-0.5 font-mono text-xs font-bold tabular-nums text-slate-900 sm:text-sm dark:text-white">
                {distribution.items[0] ? `${distribution.items[0].percentage.toFixed(1)}%` : '—'}
              </dd>
            </div>
            <div className="bg-slate-50 px-3 py-2.5 dark:bg-slate-900/90">
              <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {copy.languageChartTotalCodeLabel}
              </dt>
              <dd className="mt-0.5 font-mono text-xs font-bold tabular-nums text-slate-900 sm:text-sm dark:text-white">
                {distribution.formattedTotalBytes}
              </dd>
            </div>
          </dl>

          {/* Recharts BarChart */}
          <div
            data-testid="language-distribution-chart-container"
            className="w-full rounded-lg border border-slate-200/80 bg-slate-50/40 px-2 py-3 sm:px-3 dark:border-slate-800 dark:bg-slate-950/40"
            style={{ height: `${chartHeight}px` }}
          >
            <ResponsiveContainer width="100%" height="100%" minWidth={200}>
              <BarChart
                data={distribution.items}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 4, bottom: 2 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  horizontal={false}
                  stroke={gridStrokeColor}
                />
                <XAxis
                  type="number"
                  domain={[0, 100]}
                  ticks={[0, 25, 50, 75, 100]}
                  tickFormatter={(value: number) => `${value}%`}
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  tickLine={false}
                  axisLine={{ stroke: gridStrokeColor }}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={108}
                  tick={{ fontSize: 12, fill: yAxisTickColor, fontWeight: 500 }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  cursor={{ fill: cursorFillColor }}
                  content={
                    <LanguageDistributionTooltip
                      shareLabel={copy.languageChartShareLabel}
                      bytesLabel={copy.languageChartBytesLabel}
                    />
                  }
                />
                <Bar
                  dataKey="percentage"
                  barSize={18}
                  radius={[0, 5, 5, 0]}
                  isAnimationActive={false}
                >
                  {distribution.items.map((item) => (
                    <Cell key={item.name} fill={item.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Exact Share Breakdown Table/List */}
          <ul
            data-testid="language-distribution-legend"
            className="grid grid-cols-1 gap-x-6 gap-y-1.5 border-t border-slate-100 pt-2.5 text-xs sm:grid-cols-2 dark:border-slate-800"
          >
            {distribution.items.map((item) => (
              <li
                key={item.name}
                className="flex items-center justify-between gap-3 py-0.5"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-xs"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                    {item.name}
                  </span>
                </span>
                <span className="shrink-0 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {item.formattedBytes}{' '}
                  <span className="font-semibold text-slate-900 dark:text-white">
                    ({item.percentage.toFixed(1)}%)
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
