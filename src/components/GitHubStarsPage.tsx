import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  GitFork,
  Languages,
  Loader2,
  RefreshCw,
  Search,
  Star,
  X,
  Zap,
} from 'lucide-react';
import type {
  AppLanguage,
  CatalogProject,
  GitHubRankedRepo,
  GitHubTopRepoPreset,
} from '../types/vibeatlas';
import { UI_STRINGS } from '../data/i18n';
import { formatCompactCount } from '../lib/catalogEngine';
import {
  computeLeaderboardSummary,
  extractLeaderboardLanguages,
  filterGitHubRankedRepos,
  findCatalogProjectByRepo,
  formatCompactLanguageLicenseSummary,
} from '../lib/githubLeaderboard';
import {
  chunkTranslationItems,
  detectDescriptionLanguage,
  hydrateRepoTranslationsFromCache,
  needsDescriptionTranslation,
  prioritizeTranslationItems,
  saveRepoTranslationsToCache,
  summarizeDetectedDescriptionLanguages,
  type DetectedDescriptionLanguage,
} from '../lib/repoDescriptionTranslator';
import {
  hasStaticLocalizedRepoDescription,
  resolveEffectiveRepoDescription,
} from '../lib/topRepoDescriptions';
import {
  fetchTopStarredRepos,
  GitHubApiClientError,
  translateRepoDescriptionsSafely,
} from '../lib/githubApiClient';
import { sanitizeExternalUrl } from '../lib/validation';
import { playUiSound } from '../lib/soundEffects';
import { useVoiceSearch } from '../hooks/useVoiceSearch';
import { PastelCategoryIcon } from './PastelCategoryIcon';
import { VoiceSearchButton, VoiceSearchFeedback } from './VoiceSearchButton';

interface GitHubStarsPageProps {
  language: AppLanguage;
  catalogProjects: CatalogProject[];
  onOpenDetail: (project: CatalogProject) => void;
}

const DETECTED_LANG_ORDER: DetectedDescriptionLanguage[] = ['en', 'zh', 'ja', 'ko', 'other'];

export function GitHubStarsPage({
  language,
  catalogProjects,
  onOpenDetail,
}: GitHubStarsPageProps) {
  const [preset, setPreset] = useState<GitHubTopRepoPreset>('all');
  const [items, setItems] = useState<GitHubRankedRepo[]>([]);
  const [fetchedAt, setFetchedAt] = useState<string>('');
  const [staleCache, setStaleCache] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isUnavailable, setIsUnavailable] = useState(false);
  const [resetAtIso, setResetAtIso] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [languageFilter, setLanguageFilter] = useState('all');
  const [detectedLangFilter, setDetectedLangFilter] = useState<'all' | DetectedDescriptionLanguage>(
    'all'
  );
  const [fastTranslateEnabled, setFastTranslateEnabled] = useState(true);
  const [translationsByLang, setTranslationsByLang] = useState<
    Partial<Record<AppLanguage, Record<number, string>>>
  >({});
  const translationsRef = useRef(translationsByLang);
  translationsRef.current = translationsByLang;
  const [translating, setTranslating] = useState(false);
  const [translatingRowIds, setTranslatingRowIds] = useState<Set<number>>(new Set());
  const [translationProgress, setTranslationProgress] = useState<{
    completed: number;
    total: number;
  } | null>(null);
  const [translationError, setTranslationError] = useState<string | null>(null);
  const [translationErrorCode, setTranslationErrorCode] = useState<string | null>(null);
  const [translationRetryTick, setTranslationRetryTick] = useState(0);
  const [showOriginalIds, setShowOriginalIds] = useState<Set<number>>(new Set());

  const copy = UI_STRINGS[language].githubStarsPage;

  const detectedLanguageLabels = useMemo<Record<DetectedDescriptionLanguage, string>>(
    () => ({
      all: copy.detectedLangAll,
      en: copy.detectedLangEn,
      zh: copy.detectedLangZh,
      ja: copy.detectedLangJa,
      ko: copy.detectedLangKo,
      other: copy.detectedLangOther,
      unknown: copy.detectedLangOther,
    }),
    [copy]
  );

  const voiceSearch = useVoiceSearch({
    language,
    onInterimTranscript: (transcript) => setQuery(transcript),
    onFinalTranscript: (transcript) => setQuery(transcript),
  });

  const loadLeaderboard = useCallback(
    async (targetPreset: GitHubTopRepoPreset, forceRefresh: boolean, signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      setIsUnavailable(false);
      setResetAtIso(null);
      setFetchedAt('');
      setStaleCache(false);
      setTranslationError(null);
      setTranslationErrorCode(null);
      try {
        const data = await fetchTopStarredRepos(targetPreset, {
          forceRefresh,
          signal,
        });
        const nextItems = Array.isArray(data.items) ? data.items : [];
        setItems(nextItems);
        setFetchedAt(data.fetchedAt || new Date().toISOString());
        setStaleCache(Boolean(data.staleCache));
        if (nextItems.length === 0) {
          setIsUnavailable(true);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (err instanceof GitHubApiClientError) {
          if (err.errorCode === 'DATA_UNAVAILABLE') {
            setIsUnavailable(true);
            setErrorMsg(null);
          } else {
            setErrorMsg(err.message);
          }
          setResetAtIso(err.resetAtIso);
        } else {
          setErrorMsg(err instanceof Error ? err.message : 'Network error loading leaderboard.');
        }
        setItems([]);
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadLeaderboard(preset, false, controller.signal);
    return () => controller.abort();
  }, [preset, loadLeaderboard]);

  // Synchronously hydrate any already-cached translations from localStorage for instant 0ms rendering
  useEffect(() => {
    if (items.length === 0) return;
    const cachedMap = hydrateRepoTranslationsFromCache(items, language);
    const cachedIds = Object.keys(cachedMap);
    if (cachedIds.length === 0) return;

    setTranslationsByLang((prev) => {
      const current = prev[language] ?? {};
      let hasNewEntries = false;
      const merged = { ...current };
      for (const [idStr, text] of Object.entries(cachedMap)) {
        const idNum = Number(idStr);
        if (Number.isFinite(idNum) && !merged[idNum]) {
          merged[idNum] = text;
          hasNewEntries = true;
        }
      }
      if (!hasNewEntries) return prev;
      return { ...prev, [language]: merged };
    });
  }, [items, language]);

  const activeTranslations = useMemo(
    () => translationsByLang[language] ?? {},
    [translationsByLang, language]
  );

  const effectiveTranslations = useMemo(() => {
    const merged: Record<number, string> = { ...activeTranslations };
    for (const repo of items) {
      if (merged[repo.id] || !repo.description) continue;
      const matched = findCatalogProjectByRepo(catalogProjects, repo.fullName);
      const resolved = resolveEffectiveRepoDescription({
        repo,
        targetLanguage: language,
        translationsMap: activeTranslations,
        matchedProject: matched,
      });
      if (resolved.hasTranslation && resolved.text) {
        merged[repo.id] = resolved.text;
      }
    }
    return merged;
  }, [items, language, activeTranslations, catalogProjects]);

  const detectedLanguageCounts = useMemo(
    () => summarizeDetectedDescriptionLanguages(items),
    [items]
  );

  const visiblePriorityIds = useMemo(() => {
    const preFiltered = filterGitHubRankedRepos(items, query, languageFilter, effectiveTranslations);
    const filteredByDetected =
      detectedLangFilter === 'all'
        ? preFiltered
        : preFiltered.filter(
            (repo) => detectDescriptionLanguage(repo.description || '') === detectedLangFilter
          );
    return new Set(filteredByDetected.slice(0, 25).map((r) => r.id));
  }, [items, query, languageFilter, effectiveTranslations, detectedLangFilter]);

  const visiblePriorityIdsRef = useRef(visiblePriorityIds);
  visiblePriorityIdsRef.current = visiblePriorityIds;

  useEffect(() => {
    if (loading || items.length === 0 || !fastTranslateEnabled) {
      setTranslating(false);
      setTranslationProgress(null);
      return;
    }

    const cachedFromStorage = hydrateRepoTranslationsFromCache(items, language);
    const existingMap = { ...cachedFromStorage, ...(translationsRef.current[language] ?? {}) };
    const rawPending = items
      .filter((repo) => {
        if (!repo.description) return false;
        if (!needsDescriptionTranslation(repo.description, language)) return false;
        if (existingMap[repo.id]) return false;
        const matched = findCatalogProjectByRepo(catalogProjects, repo.fullName);
        return !hasStaticLocalizedRepoDescription({
          repo,
          targetLanguage: language,
          matchedProject: matched,
        });
      })
      .map((repo) => ({ id: repo.id, text: repo.description }));

    if (rawPending.length === 0) {
      setTranslating(false);
      setTranslationProgress(null);
      setTranslationError(null);
      setTranslationErrorCode(null);
      return;
    }

    const pending = prioritizeTranslationItems(rawPending, visiblePriorityIdsRef.current);
    const controller = new AbortController();
    let cancelled = false;
    setTranslating(true);
    setTranslationProgress({ completed: 0, total: pending.length });
    setTranslationError(null);
    setTranslationErrorCode(null);

    const requestBatch = async (
      batch: { id: number; text: string }[]
    ): Promise<{ ok: boolean; status: number; errorCode?: string; error?: string; translatedCount: number }> => {
      const sourceById = new Map(batch.map((b) => [b.id, b.text]));
      for (let attempt = 0; attempt < 2; attempt += 1) {
        if (cancelled) return { ok: true, status: 200, translatedCount: 0 };
        const outcome = await translateRepoDescriptionsSafely({
          targetLanguage: language,
          items: batch,
          mode: 'fast',
          signal: controller.signal,
        });

        const validEntries: Array<[number, string]> = [];
        const cacheEntries: Array<{ sourceText: string; translatedText: string }> = [];
        if (outcome.translations && Object.keys(outcome.translations).length > 0) {
          for (const [idStr, text] of Object.entries(outcome.translations)) {
            const numId = Number(idStr);
            if (Number.isFinite(numId) && typeof text === 'string' && text.trim()) {
              const trimmed = text.trim();
              validEntries.push([numId, trimmed]);
              const sourceText = sourceById.get(numId);
              if (sourceText) {
                cacheEntries.push({ sourceText, translatedText: trimmed });
              }
            }
          }
          if (validEntries.length > 0) {
            saveRepoTranslationsToCache(cacheEntries, language);
            setTranslationsByLang((prev) => {
              const currentLangMap = { ...(prev[language] ?? {}) };
              for (const [numId, text] of validEntries) {
                currentLangMap[numId] = text;
              }
              return { ...prev, [language]: currentLangMap };
            });
          }
        }
        const applied = validEntries.length;

        if (outcome.ok) {
          return { ok: true, status: outcome.status, translatedCount: applied };
        }

        const isStaticNoBackend = outcome.errorCode === 'BACKEND_UNAVAILABLE';
        const isKeyOrAuthError =
          outcome.errorCode === 'MISSING_API_KEY' ||
          outcome.errorCode === 'API_KEY_INVALID' ||
          outcome.status === 400 ||
          outcome.status === 401 ||
          outcome.status === 403;
        const isTransient = outcome.status === 429 || outcome.status >= 500;
        if (isStaticNoBackend || isKeyOrAuthError || !isTransient || attempt === 1) {
          return {
            ok: false,
            status: outcome.status,
            errorCode: outcome.errorCode,
            error: outcome.error || `Translation failed (${outcome.status})`,
            translatedCount: applied,
          };
        }

        await new Promise((resolve) => setTimeout(resolve, 400));
      }
      return { ok: false, status: 500, translatedCount: 0 };
    };

    const run = async () => {
      // Priority first batch (top 15 visible rows) translates immediately & fails fast on key errors
      const priorityBatch = pending.slice(0, 15);
      const remaining = pending.slice(15);
      let completedCount = 0;
      let fatalStop = false;
      let backendUnavailable = false;
      let lastFailureMsg: string | null = null;
      let lastFailureCode: string | null = null;

      const handleOutcome = (outcome: {
        ok: boolean;
        status: number;
        errorCode?: string;
        error?: string;
        translatedCount: number;
      }) => {
        completedCount += outcome.translatedCount;
        if (!cancelled) {
          setTranslationProgress({
            completed: Math.min(pending.length, completedCount),
            total: pending.length,
          });
        }
        if (!outcome.ok) {
          if (outcome.errorCode === 'BACKEND_UNAVAILABLE') {
            backendUnavailable = true;
            fatalStop = true;
          } else {
            lastFailureMsg = outcome.error || 'Translation request failed.';
            lastFailureCode = outcome.errorCode || null;
            if (
              outcome.errorCode === 'MISSING_API_KEY' ||
              outcome.errorCode === 'API_KEY_INVALID' ||
              outcome.status === 400 ||
              outcome.status === 401 ||
              outcome.status === 403
            ) {
              fatalStop = true;
            }
          }
        }
      };

      try {
        const firstOutcome = await requestBatch(priorityBatch);
        handleOutcome(firstOutcome);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        lastFailureMsg = err instanceof Error ? err.message : 'Translation request failed.';
      }

      if (!cancelled && !fatalStop && remaining.length > 0) {
        const batches = chunkTranslationItems(remaining, 25);
        let nextIndex = 0;

        const worker = async () => {
          while (!cancelled && !fatalStop) {
            const idx = nextIndex;
            nextIndex += 1;
            if (idx >= batches.length) break;

            const batch = batches[idx];
            try {
              const outcome = await requestBatch(batch);
              handleOutcome(outcome);
            } catch (err) {
              if (err instanceof DOMException && err.name === 'AbortError') return;
              lastFailureMsg =
                err instanceof Error ? err.message : 'Translation request failed.';
            }
          }
        };

        await Promise.all([worker(), worker(), worker()]);
      }

      if (!cancelled) {
        setTranslating(false);
        setTranslationProgress(null);
        if (lastFailureMsg && !backendUnavailable) {
          setTranslationError(lastFailureMsg);
          setTranslationErrorCode(lastFailureCode);
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [items, language, loading, fastTranslateEnabled, translationRetryTick, catalogProjects]);

  const handleQuickTranslateRow = async (repo: GitHubRankedRepo) => {
    if (!repo.description) return;
    playUiSound('tap');
    setTranslatingRowIds((prev) => new Set(prev).add(repo.id));
    setTranslationError(null);
    setTranslationErrorCode(null);

    try {
      const outcome = await translateRepoDescriptionsSafely({
        targetLanguage: language,
        items: [{ id: repo.id, text: repo.description }],
        mode: 'fast',
      });

      const translated = outcome.translations?.[String(repo.id)]?.trim();
      if (translated) {
        saveRepoTranslationsToCache(
          [{ sourceText: repo.description, translatedText: translated }],
          language
        );
        setTranslationsByLang((prev) => ({
          ...prev,
          [language]: { ...(prev[language] ?? {}), [repo.id]: translated },
        }));
        setShowOriginalIds((prev) => {
          if (!prev.has(repo.id)) return prev;
          const next = new Set(prev);
          next.delete(repo.id);
          return next;
        });
      } else if (!outcome.ok && outcome.errorCode !== 'BACKEND_UNAVAILABLE') {
        setTranslationError(outcome.error || 'Translation request failed.');
        setTranslationErrorCode(outcome.errorCode || null);
      }
    } finally {
      setTranslatingRowIds((prev) => {
        const next = new Set(prev);
        next.delete(repo.id);
        return next;
      });
    }
  };

  const toggleOriginalForRepo = (repoId: number) => {
    setShowOriginalIds((prev) => {
      const next = new Set(prev);
      if (next.has(repoId)) next.delete(repoId);
      else next.add(repoId);
      return next;
    });
  };

  const availableLanguages = useMemo(() => extractLeaderboardLanguages(items), [items]);
  const summary = useMemo(() => computeLeaderboardSummary(items), [items]);

  const translationStats = useMemo(() => {
    let needingCount = 0;
    let doneCount = 0;
    for (const repo of items) {
      if (repo.description && needsDescriptionTranslation(repo.description, language)) {
        needingCount += 1;
        if (effectiveTranslations[repo.id]) {
          doneCount += 1;
        }
      }
    }
    return {
      needingCount,
      doneCount,
      pendingCount: Math.max(0, needingCount - doneCount),
    };
  }, [items, language, effectiveTranslations]);

  const filteredItems = useMemo(() => {
    const base = filterGitHubRankedRepos(items, query, languageFilter, effectiveTranslations);
    if (detectedLangFilter === 'all') return base;
    return base.filter(
      (repo) => detectDescriptionLanguage(repo.description || '') === detectedLangFilter
    );
  }, [items, query, languageFilter, effectiveTranslations, detectedLangFilter]);

  const presetOptions: { id: GitHubTopRepoPreset; label: string }[] = [
    { id: 'all', label: copy.presetAll },
    { id: 'web_apps', label: copy.presetWebApps },
    { id: 'ai_agents', label: copy.presetAiAgents },
    { id: 'typescript', label: copy.presetTypescript },
    { id: 'python', label: copy.presetPython },
    { id: 'rust', label: copy.presetRust },
    { id: 'go', label: copy.presetGo },
  ];

  const handlePresetSelect = (nextPreset: GitHubTopRepoPreset) => {
    playUiSound('tap');
    setPreset(nextPreset);
    setLanguageFilter('all');
    setDetectedLangFilter('all');
  };

  const formattedSyncTime = useMemo(() => {
    if (!fetchedAt) return '—';
    const date = new Date(fetchedAt);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  }, [fetchedAt]);

  const isKeyFailureNotice =
    translationErrorCode === 'API_KEY_INVALID' || translationErrorCode === 'MISSING_API_KEY';

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {/* Header & Refresh Action */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6 dark:border-slate-800">
        <div className="flex items-start gap-3.5">
          <PastelCategoryIcon role="stars" size="lg" />
          <div>
            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
              {copy.title}
            </h1>
            <p className="mt-1 max-w-3xl text-sm text-slate-600 dark:text-slate-300">
              {copy.subtitle}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => {
            playUiSound('tap');
            void loadLeaderboard(preset, true);
          }}
          className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{loading ? copy.refreshing : copy.refreshButton}</span>
        </button>
      </div>

      {/* Cohort Preset Segmented Controls */}
      <div className="mt-6 flex flex-wrap items-center gap-2" role="tablist" aria-label={copy.title}>
        {presetOptions.map((opt) => {
          const isActive = preset === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handlePresetSelect(opt.id)}
              className={`whitespace-nowrap shrink-0 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                isActive
                  ? 'border-blue-700 bg-blue-700 text-white dark:border-blue-500 dark:bg-blue-600'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* 4-Column Summary KPI Strip */}
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">{copy.kpiRankedCount}</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
            {loading || summary.totalRepos === 0 ? '—' : `${summary.totalRepos}`}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">{copy.kpiTopStars}</p>
          <p className="mt-1 inline-flex items-center gap-1.5 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
            <Star className="h-4 w-4 text-amber-500" aria-hidden="true" />
            <span>{loading || summary.topStars === 0 ? '—' : summary.topStars.toLocaleString()}</span>
          </p>
          {summary.topRepoName && !loading && (
            <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {summary.topRepoName}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">{copy.kpiMedianStars}</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
            {loading || summary.medianStars === 0 ? '—' : summary.medianStars.toLocaleString()}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">{copy.kpiLastUpdated}</p>
          <p className="mt-1 truncate font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
            {loading ? '—' : formattedSyncTime}
          </p>
          {staleCache && !loading && (
            <p className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-400">
              {copy.cachedFallbackBadge}
            </p>
          )}
        </div>
      </div>

      {/* Search & Language Filter Toolbar */}
      <div className="mt-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 w-full flex-1 items-center gap-2 rounded-lg border border-slate-300 bg-white py-1 pl-3 pr-1.5 sm:min-w-[260px] dark:border-slate-700 dark:bg-slate-950">
            <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={copy.searchPlaceholder}
              aria-label={copy.searchPlaceholder}
              className="w-full bg-transparent py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear leaderboard search"
                onClick={() => setQuery('')}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <VoiceSearchButton
              language={language}
              isListening={voiceSearch.isListening}
              onClick={voiceSearch.toggle}
            />
          </div>

          <div className="flex w-full flex-wrap items-center justify-between gap-3 sm:w-auto sm:justify-end">
            <label htmlFor="stars-language-select" className="sr-only">
              {copy.allLanguagesOption}
            </label>
            <select
              id="stars-language-select"
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="all">{copy.allLanguagesOption}</option>
              {availableLanguages.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>

            {translating && (
              <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>
                  {copy.translatingDescriptions}
                  {translationProgress && translationProgress.total > 0
                    ? ` (${translationProgress.completed}/${translationProgress.total})`
                    : ''}
                </span>
              </span>
            )}

            <span className="shrink-0 whitespace-nowrap font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {filteredItems.length} {copy.showingCountLabel}
            </span>
          </div>
        </div>

        {/* Detected Language Breakdown & Fast Translation Controls */}
        {!loading && items.length > 0 && (
          <div
            data-testid="detected-language-translation-bar"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/70"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <Languages className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <span>{copy.detectedLanguagesLabel}:</span>
              </span>

              <button
                type="button"
                onClick={() => {
                  playUiSound('tap');
                  setDetectedLangFilter('all');
                }}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors ${
                  detectedLangFilter === 'all'
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {copy.detectedLangAll} ({items.length})
              </button>

              {DETECTED_LANG_ORDER.filter((langKey) => detectedLanguageCounts[langKey] > 0).map(
                (langKey) => {
                  const isActive = detectedLangFilter === langKey;
                  const count = detectedLanguageCounts[langKey];
                  return (
                    <button
                      key={langKey}
                      type="button"
                      onClick={() => {
                        playUiSound('tap');
                        setDetectedLangFilter(langKey);
                      }}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors ${
                        isActive
                          ? 'border-blue-700 bg-blue-700 text-white dark:border-blue-500 dark:bg-blue-600'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      {detectedLanguageLabels[langKey]} ({count})
                    </button>
                  );
                }
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {translationStats.needingCount > 0 && (
                <span
                  data-testid="translation-completion-summary"
                  className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400"
                >
                  {copy.translatedSummaryLabel} {translationStats.doneCount}/{translationStats.needingCount}
                </span>
              )}

              <button
                type="button"
                data-testid="fast-translate-toggle"
                aria-pressed={fastTranslateEnabled}
                onClick={() => {
                  playUiSound('tap');
                  setFastTranslateEnabled((prev) => !prev);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  fastTranslateEnabled
                    ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{fastTranslateEnabled ? copy.fastTranslateOn : copy.fastTranslateOff}</span>
              </button>

              {translationStats.pendingCount > 0 && !translating && (
                <button
                  type="button"
                  data-testid="fast-translate-run-now"
                  onClick={() => {
                    playUiSound('tap');
                    setTranslationError(null);
                    setTranslationErrorCode(null);
                    setFastTranslateEnabled(true);
                    setTranslationRetryTick((prev) => prev + 1);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-700 bg-blue-700 px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-blue-800 dark:border-blue-500 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  <Zap className="h-3 w-3" aria-hidden="true" />
                  <span>{copy.fastTranslateRunNow}</span>
                </button>
              )}
            </div>
          </div>
        )}

        <VoiceSearchFeedback
          language={language}
          status={voiceSearch.status}
          errorCode={voiceSearch.errorCode}
          interimTranscript={voiceSearch.interimTranscript}
          onStop={voiceSearch.stop}
          onDismissError={voiceSearch.clearError}
        />

        {translationError && !loading && (
          <div
            role="status"
            data-testid="translation-error-banner"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <div className="flex min-w-0 items-center gap-2">
              <Languages className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
              <span>
                {isKeyFailureNotice ? copy.translationApiKeyNotice : copy.translationErrorNotice}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setTranslationError(null);
                  setTranslationErrorCode(null);
                  setFastTranslateEnabled(true);
                  setTranslationRetryTick((prev) => prev + 1);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-900/50 dark:text-amber-100 dark:hover:bg-amber-900"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                <span>{copy.retryButton}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTranslationError(null);
                  setTranslationErrorCode(null);
                }}
                aria-label="Dismiss notice"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-amber-700 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-900/50"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Loading State */}
      {loading && (
        <div
          aria-busy="true"
          className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {Array.from({ length: 10 }).map((_, idx) => (
              <div key={idx} className="flex items-center justify-between gap-4 px-4 py-3.5">
                <div className="flex items-center gap-4">
                  <div className="h-4 w-8 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="space-y-2">
                    <div className="h-4 w-48 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="h-3 w-72 rounded bg-slate-100 dark:bg-slate-800/70" />
                  </div>
                </div>
                <div className="h-4 w-20 rounded bg-slate-200 dark:bg-slate-800" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Clean Data Unavailable State (e.g., 404 / HTML maintenance response) */}
      {!loading && (isUnavailable || (!errorMsg && items.length === 0)) && (
        <div
          role="status"
          data-testid="github-stars-unavailable"
          className="mt-6 rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900"
        >
          <AlertCircle className="mx-auto h-6 w-6 text-slate-500 dark:text-slate-400" aria-hidden="true" />
          <h2 className="mt-3 text-base font-bold text-slate-900 dark:text-white">
            {copy.dataUnavailableTitle}
          </h2>
          <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {copy.dataUnavailableBody}
          </p>
          <button
            type="button"
            onClick={() => void loadLeaderboard(preset, true)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{copy.retryButton}</span>
          </button>
        </div>
      )}

      {/* Error / Rate Limit State */}
      {!loading && !isUnavailable && errorMsg && (
        <div
          role="alert"
          className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-6 dark:border-rose-900 dark:bg-rose-950/40"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-bold text-rose-900 dark:text-rose-200">
                {copy.errorTitle}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-rose-800 dark:text-rose-300">
                {errorMsg}
              </p>
              {resetAtIso && (
                <p className="mt-1 font-mono text-[11px] tabular-nums text-rose-700 dark:text-rose-400">
                  {copy.rateLimitResetPrefix}: {resetAtIso.replace('T', ' ').slice(0, 19)} UTC
                </p>
              )}
              <button
                type="button"
                onClick={() => void loadLeaderboard(preset, true)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{copy.retryButton}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Empty Filter State */}
      {!loading && !isUnavailable && !errorMsg && items.length > 0 && filteredItems.length === 0 && (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {copy.emptyFilteredTitle}
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {copy.emptyFilteredBody}
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setLanguageFilter('all');
              setDetectedLangFilter('all');
            }}
            className="mt-4 rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copy.resetFilterButton}
          </button>
        </div>
      )}

      {/* Top 100 Leaderboard Table */}
      {!loading && !isUnavailable && !errorMsg && filteredItems.length > 0 && (
        <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full min-w-[840px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <th scope="col" className="w-12 px-2.5 py-3 text-right whitespace-nowrap">
                  {copy.colRank}
                </th>
                <th scope="col" className="min-w-[205px] max-w-[265px] px-3 py-3 whitespace-nowrap">
                  {copy.colRepository}
                </th>
                <th scope="col" className="w-24 px-2.5 py-3 whitespace-nowrap">
                  {copy.colLanguageLicense}
                </th>
                <th scope="col" className="min-w-[260px] px-3 py-3 whitespace-nowrap">
                  {copy.colDescription}
                </th>
                <th scope="col" className="w-20 px-2.5 py-3 text-right whitespace-nowrap">
                  {copy.colForks}
                </th>
                <th scope="col" className="w-28 px-3 py-3 text-right whitespace-nowrap">
                  {copy.colStars}
                </th>
                <th scope="col" className="w-32 px-3 py-3 text-right whitespace-nowrap">
                  {copy.colActions}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredItems.map((repo) => {
                const safeRepoUrl = sanitizeExternalUrl(repo.htmlUrl);
                const matchedProject = findCatalogProjectByRepo(catalogProjects, repo.fullName);
                const isTopThree = repo.rank <= 3;
                const langLicense = formatCompactLanguageLicenseSummary(
                  repo.language,
                  repo.license
                );
                const detectedLang = repo.description
                  ? detectDescriptionLanguage(repo.description)
                  : 'unknown';
                const needsTranslation = repo.description
                  ? needsDescriptionTranslation(repo.description, language)
                  : false;
                const isRowTranslating = translatingRowIds.has(repo.id);
                const descState = repo.description
                  ? resolveEffectiveRepoDescription({
                      repo,
                      targetLanguage: language,
                      translationsMap: activeTranslations,
                      matchedProject,
                      showOriginal: showOriginalIds.has(repo.id),
                    })
                  : null;

                return (
                  <tr
                    key={repo.id}
                    className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="w-12 px-2.5 py-3 text-right align-top">
                      <span
                        className={`font-mono text-xs sm:text-sm tabular-nums ${
                          isTopThree
                            ? 'font-bold text-amber-700 dark:text-amber-400'
                            : 'font-semibold text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        #{repo.rank}
                      </span>
                    </td>

                    <td className="min-w-[205px] max-w-[265px] px-3 py-3 align-top">
                      <div className="flex items-start gap-2.5">
                        {repo.ownerAvatarUrl && (
                          <img
                            src={repo.ownerAvatarUrl}
                            alt={`${repo.ownerLogin} avatar`}
                            referrerPolicy="no-referrer"
                            className="mt-0.5 h-6 w-6 shrink-0 rounded-md border border-slate-200 object-cover dark:border-slate-700"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          {safeRepoUrl ? (
                            <a
                              href={safeRepoUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={repo.fullName}
                              className="block truncate font-mono text-xs sm:text-sm font-semibold text-slate-900 hover:text-blue-700 hover:underline dark:text-white dark:hover:text-blue-400"
                            >
                              {repo.fullName}
                            </a>
                          ) : (
                            <span
                              title={repo.fullName}
                              className="block truncate font-mono text-xs sm:text-sm font-semibold text-slate-900 dark:text-white"
                            >
                              {repo.fullName}
                            </span>
                          )}
                          {repo.topics.length > 0 && (
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              {repo.topics.slice(0, 2).map((topic) => (
                                <span
                                  key={topic}
                                  className="inline-block max-w-[100px] truncate rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300"
                                >
                                  {topic}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    <td
                      data-testid="repo-lang-license-cell"
                      className="w-24 px-2.5 py-3 align-top text-xs"
                    >
                      <div
                        title={langLicense.languageFull}
                        className="truncate font-medium text-slate-700 dark:text-slate-200"
                      >
                        {langLicense.languageShort}
                      </div>
                      <div
                        title={langLicense.licenseFull}
                        className="mt-0.5 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400"
                      >
                        {langLicense.licenseShort}
                      </div>
                    </td>

                    <td
                      data-testid="repo-description-cell"
                      className="min-w-[260px] px-3 py-3 align-top"
                    >
                      {descState ? (
                        <div>
                          <p
                            data-testid="repo-description"
                            className="line-clamp-2 text-xs leading-relaxed text-slate-700 dark:text-slate-200"
                          >
                            {descState.text}
                          </p>
                          {(detectedLang !== 'unknown' || descState.hasTranslation) && (
                            <div className="mt-1 flex flex-wrap items-center gap-2">
                              {detectedLang !== 'unknown' && (
                                <span
                                  data-testid="repo-detected-lang"
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300"
                                >
                                  <span>
                                    {copy.detectedPrefix}: {detectedLanguageLabels[detectedLang]}
                                  </span>
                                  {descState.isTranslated && (
                                    <span className="text-blue-700 dark:text-blue-400">
                                      · {copy.translatedBadge}
                                    </span>
                                  )}
                                </span>
                              )}

                              {descState.hasTranslation ? (
                                <button
                                  type="button"
                                  onClick={() => toggleOriginalForRepo(repo.id)}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline dark:text-blue-400"
                                >
                                  <Languages className="h-3 w-3" aria-hidden="true" />
                                  <span>
                                    {descState.isTranslated
                                      ? copy.showOriginal
                                      : copy.showTranslated}
                                  </span>
                                </button>
                              ) : (
                                needsTranslation && (
                                  <button
                                    type="button"
                                    disabled={isRowTranslating}
                                    onClick={() => void handleQuickTranslateRow(repo)}
                                    className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline disabled:opacity-60 dark:text-blue-400"
                                  >
                                    {isRowTranslating ? (
                                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                                    ) : (
                                      <Zap className="h-3 w-3" aria-hidden="true" />
                                    )}
                                    <span>{copy.quickTranslateRow}</span>
                                  </button>
                                )
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400 dark:text-slate-500">—</span>
                      )}
                    </td>

                    <td className="w-20 px-2.5 py-3 text-right align-top font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
                        <GitFork className="h-3 w-3 text-slate-400" aria-hidden="true" />
                        <span>{formatCompactCount(repo.forks)}</span>
                      </span>
                    </td>

                    <td className="w-28 px-3 py-3 text-right align-top font-mono text-xs sm:text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                      <span className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
                        <Star className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                        <span>{repo.stars.toLocaleString()}</span>
                      </span>
                    </td>

                    <td className="w-32 px-3 py-3 text-right align-top">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {matchedProject && (
                          <button
                            type="button"
                            onClick={() => onOpenDetail(matchedProject)}
                            className="shrink-0 whitespace-nowrap rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300"
                          >
                            {copy.openInVibeAtlas}
                          </button>
                        )}
                        {safeRepoUrl && (
                          <a
                            href={safeRepoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`${repo.fullName} ${copy.openGithub}`}
                            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <span>{copy.openGithub}</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
