import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleDashed,
  CircleDot,
  Clock,
  ExternalLink,
  Minus,
  X,
} from 'lucide-react';
import type {
  AppLanguage,
  ProjectRoadmapMilestone,
  RoadmapMilestonePriority,
  RoadmapMilestoneStatus,
  RoadmapSubMilestoneKind,
} from '../types/vibeatlas';
import { UI_STRINGS } from '../data/i18n';
import {
  buildRoadmapTimelineNodes,
  type RoadmapTimelineConnectorState,
  type RoadmapTimelineNode,
} from '../lib/projectRoadmap';
import { SubMilestoneDependencyPanel } from './SubMilestoneDependencyPanel';

interface RoadmapHorizontalTimelineProps {
  milestones: ReadonlyArray<ProjectRoadmapMilestone>;
  language: AppLanguage;
  expandedIds: Record<string, boolean>;
  activeMilestoneId?: string | null;
  statusLabelMap: Record<RoadmapMilestoneStatus, string>;
  priorityLabelMap: Record<RoadmapMilestonePriority, string>;
  canManage?: boolean;
  canEditSubMilestones?: boolean;
  onSelectMilestone: (milestoneId: string) => void;
  onCloseDetail?: () => void;
  onAddSubMilestone?: (
    milestoneId: string,
    title: string,
    dependsOn?: string[],
    options?: {
      kind?: RoadmapSubMilestoneKind;
      deliverableSpec?: string;
    }
  ) => { valid: boolean; error?: string };
  onToggleSubMilestone?: (milestoneId: string, subId: string) => void;
  onDeleteSubMilestone?: (milestoneId: string, subId: string) => void;
}

interface HoveredTooltipState {
  nodeId: string;
  leftPx: number;
  widthPx: number;
  topPx: number;
  placement: 'above' | 'below';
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

const NODE_PROGRESS_FILL_STYLES: Record<RoadmapMilestoneStatus, string> = {
  completed: 'bg-emerald-600 dark:bg-emerald-500',
  in_progress: 'bg-blue-600 dark:bg-sky-400',
  planned: 'bg-slate-400 dark:bg-slate-600',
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

function renderAchievementBulletIcon(status: RoadmapMilestoneStatus) {
  switch (status) {
    case 'completed':
      return (
        <CheckCircle2
          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
          aria-hidden="true"
        />
      );
    case 'in_progress':
      return (
        <Clock
          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-sky-400"
          aria-hidden="true"
        />
      );
    case 'planned':
      return (
        <CircleDot
          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500"
          aria-hidden="true"
        />
      );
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
  activeMilestoneId,
  statusLabelMap,
  priorityLabelMap,
  canManage = false,
  canEditSubMilestones = false,
  onSelectMilestone,
  onCloseDetail,
  onAddSubMilestone,
  onToggleSubMilestone,
  onDeleteSubMilestone,
}: RoadmapHorizontalTimelineProps) {
  const copy = UI_STRINGS[language].detail;
  const timelineWrapperRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const [internalActiveId, setInternalActiveId] = useState<string | null>(null);
  const [hoveredTooltip, setHoveredTooltip] = useState<HoveredTooltipState | null>(null);
  const [scrollBounds, setScrollBounds] = useState({
    hasOverflow: false,
    canScrollLeft: false,
    canScrollRight: false,
  });

  const isControlledDetail = activeMilestoneId !== undefined;
  const resolvedActiveId = isControlledDetail ? activeMilestoneId : internalActiveId;

  const nodes = useMemo(
    () => buildRoadmapTimelineNodes(milestones, language),
    [milestones, language]
  );

  const activeIndex = useMemo(
    () => (resolvedActiveId ? nodes.findIndex((n) => n.id === resolvedActiveId) : -1),
    [nodes, resolvedActiveId]
  );

  const activeNode: RoadmapTimelineNode | null =
    activeIndex >= 0 ? nodes[activeIndex] ?? null : null;

  const activeRawMilestone = useMemo(
    () => (activeNode ? milestones.find((m) => m.id === activeNode.id) : undefined),
    [activeNode, milestones]
  );

  const hoveredNode: RoadmapTimelineNode | null = useMemo(() => {
    if (!hoveredTooltip) return null;
    return nodes.find((n) => n.id === hoveredTooltip.nodeId) ?? null;
  }, [hoveredTooltip, nodes]);

  const clearTooltip = useCallback(() => {
    setHoveredTooltip(null);
  }, []);

  const showTooltipForButton = useCallback(
    (nodeId: string, buttonEl: HTMLButtonElement | null) => {
      const wrapper = timelineWrapperRef.current;
      if (!wrapper || !buttonEl) return;

      const wrapperRect = wrapper.getBoundingClientRect();
      const btnRect = buttonEl.getBoundingClientRect();
      if (wrapperRect.width <= 0) return;

      const widthPx = Math.min(310, Math.max(220, Math.round(wrapperRect.width - 24)));
      const centerX = btnRect.left - wrapperRect.left + btnRect.width / 2;
      const leftPx = Math.max(
        12,
        Math.min(Math.round(centerX - widthPx / 2), Math.round(wrapperRect.width - widthPx - 12))
      );
      const placement: 'above' | 'below' = btnRect.top > 220 ? 'above' : 'below';
      const topPx =
        placement === 'above'
          ? Math.round(btnRect.top - wrapperRect.top - 8)
          : Math.round(btnRect.bottom - wrapperRect.top + 8);

      setHoveredTooltip({
        nodeId,
        leftPx,
        widthPx,
        topPx,
        placement,
      });
    },
    []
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

    const handleScroll = () => {
      updateScrollBounds();
      clearTooltip();
    };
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
  }, [nodes.length, updateScrollBounds, clearTooltip]);

  useEffect(() => {
    if (!hoveredTooltip) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearTooltip();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hoveredTooltip, clearTooltip]);

  const scrollTrackBy = (direction: 'left' | 'right') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const delta =
      Math.max(200, Math.round(el.clientWidth * 0.7)) * (direction === 'left' ? -1 : 1);
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const handleNodeClick = (nodeId: string) => {
    if (!isControlledDetail) {
      setInternalActiveId((prev) => (prev === nodeId ? null : nodeId));
    }
    onSelectMilestone(nodeId);
  };

  const handleCloseExpandedDetail = () => {
    if (!isControlledDetail) {
      setInternalActiveId(null);
    }
    if (onCloseDetail) {
      onCloseDetail();
    } else if (activeNode) {
      onSelectMilestone(activeNode.id);
    }
  };

  const handleStepStage = (direction: -1 | 1) => {
    if (activeIndex < 0) return;
    const targetNode = nodes[activeIndex + direction];
    if (!targetNode) return;
    if (!isControlledDetail) {
      setInternalActiveId(targetNode.id);
    }
    onSelectMilestone(targetNode.id);
  };

  if (nodes.length === 0) {
    return null;
  }

  const detailPanelId = activeNode ? `roadmap-timeline-detail-${activeNode.id}` : undefined;

  return (
    <div
      ref={timelineWrapperRef}
      data-testid="roadmap-horizontal-timeline"
      className="relative isolate rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-3 dark:border-slate-800 dark:bg-slate-900/45"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            {copy.roadmapTimelineHeading}
          </span>
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
            01–{String(nodes.length).padStart(2, '0')}
          </span>
          <span className="hidden truncate text-[11px] text-slate-400 dark:text-slate-500 sm:inline">
            · {copy.roadmapTimelineHoverHint}
          </span>
        </div>

        {scrollBounds.hasOverflow && (
          <div className="flex shrink-0 items-center gap-1">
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
            const isDetailOpen = activeNode?.id === node.id;
            const isSelected = isDetailOpen || Boolean(expandedIds[node.id]);
            const isTooltipOpen = hoveredNode?.id === node.id;
            const tooltipDomId = `roadmap-timeline-tooltip-${node.id}`;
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
                  data-active={isDetailOpen ? 'true' : 'false'}
                  data-expanded={isSelected ? 'true' : 'false'}
                  aria-expanded={isDetailOpen}
                  aria-controls={isDetailOpen ? detailPanelId : undefined}
                  aria-describedby={isTooltipOpen ? tooltipDomId : undefined}
                  aria-label={ariaLabel}
                  onMouseEnter={(e) => showTooltipForButton(node.id, e.currentTarget)}
                  onMouseLeave={clearTooltip}
                  onFocus={(e) => showTooltipForButton(node.id, e.currentTarget)}
                  onBlur={clearTooltip}
                  onClick={() => handleNodeClick(node.id)}
                  className={`group relative z-0 flex h-full w-[calc(100%-8px)] flex-col items-start rounded-lg p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    isDetailOpen
                      ? 'bg-white ring-1 ring-blue-600/80 dark:bg-slate-950 dark:ring-sky-400/75'
                      : isSelected
                        ? 'bg-white/95 ring-1 ring-slate-300 dark:bg-slate-950/90 dark:ring-slate-700'
                        : 'hover:bg-white/85 dark:hover:bg-slate-900/80'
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

                  {/* Pending Tasks Visual Indicator */}
                  {node.pendingSubMilestoneCount > 0 ? (
                    <div
                      data-testid="roadmap-timeline-pending-indicator"
                      data-pending-count={node.pendingSubMilestoneCount}
                      className="mt-1.5 inline-flex items-center gap-1 rounded border border-amber-200/90 bg-amber-50/90 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-amber-800 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-300"
                    >
                      <CircleDashed className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>
                        {copy.roadmapPendingTasksBadge.replace(
                          '{count}',
                          String(node.pendingSubMilestoneCount)
                        )}
                      </span>
                    </div>
                  ) : (
                    node.totalSubMilestoneCount > 0 && (
                      <div
                        data-testid="roadmap-timeline-done-indicator"
                        className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-medium tabular-nums text-emerald-700 dark:text-emerald-400"
                      >
                        <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>
                          {copy.roadmapAllSubTasksDone.replace(
                            '{count}',
                            String(node.totalSubMilestoneCount)
                          )}
                        </span>
                      </div>
                    )
                  )}

                  {/* Dynamic Progress Bar + Status & Expand Chevron Footer */}
                  <div className="mt-auto w-full pt-2.5">
                    <div
                      role="progressbar"
                      data-testid="roadmap-timeline-node-progress"
                      data-progress-basis={node.progressBasis}
                      aria-label={copy.roadmapMilestoneProgressAria
                        .replace('{title}', node.title)
                        .replace('{percent}', String(node.completionPercent))}
                      aria-valuenow={node.completionPercent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800"
                    >
                      <div
                        data-testid="roadmap-timeline-node-progress-fill"
                        className={`h-full rounded-full transition-all duration-300 ${NODE_PROGRESS_FILL_STYLES[node.status]}`}
                        style={{ width: `${node.completionPercent}%` }}
                      />
                    </div>

                    <div
                      className={`mt-1.5 flex w-full items-center justify-between gap-2 text-[11px] font-medium ${NODE_STATUS_TEXT_STYLES[node.status]}`}
                    >
                      <span className="truncate">{statusText}</span>
                      <span className="flex shrink-0 items-center gap-1">
                        <span className="font-mono font-semibold tabular-nums">
                          {node.completionPercent}%
                        </span>
                        {isDetailOpen ? (
                          <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <ChevronDown
                            className="h-3.5 w-3.5 shrink-0 opacity-65 transition-opacity group-hover:opacity-100"
                            aria-hidden="true"
                          />
                        )}
                      </span>
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Hover / Focus Descriptive Tooltip (positioned outside horizontal scroll clipping) */}
      {hoveredNode && hoveredTooltip && (
        <div
          id={`roadmap-timeline-tooltip-${hoveredNode.id}`}
          role="tooltip"
          data-testid="roadmap-timeline-tooltip"
          data-milestone-id={hoveredNode.id}
          style={{
            left: `${hoveredTooltip.leftPx}px`,
            width: `${hoveredTooltip.widthPx}px`,
            top: `${hoveredTooltip.topPx}px`,
            transform: hoveredTooltip.placement === 'above' ? 'translateY(-100%)' : 'none',
          }}
          className="pointer-events-none absolute z-30 rounded-lg border border-slate-200 bg-white/98 p-3 text-left shadow-lg backdrop-blur-sm transition-opacity duration-150 dark:border-slate-700 dark:bg-slate-950/98"
        >
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px]">
            <span className="font-mono font-semibold tabular-nums text-blue-700 dark:text-sky-300">
              {copy.roadmapTimelineStageLabel.replace('{step}', hoveredNode.stepNumber)}
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
              ·
            </span>
            <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200">
              {hoveredNode.quarter}
            </span>
            {hoveredNode.category && (
              <>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <span className="font-medium text-slate-500 dark:text-slate-400">
                  {hoveredNode.category}
                </span>
              </>
            )}
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
              ·
            </span>
            <span
              className={`font-semibold tabular-nums ${NODE_STATUS_TEXT_STYLES[hoveredNode.status]}`}
            >
              {statusLabelMap[hoveredNode.status]} ({hoveredNode.completionPercent}%)
            </span>
          </div>

          <p className="mt-1 text-xs font-semibold leading-snug text-slate-900 dark:text-slate-100">
            {hoveredNode.title}
          </p>

          <ul className="mt-2 space-y-1 border-t border-slate-100 pt-2 dark:border-slate-800/80">
            {hoveredNode.achievements.slice(0, 2).map((achievement, idx) => (
              <li
                key={`${hoveredNode.id}-tip-${idx}`}
                className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300"
              >
                {renderAchievementBulletIcon(hoveredNode.status)}
                <span className="line-clamp-2">{achievement}</span>
              </li>
            ))}
          </ul>

          {hoveredNode.pendingSubMilestoneCount > 0 && (
            <div className="mt-2 inline-flex items-center gap-1 rounded border border-amber-200/90 bg-amber-50/90 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-amber-800 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-300">
              <CircleDashed className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>
                {copy.roadmapPendingTasksBadge.replace(
                  '{count}',
                  String(hoveredNode.pendingSubMilestoneCount)
                )}
              </span>
            </div>
          )}

          <p className="mt-2 text-[10px] font-medium text-slate-400 dark:text-slate-500">
            {copy.roadmapTimelineTooltipExpandHint}
          </p>
        </div>
      )}

      {/* Click-to-Expand Stage Achievements Panel */}
      {activeNode && (
        <div
          id={detailPanelId}
          data-testid="roadmap-timeline-detail-panel"
          data-milestone-id={activeNode.id}
          className="mt-3 border-t border-slate-200/90 pt-3 dark:border-slate-800"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                <span className="font-mono font-semibold tabular-nums text-blue-700 dark:text-sky-300">
                  {copy.roadmapTimelineStageLabel.replace('{step}', activeNode.stepNumber)}
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                  {activeNode.quarter}
                </span>
                {activeNode.category && (
                  <>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                      ·
                    </span>
                    <span className="font-medium text-slate-600 dark:text-slate-300">
                      {activeNode.category}
                    </span>
                  </>
                )}
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <span
                  className={`font-semibold tabular-nums ${NODE_STATUS_TEXT_STYLES[activeNode.status]}`}
                >
                  {statusLabelMap[activeNode.status]} ({activeNode.completionPercent}%)
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <span
                  className={`inline-flex items-center gap-0.5 font-medium ${NODE_PRIORITY_TEXT_STYLES[activeNode.priority]}`}
                >
                  {renderPriorityGlyph(activeNode.priority)}
                  <span>{priorityLabelMap[activeNode.priority]}</span>
                </span>
              </div>

              <h4 className="mt-1 text-sm font-semibold leading-snug text-slate-900 dark:text-slate-100">
                {activeNode.title}
              </h4>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {nodes.length > 1 && (
                <>
                  <button
                    type="button"
                    data-testid="roadmap-timeline-prev-stage"
                    aria-label={copy.roadmapTimelinePrevStage}
                    disabled={activeIndex <= 0}
                    onClick={() => handleStepStage(-1)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    data-testid="roadmap-timeline-next-stage"
                    aria-label={copy.roadmapTimelineNextStage}
                    disabled={activeIndex >= nodes.length - 1}
                    onClick={() => handleStepStage(1)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </>
              )}

              <button
                type="button"
                data-testid="roadmap-timeline-close-detail"
                aria-label={copy.roadmapTimelineCloseDetail}
                onClick={handleCloseExpandedDetail}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="mt-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              {copy.roadmapTimelineAchievementsTitle}
            </p>
            <ul
              data-testid="roadmap-timeline-achievements"
              className="mt-1.5 space-y-1.5"
            >
              {activeNode.achievements.map((achievement, idx) => (
                <li
                  key={`${activeNode.id}-ach-${idx}`}
                  data-testid="roadmap-timeline-achievement-item"
                  className="flex items-start gap-2 text-xs leading-relaxed text-slate-700 dark:text-slate-200"
                >
                  {renderAchievementBulletIcon(activeNode.status)}
                  <span>{achievement}</span>
                </li>
              ))}
            </ul>
          </div>

          {(activeNode.details || activeNode.notes) && (
            <div className="mt-2.5 space-y-2 border-t border-slate-200/70 pt-2.5 dark:border-slate-800/80">
              {activeNode.details && (
                <div data-testid="roadmap-timeline-details-context">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {copy.roadmapMilestoneDetailsLabel}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                    {activeNode.details}
                  </p>
                </div>
              )}
              {activeNode.notes && (
                <div
                  data-testid="roadmap-timeline-notes-context"
                  className="rounded-md bg-slate-100/70 px-2.5 py-2 dark:bg-slate-800/45"
                >
                  <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    {copy.roadmapMilestoneNotesLabel}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {activeNode.notes}
                  </p>
                </div>
              )}
            </div>
          )}

          <SubMilestoneDependencyPanel
            milestoneId={activeNode.id}
            subMilestones={activeRawMilestone?.subMilestones}
            language={language}
            variant="timeline"
            canManage={canManage}
            canEditSubMilestones={canEditSubMilestones}
            onAddSubMilestone={onAddSubMilestone}
            onToggleSubMilestone={onToggleSubMilestone}
            onDeleteSubMilestone={onDeleteSubMilestone}
          />

          {(activeNode.targetDate || activeNode.updatedAt || activeNode.linkUrl) && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2 dark:border-slate-800/80">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                {activeNode.targetDate && (
                  <span>
                    {copy.roadmapTimelineTargetDate.replace('{date}', activeNode.targetDate)}
                  </span>
                )}
                {activeNode.targetDate && activeNode.updatedAt && (
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                    ·
                  </span>
                )}
                {activeNode.updatedAt && (
                  <span>
                    {copy.roadmapTimelineUpdatedAt.replace('{date}', activeNode.updatedAt)}
                  </span>
                )}
              </div>

              {activeNode.linkUrl && (
                <a
                  href={activeNode.linkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="roadmap-timeline-detail-link"
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold text-blue-700 transition-colors hover:text-blue-800 dark:text-sky-300 dark:hover:text-sky-200"
                >
                  <span>{copy.roadmapOpenLink}</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
