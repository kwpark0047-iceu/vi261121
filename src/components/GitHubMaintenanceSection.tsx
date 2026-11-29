import { useMemo } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  CircleDot,
  Clock,
  ExternalLink,
  Eye,
  GitBranch,
  GitCommitHorizontal,
  HelpCircle,
  Minus,
  RefreshCw,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react';
import type {
  AppLanguage,
  CatalogProject,
  GitHubCommitEvent,
  GitHubRepoMetadata,
} from '../types/vibeatlas';
import { UI_STRINGS } from '../data/i18n';
import { formatCompactCount } from '../lib/catalogEngine';
import {
  buildMaintenanceSnapshot,
  computeStarGrowthTrend30d,
  computeStarVelocity30d,
  formatMaintenanceDateLabel,
  formatMaintenanceRelativeDays,
  formatStarVelocityRate,
  type MaintenanceStatus,
  type StarVelocityTier,
} from '../lib/githubMaintenance';
import { sanitizeExternalUrl } from '../lib/validation';

interface GitHubMaintenanceSectionProps {
  project: CatalogProject;
  language: AppLanguage;
  repoMetadata?: GitHubRepoMetadata | null;
  latestCommit?: GitHubCommitEvent | null;
  isLoadingMetadata?: boolean;
  isLoadingActivity?: boolean;
  snapshotRevision?: number;
  onRefresh?: () => void;
}

const STATUS_BADGE_CLASS: Record<MaintenanceStatus, string> = {
  active:
    'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-300',
  moderate:
    'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/80 dark:bg-sky-950/60 dark:text-sky-300',
  stale:
    'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-300',
  archived:
    'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/80 dark:bg-rose-950/60 dark:text-rose-300',
  unknown:
    'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

function renderStatusIcon(status: MaintenanceStatus) {
  switch (status) {
    case 'active':
      return <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'moderate':
      return <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'stale':
      return <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'archived':
      return <Archive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    default:
      return <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
}

export function GitHubMaintenanceSection({
  project,
  language,
  repoMetadata = null,
  latestCommit = null,
  isLoadingMetadata = false,
  isLoadingActivity = false,
  snapshotRevision = 0,
  onRefresh,
}: GitHubMaintenanceSectionProps) {
  const copy = UI_STRINGS[language].detail;

  const snapshot = buildMaintenanceSnapshot({
    repoMetadata,
    latestCommit,
  });

  const starTrend = useMemo(() => {
    void snapshotRevision;
    return computeStarGrowthTrend30d({
      project,
      repoMetadata,
    });
  }, [project, repoMetadata, snapshotRevision]);

  const starVelocity = useMemo(
    () =>
      computeStarVelocity30d({
        project,
        repoMetadata,
        trend: starTrend,
      }),
    [project, repoMetadata, starTrend]
  );

  const velocityTierLabelMap: Record<StarVelocityTier, string> = {
    surging: copy.maintenanceStarVelocityTierSurging,
    trending: copy.maintenanceStarVelocityTierTrending,
    growing: copy.maintenanceStarVelocityTierGrowing,
    flat: copy.maintenanceStarVelocityTierFlat,
    cooling: copy.maintenanceStarVelocityTierCooling,
    unavailable: '',
  };

  const statusLabelMap: Record<MaintenanceStatus, string> = {
    active: copy.maintenanceStatusActive,
    moderate: copy.maintenanceStatusModerate,
    stale: copy.maintenanceStatusStale,
    archived: copy.maintenanceStatusArchived,
    unknown: copy.maintenanceStatusUnknown,
  };

  const safeRepoUrl = sanitizeExternalUrl(
    project.githubUrl || (project.githubRepo ? `https://github.com/${project.githubRepo}` : '')
  );
  const safeIssuesUrl = sanitizeExternalUrl(
    project.githubRepo ? `https://github.com/${project.githubRepo}/issues` : ''
  );
  const safeContributorsUrl = sanitizeExternalUrl(
    project.githubRepo ? `https://github.com/${project.githubRepo}/graphs/contributors` : ''
  );
  const safeLatestCommitUrl = sanitizeExternalUrl(snapshot.latestCommitUrl || '');

  const isInitialLoading =
    Boolean(project.githubRepo) &&
    ((isLoadingMetadata &&
      (snapshot.openIssues === null || repoMetadata?.contributorsCount === undefined)) ||
      (isLoadingActivity && !snapshot.latestCommitDateYmd));

  const relativeDaysLabel = formatMaintenanceRelativeDays(
    snapshot.daysSinceLastCommit,
    language
  );
  const formattedCommitDate = formatMaintenanceDateLabel(
    snapshot.latestCommitAtIso,
    language
  );

  return (
    <section
      aria-labelledby="github-maintenance-heading"
      data-testid="github-maintenance-section"
      className="rounded-xl border border-slate-200 p-4 sm:p-5 dark:border-slate-800"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3
              id="github-maintenance-heading"
              className="inline-flex items-start gap-2 text-sm font-bold leading-snug text-slate-900 dark:text-white"
            >
              <Activity
                className="mt-0.5 h-4 w-4 shrink-0 text-blue-700 dark:text-blue-400"
                aria-hidden="true"
              />
              <span>{copy.maintenanceTitle}</span>
            </h3>

            {project.githubRepo && snapshot.status !== 'unknown' && (
              <span
                data-testid="maintenance-status-badge"
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-semibold ${STATUS_BADGE_CLASS[snapshot.status]}`}
              >
                {renderStatusIcon(snapshot.status)}
                <span>{statusLabelMap[snapshot.status]}</span>
              </span>
            )}
          </div>

          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {copy.maintenanceSubtitle}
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
                data-testid="maintenance-refresh-btn"
                disabled={isLoadingMetadata || isLoadingActivity}
                onClick={onRefresh}
                aria-label={copy.maintenanceRefresh}
                title={copy.maintenanceRefresh}
                className="inline-flex h-[30px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${
                    isLoadingMetadata || isLoadingActivity ? 'animate-spin' : ''
                  }`}
                  aria-hidden="true"
                />
                <span>{copy.maintenanceRefresh}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {!project.githubRepo ? (
        <div
          data-testid="maintenance-no-repo"
          className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400"
        >
          {copy.maintenanceNoRepo}
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {isInitialLoading && (
            <p
              data-testid="maintenance-loading"
              className="text-xs text-slate-500 dark:text-slate-400"
            >
              {copy.maintenanceLoading}
            </p>
          )}

          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200/80 bg-slate-200/80 sm:grid-cols-6 dark:border-slate-800 dark:bg-slate-800">
            {/* Open Issues */}
            <div className="col-span-1 bg-slate-50 p-3.5 sm:col-span-2 dark:bg-slate-900/90">
              <dt className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <CircleDot className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>{copy.maintenanceOpenIssuesLabel}</span>
              </dt>
              <dd className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                {isLoadingMetadata && snapshot.openIssues === null ? (
                  <span className="inline-block h-6 w-14 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                ) : (
                  <span
                    data-testid="maintenance-open-issues"
                    className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white"
                  >
                    {snapshot.openIssues !== null ? snapshot.openIssues.toLocaleString() : '—'}
                  </span>
                )}
                {safeIssuesUrl && (
                  <a
                    href={safeIssuesUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 whitespace-nowrap text-[11px] font-medium text-blue-700 hover:underline dark:text-blue-400"
                  >
                    <span>{copy.maintenanceOpenIssuesAction}</span>
                    <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                  </a>
                )}
              </dd>
            </div>

            {/* Total Contributors */}
            <div className="col-span-1 bg-slate-50 p-3.5 sm:col-span-2 dark:bg-slate-900/90">
              <dt className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <Users className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                <span>{copy.maintenanceContributorsLabel}</span>
              </dt>
              <dd className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                {isLoadingMetadata && repoMetadata?.contributorsCount === undefined ? (
                  <span className="inline-block h-6 w-14 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                ) : (
                  <span
                    data-testid="maintenance-contributors"
                    className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white"
                  >
                    {snapshot.contributorsCount !== null
                      ? snapshot.contributorsCount.toLocaleString()
                      : '—'}
                  </span>
                )}
                {safeContributorsUrl && (
                  <a
                    href={safeContributorsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="maintenance-contributors-link"
                    className="inline-flex items-center gap-0.5 whitespace-nowrap text-[11px] font-medium text-blue-700 hover:underline dark:text-blue-400"
                  >
                    <span>{copy.maintenanceContributorsAction}</span>
                    <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                  </a>
                )}
              </dd>
            </div>

            {/* Most Recent Commit Date */}
            <div className="col-span-2 bg-slate-50 p-3.5 sm:col-span-2 dark:bg-slate-900/90">
              <dt className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <GitCommitHorizontal className="h-3.5 w-3.5 shrink-0 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                <span>
                  {snapshot.latestCommitIsPushedAtFallback
                    ? copy.maintenanceLastPushLabel
                    : copy.maintenanceLastCommitLabel}
                </span>
              </dt>
              <dd className="mt-1.5 flex flex-wrap items-baseline gap-1.5">
                {isLoadingActivity && !snapshot.latestCommitDateYmd ? (
                  <span className="inline-block h-6 w-24 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                ) : (
                  <>
                    <time
                      data-testid="maintenance-last-commit-date"
                      dateTime={snapshot.latestCommitAtIso ?? undefined}
                      title={snapshot.latestCommitAtIso ?? undefined}
                      className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white"
                    >
                      {formattedCommitDate}
                    </time>
                    {relativeDaysLabel && (
                      <span
                        data-testid="maintenance-last-commit-relative"
                        className="text-[11px] font-medium text-slate-500 dark:text-slate-400"
                      >
                        ({relativeDaysLabel})
                      </span>
                    )}
                  </>
                )}
              </dd>
            </div>

            {/* 30-Day Star Growth Trend */}
            <div className="col-span-1 bg-slate-50 p-3.5 sm:col-span-3 dark:bg-slate-900/90">
              <dt className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <TrendingUp className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span>{copy.maintenanceStarTrendLabel}</span>
              </dt>
              <dd
                className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1"
                title={
                  starTrend.status === 'compared' &&
                  starTrend.baselineDate &&
                  starTrend.baselineStars !== null &&
                  starTrend.currentStars !== null
                    ? `${starTrend.baselineDate}: ★ ${starTrend.baselineStars.toLocaleString()} → ★ ${starTrend.currentStars.toLocaleString()}`
                    : undefined
                }
              >
                {isLoadingMetadata && starTrend.status === 'unsynced' ? (
                  <span className="inline-block h-6 w-20 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                ) : starTrend.status === 'compared' && starTrend.deltaStars !== null ? (
                  <>
                    <span
                      data-testid="maintenance-star-trend"
                      data-trend-direction={starTrend.direction}
                      aria-label={`${copy.maintenanceStarTrendLabel}: ${
                        starTrend.deltaStars > 0 ? '+' : ''
                      }${starTrend.deltaStars.toLocaleString()}${
                        starTrend.pctChange !== null
                          ? ` (${starTrend.pctChange > 0 ? '+' : ''}${starTrend.pctChange}%)`
                          : ''
                      }`}
                      className={`inline-flex items-center gap-1 font-mono text-base font-bold tabular-nums ${
                        starTrend.direction === 'up'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : starTrend.direction === 'down'
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {starTrend.direction === 'up' && (
                        <ArrowUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                      )}
                      {starTrend.direction === 'down' && (
                        <ArrowDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                      )}
                      {starTrend.direction === 'flat' && (
                        <Minus className="h-4 w-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>
                        {starTrend.deltaStars > 0 ? '+' : ''}
                        {starTrend.deltaStars.toLocaleString()}
                      </span>
                    </span>
                    <span
                      data-testid="maintenance-star-trend-caption"
                      className="text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400"
                    >
                      {starTrend.pctChange !== null
                        ? `${starTrend.pctChange > 0 ? '+' : ''}${starTrend.pctChange}% · `
                        : ''}
                      {starTrend.isExact30dWindow
                        ? copy.maintenanceStarTrendVs30d
                        : copy.maintenanceStarTrendVsDays.replace(
                            '{days}',
                            String(starTrend.comparisonDays ?? 30)
                          )}
                    </span>
                  </>
                ) : (
                  <>
                    <span
                      data-testid="maintenance-star-trend"
                      data-trend-direction="unavailable"
                      className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white"
                    >
                      —
                    </span>
                    <span
                      data-testid="maintenance-star-trend-caption"
                      className="text-[11px] text-slate-500 dark:text-slate-400"
                    >
                      {starTrend.status === 'insufficient_history'
                        ? copy.maintenanceStarTrendNoBaseline
                        : copy.maintenanceStarTrendUnsynced}
                    </span>
                  </>
                )}
              </dd>
            </div>

            {/* 30-Day Star Velocity (Stars / Day) */}
            <div className="col-span-1 bg-slate-50 p-3.5 sm:col-span-3 dark:bg-slate-900/90">
              <dt className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <Zap className="h-3.5 w-3.5 shrink-0 text-blue-700 dark:text-sky-400" aria-hidden="true" />
                <span>{copy.maintenanceStarVelocityLabel}</span>
              </dt>
              <dd
                className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1"
                title={
                  starVelocity.status === 'compared' &&
                  starVelocity.deltaStars !== null &&
                  starVelocity.comparisonDays !== null
                    ? `${starVelocity.deltaStars > 0 ? '+' : ''}${starVelocity.deltaStars.toLocaleString()} ★ / ${starVelocity.comparisonDays}d`
                    : undefined
                }
              >
                {isLoadingMetadata && starVelocity.status === 'unsynced' ? (
                  <span className="inline-block h-6 w-20 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                ) : starVelocity.status === 'compared' && starVelocity.starsPerDay !== null ? (
                  <>
                    <span
                      data-testid="maintenance-star-velocity"
                      data-velocity-tier={starVelocity.tier}
                      aria-label={`${copy.maintenanceStarVelocityLabel}: ${formatStarVelocityRate(
                        starVelocity.starsPerDay
                      )} ★${copy.maintenanceStarVelocityPerDayUnit}`}
                      className={`inline-flex items-baseline gap-1 font-mono text-base font-bold tabular-nums ${
                        starVelocity.starsPerDay > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : starVelocity.starsPerDay < 0
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <span>{formatStarVelocityRate(starVelocity.starsPerDay)}</span>
                      <span className="text-xs font-semibold">
                        ★{copy.maintenanceStarVelocityPerDayUnit}
                      </span>
                    </span>
                    <span
                      data-testid="maintenance-star-velocity-caption"
                      className="text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400"
                    >
                      {velocityTierLabelMap[starVelocity.tier]} ·{' '}
                      {starVelocity.isExact30dWindow
                        ? copy.maintenanceStarVelocityAvg30d
                        : copy.maintenanceStarVelocityAvgDays.replace(
                            '{days}',
                            String(starVelocity.comparisonDays ?? 30)
                          )}
                    </span>
                  </>
                ) : (
                  <>
                    <span
                      data-testid="maintenance-star-velocity"
                      data-velocity-tier="unavailable"
                      className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white"
                    >
                      —
                    </span>
                    <span
                      data-testid="maintenance-star-velocity-caption"
                      className="text-[11px] text-slate-500 dark:text-slate-400"
                    >
                      {starVelocity.status === 'insufficient_history'
                        ? copy.maintenanceStarTrendNoBaseline
                        : copy.maintenanceStarTrendUnsynced}
                    </span>
                  </>
                )}
              </dd>
            </div>

            {/* Default Branch */}
            <div className="col-span-1 bg-slate-50 p-3.5 sm:col-span-3 dark:bg-slate-900/90">
              <dt className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <GitBranch className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                <span>{copy.maintenanceDefaultBranchLabel}</span>
              </dt>
              <dd className="mt-1.5">
                {isLoadingMetadata && !snapshot.defaultBranch ? (
                  <span className="inline-block h-6 w-16 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                ) : (
                  <span
                    data-testid="maintenance-default-branch"
                    className="inline-block max-w-full truncate font-mono text-sm font-semibold text-slate-900 dark:text-white"
                  >
                    {snapshot.defaultBranch ?? '—'}
                  </span>
                )}
              </dd>
            </div>

            {/* Watchers */}
            <div className="col-span-1 bg-slate-50 p-3.5 sm:col-span-3 dark:bg-slate-900/90">
              <dt className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <Eye className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                <span>{copy.maintenanceWatchersLabel}</span>
              </dt>
              <dd className="mt-1.5">
                {isLoadingMetadata && snapshot.watchers === null ? (
                  <span className="inline-block h-6 w-14 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                ) : (
                  <span
                    data-testid="maintenance-watchers"
                    className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white"
                  >
                    {snapshot.watchers !== null ? formatCompactCount(snapshot.watchers) : '—'}
                  </span>
                )}
              </dd>
            </div>
          </dl>

          {/* Latest Commit Context Strip */}
          {snapshot.latestCommitHeadline && (
            <div
              data-testid="maintenance-latest-commit-detail"
              className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs dark:border-slate-800"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                {snapshot.latestCommitSha && (
                  <span className="shrink-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                    {snapshot.latestCommitSha}
                  </span>
                )}
                <span className="min-w-0 truncate font-medium text-slate-800 dark:text-slate-200">
                  {snapshot.latestCommitHeadline}
                </span>
                {snapshot.latestCommitAuthor && (
                  <span className="hidden shrink-0 text-[11px] text-slate-500 sm:inline dark:text-slate-400">
                    · {snapshot.latestCommitAuthor}
                  </span>
                )}
              </div>

              {safeLatestCommitUrl && (
                <a
                  href={safeLatestCommitUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-medium text-blue-700 hover:underline dark:text-blue-400"
                >
                  <span>{copy.maintenanceViewCommit}</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>
          )}

          {!snapshot.latestCommitHeadline && snapshot.latestCommitIsPushedAtFallback && !isLoadingActivity && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {copy.maintenanceCommitFallbackNote}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
