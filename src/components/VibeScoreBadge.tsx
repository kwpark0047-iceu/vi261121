import { useEffect, useState } from 'react';
import { Bookmark, ChevronDown, Flame, Heart, Zap } from 'lucide-react';
import type {
  AppLanguage,
  CatalogProject,
  ProjectActivityRecord,
} from '../types/vibeatlas';
import { UI_STRINGS } from '../data/i18n';
import {
  calculateProjectVibeScore,
  type VibeScoreGrade,
} from '../lib/projectVibeScore';

interface VibeScoreBadgeProps {
  project: CatalogProject;
  allProjects: ReadonlyArray<CatalogProject>;
  activities: ReadonlyArray<ProjectActivityRecord>;
  isLiked: boolean;
  isBookmarked: boolean;
  language: AppLanguage;
}

const GRADE_STYLE_MAP: Record<
  VibeScoreGrade,
  {
    container: string;
    scoreText: string;
    gradeText: string;
    barText: string;
  }
> = {
  electric: {
    container:
      'border-emerald-300 bg-emerald-50 text-emerald-950 hover:border-emerald-500 dark:border-emerald-700/90 dark:bg-emerald-950/90 dark:text-emerald-50 dark:hover:border-emerald-500',
    scoreText: 'text-emerald-700 dark:text-emerald-300',
    gradeText: 'text-emerald-800 dark:text-emerald-200',
    barText: 'text-emerald-600 dark:text-emerald-400',
  },
  vibrant: {
    container:
      'border-blue-300 bg-blue-50 text-blue-950 hover:border-blue-500 dark:border-blue-700/90 dark:bg-blue-950/90 dark:text-blue-50 dark:hover:border-blue-500',
    scoreText: 'text-blue-700 dark:text-blue-300',
    gradeText: 'text-blue-800 dark:text-blue-200',
    barText: 'text-blue-600 dark:text-blue-400',
  },
  steady: {
    container:
      'border-amber-300 bg-amber-50 text-amber-950 hover:border-amber-500 dark:border-amber-700/90 dark:bg-amber-950/90 dark:text-amber-50 dark:hover:border-amber-500',
    scoreText: 'text-amber-700 dark:text-amber-300',
    gradeText: 'text-amber-800 dark:text-amber-200',
    barText: 'text-amber-600 dark:text-amber-400',
  },
  emerging: {
    container:
      'border-slate-300 bg-slate-100 text-slate-900 hover:border-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-500',
    scoreText: 'text-slate-700 dark:text-slate-200',
    gradeText: 'text-slate-600 dark:text-slate-300',
    barText: 'text-slate-500 dark:text-slate-400',
  },
};

function ScoreProgressTrack({ ratio, barTextClass }: { ratio: number; barTextClass: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
  return (
    <svg
      className={`mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800 ${barTextClass}`}
      viewBox="0 0 100 6"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {pct > 0 && <rect x={0} y={0} width={pct} height={6} rx={3} fill="currentColor" />}
    </svg>
  );
}

export function VibeScoreHeaderControl({
  project,
  allProjects,
  activities,
  isLiked,
  isBookmarked,
  language,
}: VibeScoreBadgeProps) {
  const [expanded, setExpanded] = useState(false);
  const copy = UI_STRINGS[language].detail;

  useEffect(() => {
    setExpanded(false);
  }, [project.id]);

  const result = calculateProjectVibeScore({
    project,
    allProjects,
    activities,
    isLiked,
    isBookmarked,
  });

  const gradeLabels: Record<VibeScoreGrade, string> = {
    electric: copy.vibeBadgeGradeElectric,
    vibrant: copy.vibeBadgeGradeVibrant,
    steady: copy.vibeBadgeGradeSteady,
    emerging: copy.vibeBadgeGradeEmerging,
  };

  const style = GRADE_STYLE_MAP[result.grade];

  return (
    <div className="relative">
      <button
        type="button"
        data-testid="modal-vibe-score-badge"
        aria-expanded={expanded}
        aria-controls="modal-vibe-score-breakdown"
        onClick={() => setExpanded((prev) => !prev)}
        className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-3 py-1.5 text-left transition-colors sm:px-3.5 ${style.container}`}
      >
        <Flame className={`h-4 w-4 shrink-0 ${style.scoreText}`} aria-hidden="true" />
        <div className="flex items-baseline gap-1.5 whitespace-nowrap">
          <span className="text-[11px] font-semibold tracking-tight opacity-85">
            {copy.vibeBadgeLabel}
          </span>
          <span
            data-testid="modal-vibe-score-number"
            className={`font-mono text-base font-extrabold leading-none tabular-nums sm:text-lg ${style.scoreText}`}
          >
            {result.score}
          </span>
          <span className="font-mono text-[10px] font-medium opacity-65 tabular-nums">
            /100
          </span>
        </div>
        <span
          data-testid="modal-vibe-score-grade"
          className={`whitespace-nowrap text-[11px] font-bold ${style.gradeText}`}
        >
          · {gradeLabels[result.grade]}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 opacity-70 transition-transform duration-150 ${
            expanded ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {expanded && (
        <div
          id="modal-vibe-score-breakdown"
          data-testid="modal-vibe-score-breakdown"
          className="absolute left-0 top-full z-30 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:left-auto sm:right-0 sm:w-80 dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="flex items-baseline justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
            <div>
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                {copy.vibeBadgeBreakdownTitle}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {gradeLabels[result.grade]}
              </p>
            </div>
            <div className="text-right font-mono tabular-nums">
              <span className={`text-xl font-extrabold ${style.scoreText}`}>
                {result.score}
              </span>
              <span className="ml-0.5 text-xs text-slate-400 dark:text-slate-500">
                /100
              </span>
            </div>
          </div>

          <div className="mt-3 space-y-2.5 text-xs">
            {/* Likes Component */}
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                  <Heart className="h-3.5 w-3.5 text-rose-500" aria-hidden="true" />
                  <span>
                    {copy.vibeBadgeLikesLabel} ({result.effectiveLikes})
                  </span>
                </span>
                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                  {result.components.likes.score}/{result.components.likes.maxScore}
                </span>
              </div>
              <ScoreProgressTrack ratio={result.components.likes.ratio} barTextClass={style.barText} />
            </div>

            {/* Bookmarks Component */}
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                  <Bookmark className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <span>
                    {copy.vibeBadgeBookmarksLabel} ({result.effectiveBookmarks})
                  </span>
                </span>
                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                  {result.components.bookmarks.score}/{result.components.bookmarks.maxScore}
                </span>
              </div>
              <ScoreProgressTrack
                ratio={result.components.bookmarks.ratio}
                barTextClass={style.barText}
              />
            </div>

            {/* Recent Activity Frequency Component */}
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                  <Zap className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                  <span>
                    {copy.vibeBadgeActivityLabel} ({result.recentEventsPerWeek}
                    {copy.vibeBadgePerWeekSuffix})
                  </span>
                </span>
                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                  {result.components.activityFrequency.score}/
                  {result.components.activityFrequency.maxScore}
                </span>
              </div>
              <ScoreProgressTrack
                ratio={result.components.activityFrequency.ratio}
                barTextClass={style.barText}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
