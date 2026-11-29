import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  ExternalLink,
  GitCommitHorizontal,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  RefreshCw,
} from 'lucide-react';
import type {
  AppLanguage,
  CatalogProject,
  GitHubRecentActivityPayload,
} from '../types/vibeatlas';
import { UI_STRINGS } from '../data/i18n';
import { formatActivityTimestamp } from '../lib/communityActivity';
import { fetchGitHubRecentActivity, GitHubApiClientError } from '../lib/githubApiClient';
import {
  filterRecentGitHubActivityItems,
  formatRateLimitResetLabel,
  isRateLimitErrorMessage,
  mergeRecentGitHubActivityItems,
  summarizeRecentGitHubActivityCounts,
  type RecentGitHubActivityFilter,
} from '../lib/recentGithubActivity';
import { sanitizeExternalUrl } from '../lib/validation';

interface RecentGitHubActivitySectionProps {
  project: CatalogProject;
  language: AppLanguage;
  refreshTrigger?: number;
  onActivityStateChange?: (state: {
    payload: GitHubRecentActivityPayload | null;
    loading: boolean;
    error: string | null;
  }) => void;
}

export function RecentGitHubActivitySection({
  project,
  language,
  refreshTrigger = 0,
  onActivityStateChange,
}: RecentGitHubActivitySectionProps) {
  const copy = UI_STRINGS[language].detail;

  const [filterMode, setFilterMode] = useState<RecentGitHubActivityFilter>('all');
  const [payload, setPayload] = useState<GitHubRecentActivityPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [rateLimitResetIso, setRateLimitResetIso] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const activeAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const loadRecentActivity = useCallback(
    async (forceRefresh = false) => {
      if (!project.githubRepo) {
        setPayload(null);
        setLoading(false);
        setError(null);
        setRateLimitResetIso(null);
        return;
      }

      activeAbortRef.current?.abort();
      const controller = new AbortController();
      activeAbortRef.current = controller;

      setLoading(true);
      setError(null);

      try {
        const result = await fetchGitHubRecentActivity(project.githubRepo, {
          forceRefresh,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setPayload(result);
        setRateLimitResetIso(result.rateLimited ? result.resetAtIso ?? null : null);
      } catch (err) {
        if (controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (err instanceof GitHubApiClientError) {
          setError(err.message);
          setRateLimitResetIso(err.resetAtIso);
        } else {
          setError(err instanceof Error ? err.message : copy.recentGhErrorNotice);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [project.githubRepo, copy.recentGhErrorNotice]
  );

  useEffect(() => {
    setFilterMode('all');
    setPayload(null);
    setError(null);
    setRateLimitResetIso(null);
    void loadRecentActivity(false);
    return () => {
      activeAbortRef.current?.abort();
    };
  }, [project.id, project.githubRepo, loadRecentActivity]);

  const prevRefreshTriggerRef = useRef(refreshTrigger);
  useEffect(() => {
    if (refreshTrigger !== prevRefreshTriggerRef.current) {
      prevRefreshTriggerRef.current = refreshTrigger;
      if (refreshTrigger > 0) {
        void loadRecentActivity(true);
      }
    }
  }, [refreshTrigger, loadRecentActivity]);

  useEffect(() => {
    onActivityStateChange?.({ payload, loading, error });
  }, [payload, loading, error, onActivityStateChange]);

  const mergedItems = useMemo(() => {
    if (!payload) return [];
    return mergeRecentGitHubActivityItems(payload.commits, payload.pullRequests, 12);
  }, [payload]);

  const counts = useMemo(
    () => summarizeRecentGitHubActivityCounts(mergedItems),
    [mergedItems]
  );

  const visibleItems = useMemo(
    () => filterRecentGitHubActivityItems(mergedItems, filterMode),
    [mergedItems, filterMode]
  );

  const isRateLimited = Boolean(
    payload?.rateLimited || isRateLimitErrorMessage(error)
  );
  const resetCountdown = formatRateLimitResetLabel(
    rateLimitResetIso ?? payload?.resetAtIso ?? null,
    language,
    nowMs
  );
  const safeRepoUrl = sanitizeExternalUrl(
    project.githubUrl || (project.githubRepo ? `https://github.com/${project.githubRepo}` : '')
  );

  const filterTabs: Array<{
    id: RecentGitHubActivityFilter;
    label: string;
    count: number;
  }> = [
    { id: 'all', label: copy.recentGhFilterAll, count: counts.all },
    { id: 'commits', label: copy.recentGhFilterCommits, count: counts.commits },
    { id: 'prs', label: copy.recentGhFilterPrs, count: counts.prs },
  ];

  return (
    <section
      aria-labelledby="recent-github-activity-heading"
      data-testid="recent-github-activity-section"
      className="rounded-xl border border-slate-200 p-4 sm:p-5 dark:border-slate-800"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3
              id="recent-github-activity-heading"
              className="inline-flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white"
            >
              <GitPullRequest
                className="h-4 w-4 text-emerald-700 dark:text-emerald-400"
                aria-hidden="true"
              />
              <span>{copy.recentGhTitle}</span>
            </h3>

            {project.githubRepo && safeRepoUrl && (
              <a
                href={safeRepoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <span className="max-w-[190px] truncate">{project.githubRepo}</span>
                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
              </a>
            )}

            {payload?.staleCache && (
              <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300">
                {copy.recentGhCachedBadge}
              </span>
            )}
          </div>

          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {copy.recentGhSubtitle}
          </p>
        </div>

        {project.githubRepo && (
          <div className="flex flex-wrap items-center gap-1.5">
            <div
              role="tablist"
              aria-label={copy.recentGhTitle}
              className="flex flex-wrap items-center gap-1.5"
            >
              {filterTabs.map((tab) => {
                const isActive = filterMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    data-testid={`recent-gh-filter-${tab.id}`}
                    onClick={() => setFilterMode(tab.id)}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                      isActive
                        ? 'border-blue-700 bg-blue-700 text-white dark:border-blue-500 dark:bg-blue-600'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        isActive ? 'text-blue-100' : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              data-testid="recent-gh-refresh-btn"
              disabled={loading}
              onClick={() => void loadRecentActivity(true)}
              aria-label={copy.recentGhRefresh}
              title={copy.recentGhRefresh}
              className="inline-flex h-[30px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span className="hidden sm:inline">{copy.recentGhRefresh}</span>
            </button>
          </div>
        )}
      </div>

      {/* Rate-limit or Non-Fatal Error Notice */}
      {isRateLimited && project.githubRepo && (
        <div
          role="status"
          data-testid="recent-gh-rate-limit-notice"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>{copy.recentGhRateLimitNotice}</span>
          </span>
          {resetCountdown && (
            <span className="font-mono text-[11px] font-semibold tabular-nums text-amber-800 dark:text-amber-300">
              {resetCountdown}
            </span>
          )}
        </div>
      )}

      {!isRateLimited && error && project.githubRepo && (
        <p
          role="status"
          data-testid="recent-gh-error-notice"
          className="mt-3 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
        >
          {copy.recentGhErrorNotice}
        </p>
      )}

      {/* Content */}
      <div className="mt-4">
        {!project.githubRepo ? (
          <div
            data-testid="recent-gh-no-repo"
            className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400"
          >
            {copy.recentGhNoRepo}
          </div>
        ) : loading && visibleItems.length === 0 ? (
          <div className="space-y-2 py-1" aria-busy="true" data-testid="recent-gh-loading">
            <p className="text-xs text-slate-500 dark:text-slate-400">{copy.recentGhLoading}</p>
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="h-12 animate-pulse rounded-lg border border-slate-200 bg-slate-100/70 dark:border-slate-800 dark:bg-slate-900"
              />
            ))}
          </div>
        ) : visibleItems.length === 0 ? (
          <div
            data-testid="recent-gh-empty"
            className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400"
          >
            {filterMode === 'prs'
              ? copy.recentGhEmptyPrs
              : filterMode === 'commits'
                ? copy.recentGhEmptyCommits
                : copy.recentGhEmpty}
          </div>
        ) : (
          <ol
            data-testid="recent-gh-activity-list"
            className="divide-y divide-slate-100 rounded-lg border border-slate-100 bg-slate-50/40 dark:divide-slate-800/80 dark:border-slate-800 dark:bg-slate-900/40"
          >
            {visibleItems.map((item) => {
              const safeItemUrl = sanitizeExternalUrl(item.htmlUrl);
              const isCommit = item.kind === 'commit';

              let prIcon = (
                <GitPullRequest
                  className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400"
                  aria-hidden="true"
                />
              );
              let prBadgeClass =
                'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300';
              let prStatusLabel = copy.recentGhPrOpen;

              if (item.prState === 'merged') {
                prIcon = (
                  <GitMerge
                    className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                );
                prBadgeClass =
                  'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300';
                prStatusLabel = copy.recentGhPrMerged;
              } else if (item.prState === 'closed') {
                prIcon = (
                  <GitPullRequestClosed
                    className="h-3.5 w-3.5 text-slate-600 dark:text-slate-400"
                    aria-hidden="true"
                  />
                );
                prBadgeClass =
                  'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';
                prStatusLabel = copy.recentGhPrClosed;
              }

              return (
                <li
                  key={item.id}
                  data-testid={`recent-gh-item-${item.kind}`}
                  className="flex flex-col gap-2 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span
                      className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
                        isCommit
                          ? 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
                          : item.prState === 'merged'
                            ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/60'
                            : item.prState === 'closed'
                              ? 'border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800'
                              : 'border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/60'
                      }`}
                    >
                      {isCommit ? (
                        <GitCommitHorizontal
                          className="h-3.5 w-3.5 text-slate-700 dark:text-slate-300"
                          aria-hidden="true"
                        />
                      ) : (
                        prIcon
                      )}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isCommit && item.shortSha && (
                          <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
                            {item.shortSha}
                          </span>
                        )}

                        {!isCommit && item.prNumber !== undefined && (
                          <>
                            <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              #{item.prNumber}
                            </span>
                            <span
                              className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${prBadgeClass}`}
                            >
                              {prStatusLabel}
                            </span>
                            {item.prDraft && (
                              <span className="inline-flex items-center rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                {copy.recentGhPrDraft}
                              </span>
                            )}
                          </>
                        )}

                        <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                          {item.title}
                        </span>
                      </div>

                      <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{item.authorLabel}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-between gap-3 pl-8 sm:justify-end sm:pl-0">
                    <time
                      dateTime={item.timestampIso}
                      title={item.timestampIso}
                      className="inline-flex items-center gap-1 whitespace-nowrap font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400"
                    >
                      <Clock className="h-3 w-3 text-slate-400" aria-hidden="true" />
                      <span>{formatActivityTimestamp(item.timestampIso, language, nowMs)}</span>
                    </time>

                    {safeItemUrl && (
                      <a
                        href={safeItemUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`${copy.recentGhViewOnGithub}: ${item.title}`}
                        title={copy.recentGhViewOnGithub}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                      >
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
