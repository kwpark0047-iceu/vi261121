import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowUpRight,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Heart,
  Sparkles,
  Star,
} from 'lucide-react';
import type { AppLanguage, CatalogProject } from '../types/vibeatlas';
import { CONTENT_TYPE_LABELS, PLATFORM_LABELS, UI_STRINGS } from '../data/i18n';
import { HERO_IMAGE_PATH } from '../data/seedCatalog';
import {
  clampRollingIndex,
  getNextRollingIndex,
  selectRollingHeroProjects,
} from '../lib/heroShowcase';
import { getContentTypePastelStyle } from '../lib/pastelIcons';
import { sanitizeProjectImageSrc } from '../lib/projectImageUpload';
import { playUiSound } from '../lib/soundEffects';
import { PastelCategoryIcon } from './PastelCategoryIcon';
import { ResilientProjectImage } from './ResilientProjectImage';

interface HeroRollingShowcaseProps {
  projects: ReadonlyArray<CatalogProject>;
  language: AppLanguage;
  onOpenDetail: (project: CatalogProject) => void;
}

const AUTO_ROLL_INTERVAL_MS = 4200;

export function HeroRollingShowcase({
  projects,
  language,
  onOpenDetail,
}: HeroRollingShowcaseProps) {
  const heroCopy = UI_STRINGS[language].hero;
  const typeLabels = CONTENT_TYPE_LABELS[language];
  const prefersReducedMotion = Boolean(useReducedMotion());

  const rollingItems = useMemo(() => selectRollingHeroProjects(projects, 6), [projects]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [isPaused, setIsPaused] = useState(false);
  const [failedImageId, setFailedImageId] = useState<string | null>(null);

  const safeIndex = clampRollingIndex(activeIndex, rollingItems.length);
  const activeItem = rollingItems[safeIndex] ?? null;
  const firstItemId = rollingItems[0]?.project.id ?? '';

  useEffect(() => {
    setActiveIndex(0);
    setDirection(1);
  }, [firstItemId]);

  useEffect(() => {
    if (rollingItems.length <= 1 || isPaused) return;
    const timer = window.setTimeout(() => {
      setDirection(1);
      setActiveIndex((prev) => getNextRollingIndex(prev, rollingItems.length, 1));
    }, AUTO_ROLL_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [safeIndex, rollingItems.length, isPaused, firstItemId]);

  if (!activeItem) {
    return (
      <ResilientProjectImage
        src={HERO_IMAGE_PATH}
        alt="W-Vibe maker showcase"
        contentType="web_app"
        subtitle="Personal Project Sharing"
        aspectClassName="aspect-[16/10] lg:aspect-[16/11]"
        className="shadow-sm"
      />
    );
  }

  const { project, isLiveSubmission, launchDateShort } = activeItem;
  const localizedTagline =
    language === 'ko' && project.taglineKo ? project.taglineKo : project.tagline;
  const localizedDesc =
    language === 'ko' && project.descriptionKo ? project.descriptionKo : project.description;
  const previewSummary = localizedTagline || localizedDesc;
  const typeLabel = typeLabels[project.contentType];
  const badgeLabel = isLiveSubmission ? heroCopy.rollingBadgeNew : heroCopy.rollingBadgeShowcase;
  const platformLabel = PLATFORM_LABELS[project.developmentPlatform];
  const pastel = getContentTypePastelStyle(project.contentType);
  const safeSrc = project.thumbnailUrl ? sanitizeProjectImageSrc(project.thumbnailUrl) : null;
  const hasRealImage = Boolean(safeSrc) && failedImageId !== project.id;
  const stackChips = project.techStack.slice(0, 3);

  const handleStep = (step: 1 | -1) => {
    playUiSound('tap');
    setDirection(step);
    setActiveIndex((prev) => getNextRollingIndex(prev, rollingItems.length, step));
  };

  const handleJump = (targetIndex: number) => {
    if (targetIndex === safeIndex) return;
    playUiSound('tap');
    setDirection(targetIndex > safeIndex ? 1 : -1);
    setActiveIndex(targetIndex);
  };

  return (
    <div
      data-testid="hero-rolling-showcase"
      data-active-slug={project.slug}
      data-active-index={safeIndex}
      data-rolling-count={rollingItems.length}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsPaused(false);
        }
      }}
      className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Rolling Visual Stage */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100 lg:aspect-[16/11] dark:bg-slate-950">
        <AnimatePresence mode="wait" initial={false} custom={direction}>
          <motion.button
            key={project.id}
            type="button"
            custom={direction}
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, x: direction > 0 ? 22 : -22, scale: 0.99 }
            }
            animate={
              prefersReducedMotion ? { opacity: 1 } : { opacity: 1, x: 0, scale: 1 }
            }
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, x: direction > 0 ? -22 : 22, scale: 0.99 }
            }
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            onClick={() => {
              playUiSound('tap');
              onOpenDetail(project);
            }}
            aria-label={`${heroCopy.rollingOpenDetail}: ${project.name}`}
            className="group relative block h-full w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600"
          >
            {hasRealImage && safeSrc ? (
              <div className={`relative h-full w-full bg-gradient-to-br ${pastel.surfaceGradientClass}`}>
                <img
                  src={safeSrc}
                  alt={project.name}
                  referrerPolicy="no-referrer"
                  onError={() => setFailedImageId(project.id)}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-slate-950/35 to-transparent"
                />
              </div>
            ) : (
              <div
                className={`relative flex h-full w-full flex-col justify-between bg-gradient-to-br p-4 sm:p-5 ${pastel.surfaceGradientClass}`}
              >
                {/* Decorative ambient circles */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-white/55 blur-2xl dark:bg-white/5"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-10 -left-10 h-32 w-32 rounded-full bg-white/60 blur-xl dark:bg-sky-500/10"
                />

                {/* Top Meta Row */}
                <div className="relative flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold shadow-xs ${
                        isLiveSubmission
                          ? 'border-blue-500/80 bg-blue-600 text-white dark:border-sky-500/60 dark:bg-sky-600'
                          : 'border-slate-200/90 bg-white/95 text-slate-800 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100'
                      }`}
                    >
                      <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>{badgeLabel}</span>
                    </span>
                    <span className="rounded-lg border border-slate-200/80 bg-white/95 px-2 py-1 text-[11px] font-medium text-slate-700 shadow-xs dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-200">
                      {typeLabel}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    {platformLabel && (
                      <span className="rounded-md border border-slate-200/80 bg-white/90 px-2 py-0.5 dark:border-slate-700 dark:bg-slate-900/90">
                        {platformLabel}
                      </span>
                    )}
                    {launchDateShort && (
                      <span className="hidden rounded-md border border-slate-200/80 bg-white/90 px-2 py-0.5 sm:inline-block dark:border-slate-700 dark:bg-slate-900/90">
                        {launchDateShort}
                      </span>
                    )}
                  </div>
                </div>

                {/* Inner Showcase Card */}
                <div className="relative my-auto rounded-xl border border-slate-200/90 bg-white/95 p-3.5 shadow-sm backdrop-blur-sm transition-transform duration-300 group-hover:-translate-y-0.5 sm:p-4 dark:border-slate-700/90 dark:bg-slate-900/95">
                  <div className="flex items-start gap-3">
                    <PastelCategoryIcon
                      contentType={project.contentType}
                      size="md"
                      animated={false}
                      className="mt-0.5 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="line-clamp-1 text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-white">
                        {project.name}
                      </h3>
                      <p className="mt-0.5 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                        {project.makerName}
                        {project.makerHandle ? ` (${project.makerHandle})` : ''}
                      </p>
                    </div>
                  </div>

                  {previewSummary && (
                    <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-slate-700 sm:text-[13px] dark:text-slate-300">
                      {previewSummary}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {stackChips.map((tech) => (
                        <span
                          key={tech}
                          className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        >
                          {tech}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center gap-2.5 font-mono text-[11px] font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                      {project.githubStars > 0 && (
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                          <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                          {project.githubStars.toLocaleString()}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <Heart className="h-3 w-3 text-rose-500" aria-hidden="true" />
                        {project.likesCount}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Bookmark className="h-3 w-3 text-blue-600 dark:text-sky-400" aria-hidden="true" />
                        {project.bookmarksCount}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Top-left Badges overlay for real image mode */}
            {hasRealImage && (
              <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-1.5">
                <span
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold shadow-xs backdrop-blur-md ${
                    isLiveSubmission
                      ? 'border-blue-300/80 bg-blue-600/90 text-white dark:border-sky-500/60 dark:bg-sky-600/90'
                      : 'border-slate-200/90 bg-white/90 text-slate-800 dark:border-slate-700/80 dark:bg-slate-900/90 dark:text-slate-100'
                  }`}
                >
                  <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{badgeLabel}</span>
                </span>
                <span className="rounded-lg border border-slate-200/80 bg-white/90 px-2 py-1 text-[11px] font-medium text-slate-700 shadow-xs backdrop-blur-md dark:border-slate-700/80 dark:bg-slate-900/90 dark:text-slate-200">
                  {typeLabel}
                </span>
              </div>
            )}
          </motion.button>
        </AnimatePresence>
      </div>

      {/* Caption & Rolling Controls Bar */}
      <div className="border-t border-slate-200/80 px-4 py-3 dark:border-slate-800">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              playUiSound('tap');
              onOpenDetail(project);
            }}
            className="group min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <div className="flex items-center gap-1.5">
              <p
                data-testid="hero-rolling-project-name"
                className="truncate text-sm font-bold text-slate-900 transition-colors group-hover:text-blue-700 dark:text-white dark:group-hover:text-sky-400"
              >
                {project.name}
              </p>
              <ArrowUpRight
                className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400"
                aria-hidden="true"
              />
            </div>
            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
              {project.makerName}
              {launchDateShort ? ` · ${launchDateShort}` : ''}
              {localizedTagline ? ` — ${localizedTagline}` : ''}
            </p>
          </button>

          {rollingItems.length > 1 && (
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                data-testid="hero-rolling-prev"
                aria-label={heroCopy.rollingPrev}
                onClick={() => handleStep(-1)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <span
                data-testid="hero-rolling-counter"
                className="min-w-[36px] text-center font-mono text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400"
              >
                {safeIndex + 1}/{rollingItems.length}
              </span>
              <button
                type="button"
                data-testid="hero-rolling-next"
                aria-label={heroCopy.rollingNext}
                onClick={() => handleStep(1)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {/* Segment Indicator Bars */}
        {rollingItems.length > 1 && (
          <div className="mt-2.5 flex items-center gap-1.5" role="tablist" aria-label={heroCopy.rollingOpenDetail}>
            {rollingItems.map((item, idx) => {
              const isActive = idx === safeIndex;
              return (
                <button
                  key={item.project.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-label={`${idx + 1}. ${item.project.name}`}
                  onClick={() => handleJump(idx)}
                  className={`h-1.5 rounded-sm transition-all ${
                    isActive
                      ? 'flex-[2] bg-blue-600 dark:bg-sky-400'
                      : 'flex-1 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700'
                  }`}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
