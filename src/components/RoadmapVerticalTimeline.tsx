import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleDashed,
  Clock,
  ExternalLink,
  FileText,
  ListChecks,
  MessageSquarePlus,
  Minus,
  Pencil,
  Search,
  StickyNote,
  Trash2,
  TrendingDown,
  TrendingUp,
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
  filterRoadmapMilestonesByPriority,
  filterRoadmapMilestonesByQuery,
  resolveDynamicMilestoneProgress,
  resolveMilestoneScheduleTrend,
  resolveRoadmapMilestoneContext,
  resolveRoadmapMilestonePriority,
  resolveRoadmapMilestoneText,
  resolveRoadmapTimelineConnectorState,
  resolveStageSubMilestoneSummary,
  type MilestoneScheduleTrend,
  type RoadmapTimelineConnectorState,
  type StoredMilestoneNoteEntry,
} from '../lib/projectRoadmap';
import { CircularProgressRing } from './CircularProgressRing';
import { SubMilestoneDependencyPanel } from './SubMilestoneDependencyPanel';

interface RoadmapVerticalTimelineProps {
  milestones: ReadonlyArray<ProjectRoadmapMilestone>;
  language: AppLanguage;
  expandedIds: Record<string, boolean>;
  statusLabelMap: Record<RoadmapMilestoneStatus, string>;
  priorityLabelMap: Record<RoadmapMilestonePriority, string>;
  canManage: boolean;
  canEditSubMilestones?: boolean;
  canEditNotes?: boolean;
  canToggleCompletion?: boolean;
  editingNoteStageId: string | null;
  noteInputValue: string;
  noteError: string | null;
  customMilestoneNotes?: Record<string, StoredMilestoneNoteEntry>;
  onToggleExpand: (milestoneId: string) => void;
  onToggleMilestoneCompletion?: (milestoneId: string) => void;
  onCyclePriority: (milestoneId: string) => void;
  onSetPriority?: (milestoneId: string, priority: RoadmapMilestonePriority) => void;
  onCycleStatus: (milestoneId: string) => void;
  onDeleteCustom: (milestoneId: string) => void;
  onOpenNoteEditor: (milestoneId: string, existingNote: string) => void;
  onChangeNoteInput: (value: string) => void;
  onSaveMilestoneNote: (e: FormEvent, milestoneId: string) => void;
  onCancelNoteEditor: () => void;
  onClearMilestoneNote: (milestoneId: string) => void;
  onAddSubMilestone: (
    milestoneId: string,
    title: string,
    dependsOn?: string[],
    options?: {
      kind?: RoadmapSubMilestoneKind;
      deliverableSpec?: string;
    }
  ) => { valid: boolean; error?: string };
  onToggleSubMilestone: (milestoneId: string, subId: string) => void;
  onDeleteSubMilestone: (milestoneId: string, subId: string) => void;
}

const STATUS_NODE_STYLES: Record<RoadmapMilestoneStatus, string> = {
  completed:
    'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-slate-950',
  in_progress:
    'border-blue-600 bg-blue-50 text-blue-700 ring-4 ring-blue-500/15 dark:border-sky-400 dark:bg-sky-950 dark:text-sky-300 dark:ring-sky-400/15',
  planned:
    'border-slate-300 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400',
};

const VERTICAL_RAIL_STYLES: Record<
  Exclude<RoadmapTimelineConnectorState, 'none'>,
  string
> = {
  completed: 'my-1 w-[2px] min-h-[20px] flex-1 rounded-full bg-emerald-500 dark:bg-emerald-400',
  active:
    'my-1 w-[2px] min-h-[20px] flex-1 rounded-full bg-gradient-to-b from-emerald-500 via-blue-500 to-blue-400 dark:from-emerald-400 dark:via-sky-400 dark:to-blue-500',
  upcoming:
    'my-1 w-0 min-h-[20px] flex-1 border-l-2 border-dashed border-slate-300 dark:border-slate-700',
};

const STATUS_BADGE_STYLES: Record<RoadmapMilestoneStatus, string> = {
  completed:
    'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-300',
  in_progress:
    'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800/80 dark:bg-blue-950/60 dark:text-blue-300',
  planned:
    'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-300',
};

const STATUS_PROGRESS_FILL_STYLES: Record<RoadmapMilestoneStatus, string> = {
  completed: 'bg-emerald-600 dark:bg-emerald-500',
  in_progress: 'bg-blue-600 dark:bg-blue-500',
  planned: 'bg-amber-500 dark:bg-amber-400',
};

const STATUS_PROGRESS_TEXT_STYLES: Record<RoadmapMilestoneStatus, string> = {
  completed: 'text-emerald-700 dark:text-emerald-400',
  in_progress: 'text-blue-700 dark:text-blue-400',
  planned: 'text-slate-500 dark:text-slate-400',
};

const PRIORITY_LEVELS: ReadonlyArray<RoadmapMilestonePriority> = [
  'high',
  'medium',
  'low',
];

const PRIORITY_COLOR_TOKENS: Record<RoadmapMilestonePriority, 'rose' | 'amber' | 'sky'> = {
  high: 'rose',
  medium: 'amber',
  low: 'sky',
};

const PRIORITY_DOT_STYLES: Record<RoadmapMilestonePriority, string> = {
  high: 'bg-rose-500 dark:bg-rose-400',
  medium: 'bg-amber-500 dark:bg-amber-400',
  low: 'bg-sky-500 dark:bg-sky-400',
};

const PRIORITY_CARD_STYLES: Record<RoadmapMilestonePriority, string> = {
  high: 'border border-rose-200/80 border-l-[3px] border-l-rose-500 bg-rose-50/35 hover:bg-rose-50/60 dark:border-rose-900/60 dark:border-l-rose-500 dark:bg-rose-950/20 dark:hover:bg-rose-950/35',
  medium:
    'border border-amber-200/80 border-l-[3px] border-l-amber-500 bg-amber-50/30 hover:bg-amber-50/55 dark:border-amber-900/60 dark:border-l-amber-400 dark:bg-amber-950/20 dark:hover:bg-amber-950/35',
  low: 'border border-sky-200/80 border-l-[3px] border-l-sky-500 bg-sky-50/30 hover:bg-sky-50/55 dark:border-sky-900/60 dark:border-l-sky-400 dark:bg-sky-950/20 dark:hover:bg-sky-950/35',
};

const PRIORITY_CARD_EXPANDED_RING: Record<RoadmapMilestonePriority, string> = {
  high: 'ring-1 ring-rose-200/90 dark:ring-rose-800/70',
  medium: 'ring-1 ring-amber-200/90 dark:ring-amber-800/70',
  low: 'ring-1 ring-sky-200/90 dark:ring-sky-800/70',
};

const PRIORITY_BADGE_STYLES: Record<RoadmapMilestonePriority, string> = {
  high: 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/80 dark:bg-rose-950/70 dark:text-rose-300',
  medium:
    'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/80 dark:bg-amber-950/70 dark:text-amber-300',
  low: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/80 dark:bg-sky-950/70 dark:text-sky-300',
};

const TREND_TEXT_STYLES: Record<MilestoneScheduleTrend, string> = {
  ahead: 'text-emerald-700 dark:text-emerald-400',
  on_track: 'text-sky-700 dark:text-sky-400',
  delayed: 'text-rose-700 dark:text-rose-400',
};

function renderTrendArrowIcon(trend: MilestoneScheduleTrend) {
  switch (trend) {
    case 'ahead':
      return <TrendingUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'on_track':
      return <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'delayed':
      return <TrendingDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
}

function renderVerticalNodeIcon(status: RoadmapMilestoneStatus) {
  switch (status) {
    case 'completed':
      return <Check className="h-3.5 w-3.5 stroke-[2.75]" aria-hidden="true" />;
    case 'in_progress':
      return <Clock className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'planned':
      return <Calendar className="h-3.5 w-3.5" aria-hidden="true" />;
  }
}

function renderStatusIcon(status: RoadmapMilestoneStatus) {
  switch (status) {
    case 'completed':
      return <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'in_progress':
      return <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'planned':
      return <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
}

function renderPriorityIcon(priority: RoadmapMilestonePriority) {
  switch (priority) {
    case 'high':
      return <ArrowUp className="h-3 w-3 shrink-0" aria-hidden="true" />;
    case 'medium':
      return <Minus className="h-3 w-3 shrink-0" aria-hidden="true" />;
    case 'low':
      return <ArrowDown className="h-3 w-3 shrink-0" aria-hidden="true" />;
  }
}

export function RoadmapVerticalTimeline({
  milestones,
  language,
  expandedIds,
  statusLabelMap,
  priorityLabelMap,
  canManage,
  canEditSubMilestones = false,
  canEditNotes = false,
  canToggleCompletion = false,
  editingNoteStageId,
  noteInputValue,
  noteError,
  customMilestoneNotes,
  onToggleExpand,
  onToggleMilestoneCompletion,
  onCyclePriority,
  onSetPriority,
  onCycleStatus,
  onDeleteCustom,
  onOpenNoteEditor,
  onChangeNoteInput,
  onSaveMilestoneNote,
  onCancelNoteEditor,
  onClearMilestoneNote,
  onAddSubMilestone,
  onToggleSubMilestone,
  onDeleteSubMilestone,
}: RoadmapVerticalTimelineProps) {
  const copy = UI_STRINGS[language].detail;
  const [searchQuery, setSearchQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'all' | RoadmapMilestonePriority>('all');
  const [openSubPanels, setOpenSubPanels] = useState<Record<string, boolean>>({});

  const focusSubMilestoneInput = (milestoneId: string) => {
    if (typeof window === 'undefined') return;
    window.requestAnimationFrame(() => {
      const el = document.getElementById(`roadmap-submilestone-input-${milestoneId}`);
      if (el instanceof HTMLInputElement) {
        el.focus();
      }
    });
  };

  const handleToggleSubPanel = (milestoneId: string, currentlyExpanded: boolean) => {
    if (currentlyExpanded) {
      focusSubMilestoneInput(milestoneId);
      return;
    }
    setOpenSubPanels((prev) => {
      const nextOpen = !prev[milestoneId];
      if (nextOpen) {
        focusSubMilestoneInput(milestoneId);
      }
      return {
        ...prev,
        [milestoneId]: nextOpen,
      };
    });
  };

  const searchedMilestones = useMemo(
    () =>
      filterRoadmapMilestonesByQuery(milestones, searchQuery, {
        statusLabels: statusLabelMap,
        priorityLabels: priorityLabelMap,
      }),
    [milestones, searchQuery, statusLabelMap, priorityLabelMap]
  );

  const filteredMilestones = useMemo(
    () => filterRoadmapMilestonesByPriority(searchedMilestones, priorityFilter),
    [searchedMilestones, priorityFilter]
  );

  const priorityCounts = useMemo(() => {
    const counts: Record<RoadmapMilestonePriority, number> = {
      high: 0,
      medium: 0,
      low: 0,
    };
    for (const item of searchedMilestones) {
      counts[resolveRoadmapMilestonePriority(item)] += 1;
    }
    return counts;
  }, [searchedMilestones]);

  if (milestones.length === 0) {
    return null;
  }

  const trimmedQuery = searchQuery.trim();
  const isSearchActive = trimmedQuery.length > 0;
  const isFilterActive = isSearchActive || priorityFilter !== 'all';
  const countLabel = isFilterActive
    ? copy.roadmapVerticalSearchCount
        .replace('{visible}', String(filteredMilestones.length))
        .replace('{total}', String(milestones.length))
    : `01–${String(milestones.length).padStart(2, '0')}`;

  return (
    <div
      data-testid="roadmap-vertical-timeline"
      className="rounded-lg border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-950/60"
    >
      {/* Compact Vertical Timeline Header & Search Bar */}
      <div className="flex flex-col gap-2 border-b border-slate-200/80 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-4 dark:border-slate-800">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-[11px] font-semibold text-slate-700 dark:text-slate-200">
            {copy.roadmapVerticalTimelineHeading}
          </span>
          <span
            data-testid="roadmap-vertical-count"
            className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500"
          >
            {countLabel}
          </span>
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500"
            aria-hidden="true"
          />
          <input
            type="text"
            data-testid="roadmap-vertical-search-input"
            aria-label={copy.roadmapVerticalSearchAria}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={copy.roadmapVerticalSearchPlaceholder}
            className="h-9 w-full rounded-md border border-slate-200 bg-slate-50/75 pr-8 pl-8 text-xs text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-500 focus:bg-white focus:outline-none sm:h-7 dark:border-slate-700 dark:bg-slate-900/75 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-sky-500 dark:focus:bg-slate-950"
          />
          {isSearchActive && (
            <button
              type="button"
              data-testid="roadmap-vertical-search-clear"
              aria-label={copy.roadmapVerticalSearchClear}
              onClick={() => setSearchQuery('')}
              className="absolute top-1/2 right-1.5 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700 sm:h-5 sm:w-5 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Priority Color-Coding Legend & Quick Filter Strip */}
      <div
        data-testid="roadmap-vertical-priority-legend"
        className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 bg-slate-50/55 px-3.5 py-2 sm:px-4 dark:border-slate-800/80 dark:bg-slate-900/35"
      >
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          {copy.roadmapPriorityLegendLabel}
        </span>

        <div
          role="group"
          aria-label={copy.roadmapPriorityLegendLabel}
          className="flex flex-wrap items-center gap-1.5"
        >
          <button
            type="button"
            aria-pressed={priorityFilter === 'all'}
            data-testid="roadmap-priority-filter-all"
            onClick={() => setPriorityFilter('all')}
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
              priorityFilter === 'all'
                ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <span>{copy.roadmapPriorityFilterAll}</span>
            <span className="font-mono text-[10px] tabular-nums opacity-75">
              {searchedMilestones.length}
            </span>
          </button>

          {PRIORITY_LEVELS.map((level) => {
            const isActive = priorityFilter === level;
            return (
              <button
                key={level}
                type="button"
                aria-pressed={isActive}
                data-testid={`roadmap-priority-filter-${level}`}
                onClick={() =>
                  setPriorityFilter((prev) => (prev === level ? 'all' : level))
                }
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  isActive
                    ? PRIORITY_BADGE_STYLES[level]
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 shrink-0 rounded-full ${PRIORITY_DOT_STYLES[level]}`}
                />
                <span>{priorityLabelMap[level]}</span>
                <span className="font-mono text-[10px] tabular-nums opacity-75">
                  {priorityCounts[level]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Vertical Timeline Spine & Milestone Rows */}
      {filteredMilestones.length === 0 ? (
        searchedMilestones.length === 0 ? (
          <div
            data-testid="roadmap-vertical-search-empty"
            className="flex flex-col items-center gap-2.5 px-4 py-6 text-center"
          >
            <p className="max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {copy.roadmapVerticalSearchEmpty}
            </p>
            <button
              type="button"
              data-testid="roadmap-vertical-search-clear-cta"
              onClick={() => {
                setSearchQuery('');
                setPriorityFilter('all');
              }}
              className="inline-flex shrink-0 items-center whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              {copy.roadmapVerticalSearchClear}
            </button>
          </div>
        ) : (
          <div
            data-testid="roadmap-vertical-priority-empty"
            className="flex flex-col items-center gap-2.5 px-4 py-6 text-center"
          >
            <p className="max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {copy.roadmapPriorityFilterEmpty}
            </p>
            <button
              type="button"
              data-testid="roadmap-priority-reset-cta"
              onClick={() => setPriorityFilter('all')}
              className="inline-flex shrink-0 items-center whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              {copy.roadmapPriorityResetFilter}
            </button>
          </div>
        )
      ) : (
      <ol
        data-testid="roadmap-milestone-list"
        aria-label={copy.roadmapVerticalTimelineAria}
        className="px-3.5 py-3.5 sm:px-4 sm:py-4"
      >
        {filteredMilestones.map((item, index) => {
          const nextItem = filteredMilestones[index + 1];
          const connectorState = resolveRoadmapTimelineConnectorState(
            item.status,
            nextItem?.status
          );
          const originalIndex = milestones.findIndex((m) => m.id === item.id);
          const stepNumber = String(
            (originalIndex >= 0 ? originalIndex : index) + 1
          ).padStart(2, '0');
          const text = resolveRoadmapMilestoneText(item, language);
          const context = resolveRoadmapMilestoneContext(item, language);
          const priority = resolveRoadmapMilestonePriority(item);
          const priorityLabel = priorityLabelMap[priority];
          const priorityAriaLabel = copy.roadmapPriorityAria.replace(
            '{priority}',
            priorityLabel
          );
          const isCustom = item.source === 'maker' && canManage;
          const allowEditNotes = canManage || canEditNotes;
          const allowEditSubMilestones = canManage || canEditSubMilestones;
          const allowToggleCompletion = canManage || canToggleCompletion;
          const isCompleted = item.status === 'completed';
          const checkboxAriaLabel = (
            isCompleted
              ? copy.roadmapMilestoneCheckboxMarkIncompleteAria
              : copy.roadmapMilestoneCheckboxMarkCompleteAria
          ).replace('{title}', text.title);
          const isExpanded = Boolean(expandedIds[item.id]);
          const isSubPanelInlineOpen = !isExpanded && Boolean(openSubPanels[item.id]);
          const isSubMilestonesVisible = isExpanded || isSubPanelInlineOpen;
          const panelId = `roadmap-milestone-panel-${item.id}`;
          const milestonePercent = resolveDynamicMilestoneProgress(item).percent;
          const scheduleTrend = resolveMilestoneScheduleTrend(item);
          const trendLabel =
            scheduleTrend.trend === 'ahead'
              ? copy.roadmapTrendAhead
              : scheduleTrend.trend === 'delayed'
                ? copy.roadmapTrendDelayed
                : copy.roadmapTrendOnTrack;
          const trendAria = copy.roadmapTrendAria
            .replace('{trend}', trendLabel)
            .replace('{due}', scheduleTrend.dueDateLabel);
          const subSummary = resolveStageSubMilestoneSummary(item.subMilestones);
          const progressAriaLabel = copy.roadmapMilestoneProgressAria
            .replace('{title}', text.title)
            .replace('{percent}', String(milestonePercent));

          const targetDateValue = item.targetDate?.trim();
          const dateMarkerMeta = targetDateValue
            ? copy.roadmapVerticalDateMarkerDue.replace('{date}', targetDateValue)
            : context.updatedAt
              ? copy.roadmapVerticalDateMarkerUpdated.replace('{date}', context.updatedAt)
              : null;

          return (
            <li
              key={item.id}
              id={`roadmap-milestone-item-${item.id}`}
              data-testid="roadmap-milestone-item"
              data-milestone-id={item.id}
              data-milestone-status={item.status}
              data-milestone-priority={priority}
              data-milestone-has-context={context.hasCustomNotesOrDetails ? 'true' : 'false'}
              data-milestone-expanded={isExpanded ? 'true' : 'false'}
              className="relative grid grid-cols-[24px_minmax(0,1fr)] gap-x-2 sm:grid-cols-[112px_28px_minmax(0,1fr)] sm:gap-x-3.5"
            >
              {/* Date Marker Column (Desktop Left / Mobile Top) */}
              <div
                data-testid="roadmap-vertical-date-marker"
                className="col-start-2 row-start-1 mb-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-left sm:col-start-1 sm:row-start-1 sm:mb-0 sm:flex-col sm:items-end sm:gap-0.5 sm:pt-1 sm:text-right"
              >
                <div className="inline-flex items-center gap-1.5 sm:justify-end">
                  <span className="font-mono text-[10px] font-semibold tabular-nums text-slate-400 dark:text-slate-500">
                    #{stepNumber}
                  </span>
                  <span className="font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                    {item.quarter}
                  </span>
                </div>
                {dateMarkerMeta && (
                  <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                    {dateMarkerMeta}
                  </span>
                )}
              </div>

              {/* Vertical Timeline Spine & Circular Completion Status Node */}
              <div className="col-start-1 row-start-1 row-span-2 flex flex-col items-center sm:col-start-2 sm:row-span-1">
                <span
                  data-testid="roadmap-vertical-status-node"
                  data-status={item.status}
                  aria-hidden="true"
                  className={`relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 sm:h-7 sm:w-7 ${STATUS_NODE_STYLES[item.status]}`}
                >
                  {renderVerticalNodeIcon(item.status)}
                  <span
                    data-testid="roadmap-vertical-priority-dot"
                    data-priority={priority}
                    className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-slate-950 ${PRIORITY_DOT_STYLES[priority]}`}
                  />
                </span>
                {connectorState !== 'none' && (
                  <span
                    data-testid="roadmap-vertical-connector"
                    data-connector-state={connectorState}
                    aria-hidden="true"
                    className={VERTICAL_RAIL_STYLES[connectorState]}
                  />
                )}
              </div>

              {/* Milestone Body & Interactive Controls */}
              <div
                className={`col-start-2 row-start-2 min-w-0 sm:col-start-3 sm:row-start-1 ${
                  nextItem ? 'pb-5' : 'pb-0.5'
                }`}
              >
                <div
                  data-testid="roadmap-milestone-card"
                  data-priority={priority}
                  data-priority-color={PRIORITY_COLOR_TOKENS[priority]}
                  className={`rounded-lg px-2.5 py-2 transition-colors ${PRIORITY_CARD_STYLES[priority]} ${
                    isExpanded ? PRIORITY_CARD_EXPANDED_RING[priority] : ''
                  }`}
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      {allowToggleCompletion && onToggleMilestoneCompletion && (
                        <label
                          title={checkboxAriaLabel}
                          className="mt-3 inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md p-1.5 -m-1.5 transition-colors hover:bg-slate-200/60 dark:hover:bg-slate-800/70"
                        >
                          <input
                            type="checkbox"
                            data-testid="roadmap-milestone-checkbox"
                            data-milestone-id={item.id}
                            checked={isCompleted}
                            aria-label={checkboxAriaLabel}
                            onChange={() => onToggleMilestoneCompletion(item.id)}
                            className="h-4 w-4 cursor-pointer rounded border-slate-300 text-emerald-600 accent-emerald-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-slate-600 dark:bg-slate-900 dark:accent-emerald-500"
                          />
                        </label>
                      )}
                      <div className="mt-0.5 shrink-0">
                        <CircularProgressRing
                          percent={milestonePercent}
                          status={item.status}
                          milestoneId={item.id}
                          ariaLabel={progressAriaLabel}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          data-testid="roadmap-milestone-trigger"
                          aria-expanded={isExpanded}
                          aria-controls={panelId}
                          onClick={() => onToggleExpand(item.id)}
                          className="group flex w-full min-w-0 flex-col rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                        >
                        <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                          {item.category && (
                            <>
                              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                {item.category}
                              </span>
                              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                                ·
                              </span>
                            </>
                          )}
                          <span
                            data-testid="roadmap-milestone-trend"
                            data-trend={scheduleTrend.trend}
                            data-due-date={scheduleTrend.dueDateLabel}
                            aria-label={trendAria}
                            title={trendAria}
                            className={`inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold ${TREND_TEXT_STYLES[scheduleTrend.trend]}`}
                          >
                            {renderTrendArrowIcon(scheduleTrend.trend)}
                            <span>{trendLabel}</span>
                          </span>
                          {subSummary.pending > 0 ? (
                            <span
                              data-testid="roadmap-milestone-pending-indicator"
                              data-pending-count={subSummary.pending}
                              className="inline-flex items-center gap-1 rounded border border-amber-200/90 bg-amber-50/90 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-amber-800 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-300"
                            >
                              <CircleDashed className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span>
                                {copy.roadmapPendingTasksBadge.replace(
                                  '{count}',
                                  String(subSummary.pending)
                                )}
                              </span>
                            </span>
                          ) : (
                            subSummary.total > 0 && (
                              <span
                                data-testid="roadmap-milestone-done-indicator"
                                className="inline-flex items-center gap-1 text-[10px] font-medium tabular-nums text-emerald-700 dark:text-emerald-400"
                              >
                                <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span>
                                  {copy.roadmapAllSubTasksDone.replace(
                                    '{count}',
                                    String(subSummary.total)
                                  )}
                                </span>
                              </span>
                            )
                          )}
                        </div>

                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-xs font-semibold leading-snug text-slate-900 transition-colors group-hover:text-blue-700 sm:text-sm dark:text-slate-100 dark:group-hover:text-sky-300">
                            {text.title}
                          </h4>
                          <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-medium text-slate-400 transition-colors group-hover:text-blue-700 dark:text-slate-500 dark:group-hover:text-sky-300">
                            {context.hasCustomNotesOrDetails && (
                              <span className="hidden sm:inline">
                                {isExpanded
                                  ? copy.roadmapCollapseDetailsAction
                                  : copy.roadmapExpandDetailsAction}
                              </span>
                            )}
                            <ChevronDown
                              className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${
                                isExpanded ? 'rotate-180' : ''
                              }`}
                              aria-hidden="true"
                            />
                          </span>
                        </div>

                        {context.isExplicitNote && (
                          <p
                            data-testid="roadmap-milestone-note-snippet"
                            className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300"
                          >
                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                              {copy.roadmapNotePrefix}:
                            </span>{' '}
                            {context.updateNote}
                            {context.updatedAt && (
                              <span className="ml-1.5 inline-block whitespace-nowrap font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                                · {context.updatedAt}
                              </span>
                            )}
                          </p>
                        )}
                      </button>

                      {(allowEditNotes || allowEditSubMilestones || subSummary.total > 0) && (
                        <div className="mt-1.5">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            {(allowEditSubMilestones || subSummary.total > 0) && (
                              <button
                                type="button"
                                data-testid="roadmap-milestone-submilestones-toggle"
                                data-milestone-id={item.id}
                                aria-expanded={isSubMilestonesVisible}
                                aria-label={copy.roadmapSubMilestonesToggleAria.replace(
                                  '{title}',
                                  text.title
                                )}
                                onClick={() => handleToggleSubPanel(item.id, isExpanded)}
                                className={`inline-flex items-center gap-1 text-[11px] font-medium transition-colors ${
                                  isSubPanelInlineOpen
                                    ? 'text-blue-700 dark:text-sky-300'
                                    : 'text-slate-500 hover:text-blue-700 dark:text-slate-400 dark:hover:text-sky-300'
                                }`}
                              >
                                <ListChecks className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span>
                                  {subSummary.total > 0
                                    ? copy.roadmapSubMilestonesCardButton
                                    : allowEditSubMilestones
                                      ? copy.roadmapAddSubMilestoneCardAction
                                      : copy.roadmapSubMilestonesCardButton}
                                </span>
                                {subSummary.total > 0 && (
                                  <span className="font-mono text-[10px] tabular-nums opacity-80">
                                    {subSummary.completed}/{subSummary.total}
                                  </span>
                                )}
                              </button>
                            )}

                            {allowEditNotes && (
                              <button
                                type="button"
                                data-testid="roadmap-milestone-note-toggle"
                                aria-expanded={editingNoteStageId === item.id}
                                onClick={() =>
                                  onOpenNoteEditor(
                                    item.id,
                                    customMilestoneNotes?.[item.id]?.note ??
                                      (context.isExplicitNote ? context.updateNote : '')
                                  )
                                }
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 transition-colors hover:text-blue-700 dark:text-slate-400 dark:hover:text-sky-300"
                              >
                                {context.isExplicitNote ? (
                                  <Pencil className="h-3 w-3 shrink-0" aria-hidden="true" />
                                ) : (
                                  <MessageSquarePlus
                                    className="h-3 w-3 shrink-0"
                                    aria-hidden="true"
                                  />
                                )}
                                <span>
                                  {context.isExplicitNote
                                    ? copy.roadmapEditNoteButton
                                    : copy.roadmapAddNoteButton}
                                </span>
                              </button>
                            )}
                          </div>

                          {allowEditNotes && editingNoteStageId === item.id && (
                            <form
                              data-testid="roadmap-milestone-note-form"
                              onSubmit={(e) => onSaveMilestoneNote(e, item.id)}
                              className="mt-2 flex flex-wrap items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50/90 p-2 dark:border-slate-800 dark:bg-slate-900/70"
                            >
                              <input
                                type="text"
                                data-testid="roadmap-milestone-note-input"
                                aria-label={copy.roadmapMilestoneNotePlaceholder}
                                maxLength={180}
                                value={noteInputValue}
                                onChange={(e) => onChangeNoteInput(e.target.value)}
                                placeholder={copy.roadmapMilestoneNotePlaceholder}
                                className="w-full min-w-0 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none sm:w-auto sm:min-w-[180px] sm:flex-1 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                              />
                              <div className="flex flex-wrap shrink-0 items-center gap-1.5">
                                <span
                                  data-testid="roadmap-milestone-note-charcount"
                                  className="font-mono text-[10px] tabular-nums text-slate-400 dark:text-slate-500"
                                >
                                  {noteInputValue.trim().length}/180
                                </span>
                                <button
                                  type="submit"
                                  data-testid="roadmap-milestone-note-submit"
                                  className="inline-flex shrink-0 items-center whitespace-nowrap rounded-md bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
                                >
                                  {copy.roadmapSaveNoteButton}
                                </button>
                                <button
                                  type="button"
                                  onClick={onCancelNoteEditor}
                                  className="inline-flex shrink-0 items-center whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
                                >
                                  {copy.roadmapCancelNoteButton}
                                </button>
                                {Boolean(customMilestoneNotes?.[item.id]) && (
                                  <button
                                    type="button"
                                    data-testid="roadmap-milestone-note-clear"
                                    onClick={() => onClearMilestoneNote(item.id)}
                                    className="inline-flex shrink-0 items-center whitespace-nowrap rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-300"
                                  >
                                    {copy.roadmapRemoveNoteButton}
                                  </button>
                                )}
                              </div>
                              {noteError && (
                                <p
                                  role="alert"
                                  className="w-full text-[11px] font-medium text-rose-700 dark:text-rose-400"
                                >
                                  {noteError}
                                </p>
                              )}
                            </form>
                          )}
                        </div>
                      )}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5 self-start">
                      <button
                        type="button"
                        onClick={() => onCyclePriority(item.id)}
                        title={`${priorityAriaLabel} · ${copy.roadmapCyclePriorityHint}`}
                        aria-label={priorityAriaLabel}
                        data-testid="roadmap-priority-badge"
                        data-priority={priority}
                        className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1 text-[11px] font-semibold transition-opacity hover:opacity-85 ${PRIORITY_BADGE_STYLES[priority]}`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-2 w-2 shrink-0 rounded-full ${PRIORITY_DOT_STYLES[priority]}`}
                        />
                        {renderPriorityIcon(priority)}
                        <span>{priorityLabel}</span>
                      </button>

                      <div
                        role="group"
                        aria-label={copy.roadmapPriorityColorGroupAria.replace(
                          '{title}',
                          text.title
                        )}
                        data-testid="roadmap-priority-color-picker"
                        className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-slate-200/90 bg-white/80 p-0.5 dark:border-slate-700/80 dark:bg-slate-900/80"
                      >
                        {PRIORITY_LEVELS.map((level) => {
                          const isSelected = priority === level;
                          const setAria = copy.roadmapPrioritySetAria
                            .replace('{title}', text.title)
                            .replace('{priority}', priorityLabelMap[level]);
                          return (
                            <button
                              key={level}
                              type="button"
                              aria-label={setAria}
                              aria-pressed={isSelected}
                              title={priorityLabelMap[level]}
                              data-testid={`roadmap-priority-swatch-${level}`}
                              onClick={() =>
                                onSetPriority
                                  ? onSetPriority(item.id, level)
                                  : onCyclePriority(item.id)
                              }
                              className={`inline-flex h-5 w-5 items-center justify-center rounded transition-colors ${
                                isSelected
                                  ? 'bg-slate-100 ring-1 ring-slate-400/80 dark:bg-slate-800 dark:ring-slate-500'
                                  : 'opacity-55 hover:bg-slate-100/80 hover:opacity-100 dark:hover:bg-slate-800/80'
                              }`}
                            >
                              <span
                                aria-hidden="true"
                                className={`h-2.5 w-2.5 rounded-full ${PRIORITY_DOT_STYLES[level]}`}
                              />
                            </button>
                          );
                        })}
                      </div>

                      {isCustom ? (
                        <button
                          type="button"
                          onClick={() => onCycleStatus(item.id)}
                          title={copy.roadmapCycleStatusHint}
                          data-testid="roadmap-status-label"
                          className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-opacity hover:opacity-85 ${STATUS_BADGE_STYLES[item.status]}`}
                        >
                          {renderStatusIcon(item.status)}
                          <span>{statusLabelMap[item.status]}</span>
                        </button>
                      ) : (
                        <span
                          data-testid="roadmap-status-label"
                          className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1 text-[11px] font-semibold ${STATUS_BADGE_STYLES[item.status]}`}
                        >
                          {renderStatusIcon(item.status)}
                          <span>{statusLabelMap[item.status]}</span>
                        </span>
                      )}

                      {isCustom && (
                        <button
                          type="button"
                          aria-label={`${copy.roadmapDeleteButton}: ${text.title}`}
                          onClick={() => onDeleteCustom(item.id)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Per-Milestone Completion Progress Bar */}
                  <div className="mt-2.5 flex items-center gap-3">
                    <div
                      data-testid="roadmap-milestone-progress"
                      data-progress-percent={milestonePercent}
                      role="progressbar"
                      aria-label={progressAriaLabel}
                      aria-valuenow={milestonePercent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${STATUS_PROGRESS_FILL_STYLES[item.status]}`}
                        style={{ width: `${milestonePercent}%` }}
                      />
                    </div>
                    <span
                      data-testid="roadmap-milestone-progress-value"
                      className={`w-9 shrink-0 text-right font-mono text-[11px] font-semibold tabular-nums ${STATUS_PROGRESS_TEXT_STYLES[item.status]}`}
                    >
                      {milestonePercent}%
                    </span>
                  </div>

                  {/* Quick Inline Sub-milestones Panel (when toggled directly without expanding full description/notes) */}
                  {isSubPanelInlineOpen && (
                    <div
                      data-testid="roadmap-milestone-inline-submilestones"
                      className="mt-2.5 border-t border-slate-200/80 pt-2.5 dark:border-slate-800"
                    >
                      <SubMilestoneDependencyPanel
                        milestoneId={item.id}
                        subMilestones={item.subMilestones}
                        language={language}
                        variant="list"
                        canManage={canManage}
                        canEditSubMilestones={canEditSubMilestones}
                        onAddSubMilestone={onAddSubMilestone}
                        onToggleSubMilestone={onToggleSubMilestone}
                        onDeleteSubMilestone={onDeleteSubMilestone}
                      />
                    </div>
                  )}

                  {/* Click-to-Disclose Description & Progress Update Note */}
                  {isExpanded && (
                    <div
                      id={panelId}
                      data-testid="roadmap-milestone-detail"
                      className="mt-3 space-y-2.5 border-t border-slate-200/80 pt-3 dark:border-slate-800"
                    >
                      {context.description && (
                        <div>
                          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            {copy.roadmapDescriptionLabel}
                          </p>
                          <p
                            data-testid="roadmap-milestone-description"
                            className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-200"
                          >
                            {context.description}
                          </p>
                        </div>
                      )}

                      {context.details && (
                        <div
                          data-testid="roadmap-milestone-details-context"
                          className="border-t border-slate-200/70 pt-2.5 dark:border-slate-800/80"
                        >
                          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            <BookOpen
                              className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-sky-400"
                              aria-hidden="true"
                            />
                            <span>{copy.roadmapMilestoneDetailsLabel}</span>
                          </p>
                          <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                            {context.details}
                          </p>
                        </div>
                      )}

                      {context.notes && (
                        <div
                          data-testid="roadmap-milestone-notes-context"
                          className="rounded-md bg-slate-100/65 px-3 py-2.5 dark:bg-slate-800/40"
                        >
                          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                            <StickyNote
                              className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                              aria-hidden="true"
                            />
                            <span>{copy.roadmapMilestoneNotesLabel}</span>
                          </p>
                          <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            {context.notes}
                          </p>
                        </div>
                      )}

                      <div
                        data-testid="roadmap-milestone-update-note"
                        className="rounded-md bg-slate-100/75 px-3 py-2.5 dark:bg-slate-800/50"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                            <FileText
                              className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400"
                              aria-hidden="true"
                            />
                            <span>{copy.roadmapUpdateNoteLabel}</span>
                          </span>
                          {context.updatedAt && (
                            <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                              {context.updatedAt}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                          {context.updateNote}
                        </p>
                      </div>

                      <SubMilestoneDependencyPanel
                        milestoneId={item.id}
                        subMilestones={item.subMilestones}
                        language={language}
                        variant="list"
                        canManage={canManage}
                        canEditSubMilestones={canEditSubMilestones}
                        onAddSubMilestone={onAddSubMilestone}
                        onToggleSubMilestone={onToggleSubMilestone}
                        onDeleteSubMilestone={onDeleteSubMilestone}
                      />

                      {item.linkUrl && (
                        <div>
                          <a
                            href={item.linkUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline dark:text-blue-400"
                          >
                            <span>{copy.roadmapOpenLink}</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      )}
    </div>
  );
}
