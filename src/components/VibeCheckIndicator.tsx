import { useMemo } from 'react';
import { Activity, Flame, GitCommitHorizontal, Heart, Sparkles, TrendingUp } from 'lucide-react';
import type {
  AppLanguage,
  CatalogProject,
  GitHubRecentActivityPayload,
  GitHubRepoMetadata,
  ProjectActivityRecord,
} from '../types/vibeatlas';
import { UI_STRINGS } from '../data/i18n';
import { formatStarVelocityRate } from '../lib/githubMaintenance';
import {
  calculateVibeCheckScore,
  type VibeCheckRepoActivityStatus,
  type VibeCheckTier,
  type VibeCheckVelocityStatus,
} from '../lib/vibeCheck';

interface VibeCheckIndicatorProps {
  project: CatalogProject;
  allProjects: ReadonlyArray<CatalogProject>;
  repoMetadata?: GitHubRepoMetadata | null;
  recentActivity?: GitHubRecentActivityPayload | null;
  activities: ReadonlyArray<ProjectActivityRecord>;
  isLiked: boolean;
  snapshotRevision?: number;
  language: AppLanguage;
}

const TIER_STYLES: Record<
  VibeCheckTier,
  {
    container: string;
    scoreBox: string;
    scoreText: string;
    badge: string;
    barText: string;
  }
> = {
  trending: {
    container:
      'border-amber-300/90 bg-gradient-to-br from-amber-50/75 via-white to-orange-50/40 dark:border-amber-800/70 dark:from-amber-950/30 dark:via-slate-900/90 dark:to-orange-950/20',
    scoreBox:
      'border-amber-300 bg-amber-100/80 dark:border-amber-700/80 dark:bg-amber-950/70',
    scoreText: 'text-amber-800 dark:text-amber-300',
    badge:
      'border-orange-300 bg-orange-100/90 text-orange-900 dark:border-orange-700/80 dark:bg-orange-950/70 dark:text-orange-200',
    barText: 'text-amber-500 dark:text-amber-400',
  },
  rising: {
    container:
      'border-emerald-200/90 bg-gradient-to-br from-emerald-50/60 via-white to-slate-50/70 dark:border-emerald-900/60 dark:from-emerald-950/25 dark:via-slate-900/90 dark:to-slate-900/90',
    scoreBox:
      'border-emerald-300 bg-emerald-100/75 dark:border-emerald-800/80 dark:bg-emerald-950/60',
    scoreText: 'text-emerald-800 dark:text-emerald-300',
    badge:
      'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-200',
    barText: 'text-emerald-600 dark:text-emerald-400',
  },
  steady: {
    container:
      'border-slate-200 bg-slate-50/90 dark:border-slate-800 dark:bg-slate-900/90',
    scoreBox:
      'border-blue-200 bg-blue-50/80 dark:border-blue-800/80 dark:bg-blue-950/50',
    scoreText: 'text-blue-800 dark:text-blue-300',
    badge:
      'border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-800/80 dark:bg-blue-950/60 dark:text-blue-200',
    barText: 'text-blue-600 dark:text-blue-400',
  },
  emerging: {
    container:
      'border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/80',
    scoreBox:
      'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950',
    scoreText: 'text-slate-700 dark:text-slate-200',
    badge:
      'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300',
    barText: 'text-slate-500 dark:text-slate-400',
  },
};

function FactorProgressBar({
  ratio,
  barClass,
}: {
  ratio: number;
  barClass: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
  return (
    <svg
      className={`mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800 ${barClass}`}
      viewBox="0 0 100 6"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {pct > 0 && <rect x={0} y={0} width={pct} height={6} rx={3} fill="currentColor" />}
    </svg>
  );
}

export function VibeCheckIndicator({
  project,
  allProjects,
  repoMetadata = null,
  recentActivity = null,
  activities,
  isLiked,
  snapshotRevision = 0,
  language,
}: VibeCheckIndicatorProps) {
  const copy = UI_STRINGS[language].detail;

  const result = useMemo(() => {
    void snapshotRevision;
    return calculateVibeCheckScore({
      project,
      allProjects,
      repoMetadata,
      recentActivity,
      activities,
      isLiked,
    });
  }, [project, allProjects, repoMetadata, recentActivity, activities, isLiked, snapshotRevision]);

  const style = TIER_STYLES[result.tier];

  const tierLabels: Record<VibeCheckTier, string> = {
    trending: copy.vibeCheckTierTrending,
    rising: copy.vibeCheckTierRising,
    steady: copy.vibeCheckTierSteady,
    emerging: copy.vibeCheckTierEmerging,
  };

  const repoStatusLabels: Record<VibeCheckRepoActivityStatus, string> = {
    active: copy.vibeCheckStatusActive,
    steady: copy.vibeCheckStatusSteady,
    quiet: copy.vibeCheckStatusQuiet,
    archived: copy.vibeCheckStatusArchived,
    unsynced: copy.vibeCheckStatusUnsynced,
    no_repo: copy.vibeCheckStatusNoRepo,
  };

  const velocityStatusLabels: Record<VibeCheckVelocityStatus, string> = {
    surging: copy.vibeCheckVelocitySurging,
    trending: copy.vibeCheckVelocityTrending,
    growing: copy.vibeCheckVelocityGrowing,
    flat: copy.vibeCheckVelocityFlat,
    cooling: copy.vibeCheckVelocityCooling,
    baseline: copy.vibeCheckVelocityBaseline,
    unsynced: copy.vibeCheckStatusUnsynced,
    no_repo: copy.vibeCheckStatusNoRepo,
  };

  const repoFactor = result.factors.repoActivity;
  const velocityFactor = result.factors.starVelocity;
  const likesFactor = result.factors.communityLikes;

  const repoDetailText =
    repoFactor.updates30d > 0
      ? `${repoStatusLabels[repoFactor.status]} · ${copy.vibeCheckUpdatesSuffix.replace('{count}', String(repoFactor.updates30d))}`
      : repoStatusLabels[repoFactor.status];

  const velocityDetailText =
    velocityFactor.starsPerDay !== null
      ? `${velocityStatusLabels[velocityFactor.status]} · ${formatStarVelocityRate(velocityFactor.starsPerDay)}${copy.vibeCheckPerDaySuffix}`
      : velocityStatusLabels[velocityFactor.status];

  const likesDetailText = copy.vibeCheckLikesUnit.replace(
    '{count}',
    likesFactor.effectiveLikes.toLocaleString()
  );

  const TierIcon =
    result.tier === 'trending'
      ? Flame
      : result.tier === 'rising'
        ? TrendingUp
        : result.tier === 'steady'
          ? Activity
          : Sparkles;

  return (
    <section
      data-testid="detail-vibe-check-indicator"
      data-vibe-check-score={result.score}
      data-vibe-check-tier={result.tier}
      data-vibe-check-trending={String(result.isTrending)}
      aria-labelledby="detail-vibe-check-heading"
      className={`rounded-2xl border p-4 transition-colors sm:p-5 ${style.container}`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3.5">
          <div
            className={`flex h-12 w-14 shrink-0 flex-col items-center justify-center rounded-xl border px-2 ${style.scoreBox}`}
          >
            <span
              data-testid="detail-vibe-check-score"
              className={`font-mono text-xl font-extrabold leading-none tabular-nums ${style.scoreText}`}
            >
              {result.score}
            </span>
            <span className="mt-0.5 font-mono text-[9px] font-semibold text-slate-500 tabular-nums dark:text-slate-400">
              / 100
            </span>
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3
                id="detail-vibe-check-heading"
                className="text-sm font-bold text-slate-900 dark:text-white"
              >
                {copy.vibeCheckTitle}
              </h3>
              <span
                data-testid="detail-vibe-check-tier"
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-0.5 text-[11px] font-bold ${style.badge}`}
              >
                <TierIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{tierLabels[result.tier]}</span>
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {copy.vibeCheckSubtitle}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-200/75 pt-3.5 sm:grid-cols-3 dark:border-slate-800/80">
        {/* Repo Activity (35%) */}
        <div
          data-testid="detail-vibe-check-factor-repo"
          className="rounded-xl border border-slate-200/80 bg-white/85 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/75"
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
              <GitCommitHorizontal className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              <span className="truncate">{copy.vibeCheckFactorRepoActivity}</span>
              <span className="shrink-0 font-mono text-[10px] font-medium text-slate-400 dark:text-slate-500">
                {repoFactor.weightPct}%
              </span>
            </span>
            <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-white">
              {repoFactor.points}/{repoFactor.maxPoints}
            </span>
          </div>
          <FactorProgressBar ratio={repoFactor.ratio} barClass={style.barText} />
          <p className="mt-1.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
            {repoDetailText}
          </p>
        </div>

        {/* Star Growth Velocity (35%) */}
        <div
          data-testid="detail-vibe-check-factor-velocity"
          className="rounded-xl border border-slate-200/80 bg-white/85 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/75"
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
              <TrendingUp className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span className="truncate">{copy.vibeCheckFactorStarVelocity}</span>
              <span className="shrink-0 font-mono text-[10px] font-medium text-slate-400 dark:text-slate-500">
                {velocityFactor.weightPct}%
              </span>
            </span>
            <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-white">
              {velocityFactor.points}/{velocityFactor.maxPoints}
            </span>
          </div>
          <FactorProgressBar ratio={velocityFactor.ratio} barClass={style.barText} />
          <p className="mt-1.5 truncate font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {velocityDetailText}
          </p>
        </div>

        {/* Community Likes (30%) */}
        <div
          data-testid="detail-vibe-check-factor-likes"
          className="rounded-xl border border-slate-200/80 bg-white/85 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/75"
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
              <Heart className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
              <span className="truncate">{copy.vibeCheckFactorCommunityLikes}</span>
              <span className="shrink-0 font-mono text-[10px] font-medium text-slate-400 dark:text-slate-500">
                {likesFactor.weightPct}%
              </span>
            </span>
            <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-white">
              {likesFactor.points}/{likesFactor.maxPoints}
            </span>
          </div>
          <FactorProgressBar ratio={likesFactor.ratio} barClass={style.barText} />
          <p className="mt-1.5 truncate font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {likesDetailText}
          </p>
        </div>
      </div>
    </section>
  );
}
