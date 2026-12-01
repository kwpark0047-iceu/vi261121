import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bookmark,
  Globe2,
  Heart,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  ActivePage,
  AppLanguage,
  CatalogProject,
  ContentType,
  OwnershipClaimRecord,
  ProjectActivityRecord,
  ProjectCommentRecord,
} from '../types/vibeatlas';
import { CONTENT_TYPE_LABELS, UI_STRINGS } from '../data/i18n';
import { groupCommentsByProjectId } from '../lib/projectComments';
import { computeCatalogHighlightContext } from '../lib/projectHighlightBadges';
import {
  isRegisteredSiteProject,
  selectRegisteredSiteProjects,
  type SubmittedProjectsSortOption,
} from '../lib/submittedProjects';
import { playUiSound } from '../lib/soundEffects';
import { buildProjectShareUrl } from '../lib/submissionPromotion';
import { selectTrendingByEngagement7d } from '../lib/trendingEngagement';
import { loadAllStarSnapshots, selectTrendingProjects7d } from '../lib/trendingStars';
import { ProjectCard } from './ProjectCard';
import { ProjectCommentsSection } from './ProjectCommentsSection';
import { copyShareTextSafely, ProjectShareInlinePanel } from './ProjectShareInlinePanel';

interface SubmittedProjectsPageProps {
  language: AppLanguage;
  projects: ReadonlyArray<CatalogProject>;
  likedIds: Set<string>;
  bookmarkedIds: Set<string>;
  authRequired?: boolean;
  user: User | null;
  isAdmin?: boolean;
  userClaims?: ReadonlyArray<OwnershipClaimRecord>;
  recentActivities?: ReadonlyArray<ProjectActivityRecord>;
  comments: ReadonlyArray<ProjectCommentRecord>;
  likedCommentIds: ReadonlySet<string>;
  firestoreLikedCommentIds: ReadonlySet<string>;
  optimisticCommentLikes?: ReadonlyMap<string, boolean>;
  snapshotRevision?: number;
  onOpenDetail: (project: CatalogProject) => void;
  onToggleLike: (project: CatalogProject) => void;
  onToggleBookmark: (project: CatalogProject) => void;
  onCreateComment: (project: Pick<CatalogProject, 'id' | 'slug' | 'name'>, body: string) => Promise<void>;
  onDeleteComment: (commentId: string) => Promise<void>;
  onToggleCommentLike: (comment: ProjectCommentRecord) => void;
  onSignIn: () => void;
  onRequireAuthForComment?: (projectName: string) => void;
  onNavigate: (page: ActivePage) => void;
}

const CONTENT_TYPE_ORDER: ContentType[] = [
  'web_app',
  'mobile_app',
  'ai_tool',
  'mcp_server',
  'ai_skill',
  'ai_agent',
  'template',
  'open_source',
];

export function SubmittedProjectsPage({
  language,
  projects,
  likedIds,
  bookmarkedIds,
  authRequired = false,
  user,
  isAdmin = false,
  userClaims = [],
  recentActivities = [],
  comments,
  likedCommentIds,
  firestoreLikedCommentIds,
  optimisticCommentLikes,
  snapshotRevision = 0,
  onOpenDetail,
  onToggleLike,
  onToggleBookmark,
  onCreateComment,
  onDeleteComment,
  onToggleCommentLike,
  onSignIn,
  onRequireAuthForComment,
  onNavigate,
}: SubmittedProjectsPageProps) {
  const [query, setQuery] = useState('');
  const [selectedType, setSelectedType] = useState<ContentType | 'all'>('all');
  const [sort, setSort] = useState<SubmittedProjectsSortOption>('recently_added');
  const [openPanelByProjectId, setOpenPanelByProjectId] = useState<
    Record<string, 'share' | 'comments' | null>
  >({});
  const [shareAutoCopiedId, setShareAutoCopiedId] = useState<string | null>(null);

  const copy = UI_STRINGS[language].submittedProjects;
  const typeLabels = CONTENT_TYPE_LABELS[language];

  const commentsByProjectId = useMemo(
    () => groupCommentsByProjectId(comments, 'newest'),
    [comments]
  );

  const handleToggleCardShare = (project: CatalogProject) => {
    setOpenPanelByProjectId((prev) => {
      const nextOpen = prev[project.id] === 'share' ? null : 'share';
      if (nextOpen === 'share') {
        const baseUrl =
          typeof window !== 'undefined' ? window.location.href : 'https://vibeatlas.app';
        void copyShareTextSafely(buildProjectShareUrl(baseUrl, project.slug)).then((copied) => {
          if (copied) setShareAutoCopiedId(project.id);
        });
        playUiSound('sparkle');
      } else {
        playUiSound('tap');
      }
      return { ...prev, [project.id]: nextOpen };
    });
  };

  const handleToggleCardComments = (project: CatalogProject) => {
    playUiSound('tap');
    setOpenPanelByProjectId((prev) => ({
      ...prev,
      [project.id]: prev[project.id] === 'comments' ? null : 'comments',
    }));
  };

  const registeredProjects = useMemo(
    () => projects.filter((proj) => isRegisteredSiteProject(proj)),
    [projects]
  );

  const selection = useMemo(
    () =>
      selectRegisteredSiteProjects(registeredProjects, {
        q: query,
        type: selectedType,
        sort,
      }),
    [registeredProjects, query, selectedType, sort]
  );

  const highlightContext = useMemo(
    () => computeCatalogHighlightContext(registeredProjects),
    [registeredProjects, snapshotRevision]
  );

  const engagementTrendingMap = useMemo(
    () =>
      selectTrendingByEngagement7d(registeredProjects, {
        activities: recentActivities,
        maxBadges: 3,
      }),
    [registeredProjects, recentActivities]
  );

  const snapshotsByRepo = useMemo(
    () => loadAllStarSnapshots(),
    [registeredProjects, snapshotRevision]
  );

  const starTrendingMap = useMemo(
    () => selectTrendingProjects7d(registeredProjects, { maxBadges: 3, snapshotsByRepo }),
    [registeredProjects, snapshotsByRepo]
  );

  const hasActiveFilter = Boolean(query.trim()) || selectedType !== 'all';

  return (
    <div
      data-testid="submitted-projects-page"
      className="mx-auto max-w-7xl px-4 py-8 sm:px-6"
    >
      {/* Golden Hero Header */}
      <div className="rounded-2xl border border-amber-300/80 bg-gradient-to-br from-amber-50/90 via-yellow-50/60 to-white p-5 shadow-xs sm:p-6 dark:border-amber-700/60 dark:from-amber-950/30 dark:via-slate-900 dark:to-slate-950">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/90 bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 shadow-2xs">
              <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{copy.badgeLabel}</span>
            </span>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
              {copy.title}
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {copy.subtitle}
            </p>
            <p className="mt-2 text-xs text-amber-800/90 dark:text-amber-300/90">
              {copy.registeredOnlyNotice}
            </p>
          </div>

          <motion.button
            type="button"
            data-testid="submitted-projects-cta-btn"
            whileHover={{ y: -1, scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => {
              playUiSound('tap');
              onNavigate('submit');
            }}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 sm:text-sm"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
            <span>{copy.submitCtaButton}</span>
          </motion.button>
        </div>

        {/* Summary KPI Strip */}
        <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-amber-200/80 pt-4 sm:grid-cols-4 dark:border-amber-800/50">
          <div className="rounded-xl border border-amber-200/80 bg-white/85 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/90">
            <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {copy.kpiTotalLabel}
            </dt>
            <dd
              data-testid="submitted-projects-total-kpi"
              className="mt-0.5 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white"
            >
              {selection.totalRegistered.toLocaleString()}
            </dd>
          </div>

          <div className="rounded-xl border border-amber-200/80 bg-white/85 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/90">
            <dt className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <Globe2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>{copy.kpiDemoReadyLabel}</span>
            </dt>
            <dd className="mt-0.5 font-mono text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {selection.demoReadyCount.toLocaleString()}
            </dd>
          </div>

          <div className="rounded-xl border border-amber-200/80 bg-white/85 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/90">
            <dt className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <Heart className="h-3 w-3 text-rose-600 dark:text-rose-400" aria-hidden="true" />
              <span>{copy.kpiTotalLikesLabel}</span>
            </dt>
            <dd className="mt-0.5 font-mono text-xl font-bold tabular-nums text-rose-700 dark:text-rose-400">
              {selection.totalLikes.toLocaleString()}
            </dd>
          </div>

          <div className="rounded-xl border border-amber-200/80 bg-white/85 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/90">
            <dt className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <Bookmark className="h-3 w-3 text-blue-600 dark:text-sky-400" aria-hidden="true" />
              <span>{copy.kpiTotalBookmarksLabel}</span>
            </dt>
            <dd className="mt-0.5 font-mono text-xl font-bold tabular-nums text-blue-700 dark:text-sky-400">
              {selection.totalBookmarks.toLocaleString()}
            </dd>
          </div>
        </dl>
      </div>

      {/* Filter & Search Bar */}
      <div className="mt-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-[240px] flex-1 items-center gap-2 rounded-xl border border-slate-300 bg-white py-1 pl-3 pr-1.5 dark:border-slate-700 dark:bg-slate-950">
            <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              data-testid="submitted-projects-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={copy.searchPlaceholder}
              aria-label={copy.searchPlaceholder}
              className="w-full bg-transparent py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
            />
            {query && (
              <button
                type="button"
                aria-label={UI_STRINGS[language].nav.searchClear}
                onClick={() => setQuery('')}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="submitted-sort-select" className="sr-only">
              {copy.sortLabel}
            </label>
            <select
              id="submitted-sort-select"
              data-testid="submitted-projects-sort-select"
              value={sort}
              onChange={(e) => setSort(e.target.value as SubmittedProjectsSortOption)}
              className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="recently_added">{copy.sortRecentAdded}</option>
              <option value="recently_updated">{copy.sortRecentUpdated}</option>
              <option value="most_likes">{copy.sortMostLikes}</option>
              <option value="most_bookmarks">{copy.sortMostBookmarks}</option>
              <option value="most_starred">{copy.sortMostStars}</option>
            </select>
          </div>
        </div>

        {/* Content Type Filter Pills */}
        <div
          role="tablist"
          aria-label={copy.title}
          className="flex items-center gap-1.5 overflow-x-auto pb-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedType === 'all'}
            onClick={() => {
              playUiSound('tap');
              setSelectedType('all');
            }}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
              selectedType === 'all'
                ? 'border-amber-500 bg-amber-300 text-slate-950 shadow-2xs'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <span>{copy.allTypesTab}</span>
            <span className="font-mono text-[11px] tabular-nums opacity-80">
              ({selection.totalRegistered})
            </span>
          </button>

          {CONTENT_TYPE_ORDER.map((typeKey) => {
            const count = selection.typeCounts[typeKey];
            const active = selectedType === typeKey;
            return (
              <button
                key={typeKey}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  playUiSound('tap');
                  setSelectedType(typeKey);
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-amber-500 bg-amber-300 font-semibold text-slate-950 shadow-2xs'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <span>{typeLabels[typeKey]}</span>
                <span className="font-mono text-[11px] tabular-nums opacity-75">({count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Results Count */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
        <span data-testid="submitted-projects-count" className="font-medium tabular-nums">
          {selection.items.length} {copy.showingAllSuffix}
        </span>
        {authRequired && (
          <span className="font-medium text-amber-800 dark:text-amber-300">
            {UI_STRINGS[language].authGate.likeSignInBadge}
          </span>
        )}
      </div>

      {/* All Registered Projects Grid (no pagination cutoff) */}
      <div className="mt-4">
        {selection.totalRegistered === 0 ? (
          <div
            data-testid="submitted-projects-empty"
            className="rounded-2xl border border-dashed border-amber-300 bg-white p-10 text-center dark:border-amber-800/70 dark:bg-slate-900"
          >
            <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
              <Sparkles className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="mt-3 text-base font-bold text-slate-900 dark:text-white">
              {copy.emptyTitle}
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400">
              {copy.emptyBody}
            </p>
            <button
              type="button"
              onClick={() => {
                playUiSound('tap');
                onNavigate('submit');
              }}
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{copy.submitCtaButton}</span>
            </button>
          </div>
        ) : selection.items.length === 0 ? (
          <div
            data-testid="submitted-projects-empty-filtered"
            className="rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {copy.emptyFilteredTitle}
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400">
              {copy.emptyFilteredBody}
            </p>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSelectedType('all');
                }}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{copy.resetFilterButton}</span>
              </button>
            )}
          </div>
        ) : (
          <div
            data-testid="submitted-projects-grid"
            className="grid grid-cols-1 items-start gap-5 md:grid-cols-2 lg:grid-cols-3"
          >
            {selection.items.map((proj) => {
              const activePanel = openPanelByProjectId[proj.id] ?? null;
              const projectComments = commentsByProjectId.get(proj.id) ?? [];

              return (
                <ProjectCard
                  key={proj.id}
                  project={proj}
                  language={language}
                  isLiked={likedIds.has(proj.id)}
                  isBookmarked={bookmarkedIds.has(proj.id)}
                  authRequired={authRequired}
                  trendingInfo={starTrendingMap.get(proj.id)}
                  engagementTrending={engagementTrendingMap.get(proj.id)}
                  highlightContext={highlightContext}
                  makerClaims={userClaims}
                  showStarSparkline
                  starSnapshots={
                    proj.githubRepo
                      ? snapshotsByRepo[proj.githubRepo.toLowerCase()]
                      : undefined
                  }
                  commentsCount={projectComments.length}
                  isShareOpen={activePanel === 'share'}
                  isCommentsOpen={activePanel === 'comments'}
                  onToggleShare={handleToggleCardShare}
                  onToggleComments={handleToggleCardComments}
                  onOpenDetail={onOpenDetail}
                  onToggleLike={onToggleLike}
                  onToggleBookmark={onToggleBookmark}
                  expandedFooter={
                    activePanel === 'share' ? (
                      <ProjectShareInlinePanel
                        project={proj}
                        language={language}
                        initialCopiedLink={shareAutoCopiedId === proj.id}
                        onClose={() =>
                          setOpenPanelByProjectId((prev) => ({ ...prev, [proj.id]: null }))
                        }
                      />
                    ) : activePanel === 'comments' ? (
                      <ProjectCommentsSection
                        project={proj}
                        language={language}
                        user={user}
                        isAdmin={isAdmin}
                        comments={projectComments}
                        likedCommentIds={likedCommentIds}
                        firestoreLikedCommentIds={firestoreLikedCommentIds}
                        optimisticCommentLikes={optimisticCommentLikes}
                        variant="card"
                        onCreateComment={onCreateComment}
                        onDeleteComment={onDeleteComment}
                        onToggleCommentLike={onToggleCommentLike}
                        onSignIn={onSignIn}
                        onRequireAuthForComment={onRequireAuthForComment}
                      />
                    ) : null
                  }
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
