import type {
  AppLanguage,
  CatalogProject,
  ProjectRoadmapMilestone,
  RoadmapMilestonePriority,
  RoadmapMilestoneStatus,
  RoadmapSubMilestoneKind,
  RoadmapSubMilestoneStatus,
} from '../types/vibeatlas';
import {
  buildSubMilestoneDependencyGraph,
  resolveDynamicMilestoneProgress,
  resolveRoadmapCompletionEstimate,
  resolveRoadmapMilestoneAchievements,
  resolveRoadmapMilestoneContext,
  resolveRoadmapMilestonePriority,
  resolveRoadmapMilestoneText,
  type RoadmapCompletionEstimate,
  type RoadmapFilterDropdownValue,
  type RoadmapSummaryStats,
} from './projectRoadmap';

export interface RoadmapExportSubMilestoneEntry {
  id: string;
  stepNumber: number;
  title: string;
  kind: RoadmapSubMilestoneKind;
  deliverableSpec?: string;
  status: RoadmapSubMilestoneStatus;
  dependsOn: string[];
  blockedByIds: string[];
  isBlocked: boolean;
  source: 'curated' | 'maker';
}

export interface RoadmapExportMilestoneEntry {
  id: string;
  stepNumber: string;
  title: string;
  quarter: string;
  targetDate: string | null;
  category: string | null;
  status: RoadmapMilestoneStatus;
  statusLabel: string;
  priority: RoadmapMilestonePriority;
  priorityLabel: string;
  completionPercent: number;
  summary: string;
  details?: string | null;
  notes?: string | null;
  updateNote: string | null;
  updatedAt: string | null;
  achievements: string[];
  linkUrl: string | null;
  subMilestones: RoadmapExportSubMilestoneEntry[];
}

export interface RoadmapExportPayload {
  schemaVersion: '1.0';
  exportedAt: string;
  language: AppLanguage;
  scope: RoadmapFilterDropdownValue;
  project: {
    id: string;
    slug: string;
    name: string;
    tagline: string;
    verificationStatus: CatalogProject['verificationStatus'];
    githubRepo: string | null;
    url: string | null;
  };
  summary: RoadmapSummaryStats;
  completionEstimate: RoadmapCompletionEstimate;
  milestones: RoadmapExportMilestoneEntry[];
}

export interface RoadmapExportLabels {
  statusLabels: Record<RoadmapMilestoneStatus, string>;
  priorityLabels: Record<RoadmapMilestonePriority, string>;
  roadmapTitle: string;
  completionPercentLabel: string;
  completionEstimateLabel: string;
  completionEstimateText: string;
  scopeLabel: string;
  scopeValueLabel: string;
  exportedAtLabel: string;
  milestonesHeading: string;
  descriptionLabel: string;
  updateNoteLabel: string;
  achievementsLabel: string;
  subTasksLabel: string;
  blockedLabel: string;
  readyLabel: string;
  doneLabel: string;
  requiresPrefix: string;
  linkLabel: string;
  emptyMilestonesLabel: string;
}

export function sanitizeRoadmapExportSlug(value: string): string {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || 'project';
}

export function buildRoadmapExportFilename(
  project: Pick<CatalogProject, 'slug' | 'name' | 'id'>,
  format: 'json' | 'txt',
  exportedAtIso: string = new Date().toISOString()
): string {
  const baseSlug = sanitizeRoadmapExportSlug(
    project.slug || project.name || project.id || 'project'
  );
  const datePart = /^\d{4}-\d{2}-\d{2}/.test(exportedAtIso)
    ? exportedAtIso.slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const ext = format === 'json' ? 'json' : 'txt';
  return `${baseSlug}-roadmap-${datePart}.${ext}`;
}

export function buildRoadmapExportPayload(params: {
  project: Pick<
    CatalogProject,
    | 'id'
    | 'slug'
    | 'name'
    | 'tagline'
    | 'taglineKo'
    | 'verificationStatus'
    | 'githubRepo'
    | 'liveDemoUrl'
    | 'websiteUrl'
    | 'githubUrl'
  >;
  milestones: ReadonlyArray<ProjectRoadmapMilestone>;
  summary: RoadmapSummaryStats;
  completionEstimate?: RoadmapCompletionEstimate;
  language: AppLanguage;
  scope?: RoadmapFilterDropdownValue;
  statusLabels: Record<RoadmapMilestoneStatus, string>;
  priorityLabels: Record<RoadmapMilestonePriority, string>;
  exportedAtIso?: string;
  nowMs?: number;
}): RoadmapExportPayload {
  const exportedAt = params.exportedAtIso ?? new Date().toISOString();
  const nowMs = params.nowMs ?? Date.parse(exportedAt);
  const completionEstimate =
    params.completionEstimate ??
    resolveRoadmapCompletionEstimate(params.milestones, Number.isFinite(nowMs) ? nowMs : Date.now());

  const tagline =
    params.language === 'ko'
      ? (params.project.taglineKo || '').trim() || params.project.tagline
      : params.project.tagline;

  const primaryUrl =
    (params.project.liveDemoUrl || '').trim() ||
    (params.project.websiteUrl || '').trim() ||
    (params.project.githubUrl || '').trim() ||
    null;

  const milestones: RoadmapExportMilestoneEntry[] = params.milestones.map((item, idx) => {
    const text = resolveRoadmapMilestoneText(item, params.language);
    const context = resolveRoadmapMilestoneContext(item, params.language);
    const priority = resolveRoadmapMilestonePriority(item);
    const progress = resolveDynamicMilestoneProgress(
      item,
      Number.isFinite(nowMs) ? nowMs : Date.now()
    );
    const achievements = resolveRoadmapMilestoneAchievements(item, params.language);
    const depGraph = buildSubMilestoneDependencyGraph(item.subMilestones, params.language);

    const subMilestones: RoadmapExportSubMilestoneEntry[] = depGraph.nodes.map((node) => ({
      id: node.id,
      stepNumber: node.stepNumber,
      title: node.title,
      kind: node.kind,
      ...(node.deliverableSpec ? { deliverableSpec: node.deliverableSpec } : {}),
      status: node.status,
      dependsOn: [...node.dependsOn],
      blockedByIds: [...node.blockedByIds],
      isBlocked: node.isBlocked,
      source: node.source,
    }));

    return {
      id: item.id,
      stepNumber: String(idx + 1).padStart(2, '0'),
      title: text.title,
      quarter: item.quarter,
      targetDate: progress.targetDate,
      category: item.category?.trim() || null,
      status: item.status,
      statusLabel: params.statusLabels[item.status] ?? item.status,
      priority,
      priorityLabel: params.priorityLabels[priority] ?? priority,
      completionPercent: progress.percent,
      summary: context.description,
      ...(context.details ? { details: context.details } : {}),
      ...(context.notes ? { notes: context.notes } : {}),
      updateNote: context.isExplicitNote ? context.updateNote : null,
      updatedAt: context.updatedAt,
      achievements,
      linkUrl: item.linkUrl?.trim() || null,
      subMilestones,
    };
  });

  return {
    schemaVersion: '1.0',
    exportedAt,
    language: params.language,
    scope: params.scope ?? 'all',
    project: {
      id: params.project.id,
      slug: params.project.slug,
      name: params.project.name,
      tagline,
      verificationStatus: params.project.verificationStatus,
      githubRepo: params.project.githubRepo?.trim() || null,
      url: primaryUrl,
    },
    summary: { ...params.summary },
    completionEstimate,
    milestones,
  };
}

export function formatRoadmapExportJson(payload: RoadmapExportPayload): string {
  return `${JSON.stringify(payload, null, 2)}\n`;
}

export function formatRoadmapExportText(
  payload: RoadmapExportPayload,
  labels: RoadmapExportLabels
): string {
  const lines: string[] = [];
  const headerTitle = `${payload.project.name} — ${labels.roadmapTitle}`;
  lines.push(headerTitle);
  lines.push('='.repeat(Math.min(72, Math.max(24, headerTitle.length))));

  if (payload.project.tagline) {
    lines.push(payload.project.tagline);
  }
  if (payload.project.githubRepo) {
    lines.push(`Repository: ${payload.project.githubRepo}`);
  }
  if (payload.project.url) {
    lines.push(`URL: ${payload.project.url}`);
  }

  lines.push('');
  lines.push(
    `${labels.completionPercentLabel}: ${payload.summary.completionPercent}% (${payload.summary.completed}/${payload.summary.total})`
  );
  lines.push(`${labels.completionEstimateLabel}: ${labels.completionEstimateText}`);
  lines.push(`${labels.scopeLabel}: ${labels.scopeValueLabel}`);
  lines.push(`${labels.exportedAtLabel}: ${payload.exportedAt.slice(0, 19).replace('T', ' ')} UTC`);
  lines.push('');
  lines.push(`${labels.milestonesHeading} (${payload.milestones.length})`);
  lines.push('-'.repeat(40));

  if (payload.milestones.length === 0) {
    lines.push(labels.emptyMilestonesLabel);
    return `${lines.join('\n')}\n`;
  }

  payload.milestones.forEach((m) => {
    const schedulePart = m.targetDate ? `${m.quarter} · ${m.targetDate}` : m.quarter;
    const categoryPart = m.category ? ` · ${m.category}` : '';
    lines.push(
      `[${m.stepNumber}] ${m.title} — ${m.statusLabel} (${m.completionPercent}%)`
    );
    lines.push(`    ${schedulePart}${categoryPart} · ${m.priorityLabel}`);

    if (m.summary) {
      lines.push(`    ${labels.descriptionLabel}: ${m.summary}`);
    }
    if (m.details) {
      lines.push(`    Details: ${m.details}`);
    }
    if (m.notes) {
      lines.push(`    Notes: ${m.notes}`);
    }
    if (m.updateNote) {
      const dateSuffix = m.updatedAt ? ` (${m.updatedAt})` : '';
      lines.push(`    ${labels.updateNoteLabel}${dateSuffix}: ${m.updateNote}`);
    }
    if (m.achievements.length > 0) {
      const uniqueAchievements = m.achievements.filter(
        (entry) => entry !== m.summary && entry !== m.updateNote
      );
      if (uniqueAchievements.length > 0) {
        lines.push(`    ${labels.achievementsLabel}:`);
        uniqueAchievements.forEach((entry) => {
          lines.push(`      - ${entry}`);
        });
      }
    }

    if (m.subMilestones.length > 0) {
      const subStepMap = new Map(
        m.subMilestones.map((sub) => [sub.id, `#${String(sub.stepNumber).padStart(2, '0')} ${sub.title}`])
      );
      lines.push(`    ${labels.subTasksLabel}:`);
      m.subMilestones.forEach((sub) => {
        const marker = sub.status === 'completed' ? '[x]' : '[ ]';
        const stateTag =
          sub.status === 'completed'
            ? labels.doneLabel
            : sub.isBlocked
              ? labels.blockedLabel
              : labels.readyLabel;
        const depPart =
          sub.dependsOn.length > 0
            ? ` (${labels.requiresPrefix}: ${sub.dependsOn
                .map((depId) => subStepMap.get(depId) ?? depId)
                .join(', ')})`
            : '';
        const kindTag = sub.kind === 'deliverable' ? ' [Deliverable]' : '';
        const specPart = sub.deliverableSpec ? ` — ${sub.deliverableSpec}` : '';
        lines.push(
          `      ${marker} #${String(sub.stepNumber).padStart(2, '0')}${kindTag} ${sub.title} [${stateTag}]${depPart}${specPart}`
        );
      });
    }

    if (m.linkUrl) {
      lines.push(`    ${labels.linkLabel}: ${m.linkUrl}`);
    }

    lines.push('');
  });

  return `${lines.join('\n').trimEnd()}\n`;
}

export function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string
): boolean {
  if (
    typeof document === 'undefined' ||
    typeof Blob === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return false;
  }

  const blob = new Blob([content], { type: mimeType });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1000);
  return true;
}
