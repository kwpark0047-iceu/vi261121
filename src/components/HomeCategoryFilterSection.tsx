import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { ArrowRight, RotateCcw, SlidersHorizontal } from 'lucide-react';
import type {
  AppLanguage,
  CatalogProject,
  OwnershipClaimRecord,
  SearchFilters,
} from '../types/vibeatlas';
import { UI_STRINGS } from '../data/i18n';
import {
  HOME_CATEGORY_FILTERS,
  buildDiscoverPatchForHomeCategory,
  buildHomeSpotlightPool,
  computeHomeCategoryCounts,
  filterHomeSpotlightProjects,
  type HomeCategoryFilterId,
  type HomeSpotlightMode,
} from '../lib/homeCategoryFilter';
import type { CatalogHighlightContext } from '../lib/projectHighlightBadges';
import { playUiSound } from '../lib/soundEffects';
import type { EngagementTrendingInfo } from '../lib/trendingEngagement';
import type { TrendingProjectInfo } from '../lib/trendingStars';
import { PastelCategoryIcon } from './PastelCategoryIcon';
import { ProjectCard } from './ProjectCard';

interface HomeCategoryFilterSectionProps {
  language: AppLanguage;
  projects: ReadonlyArray<CatalogProject>;
  likedIds: Set<string>;
  bookmarkedIds: Set<string>;
  user: User | null;
  userClaims: ReadonlyArray<OwnershipClaimRecord>;
  engagementTrendingScores: Map<string, number>;
  engagementTrendingMap: Map<string, EngagementTrendingInfo>;
  starTrendingMap: Map<string, TrendingProjectInfo>;
  highlightContext: CatalogHighlightContext;
  snapshotsByRepo: Record<string, Record<string, number>>;
  onOpenDetail: (project: CatalogProject) => void;
  onToggleLike: (project: CatalogProject) => void;
  onToggleBookmark: (project: CatalogProject) => void;
  onSearchAndDiscover: (patch: Partial<SearchFilters>) => void;
}

const MAX_GRID_CARDS = 6;

export function HomeCategoryFilterSection({
  language,
  projects,
  likedIds,
  bookmarkedIds,
  user,
  userClaims,
  engagementTrendingScores,
  engagementTrendingMap,
  starTrendingMap,
  highlightContext,
  snapshotsByRepo,
  onOpenDetail,
  onToggleLike,
  onToggleBookmark,
  onSearchAndDiscover,
}: HomeCategoryFilterSectionProps) {
  const [spotlightMode, setSpotlightMode] = useState<HomeSpotlightMode>('trending');
  const [selectedCategory, setSelectedCategory] = useState<HomeCategoryFilterId>('all');

  const homeCopy = UI_STRINGS[language].home;

  const spotlightPool = useMemo(
    () => buildHomeSpotlightPool(projects, spotlightMode, engagementTrendingScores),
    [projects, spotlightMode, engagementTrendingScores]
  );

  const categoryCounts = useMemo(
    () => computeHomeCategoryCounts(spotlightPool),
    [spotlightPool]
  );

  const { items: visibleProjects, totalMatched } = useMemo(
    () => filterHomeSpotlightProjects(spotlightPool, selectedCategory, MAX_GRID_CARDS),
    [spotlightPool, selectedCategory]
  );

  const activeCategoryOption =
    HOME_CATEGORY_FILTERS.find((opt) => opt.id === selectedCategory) ??
    HOME_CATEGORY_FILTERS[0];

  const handleSelectCategory = (categoryId: HomeCategoryFilterId) => {
    playUiSound('tap');
    setSelectedCategory((prev) =>
      prev === categoryId && categoryId !== 'all' ? 'all' : categoryId
    );
  };

  return (
    <section
      aria-label={homeCopy.categorySidebarTitle}
      data-testid="home-category-filter-section"
      className="mx-auto max-w-7xl px-4 sm:px-6"
    >
      {/* Top Toolbar: Mode Tabs + Active Count + Discover Link */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <PastelCategoryIcon role="trending" size="sm" animated={false} />
          <div
            role="tablist"
            aria-label="Discovery spotlight tabs"
            className="inline-flex rounded-2xl border border-slate-200/90 bg-white p-1 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
          >
            <button
              type="button"
              role="tab"
              aria-selected={spotlightMode === 'trending'}
              onClick={() => {
                playUiSound('tap');
                setSpotlightMode('trending');
              }}
              className={`shrink-0 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                spotlightMode === 'trending'
                  ? 'bg-slate-900 text-white shadow-xs dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {homeCopy.trendingTab}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={spotlightMode === 'new'}
              onClick={() => {
                playUiSound('tap');
                setSpotlightMode('new');
              }}
              className={`shrink-0 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                spotlightMode === 'new'
                  ? 'bg-slate-900 text-white shadow-xs dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {homeCopy.newlyLaunchedTab}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={spotlightMode === 'oss'}
              onClick={() => {
                playUiSound('tap');
                setSpotlightMode('oss');
              }}
              className={`shrink-0 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                spotlightMode === 'oss'
                  ? 'bg-slate-900 text-white shadow-xs dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {homeCopy.risingOssTab}
            </button>
          </div>

          {/* Unboxed Active Category & Count Readout */}
          <div
            data-testid="home-category-active-summary"
            className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300"
          >
            <span className="font-semibold text-slate-900 dark:text-white">
              {activeCategoryOption.labels[language]}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {totalMatched} {homeCopy.categoryGridCountSuffix}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {selectedCategory !== 'all' && (
            <button
              type="button"
              data-testid="home-category-reset-btn"
              onClick={() => {
                playUiSound('tap');
                setSelectedCategory('all');
              }}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{homeCopy.categorySidebarReset}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              playUiSound('tap');
              onSearchAndDiscover(buildDiscoverPatchForHomeCategory(selectedCategory));
            }}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-blue-700 hover:underline dark:text-sky-300"
          >
            <span>
              {selectedCategory === 'all'
                ? homeCopy.viewAllDiscover
                : homeCopy.categoryDiscoverFiltered}
            </span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Mobile & Tablet Horizontal Category Filter Strip */}
      <div
        role="group"
        aria-label={homeCopy.categorySidebarTitle}
        data-testid="home-category-chips"
        className="mt-4 flex items-center gap-2 overflow-x-auto pb-1 lg:hidden"
      >
        {HOME_CATEGORY_FILTERS.map((option) => {
          const isActive = selectedCategory === option.id;
          const count = categoryCounts[option.id] ?? 0;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={isActive}
              data-testid={`home-category-chip-${option.id}`}
              onClick={() => handleSelectCategory(option.id)}
              className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                isActive
                  ? 'border-slate-900 bg-slate-900 text-white shadow-xs dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                  : 'border-slate-200/90 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-800/80'
              }`}
            >
              {option.id !== 'all' && (
                <PastelCategoryIcon
                  contentType={option.contentTypeIcon}
                  size="xs"
                  animated={false}
                />
              )}
              <span>{option.labels[language]}</span>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  isActive
                    ? 'text-slate-300 dark:text-slate-600'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Desktop Sidebar + Project Grid Layout */}
      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Desktop Category Filter Sidebar */}
        <aside
          aria-label={homeCopy.categorySidebarTitle}
          data-testid="home-category-sidebar"
          className="hidden rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs lg:col-span-3 lg:block dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="mb-2.5 flex items-center justify-between px-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
              <SlidersHorizontal className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <span>{homeCopy.categorySidebarTitle}</span>
            </div>
            {selectedCategory !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  playUiSound('tap');
                  setSelectedCategory('all');
                }}
                className="text-[11px] font-semibold text-blue-700 hover:underline dark:text-sky-400"
              >
                {homeCopy.categorySidebarReset}
              </button>
            )}
          </div>

          <nav aria-label={homeCopy.categorySidebarTitle} className="space-y-1">
            {HOME_CATEGORY_FILTERS.map((option) => {
              const isActive = selectedCategory === option.id;
              const count = categoryCounts[option.id] ?? 0;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={isActive}
                  data-testid={`home-category-nav-${option.id}`}
                  onClick={() => handleSelectCategory(option.id)}
                  className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    isActive
                      ? 'bg-slate-900 text-white shadow-xs dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {option.id !== 'all' ? (
                      <PastelCategoryIcon
                        contentType={option.contentTypeIcon}
                        size="xs"
                        animated={false}
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[10px] font-bold ${
                          isActive
                            ? 'bg-white/15 text-white dark:bg-slate-900/15 dark:text-slate-900'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        *
                      </span>
                    )}
                    <span className="truncate">{option.labels[language]}</span>
                  </span>
                  <span
                    className={`shrink-0 font-mono text-[11px] tabular-nums ${
                      isActive
                        ? 'text-slate-300 dark:text-slate-600'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Filtered Project Grid */}
        <div className="lg:col-span-9" data-testid="home-category-project-grid">
          {visibleProjects.length > 0 ? (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {visibleProjects.map((proj) => (
                <ProjectCard
                  key={proj.id}
                  project={proj}
                  language={language}
                  isLiked={likedIds.has(proj.id)}
                  isBookmarked={bookmarkedIds.has(proj.id)}
                  authRequired={!user}
                  trendingInfo={starTrendingMap.get(proj.id)}
                  engagementTrending={engagementTrendingMap.get(proj.id)}
                  highlightContext={highlightContext}
                  makerClaims={userClaims}
                  starSnapshots={
                    proj.githubRepo
                      ? snapshotsByRepo[proj.githubRepo.toLowerCase()]
                      : undefined
                  }
                  onOpenDetail={onOpenDetail}
                  onToggleLike={onToggleLike}
                  onToggleBookmark={onToggleBookmark}
                />
              ))}
            </div>
          ) : (
            <div
              data-testid="home-category-empty-state"
              className="flex flex-col items-center justify-center rounded-2xl border border-slate-200/90 bg-white px-6 py-12 text-center shadow-2xs dark:border-slate-800 dark:bg-slate-900"
            >
              <PastelCategoryIcon
                contentType={activeCategoryOption.contentTypeIcon}
                size="lg"
                animated={false}
              />
              <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-white">
                {homeCopy.categoryGridEmptyTitle}
              </h3>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {homeCopy.categoryGridEmptyBody}
              </p>
              <button
                type="button"
                onClick={() => {
                  playUiSound('tap');
                  setSelectedCategory('all');
                }}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{homeCopy.categorySidebarReset}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
