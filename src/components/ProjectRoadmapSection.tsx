import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  FileText,
  Filter,
  Lock,
  Map as MapIcon,
  Minus,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  AppLanguage,
  CatalogProject,
  ProjectRoadmapMilestone,
  RoadmapMilestonePriority,
  RoadmapMilestoneStatus,
} from '../types/vibeatlas';
import { UI_STRINGS } from '../data/i18n';
import { isAdminUser } from '../lib/adminAuth';
import type { MakerVerificationInfo } from '../lib/makerVerification';
import {
  ALL_ROADMAP_STATUSES,
  filterRoadmapMilestonesByStatuses,
  getNextRoadmapPriority,
  getNextRoadmapStatus,
  getRoadmapMilestoneCompletionPercent,
  loadStoredProjectRoadmaps,
  resolveProjectRoadmap,
  resolveRoadmapMilestoneContext,
  resolveRoadmapMilestonePriority,
  resolveRoadmapMilestoneText,
  saveStoredProjectRoadmaps,
  toggleRoadmapStatusVisibility,
  validateRoadmapMilestoneInput,
} from '../lib/projectRoadmap';
import { RoadmapHorizontalTimeline } from './RoadmapHorizontalTimeline';

interface ProjectRoadmapSectionProps {
  project: CatalogProject;
  makerVerification: MakerVerificationInfo;
  language: AppLanguage;
  user: User | null;
  onOpenClaimForm?: () => void;
}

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

const PRIORITY_BADGE_STYLES: Record<RoadmapMilestonePriority, string> = {
  high: 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/80 dark:bg-rose-950/60 dark:text-rose-300',
  medium:
    'border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-800/80 dark:bg-orange-950/60 dark:text-orange-300',
  low: 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300',
};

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

export function ProjectRoadmapSection({
  project,
  makerVerification,
  language,
  user,
  onOpenClaimForm,
}: ProjectRoadmapSectionProps) {
  const copy = UI_STRINGS[language].detail;

  const [visibleStatuses, setVisibleStatuses] = useState<RoadmapMilestoneStatus[]>([
    ...ALL_ROADMAP_STATUSES,
  ]);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [composerOpen, setComposerOpen] = useState<boolean>(false);
  const [customByProject, setCustomByProject] = useState(() => loadStoredProjectRoadmaps());

  const [titleInput, setTitleInput] = useState('');
  const [summaryInput, setSummaryInput] = useState('');
  const [updateNoteInput, setUpdateNoteInput] = useState('');
  const [quarterInput, setQuarterInput] = useState('2027 Q1');
  const [statusInput, setStatusInput] = useState<RoadmapMilestoneStatus>('planned');
  const [priorityInput, setPriorityInput] = useState<RoadmapMilestonePriority>('medium');
  const [categoryInput, setCategoryInput] = useState('');
  const [linkInput, setLinkInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setVisibleStatuses([...ALL_ROADMAP_STATUSES]);
    setExpandedIds({});
    setComposerOpen(false);
    setFormError(null);
    setTitleInput('');
    setSummaryInput('');
    setUpdateNoteInput('');
    setQuarterInput('2027 Q1');
    setStatusInput('planned');
    setPriorityInput('medium');
    setCategoryInput('');
    setLinkInput('');
  }, [project.id]);

  const isAdmin = isAdminUser(user);
  const isOwner = Boolean(user && !project.isCuratedSeed && project.ownerUid === user.uid);
  const canManage = Boolean(user && (isOwner || isAdmin));

  const customMilestones = customByProject[project.id] ?? [];

  const resolved = useMemo(
    () =>
      resolveProjectRoadmap(project, {
        makerVerification,
        customMilestones,
      }),
    [project, makerVerification, customMilestones]
  );

  const visibleMilestones = useMemo(
    () => filterRoadmapMilestonesByStatuses(resolved.milestones, visibleStatuses),
    [resolved.milestones, visibleStatuses]
  );

  const statusLabelMap: Record<RoadmapMilestoneStatus, string> = {
    completed: copy.roadmapStatusCompleted,
    in_progress: copy.roadmapStatusInProgress,
    planned: copy.roadmapStatusPlanned,
  };

  const priorityLabelMap: Record<RoadmapMilestonePriority, string> = {
    high: copy.roadmapPriorityHigh,
    medium: copy.roadmapPriorityMedium,
    low: copy.roadmapPriorityLow,
  };

  const statusCounts: Record<RoadmapMilestoneStatus, number> = {
    completed: resolved.summary.completed,
    in_progress: resolved.summary.inProgress,
    planned: resolved.summary.planned,
  };

  const isAllStatusesVisible = visibleStatuses.length === ALL_ROADMAP_STATUSES.length;

  const handleToggleStatusVisibility = (status: RoadmapMilestoneStatus) => {
    setVisibleStatuses((prev) => toggleRoadmapStatusVisibility(prev, status));
  };

  const handleShowAllStatuses = () => {
    setVisibleStatuses([...ALL_ROADMAP_STATUSES]);
  };

  const handleAddMilestone = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const validation = validateRoadmapMilestoneInput({
      title: titleInput,
      summary: summaryInput,
      updateNote: updateNoteInput,
      quarter: quarterInput,
      status: statusInput,
      priority: priorityInput,
      category: categoryInput,
      linkUrl: linkInput,
    });

    if (!validation.valid || !validation.sanitized) {
      setFormError(
        validation.errorKey === 'url_invalid'
          ? copy.roadmapValidationUrlInvalid
          : copy.roadmapValidationTitleRequired
      );
      return;
    }

    const newItem: ProjectRoadmapMilestone = {
      id: `rm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ...validation.sanitized,
    };

    const nextMap = {
      ...customByProject,
      [project.id]: [...(customByProject[project.id] ?? []), newItem],
    };
    setCustomByProject(nextMap);
    saveStoredProjectRoadmaps(nextMap);

    setTitleInput('');
    setSummaryInput('');
    setUpdateNoteInput('');
    setPriorityInput('medium');
    setCategoryInput('');
    setLinkInput('');
    setComposerOpen(false);
    setExpandedIds((prev) => ({ ...prev, [newItem.id]: true }));
    setVisibleStatuses((prev) =>
      prev.includes(newItem.status)
        ? prev
        : ALL_ROADMAP_STATUSES.filter((s) => s === newItem.status || prev.includes(s))
    );
  };

  const toggleMilestoneExpanded = (milestoneId: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [milestoneId]: !prev[milestoneId],
    }));
  };

  const handleSelectTimelineMilestone = (milestoneId: string) => {
    const wasExpanded = Boolean(expandedIds[milestoneId]);
    setExpandedIds((prev) => ({
      ...prev,
      [milestoneId]: !wasExpanded,
    }));

    if (!wasExpanded && typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        document
          .getElementById(`roadmap-milestone-item-${milestoneId}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }
  };

  const handleCycleStatus = (milestoneId: string) => {
    const existingList = customByProject[project.id] ?? [];
    if (!existingList.some((m) => m.id === milestoneId)) return;
    const nextList = existingList.map((m) =>
      m.id === milestoneId ? { ...m, status: getNextRoadmapStatus(m.status) } : m
    );
    const nextMap = { ...customByProject, [project.id]: nextList };
    setCustomByProject(nextMap);
    saveStoredProjectRoadmaps(nextMap);
  };

  const handleCyclePriority = (milestoneId: string) => {
    const existingList = customByProject[project.id] ?? [];
    if (!existingList.some((m) => m.id === milestoneId)) return;
    const nextList = existingList.map((m) =>
      m.id === milestoneId
        ? { ...m, priority: getNextRoadmapPriority(resolveRoadmapMilestonePriority(m)) }
        : m
    );
    const nextMap = { ...customByProject, [project.id]: nextList };
    setCustomByProject(nextMap);
    saveStoredProjectRoadmaps(nextMap);
  };

  const handleDeleteCustom = (milestoneId: string) => {
    const existingList = customByProject[project.id] ?? [];
    const nextList = existingList.filter((m) => m.id !== milestoneId);
    const nextMap = { ...customByProject };
    if (nextList.length > 0) {
      nextMap[project.id] = nextList;
    } else {
      delete nextMap[project.id];
    }
    setCustomByProject(nextMap);
    saveStoredProjectRoadmaps(nextMap);
  };

  const completedSummaryText = copy.roadmapCompletedOfTotal
    .replace('{completed}', String(resolved.summary.completed))
    .replace('{total}', String(resolved.summary.total));

  return (
    <section
      aria-labelledby="project-roadmap-heading"
      data-testid="project-roadmap-section"
      data-roadmap-verified={resolved.eligible ? 'true' : 'false'}
      className="rounded-xl border border-slate-200 p-4 sm:p-5 dark:border-slate-800"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3
              id="project-roadmap-heading"
              className="inline-flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white"
            >
              <MapIcon
                className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400"
                aria-hidden="true"
              />
              <span>{copy.roadmapTitle}</span>
            </h3>

            {resolved.eligible && (
              <span
                data-testid="roadmap-verified-label"
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-300"
              >
                <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{copy.roadmapVerifiedBadge}</span>
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {copy.roadmapSubtitle}
            {resolved.eligible && (
              <span className="ml-1.5 text-slate-400 dark:text-slate-500">
                · {copy.roadmapClickHint}
              </span>
            )}
          </p>
        </div>

        {resolved.eligible && (
          <div className="flex shrink-0 items-center gap-2.5">
            <div
              data-testid="roadmap-progress-summary"
              className="text-right text-xs"
            >
              <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                {resolved.summary.completionPercent}%
              </span>
              <span className="ml-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                {completedSummaryText}
              </span>
            </div>

            {canManage && (
              <button
                type="button"
                data-testid="roadmap-add-toggle"
                aria-expanded={composerOpen}
                onClick={() => setComposerOpen((prev) => !prev)}
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  composerOpen
                    ? 'border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
                    : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{composerOpen ? copy.roadmapCloseForm : copy.roadmapAddButton}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Transparency Gate for Non-Verified Projects */}
      {!resolved.eligible ? (
        <div
          data-testid="roadmap-unverified-notice"
          className="mt-4 flex flex-col gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50/75 px-4 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-700 dark:bg-slate-900/50"
        >
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400">
              <Lock className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {copy.roadmapUnverifiedTitle}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {resolved.reason === 'pending'
                  ? copy.roadmapPendingBody
                  : copy.roadmapUnverifiedBody}
              </p>
            </div>
          </div>

          {resolved.reason === 'unverified' && onOpenClaimForm && (
            <button
              type="button"
              data-testid="roadmap-verify-cta"
              onClick={onOpenClaimForm}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <ShieldCheck
                className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
              <span>{copy.roadmapVerifyCta}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="mt-3.5 space-y-3.5">
          {/* Linear Progress Track */}
          <div
            className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
            role="progressbar"
            aria-label={copy.roadmapProgressLabel}
            aria-valuenow={resolved.summary.completionPercent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-300 dark:bg-emerald-500"
              style={{ width: `${resolved.summary.completionPercent}%` }}
            />
          </div>

          {/* Status Visibility Filter Interface */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Filter className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{copy.roadmapStatusFilterLabel}</span>
              </span>
              <span
                data-testid="roadmap-visible-count"
                className="font-mono tabular-nums text-slate-600 dark:text-slate-300"
              >
                {copy.roadmapShowingCount
                  .replace('{visible}', String(visibleMilestones.length))
                  .replace('{total}', String(resolved.summary.total))}
              </span>
            </div>

            <div
              role="group"
              aria-label={copy.roadmapStatusFilterLabel}
              data-testid="roadmap-status-filter-bar"
              className="flex flex-wrap items-center gap-1.5"
            >
              <button
                type="button"
                aria-pressed={isAllStatusesVisible}
                data-testid="roadmap-filter-all"
                onClick={handleShowAllStatuses}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  isAllStatusesVisible
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <span>{copy.roadmapFilterAll}</span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    isAllStatusesVisible
                      ? 'text-slate-300 dark:text-slate-600'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {resolved.summary.total}
                </span>
              </button>

              {ALL_ROADMAP_STATUSES.map((status) => {
                const isVisible = visibleStatuses.includes(status);
                return (
                  <button
                    key={status}
                    type="button"
                    aria-pressed={isVisible}
                    data-testid={`roadmap-filter-${status}`}
                    onClick={() => handleToggleStatusVisibility(status)}
                    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                      isVisible
                        ? 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:bg-slate-800'
                        : 'border-slate-200/80 bg-slate-50/70 text-slate-400 hover:border-slate-300 hover:text-slate-600 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-500 dark:hover:border-slate-700 dark:hover:text-slate-300'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[4px] border transition-colors ${
                        isVisible
                          ? `${STATUS_PROGRESS_FILL_STYLES[status]} border-transparent text-white`
                          : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-950'
                      }`}
                    >
                      {isVisible && <Check className="h-2.5 w-2.5 stroke-[2.75]" />}
                    </span>
                    <span>{statusLabelMap[status]}</span>
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        isVisible
                          ? 'text-slate-500 dark:text-slate-400'
                          : 'text-slate-400 dark:text-slate-600'
                      }`}
                    >
                      {statusCounts[status]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Owner/Admin Inline Composer */}
          {composerOpen && canManage && (
            <form
              data-testid="roadmap-composer-form"
              onSubmit={handleAddMilestone}
              className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label
                    htmlFor="roadmap-status-select"
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                  >
                    {copy.roadmapMilestoneStatusLabel}
                  </label>
                  <select
                    id="roadmap-status-select"
                    value={statusInput}
                    onChange={(e) => setStatusInput(e.target.value as RoadmapMilestoneStatus)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="planned">{copy.roadmapStatusPlanned}</option>
                    <option value="in_progress">{copy.roadmapStatusInProgress}</option>
                    <option value="completed">{copy.roadmapStatusCompleted}</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="roadmap-priority-select"
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                  >
                    {copy.roadmapMilestonePriorityLabel}
                  </label>
                  <select
                    id="roadmap-priority-select"
                    data-testid="roadmap-priority-select"
                    value={priorityInput}
                    onChange={(e) => setPriorityInput(e.target.value as RoadmapMilestonePriority)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="high">{copy.roadmapPriorityHigh}</option>
                    <option value="medium">{copy.roadmapPriorityMedium}</option>
                    <option value="low">{copy.roadmapPriorityLow}</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="roadmap-quarter-input"
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                  >
                    {copy.roadmapMilestoneQuarterLabel}
                  </label>
                  <input
                    id="roadmap-quarter-input"
                    type="text"
                    maxLength={24}
                    value={quarterInput}
                    onChange={(e) => setQuarterInput(e.target.value)}
                    placeholder="2027 Q1"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="roadmap-category-input"
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                  >
                    {copy.roadmapMilestoneCategoryLabel}
                  </label>
                  <input
                    id="roadmap-category-input"
                    type="text"
                    maxLength={40}
                    value={categoryInput}
                    onChange={(e) => setCategoryInput(e.target.value)}
                    placeholder="Security"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="roadmap-title-input"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                >
                  {copy.roadmapMilestoneTitleLabel}
                </label>
                <input
                  id="roadmap-title-input"
                  type="text"
                  maxLength={120}
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="roadmap-summary-input"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                >
                  {copy.roadmapMilestoneSummaryLabel}
                </label>
                <textarea
                  id="roadmap-summary-input"
                  rows={2}
                  maxLength={400}
                  value={summaryInput}
                  onChange={(e) => setSummaryInput(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="roadmap-updatenote-input"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                >
                  {copy.roadmapMilestoneUpdateNoteLabel}
                </label>
                <input
                  id="roadmap-updatenote-input"
                  type="text"
                  maxLength={300}
                  value={updateNoteInput}
                  onChange={(e) => setUpdateNoteInput(e.target.value)}
                  placeholder={copy.roadmapUpdateNotePlaceholder}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="roadmap-link-input"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                >
                  {copy.roadmapMilestoneLinkLabel}
                </label>
                <input
                  id="roadmap-link-input"
                  type="url"
                  maxLength={500}
                  value={linkInput}
                  onChange={(e) => setLinkInput(e.target.value)}
                  placeholder="https://github.com/owner/repo/milestone/1"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              {formError && (
                <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
                  {formError}
                </p>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  data-testid="roadmap-submit-btn"
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
                >
                  {copy.roadmapSaveButton}
                </button>
              </div>
            </form>
          )}

          {/* Milestone List (Clean hairline dividers, zero nested cards) */}
          {visibleMilestones.length === 0 ? (
            <div
              data-testid="roadmap-empty-filter"
              className="flex flex-col items-center gap-2.5 rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400"
            >
              <p>
                {visibleStatuses.length === 0
                  ? copy.roadmapEmptyAllHidden
                  : copy.roadmapEmptyFilter}
              </p>
              {!isAllStatusesVisible && (
                <button
                  type="button"
                  data-testid="roadmap-reset-filters-btn"
                  onClick={handleShowAllStatuses}
                  className="inline-flex shrink-0 items-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  {copy.roadmapShowAllButton}
                </button>
              )}
            </div>
          ) : (
            <>
              <RoadmapHorizontalTimeline
                milestones={visibleMilestones}
                language={language}
                expandedIds={expandedIds}
                statusLabelMap={statusLabelMap}
                priorityLabelMap={priorityLabelMap}
                onSelectMilestone={handleSelectTimelineMilestone}
              />

              <ol
                data-testid="roadmap-milestone-list"
                className="divide-y divide-slate-200/80 rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950/60"
              >
                {visibleMilestones.map((item) => {
                  const text = resolveRoadmapMilestoneText(item, language);
                  const context = resolveRoadmapMilestoneContext(item, language);
                  const priority = resolveRoadmapMilestonePriority(item);
                  const priorityLabel = priorityLabelMap[priority];
                  const priorityAriaLabel = copy.roadmapPriorityAria.replace(
                    '{priority}',
                    priorityLabel
                  );
                  const isCustom = item.source === 'maker' && canManage;
                  const isExpanded = Boolean(expandedIds[item.id]);
                  const panelId = `roadmap-milestone-panel-${item.id}`;
                  const milestonePercent = getRoadmapMilestoneCompletionPercent(item.status);
                  const progressAriaLabel = copy.roadmapMilestoneProgressAria
                    .replace('{title}', text.title)
                    .replace('{percent}', String(milestonePercent));

                  return (
                    <li
                      key={item.id}
                      id={`roadmap-milestone-item-${item.id}`}
                      data-testid="roadmap-milestone-item"
                      data-milestone-id={item.id}
                      data-milestone-status={item.status}
                      data-milestone-priority={priority}
                      data-milestone-expanded={isExpanded ? 'true' : 'false'}
                      className={`transition-colors ${
                        isExpanded ? 'bg-slate-50/60 dark:bg-slate-900/40' : ''
                      }`}
                    >
                    <div className="px-3.5 py-3 sm:px-4">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                        <button
                          type="button"
                          data-testid="roadmap-milestone-trigger"
                          aria-expanded={isExpanded}
                          aria-controls={panelId}
                          onClick={() => toggleMilestoneExpanded(item.id)}
                          className="group flex min-w-0 flex-1 flex-col rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                        >
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                            <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                              {item.quarter}
                            </span>
                            {item.category && (
                              <>
                                <span
                                  aria-hidden="true"
                                  className="text-slate-300 dark:text-slate-700"
                                >
                                  ·
                                </span>
                                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                  {item.category}
                                </span>
                              </>
                            )}
                          </div>

                          <div className="mt-1 flex items-center gap-1.5">
                            <h4 className="text-xs font-semibold leading-snug text-slate-900 transition-colors group-hover:text-blue-700 sm:text-sm dark:text-slate-100 dark:group-hover:text-sky-300">
                              {text.title}
                            </h4>
                            <ChevronDown
                              className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200 group-hover:text-slate-700 dark:text-slate-500 dark:group-hover:text-slate-200 ${
                                isExpanded ? 'rotate-180' : ''
                              }`}
                              aria-hidden="true"
                            />
                          </div>
                        </button>

                        <div className="flex flex-wrap shrink-0 items-center gap-1.5 self-start">
                          {isCustom ? (
                            <button
                              type="button"
                              onClick={() => handleCyclePriority(item.id)}
                              title={`${priorityAriaLabel} · ${copy.roadmapCyclePriorityHint}`}
                              aria-label={priorityAriaLabel}
                              data-testid="roadmap-priority-badge"
                              data-priority={priority}
                              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1 text-[11px] font-semibold transition-opacity hover:opacity-85 ${PRIORITY_BADGE_STYLES[priority]}`}
                            >
                              {renderPriorityIcon(priority)}
                              <span>{priorityLabel}</span>
                            </button>
                          ) : (
                            <span
                              title={priorityAriaLabel}
                              aria-label={priorityAriaLabel}
                              data-testid="roadmap-priority-badge"
                              data-priority={priority}
                              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1 text-[11px] font-semibold ${PRIORITY_BADGE_STYLES[priority]}`}
                            >
                              {renderPriorityIcon(priority)}
                              <span>{priorityLabel}</span>
                            </span>
                          )}

                          {isCustom ? (
                            <button
                              type="button"
                              onClick={() => handleCycleStatus(item.id)}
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
                              onClick={() => handleDeleteCustom(item.id)}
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
                  </li>
                );
              })}
            </ol>
            </>
          )}
        </div>
      )}
    </section>
  );
}
