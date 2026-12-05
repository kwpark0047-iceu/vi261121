import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  CalendarClock,
  Check,
  ChevronDown,
  Copy,
  Download,
  FileJson,
  FileText,
  Filter,
  Lock,
  Map as MapIcon,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import type {
  AppLanguage,
  CatalogProject,
  ProjectRoadmapMilestone,
  RoadmapMilestonePriority,
  RoadmapMilestoneStatus,
  RoadmapSubMilestone,
  RoadmapSubMilestoneKind,
} from '../types/vibeatlas';
import { UI_STRINGS } from '../data/i18n';
import { isAdminUser } from '../lib/adminAuth';
import type { MakerVerificationInfo } from '../lib/makerVerification';
import {
  ALL_ROADMAP_STATUSES,
  applyRoadmapFilterDropdownSelection,
  buildRoadmapStatisticsSummary,
  filterRoadmapMilestonesByStatuses,
  formatRoadmapDurationEstimate,
  getNextRoadmapPriority,
  getNextRoadmapStatus,
  loadStoredMilestoneNotes,
  loadStoredMilestonePriorities,
  loadStoredMilestoneStatuses,
  loadStoredProjectRoadmaps,
  loadStoredSubMilestones,
  resolveProjectRoadmap,
  resolveRoadmapCompletionEstimate,
  resolveRoadmapFilterDropdownValue,
  resolveRoadmapMilestonePriority,
  saveStoredMilestoneNotes,
  saveStoredMilestonePriorities,
  saveStoredMilestoneStatuses,
  saveStoredProjectRoadmaps,
  saveStoredSubMilestones,
  toggleMilestoneCompletionStatus,
  toggleRoadmapStatusVisibility,
  toggleSubMilestoneStatus,
  validateMilestoneNoteInput,
  validateRoadmapMilestoneInput,
  validateSubMilestoneInput,
} from '../lib/projectRoadmap';
import {
  buildRoadmapExportFilename,
  buildRoadmapExportPayload,
  formatRoadmapExportJson,
  formatRoadmapExportText,
  triggerFileDownload,
} from '../lib/projectRoadmapExport';
import { RoadmapHorizontalTimeline } from './RoadmapHorizontalTimeline';
import { RoadmapPriorityChart } from './RoadmapPriorityChart';
import { RoadmapVerticalTimeline } from './RoadmapVerticalTimeline';

interface ProjectRoadmapSectionProps {
  project: CatalogProject;
  makerVerification: MakerVerificationInfo;
  language: AppLanguage;
  user: User | null;
  onOpenClaimForm?: () => void;
}

const STATUS_PROGRESS_FILL_STYLES: Record<RoadmapMilestoneStatus, string> = {
  completed: 'bg-emerald-600 dark:bg-emerald-500',
  in_progress: 'bg-blue-600 dark:bg-blue-500',
  planned: 'bg-amber-500 dark:bg-amber-400',
};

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
  const [activeTimelineStageId, setActiveTimelineStageId] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState<boolean>(false);
  const [customByProject, setCustomByProject] = useState(() => loadStoredProjectRoadmaps());
  const [customSubMilestonesByProject, setCustomSubMilestonesByProject] = useState(() =>
    loadStoredSubMilestones()
  );
  const [customNotesByProject, setCustomNotesByProject] = useState(() =>
    loadStoredMilestoneNotes()
  );
  const [customPrioritiesByProject, setCustomPrioritiesByProject] = useState(() =>
    loadStoredMilestonePriorities()
  );
  const [customStatusesByProject, setCustomStatusesByProject] = useState(() =>
    loadStoredMilestoneStatuses()
  );
  const [editingNoteStageId, setEditingNoteStageId] = useState<string | null>(null);
  const [noteInputValue, setNoteInputValue] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  const [titleInput, setTitleInput] = useState('');
  const [summaryInput, setSummaryInput] = useState('');
  const [detailsInput, setDetailsInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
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
    setActiveTimelineStageId(null);
    setComposerOpen(false);
    setFormError(null);
    setEditingNoteStageId(null);
    setNoteInputValue('');
    setNoteError(null);
    setExportMenuOpen(false);
    setExportFeedback(null);
    setTitleInput('');
    setSummaryInput('');
    setDetailsInput('');
    setNotesInput('');
    setUpdateNoteInput('');
    setQuarterInput('2027 Q1');
    setStatusInput('planned');
    setPriorityInput('medium');
    setCategoryInput('');
    setLinkInput('');
  }, [project.id]);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(event.target as Node)
      ) {
        setExportMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [exportMenuOpen]);

  useEffect(() => {
    if (!exportFeedback) return;
    const timer = window.setTimeout(() => {
      setExportFeedback(null);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [exportFeedback]);

  const isAdmin = isAdminUser(user);
  const isOwner = Boolean(
    user &&
      ((!project.isCuratedSeed && project.ownerUid === user.uid) ||
        makerVerification.isCurrentUserOwner ||
        (makerVerification.status === 'claimed_verified' &&
          makerVerification.matchedClaim?.claimantUid === user.uid))
  );
  const canManage = Boolean(user && (isOwner || isAdmin));

  const customMilestones = customByProject[project.id] ?? [];
  const customSubMilestones = customSubMilestonesByProject[project.id];
  const customMilestoneNotes = customNotesByProject[project.id];
  const customMilestonePriorities = customPrioritiesByProject[project.id];
  const customMilestoneStatuses = customStatusesByProject[project.id];

  const baselineStatusesById = useMemo(() => {
    const base = resolveProjectRoadmap(project, {
      makerVerification,
      customMilestones,
    });
    const map: Record<string, RoadmapMilestoneStatus> = {};
    for (const item of base.milestones) {
      map[item.id] = item.status;
    }
    return map;
  }, [project, makerVerification, customMilestones]);

  const resolved = useMemo(
    () =>
      resolveProjectRoadmap(project, {
        makerVerification,
        customMilestones,
        customSubMilestones,
        customMilestoneNotes,
        customPriorities: customMilestonePriorities,
        customMilestoneStatuses,
      }),
    [
      project,
      makerVerification,
      customMilestones,
      customSubMilestones,
      customMilestoneNotes,
      customMilestonePriorities,
      customMilestoneStatuses,
    ]
  );

  const visibleMilestones = useMemo(
    () => filterRoadmapMilestonesByStatuses(resolved.milestones, visibleStatuses),
    [resolved.milestones, visibleStatuses]
  );

  const completionEstimate = useMemo(
    () => resolveRoadmapCompletionEstimate(resolved.milestones),
    [resolved.milestones]
  );

  const statsSummary = useMemo(
    () => buildRoadmapStatisticsSummary(resolved.milestones),
    [resolved.milestones]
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
  const dropdownFilterValue = useMemo(
    () => resolveRoadmapFilterDropdownValue(visibleStatuses),
    [visibleStatuses]
  );

  const handleToggleStatusVisibility = (status: RoadmapMilestoneStatus) => {
    setVisibleStatuses((prev) => toggleRoadmapStatusVisibility(prev, status));
  };

  const handleShowAllStatuses = () => {
    setVisibleStatuses([...ALL_ROADMAP_STATUSES]);
  };

  const handleDropdownFilterChange = (value: string) => {
    if (
      value === 'all' ||
      value === 'completed' ||
      value === 'in_progress' ||
      value === 'planned'
    ) {
      setVisibleStatuses(applyRoadmapFilterDropdownSelection(value));
    }
  };

  const handleAddMilestone = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const validation = validateRoadmapMilestoneInput({
      title: titleInput,
      summary: summaryInput,
      details: detailsInput,
      notes: notesInput,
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
    setDetailsInput('');
    setNotesInput('');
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
    const isCurrentlyActive = activeTimelineStageId === milestoneId;
    if (isCurrentlyActive) {
      setActiveTimelineStageId(null);
      setExpandedIds((prev) => ({
        ...prev,
        [milestoneId]: false,
      }));
      return;
    }

    setActiveTimelineStageId(milestoneId);
    setExpandedIds((prev) => ({
      ...prev,
      [milestoneId]: true,
    }));
  };

  const handleCycleStatus = (milestoneId: string) => {
    const existingList = customByProject[project.id] ?? [];
    if (!existingList.some((m) => m.id === milestoneId)) return;
    const currentResolved = resolved.milestones.find((m) => m.id === milestoneId);
    const nextStatus = getNextRoadmapStatus(
      currentResolved?.status ??
        existingList.find((m) => m.id === milestoneId)!.status
    );
    const nextList = existingList.map((m) =>
      m.id === milestoneId ? { ...m, status: nextStatus } : m
    );
    const nextMap = { ...customByProject, [project.id]: nextList };
    setCustomByProject(nextMap);
    saveStoredProjectRoadmaps(nextMap);

    const existingStatuses = customStatusesByProject[project.id];
    if (existingStatuses && milestoneId in existingStatuses) {
      const nextProjectStatuses = { ...existingStatuses };
      delete nextProjectStatuses[milestoneId];
      const nextStatusMap = { ...customStatusesByProject };
      if (Object.keys(nextProjectStatuses).length > 0) {
        nextStatusMap[project.id] = nextProjectStatuses;
      } else {
        delete nextStatusMap[project.id];
      }
      setCustomStatusesByProject(nextStatusMap);
      saveStoredMilestoneStatuses(nextStatusMap);
    }
  };

  const handleToggleMilestoneCompletion = (milestoneId: string) => {
    if (!resolved.eligible) return;
    const currentItem = resolved.milestones.find((m) => m.id === milestoneId);
    if (!currentItem) return;

    const baselineStatus = baselineStatusesById[milestoneId];
    const nextStatus = toggleMilestoneCompletionStatus(
      currentItem.status,
      baselineStatus
    );

    const existingProjectStatuses = customStatusesByProject[project.id] ?? {};
    const nextProjectStatuses = { ...existingProjectStatuses };
    if (baselineStatus && nextStatus === baselineStatus) {
      delete nextProjectStatuses[milestoneId];
    } else {
      nextProjectStatuses[milestoneId] = nextStatus;
    }

    const nextStatusMap = { ...customStatusesByProject };
    if (Object.keys(nextProjectStatuses).length > 0) {
      nextStatusMap[project.id] = nextProjectStatuses;
    } else {
      delete nextStatusMap[project.id];
    }
    setCustomStatusesByProject(nextStatusMap);
    saveStoredMilestoneStatuses(nextStatusMap);
  };

  const handleSetPriority = (
    milestoneId: string,
    priority: RoadmapMilestonePriority
  ) => {
    const existingProjectPriorities = customPrioritiesByProject[project.id] ?? {};
    const nextPriorityMap = {
      ...customPrioritiesByProject,
      [project.id]: {
        ...existingProjectPriorities,
        [milestoneId]: priority,
      },
    };
    setCustomPrioritiesByProject(nextPriorityMap);
    saveStoredMilestonePriorities(nextPriorityMap);

    const existingList = customByProject[project.id] ?? [];
    if (existingList.some((m) => m.id === milestoneId)) {
      const nextList = existingList.map((m) =>
        m.id === milestoneId ? { ...m, priority } : m
      );
      const nextMap = { ...customByProject, [project.id]: nextList };
      setCustomByProject(nextMap);
      saveStoredProjectRoadmaps(nextMap);
    }
  };

  const handleCyclePriority = (milestoneId: string) => {
    const target = resolved.milestones.find((m) => m.id === milestoneId);
    if (!target) return;
    const nextPriority = getNextRoadmapPriority(
      resolveRoadmapMilestonePriority(target)
    );
    handleSetPriority(milestoneId, nextPriority);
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

    const existingPriorities = customPrioritiesByProject[project.id];
    if (existingPriorities && milestoneId in existingPriorities) {
      const nextProjectPriorities = { ...existingPriorities };
      delete nextProjectPriorities[milestoneId];
      const nextPriorityMap = { ...customPrioritiesByProject };
      if (Object.keys(nextProjectPriorities).length > 0) {
        nextPriorityMap[project.id] = nextProjectPriorities;
      } else {
        delete nextPriorityMap[project.id];
      }
      setCustomPrioritiesByProject(nextPriorityMap);
      saveStoredMilestonePriorities(nextPriorityMap);
    }

    const existingStatuses = customStatusesByProject[project.id];
    if (existingStatuses && milestoneId in existingStatuses) {
      const nextProjectStatuses = { ...existingStatuses };
      delete nextProjectStatuses[milestoneId];
      const nextStatusMap = { ...customStatusesByProject };
      if (Object.keys(nextProjectStatuses).length > 0) {
        nextStatusMap[project.id] = nextProjectStatuses;
      } else {
        delete nextStatusMap[project.id];
      }
      setCustomStatusesByProject(nextStatusMap);
      saveStoredMilestoneStatuses(nextStatusMap);
    }

    const existingSubStages = customSubMilestonesByProject[project.id];
    if (existingSubStages && milestoneId in existingSubStages) {
      const nextSubStages = { ...existingSubStages };
      delete nextSubStages[milestoneId];
      const nextSubMap = { ...customSubMilestonesByProject };
      if (Object.keys(nextSubStages).length > 0) {
        nextSubMap[project.id] = nextSubStages;
      } else {
        delete nextSubMap[project.id];
      }
      setCustomSubMilestonesByProject(nextSubMap);
      saveStoredSubMilestones(nextSubMap);
    }

    const existingNotes = customNotesByProject[project.id];
    if (existingNotes && milestoneId in existingNotes) {
      const nextNotes = { ...existingNotes };
      delete nextNotes[milestoneId];
      const nextNoteMap = { ...customNotesByProject };
      if (Object.keys(nextNotes).length > 0) {
        nextNoteMap[project.id] = nextNotes;
      } else {
        delete nextNoteMap[project.id];
      }
      setCustomNotesByProject(nextNoteMap);
      saveStoredMilestoneNotes(nextNoteMap);
    }
  };

  const handleAddSubMilestone = (
    milestoneId: string,
    rawTitle: string,
    dependsOn?: string[],
    options?: {
      kind?: RoadmapSubMilestoneKind;
      deliverableSpec?: string;
    }
  ): { valid: boolean; error?: string } => {
    const validation = validateSubMilestoneInput({
      title: rawTitle,
      kind: options?.kind,
      deliverableSpec: options?.deliverableSpec,
      dependsOn,
    });
    if (!validation.valid || !validation.sanitized) {
      return { valid: false, error: copy.roadmapSubMilestoneTitleRequired };
    }

    const newSub: RoadmapSubMilestone = {
      id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ...validation.sanitized,
    };

    const existingProjectStages = customSubMilestonesByProject[project.id] ?? {};
    const existingStageSubs = existingProjectStages[milestoneId] ?? [];
    const nextMap = {
      ...customSubMilestonesByProject,
      [project.id]: {
        ...existingProjectStages,
        [milestoneId]: [...existingStageSubs, newSub],
      },
    };
    setCustomSubMilestonesByProject(nextMap);
    saveStoredSubMilestones(nextMap);
    return { valid: true };
  };

  const handleToggleSubMilestone = (milestoneId: string, subId: string) => {
    const stage = resolved.milestones.find((m) => m.id === milestoneId);
    const targetSub = stage?.subMilestones?.find((s) => s.id === subId);
    if (!targetSub) return;

    const toggled: RoadmapSubMilestone = {
      ...targetSub,
      status: toggleSubMilestoneStatus(targetSub.status),
    };

    const existingProjectStages = customSubMilestonesByProject[project.id] ?? {};
    const existingStageSubs = existingProjectStages[milestoneId] ?? [];
    const hasCustomEntry = existingStageSubs.some((s) => s.id === subId);
    const nextStageSubs = hasCustomEntry
      ? existingStageSubs.map((s) => (s.id === subId ? toggled : s))
      : [...existingStageSubs, toggled];

    const nextMap = {
      ...customSubMilestonesByProject,
      [project.id]: {
        ...existingProjectStages,
        [milestoneId]: nextStageSubs,
      },
    };
    setCustomSubMilestonesByProject(nextMap);
    saveStoredSubMilestones(nextMap);
  };

  const handleDeleteSubMilestone = (milestoneId: string, subId: string) => {
    const existingProjectStages = customSubMilestonesByProject[project.id] ?? {};
    const existingStageSubs = existingProjectStages[milestoneId] ?? [];
    const nextStageSubs = existingStageSubs
      .filter((s) => !(s.id === subId && (s.source ?? 'maker') === 'maker'))
      .map((s) => {
        if (!Array.isArray(s.dependsOn) || !s.dependsOn.includes(subId)) return s;
        const filteredDeps = s.dependsOn.filter((dep) => dep !== subId);
        return filteredDeps.length > 0
          ? { ...s, dependsOn: filteredDeps }
          : { ...s, dependsOn: undefined };
      });

    const nextProjectStages = { ...existingProjectStages };
    if (nextStageSubs.length > 0) {
      nextProjectStages[milestoneId] = nextStageSubs;
    } else {
      delete nextProjectStages[milestoneId];
    }

    const nextMap = { ...customSubMilestonesByProject };
    if (Object.keys(nextProjectStages).length > 0) {
      nextMap[project.id] = nextProjectStages;
    } else {
      delete nextMap[project.id];
    }
    setCustomSubMilestonesByProject(nextMap);
    saveStoredSubMilestones(nextMap);
  };

  const handleOpenNoteEditor = (milestoneId: string, existingNote: string) => {
    if (!resolved.eligible) return;
    if (editingNoteStageId === milestoneId) {
      setEditingNoteStageId(null);
      setNoteInputValue('');
      setNoteError(null);
      return;
    }
    setEditingNoteStageId(milestoneId);
    setNoteInputValue(existingNote);
    setNoteError(null);
  };

  const handleSaveMilestoneNote = (e: FormEvent, milestoneId: string) => {
    e.preventDefault();
    if (!resolved.eligible) return;
    const validation = validateMilestoneNoteInput({ note: noteInputValue });
    if (!validation.valid || !validation.sanitized) {
      setNoteError(
        validation.errorKey === 'note_too_long'
          ? copy.roadmapNoteTooLong
          : copy.roadmapNoteRequired
      );
      return;
    }

    const existingProjectNotes = customNotesByProject[project.id] ?? {};
    const nextMap = {
      ...customNotesByProject,
      [project.id]: {
        ...existingProjectNotes,
        [milestoneId]: validation.sanitized,
      },
    };
    setCustomNotesByProject(nextMap);
    saveStoredMilestoneNotes(nextMap);
    setEditingNoteStageId(null);
    setNoteInputValue('');
    setNoteError(null);
  };

  const handleClearMilestoneNote = (milestoneId: string) => {
    if (!resolved.eligible) return;
    const existingProjectNotes = customNotesByProject[project.id] ?? {};
    const nextProjectNotes = { ...existingProjectNotes };
    delete nextProjectNotes[milestoneId];

    const nextMap = { ...customNotesByProject };
    if (Object.keys(nextProjectNotes).length > 0) {
      nextMap[project.id] = nextProjectNotes;
    } else {
      delete nextMap[project.id];
    }
    setCustomNotesByProject(nextMap);
    saveStoredMilestoneNotes(nextMap);
    setEditingNoteStageId(null);
    setNoteInputValue('');
    setNoteError(null);
  };

  const completedSummaryText = copy.roadmapCompletedOfTotal
    .replace('{completed}', String(resolved.summary.completed))
    .replace('{total}', String(resolved.summary.total));

  const completionEstimateText =
    completionEstimate.status === 'completed'
      ? copy.roadmapCompletionEstimateAllDone.replace(
          '{target}',
          completionEstimate.targetLabel || '—'
        )
      : completionEstimate.daysRemaining !== null && completionEstimate.daysRemaining > 0
        ? copy.roadmapCompletionEstimateDays
            .replace('{target}', completionEstimate.targetLabel || '—')
            .replace('{days}', String(completionEstimate.daysRemaining))
            .replace('{remaining}', String(completionEstimate.remainingCount))
        : copy.roadmapCompletionEstimateScheduled
            .replace('{target}', completionEstimate.targetLabel || '—')
            .replace('{remaining}', String(completionEstimate.remainingCount));

  const statsDurationText = formatRoadmapDurationEstimate(
    statsSummary.estimate.daysRemaining,
    language
  );
  const statsBreakdownText = copy.roadmapStatsBreakdown
    .replace('{completed}', String(statsSummary.completedMilestones))
    .replace('{inProgress}', String(statsSummary.inProgressMilestones))
    .replace('{planned}', String(statsSummary.plannedMilestones));
  const statsWeightedHintText = copy.roadmapStatsWeightedHint.replace(
    '{percent}',
    String(statsSummary.weightedProgressPercent)
  );
  const statsEstimateMetaText =
    statsSummary.estimate.status === 'completed'
      ? copy.roadmapStatsCompletedTargetMeta.replace(
          '{target}',
          statsSummary.estimate.targetLabel || '—'
        )
      : copy.roadmapStatsPendingDateMeta
          .replace('{target}', statsSummary.estimate.targetLabel || '—')
          .replace('{remaining}', String(statsSummary.estimate.remainingCount));

  const buildCurrentExportData = () => {
    const milestonesToExport =
      visibleMilestones.length > 0 ? visibleMilestones : resolved.milestones;
    const scopeValue =
      visibleMilestones.length > 0 ? dropdownFilterValue : 'all';
    const scopeLabelMap: Record<typeof dropdownFilterValue, string> = {
      all: `${copy.roadmapFilterAll} (${resolved.summary.total})`,
      completed: `${copy.roadmapStatusCompleted} (${statusCounts.completed})`,
      in_progress: `${copy.roadmapStatusInProgress} (${statusCounts.in_progress})`,
      planned: `${copy.roadmapStatusPlanned} (${statusCounts.planned})`,
      custom: `${copy.roadmapFilterCustom} (${visibleMilestones.length})`,
    };
    const exportedAtIso = new Date().toISOString();
    const payload = buildRoadmapExportPayload({
      project,
      milestones: milestonesToExport,
      summary: resolved.summary,
      completionEstimate,
      language,
      scope: scopeValue,
      statusLabels: statusLabelMap,
      priorityLabels: priorityLabelMap,
      exportedAtIso,
    });
    return {
      exportedAtIso,
      payload,
      labels: {
        statusLabels: statusLabelMap,
        priorityLabels: priorityLabelMap,
        roadmapTitle: copy.roadmapTitle,
        completionPercentLabel: copy.roadmapProgressLabel,
        completionEstimateLabel: copy.roadmapCompletionEstimateLabel,
        completionEstimateText,
        scopeLabel: copy.roadmapExportScopeLabel,
        scopeValueLabel: scopeLabelMap[scopeValue],
        exportedAtLabel: copy.roadmapExportAtLabel,
        milestonesHeading: copy.roadmapExportMilestonesHeading,
        descriptionLabel: copy.roadmapDescriptionLabel,
        updateNoteLabel: copy.roadmapUpdateNoteLabel,
        achievementsLabel: copy.roadmapTimelineAchievementsTitle,
        subTasksLabel: copy.roadmapSubMilestonesTitle,
        blockedLabel: copy.roadmapSubDependencyBlockedLabel,
        readyLabel: copy.roadmapSubDependencyReadyLabel,
        doneLabel: copy.roadmapSubMilestoneDoneStatus,
        requiresPrefix: copy.roadmapSubDependencyRequiresPrefix,
        linkLabel: copy.roadmapOpenLink,
        emptyMilestonesLabel: copy.roadmapEmptyFilter,
      },
    };
  };

  const handleExportRoadmapJson = () => {
    const { exportedAtIso, payload } = buildCurrentExportData();
    const filename = buildRoadmapExportFilename(project, 'json', exportedAtIso);
    const jsonContent = formatRoadmapExportJson(payload);
    triggerFileDownload(jsonContent, filename, 'application/json;charset=utf-8');
    setExportMenuOpen(false);
    setExportFeedback(
      copy.roadmapExportDownloadedFeedback.replace('{filename}', filename)
    );
  };

  const handleExportRoadmapText = () => {
    const { exportedAtIso, payload, labels } = buildCurrentExportData();
    const filename = buildRoadmapExportFilename(project, 'txt', exportedAtIso);
    const textContent = formatRoadmapExportText(payload, labels);
    triggerFileDownload(textContent, filename, 'text/plain;charset=utf-8');
    setExportMenuOpen(false);
    setExportFeedback(
      copy.roadmapExportDownloadedFeedback.replace('{filename}', filename)
    );
  };

  const handleCopyRoadmapText = async () => {
    const { payload, labels } = buildCurrentExportData();
    const textContent = formatRoadmapExportText(payload, labels);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(textContent);
      }
      setExportMenuOpen(false);
      setExportFeedback(copy.roadmapExportCopiedFeedback);
    } catch {
      const filename = buildRoadmapExportFilename(project, 'txt', payload.exportedAt);
      triggerFileDownload(textContent, filename, 'text/plain;charset=utf-8');
      setExportMenuOpen(false);
      setExportFeedback(
        copy.roadmapExportDownloadedFeedback.replace('{filename}', filename)
      );
    }
  };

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
          <div className="flex w-full min-w-0 flex-col items-start gap-1.5 sm:w-auto sm:shrink-0 sm:items-end">
            <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
              <div
                data-testid="roadmap-progress-summary"
                className="text-left text-xs sm:text-right"
              >
                <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                  {resolved.summary.completionPercent}%
                </span>
                <span className="ml-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {completedSummaryText}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {resolved.milestones.length > 0 && (
                  <div ref={exportMenuRef} className="relative">
                    <button
                      type="button"
                      data-testid="roadmap-export-button"
                      aria-haspopup="menu"
                      aria-expanded={exportMenuOpen}
                      onClick={() => setExportMenuOpen((prev) => !prev)}
                      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                        exportMenuOpen
                          ? 'border-slate-400 bg-slate-100 text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-white'
                          : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{copy.roadmapExportButton}</span>
                      <ChevronDown
                        className={`h-3 w-3 shrink-0 ${
                          exportMenuOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>

                    {exportMenuOpen && (
                      <div
                        role="menu"
                        aria-label={copy.roadmapExportMenuAria}
                        data-testid="roadmap-export-menu"
                        className="absolute right-0 z-30 mt-1.5 min-w-[216px] max-w-[calc(100vw-3rem)] rounded-lg border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
                      >
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="roadmap-export-json"
                        onClick={handleExportRoadmapJson}
                        className="flex w-full items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-2 text-left text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
                      >
                        <FileJson
                          className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-sky-400"
                          aria-hidden="true"
                        />
                        <span>{copy.roadmapExportJsonOption}</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        data-testid="roadmap-export-txt"
                        onClick={handleExportRoadmapText}
                        className="flex w-full items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-2 text-left text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
                      >
                        <FileText
                          className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                        <span>{copy.roadmapExportTextOption}</span>
                      </button>

                      <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                      <button
                        type="button"
                        role="menuitem"
                        data-testid="roadmap-export-copy"
                        onClick={() => void handleCopyRoadmapText()}
                        className="flex w-full items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Copy
                          className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400"
                          aria-hidden="true"
                        />
                        <span>{copy.roadmapExportCopyOption}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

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
            </div>

            {completionEstimate.status !== 'empty' && (
              <div
                data-testid="roadmap-completion-estimate"
                className="flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-300"
              >
                <CalendarClock
                  className="h-3 w-3 shrink-0 text-blue-600 dark:text-sky-400"
                  aria-hidden="true"
                />
                <span className="font-medium text-slate-500 dark:text-slate-400">
                  {copy.roadmapCompletionEstimateLabel}:
                </span>
                <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                  {completionEstimateText}
                </span>
              </div>
            )}

            {exportFeedback && (
              <div
                role="status"
                data-testid="roadmap-export-feedback"
                className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-300"
              >
                <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{exportFeedback}</span>
              </div>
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
            data-testid="roadmap-overall-progressbar"
            data-completion-percent={resolved.summary.completionPercent}
            className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800"
            role="progressbar"
            aria-label={copy.roadmapProgressLabel}
            aria-valuenow={resolved.summary.completionPercent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              data-testid="roadmap-overall-progressbar-fill"
              className="h-full rounded-full bg-emerald-600 transition-all duration-300 dark:bg-emerald-500"
              style={{ width: `${resolved.summary.completionPercent}%` }}
            />
          </div>

          {/* Compact Statistics Summary Block */}
          {statsSummary.totalMilestones > 0 && (
            <div
              data-testid="roadmap-stats-summary"
              aria-label={copy.roadmapStatsSummaryAria}
              className="grid grid-cols-1 divide-y divide-slate-200/80 rounded-lg border border-slate-200/90 bg-slate-50/60 sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/45"
            >
              <div data-testid="roadmap-stat-total" className="px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {copy.roadmapStatsTotalLabel}
                </p>
                <p className="mt-0.5 font-mono text-lg font-bold leading-tight tabular-nums text-slate-900 dark:text-white">
                  {statsSummary.totalMilestones}
                </p>
                <p className="mt-0.5 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  {statsBreakdownText}
                </p>
              </div>

              <div data-testid="roadmap-stat-completion" className="px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {copy.roadmapStatsCompletionLabel}
                </p>
                <div className="mt-0.5 flex items-baseline gap-2">
                  <span className="font-mono text-lg font-bold leading-tight tabular-nums text-emerald-700 dark:text-emerald-400">
                    {statsSummary.completionPercent}%
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    {statsSummary.completedMilestones}/{statsSummary.totalMilestones}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  {statsWeightedHintText}
                </p>
              </div>

              <div data-testid="roadmap-stat-estimate" className="px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {copy.roadmapStatsTimeToCompleteLabel}
                </p>
                <p className="mt-0.5 font-mono text-lg font-bold leading-tight tabular-nums text-slate-900 dark:text-white">
                  {statsSummary.estimate.status === 'completed'
                    ? copy.roadmapStatsAllCompleteValue
                    : statsDurationText}
                </p>
                <p className="mt-0.5 truncate text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  {statsEstimateMetaText}
                </p>
              </div>

              <RoadmapPriorityChart
                milestones={resolved.milestones}
                language={language}
                priorityLabelMap={priorityLabelMap}
              />
            </div>
          )}

          {/* Status Visibility Filter Interface */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <label
                htmlFor="roadmap-status-filter-select"
                className="inline-flex items-center gap-1.5 font-medium"
              >
                <Filter className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{copy.roadmapStatusFilterLabel}</span>
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  id="roadmap-status-filter-select"
                  data-testid="roadmap-filter-dropdown"
                  aria-label={copy.roadmapFilterDropdownAria}
                  value={dropdownFilterValue}
                  onChange={(e) => handleDropdownFilterChange(e.target.value)}
                  className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 shadow-2xs transition-colors hover:border-slate-300 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
                >
                  <option value="all">
                    {copy.roadmapFilterAll} ({resolved.summary.total})
                  </option>
                  <option value="completed">
                    {copy.roadmapStatusCompleted} ({statusCounts.completed})
                  </option>
                  <option value="in_progress">
                    {copy.roadmapStatusInProgress} ({statusCounts.in_progress})
                  </option>
                  <option value="planned">
                    {copy.roadmapStatusPlanned} ({statusCounts.planned})
                  </option>
                  {dropdownFilterValue === 'custom' && (
                    <option value="custom" disabled>
                      {copy.roadmapFilterCustom} ({visibleStatuses.length}/
                      {ALL_ROADMAP_STATUSES.length})
                    </option>
                  )}
                </select>

                <span
                  data-testid="roadmap-visible-count"
                  className="font-mono tabular-nums text-slate-600 dark:text-slate-300"
                >
                  {copy.roadmapShowingCount
                    .replace('{visible}', String(visibleMilestones.length))
                    .replace('{total}', String(resolved.summary.total))}
                </span>
              </div>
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
                  htmlFor="roadmap-details-input"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                >
                  {copy.roadmapComposerDetailsLabel}
                </label>
                <textarea
                  id="roadmap-details-input"
                  data-testid="roadmap-details-input"
                  rows={2}
                  maxLength={1200}
                  value={detailsInput}
                  onChange={(e) => setDetailsInput(e.target.value)}
                  placeholder={copy.roadmapComposerDetailsPlaceholder}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="roadmap-notes-input"
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                  >
                    {copy.roadmapComposerNotesLabel}
                  </label>
                  <input
                    id="roadmap-notes-input"
                    data-testid="roadmap-notes-input"
                    type="text"
                    maxLength={800}
                    value={notesInput}
                    onChange={(e) => setNotesInput(e.target.value)}
                    placeholder={copy.roadmapComposerNotesPlaceholder}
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
                activeMilestoneId={activeTimelineStageId}
                statusLabelMap={statusLabelMap}
                priorityLabelMap={priorityLabelMap}
                canManage={canManage}
                canEditSubMilestones={resolved.eligible}
                onSelectMilestone={handleSelectTimelineMilestone}
                onCloseDetail={() => setActiveTimelineStageId(null)}
                onAddSubMilestone={handleAddSubMilestone}
                onToggleSubMilestone={handleToggleSubMilestone}
                onDeleteSubMilestone={handleDeleteSubMilestone}
              />

              <RoadmapVerticalTimeline
                key={project.id}
                milestones={visibleMilestones}
                language={language}
                expandedIds={expandedIds}
                statusLabelMap={statusLabelMap}
                priorityLabelMap={priorityLabelMap}
                canManage={canManage}
                canEditSubMilestones={resolved.eligible}
                canEditNotes={resolved.eligible}
                canToggleCompletion={resolved.eligible}
                editingNoteStageId={editingNoteStageId}
                noteInputValue={noteInputValue}
                noteError={noteError}
                customMilestoneNotes={customMilestoneNotes}
                onToggleExpand={toggleMilestoneExpanded}
                onToggleMilestoneCompletion={handleToggleMilestoneCompletion}
                onCyclePriority={handleCyclePriority}
                onSetPriority={handleSetPriority}
                onCycleStatus={handleCycleStatus}
                onDeleteCustom={handleDeleteCustom}
                onOpenNoteEditor={handleOpenNoteEditor}
                onChangeNoteInput={(value) => {
                  setNoteInputValue(value);
                  if (noteError) setNoteError(null);
                }}
                onSaveMilestoneNote={handleSaveMilestoneNote}
                onCancelNoteEditor={() => {
                  setEditingNoteStageId(null);
                  setNoteInputValue('');
                  setNoteError(null);
                }}
                onClearMilestoneNote={handleClearMilestoneNote}
                onAddSubMilestone={handleAddSubMilestone}
                onToggleSubMilestone={handleToggleSubMilestone}
                onDeleteSubMilestone={handleDeleteSubMilestone}
              />
            </>
          )}
        </div>
      )}
    </section>
  );
}
