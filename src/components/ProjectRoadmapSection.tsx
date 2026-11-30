import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Lock,
  Map as MapIcon,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  AppLanguage,
  CatalogProject,
  ProjectRoadmapMilestone,
  RoadmapMilestoneStatus,
} from '../types/vibeatlas';
import { UI_STRINGS } from '../data/i18n';
import { isAdminUser } from '../lib/adminAuth';
import type { MakerVerificationInfo } from '../lib/makerVerification';
import {
  filterRoadmapMilestones,
  getNextRoadmapStatus,
  loadStoredProjectRoadmaps,
  resolveProjectRoadmap,
  resolveRoadmapMilestoneText,
  saveStoredProjectRoadmaps,
  validateRoadmapMilestoneInput,
  type RoadmapFilterMode,
} from '../lib/projectRoadmap';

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

export function ProjectRoadmapSection({
  project,
  makerVerification,
  language,
  user,
  onOpenClaimForm,
}: ProjectRoadmapSectionProps) {
  const copy = UI_STRINGS[language].detail;

  const [statusFilter, setStatusFilter] = useState<RoadmapFilterMode>('all');
  const [composerOpen, setComposerOpen] = useState<boolean>(false);
  const [customByProject, setCustomByProject] = useState(() => loadStoredProjectRoadmaps());

  const [titleInput, setTitleInput] = useState('');
  const [summaryInput, setSummaryInput] = useState('');
  const [quarterInput, setQuarterInput] = useState('2027 Q1');
  const [statusInput, setStatusInput] = useState<RoadmapMilestoneStatus>('planned');
  const [categoryInput, setCategoryInput] = useState('');
  const [linkInput, setLinkInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setStatusFilter('all');
    setComposerOpen(false);
    setFormError(null);
    setTitleInput('');
    setSummaryInput('');
    setQuarterInput('2027 Q1');
    setStatusInput('planned');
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
    () => filterRoadmapMilestones(resolved.milestones, statusFilter),
    [resolved.milestones, statusFilter]
  );

  const statusLabelMap: Record<RoadmapMilestoneStatus, string> = {
    completed: copy.roadmapStatusCompleted,
    in_progress: copy.roadmapStatusInProgress,
    planned: copy.roadmapStatusPlanned,
  };

  const filterTabs: Array<{ id: RoadmapFilterMode; label: string; count: number }> = [
    { id: 'all', label: copy.roadmapFilterAll, count: resolved.summary.total },
    {
      id: 'completed',
      label: copy.roadmapStatusCompleted,
      count: resolved.summary.completed,
    },
    {
      id: 'in_progress',
      label: copy.roadmapStatusInProgress,
      count: resolved.summary.inProgress,
    },
    { id: 'planned', label: copy.roadmapStatusPlanned, count: resolved.summary.planned },
  ];

  const handleAddMilestone = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const validation = validateRoadmapMilestoneInput({
      title: titleInput,
      summary: summaryInput,
      quarter: quarterInput,
      status: statusInput,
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
    setCategoryInput('');
    setLinkInput('');
    setComposerOpen(false);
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

          {/* Status Filter Tabs */}
          <div
            role="tablist"
            aria-label={copy.roadmapTitle}
            className="flex flex-wrap items-center gap-1.5"
          >
            {filterTabs.map((tab) => {
              const isActive = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-testid={`roadmap-filter-${tab.id}`}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    isActive
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      isActive
                        ? 'text-slate-300 dark:text-slate-600'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Owner/Admin Inline Composer */}
          {composerOpen && canManage && (
            <form
              data-testid="roadmap-composer-form"
              onSubmit={handleAddMilestone}
              className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
              className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400"
            >
              {copy.roadmapEmptyFilter}
            </div>
          ) : (
            <ol
              data-testid="roadmap-milestone-list"
              className="divide-y divide-slate-200/80 rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950/60"
            >
              {visibleMilestones.map((item) => {
                const text = resolveRoadmapMilestoneText(item, language);
                const isCustom = item.source === 'maker' && canManage;

                return (
                  <li
                    key={item.id}
                    data-testid="roadmap-milestone-item"
                    data-milestone-status={item.status}
                    className="px-3.5 py-3 sm:px-4"
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                      <div className="min-w-0 flex-1">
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

                        <h4 className="mt-1 text-xs font-semibold leading-snug text-slate-900 sm:text-sm dark:text-slate-100">
                          {text.title}
                        </h4>

                        {text.summary && (
                          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            {text.summary}
                          </p>
                        )}

                        {item.linkUrl && (
                          <div className="mt-1.5">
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

                      <div className="flex shrink-0 items-center gap-1.5 self-start">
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
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
