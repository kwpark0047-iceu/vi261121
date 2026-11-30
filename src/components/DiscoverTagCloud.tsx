import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Hash, X } from 'lucide-react';
import type { AppLanguage } from '../types/vibeatlas';
import { PROJECT_CATEGORY_LABELS, UI_STRINGS } from '../data/i18n';
import { resolveCanonicalCategoryTag, type ProjectTagFacet } from '../lib/projectTags';
import { playUiSound } from '../lib/soundEffects';

interface DiscoverTagCloudProps {
  language: AppLanguage;
  tags: ReadonlyArray<ProjectTagFacet>;
  selectedTags: ReadonlyArray<string>;
  totalProjectsCount: number;
  onToggleTag: (tag: string) => void;
  onClearTags: () => void;
}

export function DiscoverTagCloud({
  language,
  tags,
  selectedTags,
  totalProjectsCount,
  onToggleTag,
  onClearTags,
}: DiscoverTagCloudProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const copy = UI_STRINGS[language].discover;
  const selectedSet = new Set(selectedTags.map((t) => t.trim().toLowerCase()));

  const formatTagLabel = (tag: string) => {
    const canonical = resolveCanonicalCategoryTag(tag);
    return canonical ? PROJECT_CATEGORY_LABELS[language][canonical] : tag;
  };

  const syncScrollControls = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(maxScroll - el.scrollLeft > 4);
  }, []);

  useEffect(() => {
    syncScrollControls();
    window.addEventListener('resize', syncScrollControls);
    return () => window.removeEventListener('resize', syncScrollControls);
  }, [syncScrollControls, tags.length, language]);

  const handleScrollBy = (delta: number) => {
    const el = scrollRef.current;
    if (!el) return;
    playUiSound('tap');
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  if (tags.length === 0) {
    return null;
  }

  return (
    <section
      data-testid="discover-tag-cloud"
      aria-label={copy.tagCloudLabel}
      className="mt-4 rounded-2xl border border-slate-200/90 bg-white/95 px-3 py-2.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900/95"
    >
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-sky-400">
            <Hash className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            {copy.tagCloudLabel}
          </span>
          <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
            ({tags.length})
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {selectedTags.length > 0 && (
            <button
              type="button"
              data-testid="discover-tag-cloud-clear"
              onClick={() => {
                playUiSound('tap');
                onClearTags();
              }}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50 dark:text-sky-400 dark:hover:bg-blue-950/50"
            >
              <X className="h-3 w-3" aria-hidden="true" />
              <span>{copy.clearTags}</span>
            </button>
          )}
          <div className="hidden items-center gap-1 sm:flex">
            <button
              type="button"
              aria-label={copy.tagCloudScrollLeft}
              disabled={!canScrollLeft}
              onClick={() => handleScrollBy(-260)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label={copy.tagCloudScrollRight}
              disabled={!canScrollRight}
              onClick={() => handleScrollBy(260)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      <div
        ref={scrollRef}
        role="group"
        aria-label={copy.tagCloudLabel}
        onScroll={syncScrollControls}
        data-testid="discover-tag-cloud-scroll"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 scroll-smooth [scrollbar-width:thin]"
      >
        <button
          type="button"
          data-testid="discover-tag-cloud-all"
          aria-pressed={selectedTags.length === 0}
          onClick={() => {
            playUiSound('tap');
            onClearTags();
          }}
          className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
            selectedTags.length === 0
              ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
              : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-800'
          }`}
        >
          <span>{copy.tagCloudAll}</span>
          <span
            className={`font-mono text-[10px] tabular-nums ${
              selectedTags.length === 0
                ? 'text-slate-300 dark:text-slate-600'
                : 'text-slate-400 dark:text-slate-500'
            }`}
          >
            {totalProjectsCount}
          </span>
        </button>

        {tags.map((facet) => {
          const isSelected = selectedSet.has(facet.tag.toLowerCase());
          return (
            <button
              key={facet.tag}
              type="button"
              data-testid={`discover-tag-cloud-item-${facet.tag}`}
              aria-pressed={isSelected}
              onClick={() => {
                playUiSound('tap');
                onToggleTag(facet.tag);
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                isSelected
                  ? 'border-blue-700 bg-blue-700 text-white shadow-2xs dark:border-blue-500 dark:bg-blue-600'
                  : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-200 dark:hover:border-slate-700 dark:hover:bg-slate-800'
              }`}
            >
              <span>#{formatTagLabel(facet.tag)}</span>
              <span
                className={`font-mono text-[10px] tabular-nums ${
                  isSelected ? 'text-blue-100' : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {facet.count}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
