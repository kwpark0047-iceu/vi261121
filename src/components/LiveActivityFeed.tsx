import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowUpRight,
  Bookmark,
  Clock,
  Heart,
  Pause,
  Play,
  Radio,
  Rocket,
} from 'lucide-react';
import type {
  AppLanguage,
  CatalogProject,
  ProjectActivityRecord,
} from '../types/vibeatlas';
import { PLATFORM_LABELS, UI_STRINGS } from '../data/i18n';
import { formatActivityTimestamp } from '../lib/communityActivity';
import {
  buildPlatformActivityFeed,
  detectNewlyArrivedFeedIds,
  type PlatformFeedItemType,
} from '../lib/recentPlatformFeed';
import { playUiSound } from '../lib/soundEffects';
import { PastelCategoryIcon } from './PastelCategoryIcon';

export interface LiveActivityFeedProps {
  language: AppLanguage;
  projects: ReadonlyArray<CatalogProject>;
  firestoreActivities?: ReadonlyArray<ProjectActivityRecord>;
  localActivities?: ReadonlyArray<ProjectActivityRecord>;
  onOpenDetail: (project: CatalogProject) => void;
}

const ENTRY_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function LiveActivityFeed({
  language,
  projects,
  firestoreActivities = [],
  localActivities = [],
  onOpenDetail,
}: LiveActivityFeedProps) {
  const homeCopy = UI_STRINGS[language].home;
  const prefersReducedMotion = useReducedMotion();

  const [filterType, setFilterType] = useState<'all' | PlatformFeedItemType>('all');
  const [isUserPaused, setIsUserPaused] = useState(false);
  const [isHoverPaused, setIsHoverPaused] = useState(false);
  const [isFocusPaused, setIsFocusPaused] = useState(false);
  const [freshIds, setFreshIds] = useState<Set<string>>(() => new Set());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const scrollRemainderRef = useRef(0);
  const prevIdsRef = useRef<Set<string> | null>(null);
  const prevFilterRef = useRef<'all' | PlatformFeedItemType>(filterType);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
    return () => window.clearInterval(intervalId);
  }, []);

  const feed = useMemo(
    () =>
      buildPlatformActivityFeed({
        projects,
        firestoreActivities,
        localActivities,
        filterType,
        limit: 24,
        nowMs,
      }),
    [projects, firestoreActivities, localActivities, filterType, nowMs]
  );

  const projectById = useMemo(() => {
    const map = new Map<string, CatalogProject>();
    for (const p of projects) {
      map.set(p.id, p);
      map.set(p.slug, p);
    }
    return map;
  }, [projects]);

  const filterTabs: Array<{
    id: 'all' | PlatformFeedItemType;
    label: string;
    count: number;
  }> = [
    { id: 'all', label: homeCopy.recentActivityFilterAll, count: feed.counts.all },
    {
      id: 'submission',
      label: homeCopy.recentActivityFilterSubmissions,
      count: feed.counts.submission,
    },
    { id: 'like', label: homeCopy.recentActivityFilterLikes, count: feed.counts.like },
    {
      id: 'bookmark',
      label: homeCopy.recentActivityFilterBookmarks,
      count: feed.counts.bookmark,
    },
  ];

  // Detect newly arrived real-time interactions (ignore baseline mount & pure tab switches)
  useEffect(() => {
    const currentIds = new Set(feed.items.map((item) => item.id));
    if (prevFilterRef.current !== filterType) {
      prevFilterRef.current = filterType;
      prevIdsRef.current = currentIds;
      return;
    }

    const newlyArrived = detectNewlyArrivedFeedIds(prevIdsRef.current, feed.items);
    prevIdsRef.current = currentIds;

    if (newlyArrived.length === 0) return;

    const viewportEl = viewportRef.current;
    if (viewportEl) {
      viewportEl.scrollTop = 0;
      scrollRemainderRef.current = 0;
    }

    setFreshIds((prev) => {
      const next = new Set(prev);
      for (const id of newlyArrived) next.add(id);
      return next;
    });

    const timer = window.setTimeout(() => {
      setFreshIds((prev) => {
        if (prev.size === 0) return prev;
        const next = new Set(prev);
        for (const id of newlyArrived) next.delete(id);
        return next;
      });
    }, 2600);

    return () => window.clearTimeout(timer);
  }, [feed.items, filterType]);

  // Continuous gentle vertical auto-scroll with automatic pause on hover, focus, fresh arrivals, or reduced-motion
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || feed.items.length <= 4) return;
    if (isUserPaused || isHoverPaused || isFocusPaused || prefersReducedMotion || freshIds.size > 0) {
      return;
    }

    let rafId = 0;
    let lastTs = 0;
    const pixelsPerSecond = 22;

    const step = (ts: number) => {
      if (lastTs > 0 && el.scrollHeight > el.clientHeight + 4) {
        const dt = Math.min(100, ts - lastTs);
        scrollRemainderRef.current += (dt * pixelsPerSecond) / 1000;
        const wholePx = Math.floor(scrollRemainderRef.current);
        if (wholePx >= 1) {
          scrollRemainderRef.current -= wholePx;
          if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) {
            el.scrollTop = 0;
          } else {
            el.scrollTop += wholePx;
          }
        }
      }
      lastTs = ts;
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    feed.items.length,
    filterType,
    isUserPaused,
    isHoverPaused,
    isFocusPaused,
    prefersReducedMotion,
    freshIds.size,
  ]);

  const autoScrollActive =
    !isUserPaused &&
    !isHoverPaused &&
    !isFocusPaused &&
    !prefersReducedMotion &&
    freshIds.size === 0 &&
    feed.items.length > 4;

  const itemInitial = prefersReducedMotion
    ? { opacity: 0 }
    : { opacity: 0, y: -14, scale: 0.98 };
  const itemExit = prefersReducedMotion
    ? { opacity: 0 }
    : { opacity: 0, y: 8, scale: 0.985 };

  return (
    <section
      id="live-activity-feed"
      aria-labelledby="live-activity-feed-heading"
      data-testid="live-activity-feed"
      data-autoscroll={autoScrollActive ? 'running' : 'paused'}
      className="mx-auto max-w-7xl px-4 sm:px-6"
    >
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        {/* Header Bar */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <PastelCategoryIcon role="activity" size="md" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <h2
                  id="live-activity-feed-heading"
                  className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl dark:text-white"
                >
                  {homeCopy.recentActivityTitle}
                </h2>
                <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                  <Radio className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{homeCopy.recentActivityLiveLabel}</span>
                </span>
                <span className="font-mono text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">
                  · {feed.counts.all} {homeCopy.recentActivityLiveCountSuffix}
                </span>
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500 sm:text-sm dark:text-slate-400">
                {homeCopy.recentActivitySubtitle}
              </p>
            </div>
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <div
              role="tablist"
              aria-label={homeCopy.recentActivityTitle}
              className="flex w-full max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-slate-100 p-1 sm:w-auto dark:border-slate-800 dark:bg-slate-950"
            >
              {filterTabs.map((tab) => {
                const isActive = filterType === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    data-testid={`live-feed-tab-${tab.id}`}
                    aria-selected={isActive}
                    onClick={() => {
                      playUiSound('tap');
                      setFilterType(tab.id);
                      if (viewportRef.current) {
                        viewportRef.current.scrollTop = 0;
                        scrollRemainderRef.current = 0;
                      }
                    }}
                    className={`relative inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-semibold transition-colors sm:gap-1.5 sm:px-2.5 ${
                      isActive
                        ? 'text-slate-900 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="live-activity-active-tab"
                        transition={
                          prefersReducedMotion
                            ? { duration: 0.05 }
                            : { type: 'spring', stiffness: 420, damping: 32 }
                        }
                        className="absolute inset-0 rounded-lg bg-white shadow-xs dark:bg-slate-800"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                    <span
                      className={`relative z-10 font-mono text-[11px] tabular-nums ${
                        isActive
                          ? 'text-blue-700 dark:text-sky-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <motion.button
              type="button"
              whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
              aria-pressed={!isUserPaused}
              onClick={() => {
                playUiSound('tap');
                setIsUserPaused((prev) => !prev);
              }}
              data-testid="live-activity-scroll-toggle"
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                !isUserPaused
                  ? 'border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-300 dark:hover:bg-sky-950'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {isUserPaused ? (
                <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Pause className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>
                {isUserPaused
                  ? homeCopy.recentActivityAutoScrollPaused
                  : homeCopy.recentActivityAutoScrollOn}
              </span>
            </motion.button>
          </div>
        </div>

        {/* Scrolling Animated Feed Container */}
        {feed.items.length === 0 ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.2 }}
            data-testid="live-activity-empty"
            className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center dark:border-slate-800 dark:bg-slate-950/40"
          >
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              {homeCopy.recentActivityEmptyTitle}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {homeCopy.recentActivityEmptyBody}
            </p>
            {filterType !== 'all' && (
              <button
                type="button"
                onClick={() => setFilterType('all')}
                className="mt-3 inline-flex items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {homeCopy.recentActivityShowAllButton}
              </button>
            )}
          </motion.div>
        ) : (
          <div
            ref={viewportRef}
            data-testid="live-activity-viewport"
            onMouseEnter={() => setIsHoverPaused(true)}
            onMouseLeave={() => setIsHoverPaused(false)}
            onFocusCapture={() => setIsFocusPaused(true)}
            onBlurCapture={() => setIsFocusPaused(false)}
            className="mt-4 h-[296px] overflow-y-auto overflow-x-hidden rounded-2xl border border-slate-100 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-950/50"
          >
            <ol
              data-testid="live-activity-list"
              aria-live="polite"
              className="relative m-0 list-none divide-y divide-slate-100 p-0 dark:divide-slate-800/80"
            >
              <AnimatePresence initial={false} mode="popLayout">
                {feed.items.map((item) => {
                  const targetProject =
                    projectById.get(item.projectId) ?? projectById.get(item.projectSlug);
                  const isFreshArrival = freshIds.has(item.id);

                  const rawActor = item.actorName.trim();
                  const actorDisplay =
                    rawActor && rawActor !== 'Guest'
                      ? rawActor
                      : item.deltaCount
                        ? homeCopy.recentActivityCommunityActor
                        : homeCopy.recentActivityGuestActor;

                  let actionVerb = homeCopy.recentActivityActionLiked;
                  let typeLabel = homeCopy.recentActivityFilterLikes;
                  let iconEl = (
                    <Heart
                      className="h-3.5 w-3.5 text-rose-600 dark:text-rose-300"
                      aria-hidden="true"
                    />
                  );
                  let iconBoxClass =
                    'bg-rose-100/90 ring-1 ring-inset ring-rose-200/80 dark:bg-rose-950/70 dark:ring-rose-800/70';

                  if (item.type === 'submission') {
                    actionVerb = homeCopy.recentActivityActionSubmitted;
                    typeLabel = homeCopy.recentActivityFilterSubmissions;
                    iconEl = (
                      <Rocket
                        className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-300"
                        aria-hidden="true"
                      />
                    );
                    iconBoxClass =
                      'bg-emerald-100/90 ring-1 ring-inset ring-emerald-200/80 dark:bg-emerald-950/70 dark:ring-emerald-800/70';
                  } else if (item.type === 'bookmark') {
                    actionVerb = homeCopy.recentActivityActionBookmarked;
                    typeLabel = homeCopy.recentActivityFilterBookmarks;
                    iconEl = (
                      <Bookmark
                        className="h-3.5 w-3.5 text-sky-700 dark:text-sky-300"
                        aria-hidden="true"
                      />
                    );
                    iconBoxClass =
                      'bg-sky-100/90 ring-1 ring-inset ring-sky-200/80 dark:bg-sky-950/70 dark:ring-sky-800/70';
                  }

                  return (
                    <motion.li
                      key={item.id}
                      layout="position"
                      initial={itemInitial}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={itemExit}
                      transition={{
                        duration: prefersReducedMotion ? 0.1 : 0.24,
                        ease: ENTRY_EASE,
                        layout: {
                          duration: prefersReducedMotion ? 0.1 : 0.22,
                          ease: ENTRY_EASE,
                        },
                      }}
                      data-testid={`live-activity-item-${item.type}`}
                      data-fresh={isFreshArrival ? 'true' : 'false'}
                      className={`relative flex min-h-[58px] items-center justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-white dark:hover:bg-slate-900/80 ${
                        isFreshArrival
                          ? 'bg-sky-50/80 dark:bg-sky-950/35'
                          : item.isLiveEvent
                            ? 'bg-sky-50/40 dark:bg-sky-950/15'
                            : ''
                      }`}
                    >
                      {isFreshArrival && !prefersReducedMotion && (
                        <motion.span
                          aria-hidden="true"
                          initial={{ opacity: 0.75 }}
                          animate={{ opacity: 0 }}
                          transition={{ duration: 2.2, ease: 'easeOut' }}
                          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-sky-200/35 via-emerald-100/25 to-transparent dark:from-sky-500/15 dark:via-emerald-500/10"
                        />
                      )}

                      <div className="relative z-10 flex min-w-0 flex-1 items-start gap-3 overflow-hidden">
                        <span
                          className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-2xl ${iconBoxClass}`}
                        >
                          {iconEl}
                        </span>

                        <div className="min-w-0 flex-1 overflow-hidden">
                          <p className="line-clamp-2 break-words text-xs leading-snug text-slate-700 sm:truncate sm:text-sm dark:text-slate-200">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {actorDisplay}
                            </span>{' '}
                            <span className="text-slate-600 dark:text-slate-300">{actionVerb}</span>{' '}
                            <button
                              type="button"
                              disabled={!targetProject}
                              onClick={() => targetProject && onOpenDetail(targetProject)}
                              className="inline break-words text-left font-semibold text-blue-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-blue-400"
                            >
                              {item.projectName}
                            </button>
                          </p>

                          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span>{typeLabel}</span>
                            {typeof item.deltaCount === 'number' && item.deltaCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono font-medium tabular-nums text-slate-700 dark:text-slate-300">
                                  +{item.deltaCount} {homeCopy.recentActivityDeltaSuffix}
                                </span>
                              </>
                            )}
                            {item.platformKey && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{PLATFORM_LABELS[item.platformKey]}</span>
                              </>
                            )}
                            {item.isLiveEvent && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                  {homeCopy.recentActivityLiveLabel}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="relative z-10 flex shrink-0 items-center gap-2.5">
                        <time
                          dateTime={item.timestampIso}
                          title={item.timestampIso}
                          className="inline-flex items-center gap-1 whitespace-nowrap font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400"
                        >
                          <Clock className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                          <span>{formatActivityTimestamp(item.timestampIso, language, nowMs)}</span>
                        </time>

                        {targetProject && (
                          <motion.button
                            type="button"
                            whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                            onClick={() => onOpenDetail(targetProject)}
                            aria-label={`${homeCopy.recentActivityOpenProject}: ${item.projectName}`}
                            className="hidden shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-blue-300 hover:text-blue-700 sm:inline-flex dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-blue-700 dark:hover:text-blue-400"
                          >
                            <span>{homeCopy.recentActivityOpenProject}</span>
                            <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                          </motion.button>
                        )}
                      </div>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ol>
          </div>
        )}
      </div>
    </section>
  );
}
