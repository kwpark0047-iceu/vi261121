import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Minus,
} from 'lucide-react';
import type {
  AppLanguage,
  ProjectRoadmapMilestone,
  RoadmapMilestonePriority,
  RoadmapMilestoneStatus,
} from '../types/vibeatlas';
import { UI_STRINGS } from '../data/i18n';
import {
  buildRoadmapTimelineNodes,
  type RoadmapTimelineConnectorState,
} from '../lib/projectRoadmap';

interface RoadmapHorizontalTimelineProps {
  milestones: ReadonlyArray<ProjectRoadmapMilestone>;
  language: AppLanguage;
  expandedIds: Record<string, boolean>;
  statusLabelMap: Record<RoadmapMilestoneStatus, string>;
  priorityLabelMap: Record<RoadmapMilestonePriority, string>;
  onSelectMilestone: (milestoneId: string) => void;
}

const NODE_MARKER_STYLES: Record<RoadmapMilestoneStatus, string> = {
  completed:
    'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-slate-950',
  in_progress:
    'border-blue-600 bg-blue-50 text-blue-700 ring-4 ring-blue-500/15 dark:border-sky-400 dark:bg-sky-950 dark:text-sky-300 dark:ring-sky-400/15',
  planned:
    'border-slate-300 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400',
};

const NODE_STATUS_TEXT_STYLES: Record<RoadmapMilestoneStatus, string> = {
  completed: 'text-emerald-700 dark:text-emerald-400',
  in_progress: 'text-blue-700 dark:text-sky-300',
  planned: 'text-slate-500 dark:text-slate-400',
};

const NODE_PRIORITY_TEXT_STYLES: Record<RoadmapMilestonePriority, string> = {
  high: 'text-rose-700 dark:text-rose-400',
  medium: 'text-amber-700 dark:text-amber-400',
  low: 'text-slate-500 dark:text-slate-400',
};

const CONNECTOR_LINE_STYLES: Record<
  Exclude<RoadmapTimelineConnectorState, 'none'>,
  string
> = {
  completed: 'h-[2px] flex-1 rounded-full bg-emerald-500 dark:bg-emerald-400',
  active:
    'h-[2px] flex-1 rounded-full bg-gradient-to-r from-emerald-500 via-blue-500 to-blue-400 dark:from-emerald-400 dark:via-sky-400 dark:to-blue-500',
  upcoming:
    'h-0 flex-1 border-t-2 border-dashed border-slate-300 dark:border-slate-700',
};

const CONNECTOR_ARROW_STYLES: Record<
  Exclude<RoadmapTimelineConnectorState, 'none'>,
  string
> = {
  completed: 'text-emerald-600 dark:text-emerald-400',
  active: 'text-blue-600 dark:text-sky-400',
  upcoming: 'text-slate-400 dark:text-slate-600',
};

function renderTimelineMarkerIcon(status: RoadmapMilestoneStatus) {
  switch (status) {
    case 'completed':
      return <Check className="h-3.5 w-3.5 stroke-[2.75]" aria-hidden="true" />;
    case 'in_progress':
      return <Clock className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'planned':
      return <Calendar className="h-3.5 w-3.5" aria-hidden="true" />;
  }
}

function renderPriorityGlyph(priority: RoadmapMilestonePriority) {
  switch (priority) {
    case 'high':
      return <ArrowUp className="h-3 w-3 shrink-0" aria-hidden="true" />;
    case 'medium':
      return <Minus className="h-3 w-3 shrink-0" aria-hidden="true" />;
    case 'low':
      return <ArrowDown className="h-3 w-3 shrink-0" aria-hidden="true" />;
  }
}

export function RoadmapHorizontalTimeline({
  milestones,
  language,
  expandedIds,
  statusLabelMap,
  priorityLabelMap,
  onSelectMilestone,
}: RoadmapHorizontalTimelineProps) {
  const copy = UI_STRINGS[language].detail;
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [scrollBounds, setScrollBounds] = useState({
    hasOverflow: false,
    canScrollLeft: false,
    canScrollRight: false,
  });

  const nodes = useMemo(
    () => buildRoadmapTimelineNodes(milestones, language),
    [milestones, language]
  );

  const updateScrollBounds = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const maxScrollLeft = Math.max(0, el.scrollWidth - el.clientWidth);
    setScrollBounds({
      hasOverflow: maxScrollLeft > 8,
      canScrollLeft: el.scrollLeft > 4,
      canScrollRight: el.scrollLeft < maxScrollLeft - 4,
    });
  }, []);

  useEffect(() => {
    updateScrollBounds();
    const el = scrollContainerRef.current;
    if (!el) return;

    const handleScroll = () => updateScrollBounds();
    el.addEventListener('scroll', handleScroll, { passive: true });

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => updateScrollBounds());
      observer.observe(el);
    } else if (typeof window !== 'undefined') {
      window.addEventListener('resize', handleScroll);
    }

    return () => {
      el.removeEventListener('scroll', handleScroll);
      if (observer) {
        observer.disconnect();
      } else if (typeof window !== 'undefined') {
        window.removeEventListener('resize', handleScroll);
      }
    };
  }, [nodes.length, updateScrollBounds]);

  const scrollTrackBy = (direction: 'left' | 'right') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const delta = Math.max(200, Math.round(el.clientWidth * 0.7)) * (direction === 'left' ? -1 : 1);
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  if (nodes.length === 0) {
    return null;
  }

  return (
    <div
      data-testid="roadmap-horizontal-timeline"
      className="relative isolate rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-3 dark:border-slate-800 dark:bg-slate-900/45"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            {copy.roadmapTimelineHeading}
          </span>
          <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
            01–{String(nodes.length).padStart(2, '0')}
          </span>
        </div>

        {scrollBounds.hasOverflow && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              data-testid="roadmap-timeline-scroll-left"
              aria-label={copy.roadmapTimelineScrollLeft}
              disabled={!scrollBounds.canScrollLeft}
              onClick={() => scrollTrackBy('left')}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid="roadmap-timeline-scroll-right"
              aria-label={copy.roadmapTimelineScrollRight}
              disabled={!scrollBounds.canScrollRight}
              onClick={() => scrollTrackBy('right')}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      <div
        ref={scrollContainerRef}
        data-testid="roadmap-timeline-scroll-container"
        className="overflow-x-auto pb-1 scroll-smooth"
      >
        <ol
          role="list"
          aria-label={copy.roadmapTimelineAria}
          className="flex min-w-full items-stretch gap-0 p-0.5"
        >
          {nodes.map((node) => {
            const isSelected = Boolean(expandedIds[node.id]);
            const statusText = statusLabelMap[node.status];
            const priorityText = priorityLabelMap[node.priority];
            const ariaLabel = copy.roadmapTimelineNodeAria
              .replace('{step}', node.stepNumber)
              .replace('{quarter}', node.quarter)
              .replace('{title}', node.title)
              .replace('{status}', statusText);

            return (
              <li
                key={node.id}
                data-testid="roadmap-timeline-step"
                data-stage-status={node.status}
                className="relative flex min-w-[200px] flex-1 shrink-0 flex-col sm:min-w-[214px]"
              >
                {node.connectorAfter !== 'none' && (
                  <div
                    data-testid="roadmap-timeline-connector"
                    data-connector-state={node.connectorAfter}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-[42px] right-[-4px] top-[15px] z-10 flex items-center"
                  >
                    <span className={CONNECTOR_LINE_STYLES[node.connectorAfter]} />
                    <ChevronRight
                      className={`-ml-1.5 h-3.5 w-3.5 shrink-0 ${CONNECTOR_ARROW_STYLES[node.connectorAfter]}`}
                    />
                  </div>
                )}

                <button
                  type="button"
                  data-testid="roadmap-timeline-node"
                  data-milestone-id={node.id}
                  data-active={isSelected ? 'true' : 'false'}
                  aria-pressed={isSelected}
                  aria-label={ariaLabel}
                  onClick={() => onSelectMilestone(node.id)}
                  className={`group relative z-0 flex h-full w-[calc(100%-8px)] flex-col items-start rounded-lg p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    isSelected
                      ? 'bg-white/95 ring-1 ring-blue-500/70 dark:bg-slate-950/90 dark:ring-sky-400/60'
                      : 'hover:bg-white/80 dark:hover:bg-slate-900/80'
                  }`}
                >
                  {/* Stage Node Marker aligned with connector rail */}
                  <div className="flex h-7 items-center">
                    <span
                      className={`relative z-20 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition-transform duration-150 group-hover:scale-105 ${NODE_MARKER_STYLES[node.status]}`}
                    >
                      {renderTimelineMarkerIcon(node.status)}
                    </span>
                  </div>

                  {/* Chronological Metadata (unboxed tabular numerals) */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px]">
                    <span className="font-mono font-semibold tabular-nums text-slate-400 dark:text-slate-500">
                      {node.stepNumber}
                    </span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                      ·
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                      {node.quarter}
                    </span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                      ·
                    </span>
                    <span
                      className={`inline-flex items-center gap-0.5 font-medium ${NODE_PRIORITY_TEXT_STYLES[node.priority]}`}
                    >
                      {renderPriorityGlyph(node.priority)}
                      <span>{priorityText}</span>
                    </span>
                  </div>

                  {/* Stage Title */}
                  <p className="mt-1 line-clamp-2 text-xs font-semibold leading-snug text-slate-900 transition-colors group-hover:text-blue-700 dark:text-slate-100 dark:group-hover:text-sky-300">
                    {node.title}
                  </p>

                  {/* Status + Completion % Footer */}
                  <div
                    className={`mt-auto flex w-full items-center justify-between gap-2 pt-2 text-[11px] font-medium ${NODE_STATUS_TEXT_STYLES[node.status]}`}
                  >
                    <span className="truncate">{statusText}</span>
                    <span className="shrink-0 font-mono font-semibold tabular-nums">
                      {node.completionPercent}%
                    </span>
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
