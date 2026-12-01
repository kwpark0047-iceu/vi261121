import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ExternalLink,
  GitFork,
  RefreshCw,
  Star,
} from 'lucide-react';
import type {
  ActivePage,
  AppLanguage,
  CatalogProject,
  GitHubAiTrendingRepo,
} from '../types/vibeatlas';
import { UI_STRINGS } from '../data/i18n';
import { formatCompactCount } from '../lib/catalogEngine';
import {
  fetchAiTrendingRepos,
  translateRepoDescriptionsSafely,
} from '../lib/githubApiClient';
import {
  classifyAiTrendingError,
  formatAiTrendingSyncLabel,
  selectTopAiTrendingRepos,
  type ClassifiedTrendingError,
} from '../lib/homeGithubTrending';
import {
  chunkTranslationItems,
  hydrateRepoTranslationsFromCache,
  needsDescriptionTranslation,
  saveRepoTranslationsToCache,
} from '../lib/repoDescriptionTranslator';
import { playUiSound } from '../lib/soundEffects';
import { sanitizeExternalUrl } from '../lib/validation';
import { PastelCategoryIcon } from './PastelCategoryIcon';

interface HomeGithubTrendingSectionProps {
  language: AppLanguage;
  catalogProjects: CatalogProject[];
  onOpenDetail: (project: CatalogProject) => void;
  onNavigate: (page: ActivePage) => void;
}

export function HomeGithubTrendingSection({
  language,
  catalogProjects,
  onOpenDetail,
  onNavigate,
}: HomeGithubTrendingSectionProps) {
  const homeCopy = UI_STRINGS[language].home;

  const [rawItems, setRawItems] = useState<GitHubAiTrendingRepo[]>([]);
  const [fetchedAt, setFetchedAt] = useState('');
  const [staleCache, setStaleCache] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [errorState, setErrorState] = useState<ClassifiedTrendingError | null>(null);
  const [failedAvatarIds, setFailedAvatarIds] = useState<Set<number>>(new Set());
  const [translationsByLang, setTranslationsByLang] = useState<
    Partial<Record<AppLanguage, Record<number, string>>>
  >({});

  const loadTrending = useCallback(
    async (forceRefresh = false, signal?: AbortSignal) => {
      setIsLoading(true);
      setErrorState(null);
      try {
        const payload = await fetchAiTrendingRepos({ forceRefresh, signal });
        if (signal?.aborted) return;
        setRawItems(Array.isArray(payload.items) ? payload.items : []);
        setFetchedAt(payload.fetchedAt || '');
        setStaleCache(Boolean(payload.staleCache));
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorState(classifyAiTrendingError(err));
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadTrending(false, controller.signal);
    return () => controller.abort();
  }, [loadTrending]);

  const topFive = useMemo(
    () =>
      selectTopAiTrendingRepos(rawItems, {
        catalogProjects,
        limit: 5,
      }),
    [rawItems, catalogProjects]
  );

  useEffect(() => {
    if (language === 'en' || topFive.length === 0) return;
    const cached = hydrateRepoTranslationsFromCache(topFive, language);
    const existing = { ...cached, ...(translationsByLang[language] ?? {}) };
    if (Object.keys(cached).length > 0 && !translationsByLang[language]) {
      setTranslationsByLang((prev) => ({ ...prev, [language]: existing }));
    }
    const pending = topFive
      .filter(
        (repo) =>
          repo.description &&
          needsDescriptionTranslation(repo.description, language) &&
          !existing[repo.id]
      )
      .map((repo) => ({ id: repo.id, text: repo.description }));
    if (pending.length === 0) return;

    let cancelled = false;
    const controller = new AbortController();
    const run = async () => {
      const batches = chunkTranslationItems(pending, 5);
      for (const batch of batches) {
        if (cancelled) break;
        const sourceById = new Map(batch.map((b) => [b.id, b.text]));
        try {
          const outcome = await translateRepoDescriptionsSafely({
            targetLanguage: language,
            items: batch,
            mode: 'fast',
            signal: controller.signal,
          });
          if (!outcome.ok || !outcome.translations || cancelled) break;
          const updates: Array<[number, string]> = [];
          const cacheEntries: Array<{ sourceText: string; translatedText: string }> = [];
          for (const [key, val] of Object.entries(outcome.translations)) {
            const numericId = Number(key);
            if (Number.isFinite(numericId) && typeof val === 'string' && val.trim()) {
              const trimmed = val.trim();
              updates.push([numericId, trimmed]);
              const sourceText = sourceById.get(numericId);
              if (sourceText) cacheEntries.push({ sourceText, translatedText: trimmed });
            }
          }
          if (updates.length > 0) {
            saveRepoTranslationsToCache(cacheEntries, language);
            setTranslationsByLang((prev) => {
              const nextMap = { ...(prev[language] ?? {}) };
              for (const [idNum, text] of updates) nextMap[idNum] = text;
              return { ...prev, [language]: nextMap };
            });
          }
        } catch {
          // Gracefully keep original repository description
        }
      }
    };
    void run();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [language, topFive, translationsByLang]);

  const activeTranslations = language === 'en' ? undefined : translationsByLang[language];
  const syncLabel = useMemo(() => formatAiTrendingSyncLabel(fetchedAt), [fetchedAt]);

  return (
    <section
      aria-labelledby="home-github-trending-heading"
      data-testid="home-github-trending"
      className="mx-auto max-w-7xl px-4 sm:px-6"
    >
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        {/* Section Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <PastelCategoryIcon role="stars" size="md" className="mt-0.5" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <h2
                  id="home-github-trending-heading"
                  className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl dark:text-white"
                >
                  {homeCopy.githubTrendingTitle}
                </h2>
                <span className="font-mono text-xs font-semibold text-blue-700 dark:text-sky-300">
                  · {homeCopy.githubTrendingCategoryTag}
                </span>
                <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  · {homeCopy.githubTrendingTopLabel}
                </span>
                {syncLabel && (
                  <span className="hidden font-mono text-[11px] text-slate-400 tabular-nums md:inline dark:text-slate-500">
                    · {syncLabel}
                    {staleCache ? ` (${homeCopy.githubTrendingCachedLabel})` : ''}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500 sm:text-sm dark:text-slate-400">
                {homeCopy.githubTrendingSubtitle}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5 sm:justify-end">
            <button
              type="button"
              disabled={isLoading}
              data-testid="github-trending-refresh-btn"
              onClick={() => {
                playUiSound('tap');
                void loadTrending(true);
              }}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{homeCopy.githubTrendingRefresh}</span>
            </button>

            <button
              type="button"
              data-testid="github-trending-view-all-btn"
              onClick={() => {
                playUiSound('tap');
                onNavigate('stars');
              }}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap px-1 text-xs font-semibold text-blue-700 hover:underline dark:text-sky-300"
            >
              <span>{homeCopy.githubTrendingViewAll}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Loading Skeleton */}
        {isLoading && topFive.length === 0 && (
          <div
            aria-busy="true"
            data-testid="github-trending-loading"
            className="mt-5 divide-y divide-slate-100 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800"
          >
            {[0, 1, 2, 3, 4].map((slot) => (
              <div key={slot} className="flex items-center justify-between gap-4 py-3.5">
                <div className="flex min-w-0 flex-1 items-center gap-3.5">
                  <div className="h-4 w-6 shrink-0 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-8 w-8 shrink-0 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="h-4 w-48 max-w-full animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="h-3 w-80 max-w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
                  </div>
                </div>
                <div className="h-5 w-24 shrink-0 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              </div>
            ))}
          </div>
        )}

        {/* Inline Refresh Error / Unavailable Notice when existing rows remain visible */}
        {!isLoading && errorState && topFive.length > 0 && (
          <div
            role={errorState.kind === 'unavailable' ? 'status' : 'alert'}
            data-testid="github-trending-refresh-notice"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/80 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <div className="flex min-w-0 items-center gap-2">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
              <span className="truncate">
                {errorState.kind === 'unavailable'
                  ? homeCopy.githubTrendingUnavailableTitle
                  : errorState.message}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                playUiSound('tap');
                void loadTrending(true);
              }}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-900/50 dark:text-amber-100"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              <span>{homeCopy.githubTrendingRetry}</span>
            </button>
          </div>
        )}

        {/* Unavailable / Rate Limit / Error Fallback */}
        {!isLoading && errorState && topFive.length === 0 && (
          <div
            role={errorState.kind === 'unavailable' ? 'status' : 'alert'}
            data-testid={
              errorState.kind === 'unavailable'
                ? 'github-trending-unavailable'
                : 'github-trending-error'
            }
            className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-5 pb-1 dark:border-slate-800"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  errorState.kind === 'unavailable'
                    ? 'text-slate-500 dark:text-slate-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {errorState.kind === 'unavailable'
                    ? homeCopy.githubTrendingUnavailableTitle
                    : homeCopy.githubTrendingErrorTitle}
                </p>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  {errorState.kind === 'unavailable'
                    ? homeCopy.githubTrendingUnavailableBody
                    : errorState.message}
                </p>
                {errorState.resetAtIso && (
                  <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    {errorState.resetAtIso.replace('T', ' ').slice(0, 19)} UTC
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              data-testid="github-trending-retry-btn"
              onClick={() => {
                playUiSound('tap');
                void loadTrending(true);
              }}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{homeCopy.githubTrendingRetry}</span>
            </button>
          </div>
        )}

        {/* Empty State */}
        {!isLoading && !errorState && topFive.length === 0 && (
          <div
            data-testid="github-trending-empty"
            className="mt-5 border-t border-slate-200 pt-7 pb-3 text-center dark:border-slate-800"
          >
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              {homeCopy.githubTrendingEmptyTitle}
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
              {homeCopy.githubTrendingEmptyBody}
            </p>
            <button
              type="button"
              onClick={() => void loadTrending(true)}
              className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{homeCopy.githubTrendingRetry}</span>
            </button>
          </div>
        )}

        {/* Top 5 AI Trending Rows */}
        {topFive.length > 0 && (
          <ol
            data-testid="github-trending-list"
            className="mt-5 divide-y divide-slate-100 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800"
          >
            {topFive.map((repo) => {
              const safeUrl = sanitizeExternalUrl(repo.htmlUrl);
              const translatedDesc = activeTranslations?.[repo.id];
              const displayDesc =
                repo.matchedCatalogProject && language === 'ko' && repo.matchedCatalogProject.taglineKo
                  ? repo.matchedCatalogProject.taglineKo
                  : translatedDesc || repo.description || repo.fullName;
              const isTopThree = repo.rank <= 3;
              const showAvatar = Boolean(repo.ownerAvatarUrl) && !failedAvatarIds.has(repo.id);
              const ownerInitial = (repo.ownerLogin || repo.name || 'A').slice(0, 1).toUpperCase();

              return (
                <li
                  key={repo.id}
                  data-testid={`github-trending-row-${repo.rank}`}
                  className="-mx-2 flex flex-col gap-3 rounded-xl px-2 py-3.5 transition-colors hover:bg-slate-50/90 sm:flex-row sm:items-center sm:justify-between sm:gap-4 dark:hover:bg-slate-800/40"
                >
                  {/* Rank, Avatar & Repository Info */}
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span
                      className={`mt-1 w-6 shrink-0 text-right font-mono text-sm tabular-nums ${
                        isTopThree
                          ? 'font-bold text-amber-700 dark:text-amber-400'
                          : 'font-semibold text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      #{repo.rank}
                    </span>

                    {showAvatar ? (
                      <img
                        src={repo.ownerAvatarUrl}
                        alt={`${repo.ownerLogin} avatar`}
                        referrerPolicy="no-referrer"
                        onError={() => {
                          setFailedAvatarIds((prev) => {
                            const next = new Set(prev);
                            next.add(repo.id);
                            return next;
                          });
                        }}
                        className="mt-0.5 h-8 w-8 shrink-0 rounded-lg border border-slate-200 bg-slate-50 object-cover dark:border-slate-700 dark:bg-slate-800"
                      />
                    ) : (
                      <div
                        aria-hidden="true"
                        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 font-mono text-xs font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      >
                        {ownerInitial}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        {safeUrl ? (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="truncate font-mono text-sm font-semibold text-slate-900 hover:text-blue-700 hover:underline dark:text-white dark:hover:text-sky-300"
                          >
                            {repo.fullName}
                          </a>
                        ) : (
                          <span className="truncate font-mono text-sm font-semibold text-slate-900 dark:text-white">
                            {repo.fullName}
                          </span>
                        )}

                        {repo.language && (
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            · {repo.language}
                          </span>
                        )}
                      </div>

                      <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {displayDesc}
                      </p>

                      {/* Zero-pill inline metadata line */}
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <GitFork className="h-3 w-3 text-slate-400" aria-hidden="true" />
                          <span>
                            {formatCompactCount(repo.forks)} {homeCopy.githubTrendingForksLabel}
                          </span>
                        </span>
                        {repo.license && repo.license !== 'NOASSERTION' && (
                          <span>· {repo.license}</span>
                        )}
                        {repo.displayTopics.map((topic) => (
                          <span key={topic} className="text-slate-500 dark:text-slate-400">
                            · #{topic}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Right Metrics & Actions */}
                  <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 pl-9 sm:flex-nowrap sm:justify-end sm:gap-4 sm:pl-0">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 sm:flex-col sm:items-end sm:gap-0.5">
                      <span
                        data-testid={`github-trending-daily-${repo.rank}`}
                        className="whitespace-nowrap font-mono text-sm font-bold text-emerald-700 tabular-nums dark:text-emerald-400"
                      >
                        +{formatCompactCount(repo.dailyStars)}{' '}
                        <span className="text-[11px] font-medium text-emerald-700/80 dark:text-emerald-400/80">
                          {homeCopy.githubTrendingDailySuffix}
                        </span>
                      </span>

                      <span className="inline-flex items-center gap-1 whitespace-nowrap font-mono text-xs text-slate-700 tabular-nums dark:text-slate-300">
                        <Star className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                        <span>{repo.stars.toLocaleString()}</span>
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {repo.matchedCatalogProject && (
                        <button
                          type="button"
                          onClick={() => onOpenDetail(repo.matchedCatalogProject!)}
                          className="inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/60 dark:text-sky-300 dark:hover:bg-blue-950"
                        >
                          {homeCopy.githubTrendingOpenCatalog}
                        </button>
                      )}
                      {safeUrl && (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${repo.fullName} ${homeCopy.githubTrendingOpenGithub}`}
                          className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <span>{homeCopy.githubTrendingOpenGithub}</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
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
