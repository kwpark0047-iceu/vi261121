import type {
  AppLanguage,
  CatalogProject,
  ProjectRoadmapMilestone,
  RoadmapMilestonePriority,
  RoadmapMilestoneStatus,
} from '../types/vibeatlas';
import type { MakerVerificationInfo } from './makerVerification';
import { sanitizeExternalUrl } from './validation';

export const PROJECT_ROADMAP_STORAGE_KEY = 'vibeatlas_project_roadmaps_v1';

export type RoadmapFilterMode = 'all' | RoadmapMilestoneStatus;

export const ALL_ROADMAP_STATUSES: ReadonlyArray<RoadmapMilestoneStatus> = [
  'completed',
  'in_progress',
  'planned',
];

export type RoadmapEligibilityReason =
  | 'verified_catalog'
  | 'verified_maker'
  | 'pending'
  | 'unverified';

export interface RoadmapSummaryStats {
  total: number;
  completed: number;
  inProgress: number;
  planned: number;
  completionPercent: number;
}

export interface ResolvedProjectRoadmap {
  eligible: boolean;
  reason: RoadmapEligibilityReason;
  milestones: ProjectRoadmapMilestone[];
  summary: RoadmapSummaryStats;
}

export type StoredRoadmapsByProject = Record<string, ProjectRoadmapMilestone[]>;

const STATUS_SORT_WEIGHT: Record<RoadmapMilestoneStatus, number> = {
  completed: 0,
  in_progress: 1,
  planned: 2,
};

export const DEFAULT_ROADMAP_PRIORITY: RoadmapMilestonePriority = 'medium';

const PRIORITY_SORT_WEIGHT: Record<RoadmapMilestonePriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

export function isValidMilestonePriority(
  val: unknown
): val is RoadmapMilestonePriority {
  return val === 'high' || val === 'medium' || val === 'low';
}

export function resolveRoadmapMilestonePriority(
  milestone: Pick<ProjectRoadmapMilestone, 'priority'>
): RoadmapMilestonePriority {
  return isValidMilestonePriority(milestone.priority)
    ? milestone.priority
    : DEFAULT_ROADMAP_PRIORITY;
}

export function getNextRoadmapPriority(
  current: RoadmapMilestonePriority
): RoadmapMilestonePriority {
  if (current === 'high') return 'medium';
  if (current === 'medium') return 'low';
  return 'high';
}

function parseQuarterSortKey(quarter: string): number {
  const m = quarter.trim().match(/^(\d{4})\s*[- ]?\s*Q([1-4])$/i);
  if (m) {
    return Number(m[1]) * 10 + Number(m[2]);
  }
  const isoMatch = quarter.trim().match(/^(\d{4})-(\d{2})/);
  if (isoMatch) {
    const q = Math.min(4, Math.max(1, Math.ceil(Number(isoMatch[2]) / 3)));
    return Number(isoMatch[1]) * 10 + q;
  }
  return 99999;
}

function isoToQuarterLabel(iso: string, fallback = '2026 Q4'): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return fallback;
  const d = new Date(ms);
  const year = d.getUTCFullYear();
  const q = Math.floor(d.getUTCMonth() / 3) + 1;
  return `${year} Q${q}`;
}

export function isProjectRoadmapEligible(
  project: Pick<CatalogProject, 'verificationStatus'>,
  makerVerification?: Pick<MakerVerificationInfo, 'status'> | null
): { eligible: boolean; reason: RoadmapEligibilityReason } {
  if (makerVerification?.status === 'claimed_verified') {
    return { eligible: true, reason: 'verified_maker' };
  }
  if (project.verificationStatus === 'verified') {
    return { eligible: true, reason: 'verified_catalog' };
  }
  if (
    project.verificationStatus === 'pending' ||
    makerVerification?.status === 'claim_pending'
  ) {
    return { eligible: false, reason: 'pending' };
  }
  return { eligible: false, reason: 'unverified' };
}

export function buildDerivedVerifiedRoadmap(
  project: Pick<
    CatalogProject,
    | 'id'
    | 'name'
    | 'createdAtIso'
    | 'lastSyncedAt'
    | 'githubRepo'
    | 'githubUrl'
    | 'liveDemoUrl'
    | 'websiteUrl'
    | 'contentType'
  >
): ProjectRoadmapMilestone[] {
  const createdQuarter = isoToQuarterLabel(project.createdAtIso, '2026 Q4');
  const safeRepoUrl = sanitizeExternalUrl(project.githubUrl) || undefined;
  const safeDemoUrl =
    sanitizeExternalUrl(project.liveDemoUrl) ||
    sanitizeExternalUrl(project.websiteUrl) ||
    undefined;

  const milestones: ProjectRoadmapMilestone[] = [
    {
      id: `drv_verify_${project.id}`,
      title: 'Directory Verification & Provenance Baseline',
      titleKo: '디렉터리 검증 및 메타데이터 기준선 확립',
      summary: `Confirmed project listing authenticity, licensing metadata, and primary links for ${project.name}.`,
      summaryKo: `${project.name}의 기본 메타데이터, 라이선스 및 공식 링크 검증을 완료했습니다.`,
      status: 'completed',
      priority: 'high',
      quarter: createdQuarter,
      category: 'Trust',
      linkUrl: safeDemoUrl ?? safeRepoUrl,
      source: 'derived',
    },
    {
      id: `drv_telemetry_${project.id}`,
      title: project.githubRepo
        ? 'Continuous Repository Sync & Release Tracking'
        : 'Live Demo & Maker Changelog Transparency',
      titleKo: project.githubRepo
        ? 'GitHub 저장소 실시간 동기화 및 릴리스 추적'
        : '라이브 데모 및 메이커 업데이트 이력 투명화',
      summary: project.githubRepo
        ? `Tracking live repository stars, language breakdown, and release cadence for ${project.githubRepo}.`
        : 'Maintaining verified demo availability and structured milestone release logs for directory users.',
      summaryKo: project.githubRepo
        ? `${project.githubRepo} 저장소의 스타 추이, 언어 구성 및 릴리스 주기를 지속 추적 중입니다.`
        : '검증된 라이브 데모 가용성과 메이커 중심 업데이트 로그를 지속 반영하고 있습니다.',
      status: project.lastSyncedAt || !project.githubRepo ? 'in_progress' : 'planned',
      priority: 'high',
      quarter: '2026 Q4',
      category: 'Observability',
      linkUrl: safeRepoUrl,
      source: 'derived',
    },
    {
      id: `drv_next_${project.id}`,
      title: 'Community Feedback Loop & Next Minor Release',
      titleKo: '커뮤니티 피드백 반영 및 차기 마이너 릴리스',
      summary:
        'Prioritizing documented developer ergonomics, onboarding stability, and upcoming public milestone disclosures.',
      summaryKo:
        '커뮤니티 피드백 기반 사용성 개선과 차기 공개 마일스톤 일정 고도화를 준비하고 있습니다.',
      status: 'planned',
      priority: 'medium',
      quarter: '2027 Q1',
      category: 'Release',
      source: 'derived',
    },
  ];

  return milestones;
}

export function sortRoadmapMilestones(
  milestones: ReadonlyArray<ProjectRoadmapMilestone>
): ProjectRoadmapMilestone[] {
  return [...milestones].sort((a, b) => {
    const qDiff = parseQuarterSortKey(a.quarter) - parseQuarterSortKey(b.quarter);
    if (qDiff !== 0) return qDiff;
    const sDiff = STATUS_SORT_WEIGHT[a.status] - STATUS_SORT_WEIGHT[b.status];
    if (sDiff !== 0) return sDiff;
    const pDiff =
      PRIORITY_SORT_WEIGHT[resolveRoadmapMilestonePriority(a)] -
      PRIORITY_SORT_WEIGHT[resolveRoadmapMilestonePriority(b)];
    if (pDiff !== 0) return pDiff;
    return a.title.localeCompare(b.title);
  });
}

export function summarizeRoadmapMilestones(
  milestones: ReadonlyArray<ProjectRoadmapMilestone>
): RoadmapSummaryStats {
  const total = milestones.length;
  let completed = 0;
  let inProgress = 0;
  let planned = 0;

  for (const item of milestones) {
    if (item.status === 'completed') completed += 1;
    else if (item.status === 'in_progress') inProgress += 1;
    else planned += 1;
  }

  const completionPercent = total > 0 ? Math.round((completed / total) * 100) : 0;

  return {
    total,
    completed,
    inProgress,
    planned,
    completionPercent,
  };
}

export function toggleRoadmapStatusVisibility(
  current: ReadonlyArray<RoadmapMilestoneStatus>,
  target: RoadmapMilestoneStatus
): RoadmapMilestoneStatus[] {
  const nextSet = new Set<RoadmapMilestoneStatus>(current);
  if (nextSet.has(target)) {
    nextSet.delete(target);
  } else {
    nextSet.add(target);
  }
  return ALL_ROADMAP_STATUSES.filter((status) => nextSet.has(status));
}

export function filterRoadmapMilestonesByStatuses(
  milestones: ReadonlyArray<ProjectRoadmapMilestone>,
  visibleStatuses: ReadonlyArray<RoadmapMilestoneStatus>
): ProjectRoadmapMilestone[] {
  if (visibleStatuses.length === 0) return [];
  const allowed = new Set<RoadmapMilestoneStatus>(visibleStatuses);
  return milestones.filter((item) => allowed.has(item.status));
}

export function filterRoadmapMilestones(
  milestones: ReadonlyArray<ProjectRoadmapMilestone>,
  filter: RoadmapFilterMode | ReadonlyArray<RoadmapMilestoneStatus>
): ProjectRoadmapMilestone[] {
  if (Array.isArray(filter)) {
    return filterRoadmapMilestonesByStatuses(milestones, filter);
  }
  if (filter === 'all') return [...milestones];
  return milestones.filter((item) => item.status === filter);
}

export function getNextRoadmapStatus(
  current: RoadmapMilestoneStatus
): RoadmapMilestoneStatus {
  if (current === 'planned') return 'in_progress';
  if (current === 'in_progress') return 'completed';
  return 'planned';
}

export const MILESTONE_STATUS_COMPLETION_PERCENT: Record<RoadmapMilestoneStatus, number> = {
  completed: 100,
  in_progress: 50,
  planned: 0,
};

export function getRoadmapMilestoneCompletionPercent(
  status: RoadmapMilestoneStatus
): number {
  return MILESTONE_STATUS_COMPLETION_PERCENT[status] ?? 0;
}

export type RoadmapTimelineConnectorState = 'completed' | 'active' | 'upcoming' | 'none';

export interface RoadmapTimelineNode {
  id: string;
  stepNumber: string;
  title: string;
  quarter: string;
  category?: string;
  status: RoadmapMilestoneStatus;
  priority: RoadmapMilestonePriority;
  completionPercent: number;
  connectorAfter: RoadmapTimelineConnectorState;
}

export function resolveRoadmapTimelineConnectorState(
  currentStatus: RoadmapMilestoneStatus,
  nextStatus?: RoadmapMilestoneStatus | null
): RoadmapTimelineConnectorState {
  if (!nextStatus) {
    return 'none';
  }
  if (currentStatus === 'completed' && nextStatus === 'completed') {
    return 'completed';
  }
  if (
    (currentStatus === 'completed' && nextStatus === 'in_progress') ||
    (currentStatus === 'in_progress' && nextStatus === 'completed') ||
    (currentStatus === 'in_progress' && nextStatus === 'in_progress')
  ) {
    return 'active';
  }
  return 'upcoming';
}

export function buildRoadmapTimelineNodes(
  milestones: ReadonlyArray<ProjectRoadmapMilestone>,
  language: AppLanguage
): RoadmapTimelineNode[] {
  return milestones.map((milestone, index) => {
    const nextMilestone = milestones[index + 1];
    const localized = resolveRoadmapMilestoneText(milestone, language);
    return {
      id: milestone.id,
      stepNumber: String(index + 1).padStart(2, '0'),
      title: localized.title,
      quarter: milestone.quarter,
      category: milestone.category,
      status: milestone.status,
      priority: resolveRoadmapMilestonePriority(milestone),
      completionPercent: getRoadmapMilestoneCompletionPercent(milestone.status),
      connectorAfter: resolveRoadmapTimelineConnectorState(
        milestone.status,
        nextMilestone?.status
      ),
    };
  });
}

export function resolveRoadmapMilestoneText(
  milestone: Pick<
    ProjectRoadmapMilestone,
    'title' | 'titleKo' | 'summary' | 'summaryKo' | 'updateNote' | 'updateNoteKo'
  >,
  language: AppLanguage
): { title: string; summary: string; updateNote: string } {
  if (language === 'ko') {
    return {
      title: (milestone.titleKo || '').trim() || milestone.title,
      summary: (milestone.summaryKo || '').trim() || milestone.summary,
      updateNote: (milestone.updateNoteKo || '').trim() || (milestone.updateNote || '').trim(),
    };
  }
  return {
    title: milestone.title,
    summary: milestone.summary,
    updateNote: (milestone.updateNote || '').trim(),
  };
}

export interface ResolvedRoadmapMilestoneContext {
  description: string;
  updateNote: string;
  updatedAt: string | null;
  isExplicitNote: boolean;
}

const FALLBACK_PROGRESS_NOTES: Record<
  AppLanguage,
  Record<RoadmapMilestoneStatus, (quarter: string, category?: string) => string>
> = {
  ko: {
    completed: (q, cat) =>
      `${q}${cat ? ` (${cat})` : ''} 목표 범위를 완료하고 프로덕션 검증을 마쳤습니다.`,
    in_progress: (q, cat) =>
      `${q}${cat ? ` (${cat})` : ''} 배포를 목표로 현재 핵심 구현과 테스트를 진행 중입니다 (50% 완료).`,
    planned: (q, cat) =>
      `${q}${cat ? ` (${cat})` : ''} 일정에 맞춰 설계 범위와 선행 과제를 검토하고 있습니다.`,
  },
  en: {
    completed: (q, cat) =>
      `Completed and verified for ${q}${cat ? ` (${cat})` : ''}. All scoped deliverables are shipped.`,
    in_progress: (q, cat) =>
      `Active implementation underway for ${q}${cat ? ` (${cat})` : ''}. Core deliverables are currently 50% complete.`,
    planned: (q, cat) =>
      `Scheduled for ${q}${cat ? ` (${cat})` : ''}. Technical scoping and prerequisite checks are queued next.`,
  },
  zh: {
    completed: (q, cat) =>
      `已按 ${q}${cat ? `（${cat}）` : ''} 目标完成交付并验证上线。`,
    in_progress: (q, cat) =>
      `正在推进 ${q}${cat ? `（${cat}）` : ''} 核心开发与测试验证（当前进度 50%）。`,
    planned: (q, cat) =>
      `已排期至 ${q}${cat ? `（${cat}）` : ''}，正在进行技术方案与依赖评估。`,
  },
  ja: {
    completed: (q, cat) =>
      `${q}${cat ? `（${cat}）` : ''} の対象スコープを完了し、本番環境での検証を終えています。`,
    in_progress: (q, cat) =>
      `${q}${cat ? `（${cat}）` : ''} のリリースに向けて主要実装とテストを進めています（進捗 50%）。`,
    planned: (q, cat) =>
      `${q}${cat ? `（${cat}）` : ''} に向けて技術要件と前提タスクの整理を予定しています。`,
  },
};

export function resolveRoadmapMilestoneContext(
  milestone: Pick<
    ProjectRoadmapMilestone,
    | 'title'
    | 'titleKo'
    | 'summary'
    | 'summaryKo'
    | 'updateNote'
    | 'updateNoteKo'
    | 'updatedAt'
    | 'targetDate'
    | 'status'
    | 'quarter'
    | 'category'
  >,
  language: AppLanguage
): ResolvedRoadmapMilestoneContext {
  const text = resolveRoadmapMilestoneText(milestone, language);
  const explicitNote = text.updateNote;
  const noteBuilder = FALLBACK_PROGRESS_NOTES[language] ?? FALLBACK_PROGRESS_NOTES.en;
  const fallbackNote = noteBuilder[milestone.status](
    milestone.quarter,
    milestone.category
  );

  return {
    description: text.summary,
    updateNote: explicitNote || fallbackNote,
    updatedAt: milestone.updatedAt || milestone.targetDate || null,
    isExplicitNote: Boolean(explicitNote),
  };
}

export function resolveProjectRoadmap(
  project: Pick<
    CatalogProject,
    | 'id'
    | 'name'
    | 'verificationStatus'
    | 'createdAtIso'
    | 'lastSyncedAt'
    | 'githubRepo'
    | 'githubUrl'
    | 'liveDemoUrl'
    | 'websiteUrl'
    | 'contentType'
    | 'roadmap'
  >,
  options: {
    makerVerification?: Pick<MakerVerificationInfo, 'status'> | null;
    customMilestones?: ReadonlyArray<ProjectRoadmapMilestone>;
  } = {}
): ResolvedProjectRoadmap {
  const eligibility = isProjectRoadmapEligible(project, options.makerVerification);
  if (!eligibility.eligible) {
    return {
      eligible: false,
      reason: eligibility.reason,
      milestones: [],
      summary: {
        total: 0,
        completed: 0,
        inProgress: 0,
        planned: 0,
        completionPercent: 0,
      },
    };
  }

  const curated = Array.isArray(project.roadmap) ? project.roadmap : [];
  const custom = Array.isArray(options.customMilestones) ? options.customMilestones : [];

  const mergedById = new Map<string, ProjectRoadmapMilestone>();
  for (const item of curated) {
    mergedById.set(item.id, {
      ...item,
      linkUrl: item.linkUrl ? sanitizeExternalUrl(item.linkUrl) ?? undefined : undefined,
      source: item.source ?? 'curated',
    });
  }
  for (const item of custom) {
    mergedById.set(item.id, {
      ...item,
      linkUrl: item.linkUrl ? sanitizeExternalUrl(item.linkUrl) ?? undefined : undefined,
      source: item.source ?? 'maker',
    });
  }

  const baseList =
    mergedById.size > 0
      ? Array.from(mergedById.values())
      : buildDerivedVerifiedRoadmap(project);

  const sorted = sortRoadmapMilestones(baseList);
  const summary = summarizeRoadmapMilestones(sorted);

  return {
    eligible: true,
    reason: eligibility.reason,
    milestones: sorted,
    summary,
  };
}

function isValidMilestoneStatus(val: unknown): val is RoadmapMilestoneStatus {
  return val === 'completed' || val === 'in_progress' || val === 'planned';
}

export function loadStoredProjectRoadmaps(
  storage?: Pick<Storage, 'getItem'> | null
): StoredRoadmapsByProject {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return {};
  try {
    const raw = target.getItem(PROJECT_ROADMAP_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};

    const clean: StoredRoadmapsByProject = {};
    for (const [projectId, list] of Object.entries(parsed as Record<string, unknown>)) {
      if (!Array.isArray(list)) continue;
      const validItems: ProjectRoadmapMilestone[] = [];
      for (const row of list) {
        if (!row || typeof row !== 'object') continue;
        const item = row as Record<string, unknown>;
        const title = typeof item.title === 'string' ? item.title.trim() : '';
        const quarter = typeof item.quarter === 'string' ? item.quarter.trim() : '';
        if (!title || !quarter || !isValidMilestoneStatus(item.status)) continue;
        const safeLink =
          typeof item.linkUrl === 'string' && item.linkUrl.trim()
            ? sanitizeExternalUrl(item.linkUrl) ?? undefined
            : undefined;
        validItems.push({
          id: typeof item.id === 'string' && item.id ? item.id : `rm_${Date.now()}`,
          title: title.slice(0, 120),
          titleKo:
            typeof item.titleKo === 'string' && item.titleKo.trim()
              ? item.titleKo.trim().slice(0, 120)
              : undefined,
          summary:
            typeof item.summary === 'string' ? item.summary.trim().slice(0, 400) : '',
          summaryKo:
            typeof item.summaryKo === 'string' && item.summaryKo.trim()
              ? item.summaryKo.trim().slice(0, 400)
              : undefined,
          updateNote:
            typeof item.updateNote === 'string' && item.updateNote.trim()
              ? item.updateNote.trim().slice(0, 300)
              : undefined,
          updateNoteKo:
            typeof item.updateNoteKo === 'string' && item.updateNoteKo.trim()
              ? item.updateNoteKo.trim().slice(0, 300)
              : undefined,
          updatedAt:
            typeof item.updatedAt === 'string' && item.updatedAt.trim()
              ? item.updatedAt.trim().slice(0, 24)
              : undefined,
          status: item.status,
          priority: isValidMilestonePriority(item.priority)
            ? item.priority
            : DEFAULT_ROADMAP_PRIORITY,
          quarter: quarter.slice(0, 24),
          category:
            typeof item.category === 'string' && item.category.trim()
              ? item.category.trim().slice(0, 40)
              : undefined,
          linkUrl: safeLink,
          source: 'maker',
        });
      }
      if (validItems.length > 0) {
        clean[projectId] = validItems;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveStoredProjectRoadmaps(
  map: StoredRoadmapsByProject,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return;
  try {
    target.setItem(PROJECT_ROADMAP_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export interface AddRoadmapMilestoneInput {
  title: string;
  summary: string;
  updateNote?: string;
  quarter: string;
  status: RoadmapMilestoneStatus;
  priority?: RoadmapMilestonePriority;
  category?: string;
  linkUrl?: string;
}

export function validateRoadmapMilestoneInput(input: AddRoadmapMilestoneInput): {
  valid: boolean;
  errorKey?: 'title_required' | 'url_invalid';
  sanitized?: Omit<ProjectRoadmapMilestone, 'id'>;
} {
  const title = input.title.trim();
  if (title.length < 3) {
    return { valid: false, errorKey: 'title_required' };
  }
  const rawUrl = (input.linkUrl || '').trim();
  let safeUrl: string | undefined;
  if (rawUrl) {
    const cleaned = sanitizeExternalUrl(rawUrl);
    if (!cleaned) {
      return { valid: false, errorKey: 'url_invalid' };
    }
    safeUrl = cleaned;
  }

  const trimmedNote = input.updateNote?.trim()
    ? input.updateNote.trim().slice(0, 300)
    : undefined;

  return {
    valid: true,
    sanitized: {
      title: title.slice(0, 120),
      summary: input.summary.trim().slice(0, 400),
      updateNote: trimmedNote,
      updatedAt: trimmedNote ? new Date().toISOString().slice(0, 10) : undefined,
      quarter: (input.quarter.trim() || '2027 Q1').slice(0, 24),
      status: isValidMilestoneStatus(input.status) ? input.status : 'planned',
      priority: isValidMilestonePriority(input.priority)
        ? input.priority
        : DEFAULT_ROADMAP_PRIORITY,
      category: input.category?.trim() ? input.category.trim().slice(0, 40) : undefined,
      linkUrl: safeUrl,
      source: 'maker',
    },
  };
}
