import type {
  AppLanguage,
  CatalogProject,
  ProjectRoadmapMilestone,
  RoadmapMilestonePriority,
  RoadmapMilestoneStatus,
  RoadmapSubMilestone,
  RoadmapSubMilestoneKind,
  RoadmapSubMilestoneStatus,
} from '../types/vibeatlas';
import type { MakerVerificationInfo } from './makerVerification';
import { sanitizeExternalUrl } from './validation';

export const PROJECT_ROADMAP_STORAGE_KEY = 'vibeatlas_project_roadmaps_v1';
export const PROJECT_SUB_MILESTONES_STORAGE_KEY = 'vibeatlas_project_roadmap_submilestones_v1';
export const PROJECT_MILESTONE_NOTES_STORAGE_KEY = 'vibeatlas_project_roadmap_notes_v1';
export const PROJECT_MILESTONE_PRIORITIES_STORAGE_KEY = 'vibeatlas_project_roadmap_priorities_v1';
export const PROJECT_MILESTONE_STATUSES_STORAGE_KEY = 'vibeatlas_project_roadmap_statuses_v1';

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

export type StoredSubMilestonesByProject = Record<
  string,
  Record<string, RoadmapSubMilestone[]>
>;

export interface StoredMilestoneNoteEntry {
  note: string;
  updatedAt: string;
}

export type StoredMilestoneNotesByProject = Record<
  string,
  Record<string, StoredMilestoneNoteEntry>
>;

export type StoredMilestonePrioritiesByProject = Record<
  string,
  Record<string, RoadmapMilestonePriority>
>;

export type StoredMilestoneStatusesByProject = Record<
  string,
  Record<string, RoadmapMilestoneStatus>
>;

export interface StageSubMilestoneSummary {
  total: number;
  completed: number;
  pending: number;
  completionRatioPercent: number;
  hasPending: boolean;
}

export interface StageSubMilestoneBreakdown extends StageSubMilestoneSummary {
  deliverablesTotal: number;
  deliverablesCompleted: number;
  subtasksTotal: number;
  subtasksCompleted: number;
}

export interface ResolvedSubMilestoneItem {
  id: string;
  title: string;
  kind: RoadmapSubMilestoneKind;
  deliverableSpec?: string;
  status: RoadmapSubMilestoneStatus;
  dependsOn: string[];
  createdAt?: string;
  source: 'curated' | 'maker';
}

export interface SubMilestoneDependencyNode {
  id: string;
  stepNumber: number;
  title: string;
  kind: RoadmapSubMilestoneKind;
  deliverableSpec?: string;
  status: RoadmapSubMilestoneStatus;
  source: 'curated' | 'maker';
  level: number;
  dependsOn: string[];
  unblocks: string[];
  blockedByIds: string[];
  blockedByTitles: string[];
  isBlocked: boolean;
  createdAt?: string;
}

export interface SubMilestoneDependencyEdge {
  fromId: string;
  toId: string;
  fromStep: number;
  toStep: number;
  satisfied: boolean;
}

export interface SubMilestoneDependencyGraph {
  nodes: SubMilestoneDependencyNode[];
  columns: SubMilestoneDependencyNode[][];
  edges: SubMilestoneDependencyEdge[];
  hasDependencies: boolean;
}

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

const DAY_MS = 86_400_000;

export interface MilestoneCompletionWindow {
  startMs: number;
  endMs: number;
  targetLabel: string;
  explicitTargetDate: string | null;
}

export function resolveMilestoneCompletionWindow(
  milestone: Pick<ProjectRoadmapMilestone, 'quarter' | 'targetDate'>
): MilestoneCompletionWindow | null {
  const rawTarget = (milestone.targetDate || '').trim();
  if (rawTarget) {
    const parsedMs = Date.parse(rawTarget);
    if (Number.isFinite(parsedMs)) {
      const d = new Date(parsedMs);
      const year = d.getUTCFullYear();
      const qIndex = Math.floor(d.getUTCMonth() / 3);
      const quarterStart = Date.UTC(year, qIndex * 3, 1);
      const endMs = Date.UTC(year, d.getUTCMonth(), d.getUTCDate(), 23, 59, 59, 999);
      const startMs =
        endMs <= quarterStart + 7 * DAY_MS ? endMs - 90 * DAY_MS : quarterStart;
      const explicitTargetDate = rawTarget.slice(0, 10);
      return {
        startMs,
        endMs,
        targetLabel: explicitTargetDate,
        explicitTargetDate,
      };
    }
  }

  const rawQuarter = (milestone.quarter || '').trim();
  const qMatch = rawQuarter.match(/^(\d{4})\s*[- ]?\s*Q([1-4])$/i);
  if (qMatch) {
    const year = Number(qMatch[1]);
    const quarterNum = Number(qMatch[2]);
    const startMs = Date.UTC(year, (quarterNum - 1) * 3, 1);
    const endMs = Date.UTC(year, quarterNum * 3, 0, 23, 59, 59, 999);
    return {
      startMs,
      endMs,
      targetLabel: `${year} Q${quarterNum}`,
      explicitTargetDate: null,
    };
  }

  const ymMatch = rawQuarter.match(/^(\d{4})-(\d{2})/);
  if (ymMatch) {
    const year = Number(ymMatch[1]);
    const monthIndex = Math.min(11, Math.max(0, Number(ymMatch[2]) - 1));
    const startMs = Date.UTC(year, monthIndex, 1);
    const endMs = Date.UTC(year, monthIndex + 1, 0, 23, 59, 59, 999);
    return {
      startMs,
      endMs,
      targetLabel: `${ymMatch[1]}-${ymMatch[2]}`,
      explicitTargetDate: null,
    };
  }

  return null;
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

  const syncedDate =
    typeof project.lastSyncedAt === 'string' && project.lastSyncedAt.trim()
      ? project.lastSyncedAt.trim().slice(0, 10)
      : undefined;
  const createdDate =
    typeof project.createdAtIso === 'string' && project.createdAtIso.trim()
      ? project.createdAtIso.trim().slice(0, 10)
      : undefined;

  const milestones: ProjectRoadmapMilestone[] = [
    {
      id: `drv_verify_${project.id}`,
      title: 'Directory Verification & Provenance Baseline',
      titleKo: '디렉터리 검증 및 메타데이터 기준선 확립',
      summary: `Confirmed project listing authenticity, licensing metadata, and primary links for ${project.name}.`,
      summaryKo: `${project.name}의 기본 메타데이터, 라이선스 및 공식 링크 검증을 완료했습니다.`,
      achievements: [
        `Audited catalog ownership, license classification, and official endpoints for ${project.name}.`,
        'Published verified provenance badge and baseline roadmap transparency record.',
      ],
      achievementsKo: [
        `${project.name}의 공식 저장소·라이선스 분류 및 주요 엔드포인트 무결성을 검증했습니다.`,
        '검증 배지 및 공개 로드맵 기준선 기록을 디렉터리에 등록했습니다.',
      ],
      updatedAt: createdDate,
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
      achievements: project.githubRepo
        ? [
            `Connected ${project.githubRepo} star history and language telemetry snapshots.`,
            'Tracking release tags and community maintenance health signals.',
          ]
        : [
            'Verified live product demo endpoint and changelog visibility.',
            'Keeping milestone progress notes current for directory evaluators.',
          ],
      achievementsKo: project.githubRepo
        ? [
            `${project.githubRepo} 저장소 스타 히스토리 및 언어 비율 스냅샷 연동을 활성화했습니다.`,
            '릴리스 태그 및 커뮤니티 유지보수 지표를 지속 추적하고 있습니다.',
          ]
        : [
            '실시간 라이브 데모 연결 상태 및 업데이트 이력 가시성을 검증했습니다.',
            '사용자 검토를 위한 단계별 진행 노트를 지속 반영하고 있습니다.',
          ],
      updatedAt: syncedDate ?? createdDate,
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
      achievements: [
        'Collect user feedback and prioritize onboarding improvements from directory discussions.',
        'Publish scoped minor release notes and updated verification status.',
      ],
      achievementsKo: [
        '디렉터리 커뮤니티 피드백을 반영해 온보딩 안정성과 문서 완성도를 개선합니다.',
        '차기 마이너 릴리스 변경 내역과 최신 마일스톤 상태를 공개할 예정입니다.',
      ],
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

export type RoadmapFilterDropdownValue =
  | 'all'
  | 'completed'
  | 'in_progress'
  | 'planned'
  | 'custom';

export function resolveRoadmapFilterDropdownValue(
  visibleStatuses: ReadonlyArray<RoadmapMilestoneStatus>
): RoadmapFilterDropdownValue {
  const unique = Array.from(new Set(visibleStatuses));
  if (
    unique.length === ALL_ROADMAP_STATUSES.length &&
    ALL_ROADMAP_STATUSES.every((status) => unique.includes(status))
  ) {
    return 'all';
  }
  if (unique.length === 1) {
    return unique[0]!;
  }
  return 'custom';
}

export function applyRoadmapFilterDropdownSelection(
  selection: Exclude<RoadmapFilterDropdownValue, 'custom'>
): RoadmapMilestoneStatus[] {
  if (selection === 'all') {
    return [...ALL_ROADMAP_STATUSES];
  }
  return [selection];
}

const ROADMAP_STATUS_SEARCH_ALIASES: Record<
  RoadmapMilestoneStatus,
  ReadonlyArray<string>
> = {
  completed: [
    'completed',
    'complete',
    'done',
    'finished',
    'shipped',
    '완료',
    '已完成',
    '完了',
  ],
  in_progress: [
    'in_progress',
    'in progress',
    'in-progress',
    'progress',
    'active',
    'ongoing',
    'wip',
    '진행',
    '진행중',
    '진행 중',
    '进行中',
    '進行中',
  ],
  planned: [
    'planned',
    'plan',
    'upcoming',
    'pending',
    'scheduled',
    'todo',
    '예정',
    '예정됨',
    '已计划',
    '予定',
  ],
};

const ROADMAP_PRIORITY_SEARCH_ALIASES: Record<RoadmapMilestonePriority, ReadonlyArray<string>> = {
  high: ['high', 'critical', 'urgent', 'p1', '높음', '긴급', '高'],
  medium: ['medium', 'normal', 'moderate', 'p2', '보통', '중간', '中'],
  low: ['low', 'minor', 'optional', 'p3', '낮음', '低'],
};

export function filterRoadmapMilestonesByQuery(
  milestones: ReadonlyArray<ProjectRoadmapMilestone>,
  query: string,
  options: {
    statusLabels?: Partial<Record<RoadmapMilestoneStatus, string>>;
    priorityLabels?: Partial<Record<RoadmapMilestonePriority, string>>;
  } = {}
): ProjectRoadmapMilestone[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [...milestones];
  const tokens = normalized.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [...milestones];

  return milestones.filter((item) => {
    const statusLabel = options.statusLabels?.[item.status] ?? '';
    const statusAliases = ROADMAP_STATUS_SEARCH_ALIASES[item.status] ?? [];
    const priority = resolveRoadmapMilestonePriority(item);
    const priorityLabel = options.priorityLabels?.[priority] ?? '';
    const priorityAliases = ROADMAP_PRIORITY_SEARCH_ALIASES[priority] ?? [];
    const searchable = [
      item.title,
      item.titleKo ?? '',
      item.category ?? '',
      item.quarter,
      item.status,
      item.status.replace(/_/g, ' '),
      statusLabel,
      ...statusAliases,
      priority,
      priorityLabel,
      ...priorityAliases,
    ]
      .join(' ')
      .toLowerCase();

    return tokens.every((token) => searchable.includes(token));
  });
}

export function filterRoadmapMilestonesByPriority(
  milestones: ReadonlyArray<ProjectRoadmapMilestone>,
  priorityFilter: 'all' | RoadmapMilestonePriority
): ProjectRoadmapMilestone[] {
  if (priorityFilter === 'all') return [...milestones];
  return milestones.filter(
    (item) => resolveRoadmapMilestonePriority(item) === priorityFilter
  );
}

export function getNextRoadmapStatus(
  current: RoadmapMilestoneStatus
): RoadmapMilestoneStatus {
  if (current === 'planned') return 'in_progress';
  if (current === 'in_progress') return 'completed';
  return 'planned';
}

export function toggleMilestoneCompletionStatus(
  currentStatus: RoadmapMilestoneStatus,
  baselineStatus?: RoadmapMilestoneStatus
): RoadmapMilestoneStatus {
  if (currentStatus !== 'completed') {
    return 'completed';
  }
  if (baselineStatus && baselineStatus !== 'completed') {
    return baselineStatus;
  }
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

export interface DynamicMilestoneProgress {
  percent: number;
  basis: 'date' | 'status';
  targetLabel: string | null;
  targetDate: string | null;
  daysUntilTarget: number | null;
}

export function isValidSubMilestoneStatus(
  val: unknown
): val is RoadmapSubMilestoneStatus {
  return val === 'pending' || val === 'completed';
}

export function toggleSubMilestoneStatus(
  status: RoadmapSubMilestoneStatus
): RoadmapSubMilestoneStatus {
  return status === 'completed' ? 'pending' : 'completed';
}

export function isValidSubMilestoneKind(
  val: unknown
): val is RoadmapSubMilestoneKind {
  return val === 'subtask' || val === 'deliverable';
}

export function resolveStageSubMilestoneSummary(
  subMilestones?: ReadonlyArray<Pick<RoadmapSubMilestone, 'status'>>
): StageSubMilestoneSummary {
  const list = Array.isArray(subMilestones) ? subMilestones : [];
  let completed = 0;
  let pending = 0;
  for (const item of list) {
    if (item.status === 'completed') completed += 1;
    else pending += 1;
  }
  const total = completed + pending;
  const completionRatioPercent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return {
    total,
    completed,
    pending,
    completionRatioPercent,
    hasPending: pending > 0,
  };
}

export function summarizeSubMilestoneBreakdown(
  subMilestones?: ReadonlyArray<Pick<RoadmapSubMilestone, 'status' | 'kind'>>
): StageSubMilestoneBreakdown {
  const list = Array.isArray(subMilestones) ? subMilestones : [];
  const base = resolveStageSubMilestoneSummary(list);
  let deliverablesTotal = 0;
  let deliverablesCompleted = 0;
  let subtasksTotal = 0;
  let subtasksCompleted = 0;

  for (const item of list) {
    const isDeliverable = item.kind === 'deliverable';
    const isDone = item.status === 'completed';
    if (isDeliverable) {
      deliverablesTotal += 1;
      if (isDone) deliverablesCompleted += 1;
    } else {
      subtasksTotal += 1;
      if (isDone) subtasksCompleted += 1;
    }
  }

  return {
    ...base,
    deliverablesTotal,
    deliverablesCompleted,
    subtasksTotal,
    subtasksCompleted,
  };
}

export function sanitizeSubMilestoneDependencies(
  subMilestones: ReadonlyArray<Pick<RoadmapSubMilestone, 'id' | 'dependsOn'>>
): Map<string, string[]> {
  const validIds = new Set(subMilestones.map((sub) => sub.id));
  const acceptedDeps = new Map<string, string[]>();
  for (const sub of subMilestones) {
    acceptedDeps.set(sub.id, []);
  }

  const canReachTarget = (startId: string, targetId: string): boolean => {
    const visited = new Set<string>();
    const stack = [startId];
    while (stack.length > 0) {
      const current = stack.pop()!;
      if (current === targetId) return true;
      if (visited.has(current)) continue;
      visited.add(current);
      for (const dep of acceptedDeps.get(current) ?? []) {
        stack.push(dep);
      }
    }
    return false;
  };

  for (const sub of subMilestones) {
    const rawDeps = Array.isArray(sub.dependsOn) ? sub.dependsOn : [];
    const seen = new Set<string>();
    const cleanDeps: string[] = [];

    for (const candidate of rawDeps) {
      if (typeof candidate !== 'string') continue;
      const depId = candidate.trim();
      if (!depId || depId === sub.id || !validIds.has(depId) || seen.has(depId)) {
        continue;
      }
      // Reject edge sub.id -> depId if depId already reaches sub.id (cycle guard)
      if (canReachTarget(depId, sub.id)) {
        continue;
      }
      seen.add(depId);
      cleanDeps.push(depId);
      acceptedDeps.set(sub.id, cleanDeps);
    }
  }

  return acceptedDeps;
}

export function resolveLocalizedSubMilestones(
  subMilestones: ReadonlyArray<RoadmapSubMilestone> | undefined,
  language: AppLanguage
): ResolvedSubMilestoneItem[] {
  if (!Array.isArray(subMilestones) || subMilestones.length === 0) return [];
  const cleanDepsMap = sanitizeSubMilestoneDependencies(subMilestones);
  return subMilestones.map((sub) => {
    const cleanSpec =
      typeof sub.deliverableSpec === 'string' && sub.deliverableSpec.trim()
        ? sub.deliverableSpec.trim().slice(0, 180)
        : undefined;
    return {
      id: sub.id,
      title:
        language === 'ko'
          ? (sub.titleKo || '').trim() || sub.title
          : sub.title,
      kind: isValidSubMilestoneKind(sub.kind) ? sub.kind : 'subtask',
      ...(cleanSpec ? { deliverableSpec: cleanSpec } : {}),
      status: isValidSubMilestoneStatus(sub.status) ? sub.status : 'pending',
      dependsOn: cleanDepsMap.get(sub.id) ?? [],
      createdAt: sub.createdAt,
      source: sub.source ?? 'maker',
    };
  });
}

export function buildSubMilestoneDependencyGraph(
  subMilestones: ReadonlyArray<RoadmapSubMilestone> | undefined,
  language: AppLanguage
): SubMilestoneDependencyGraph {
  const localized = resolveLocalizedSubMilestones(subMilestones, language);
  if (localized.length === 0) {
    return {
      nodes: [],
      columns: [],
      edges: [],
      hasDependencies: false,
    };
  }

  const byId = new Map<string, ResolvedSubMilestoneItem>();
  const originalOrder = new Map<string, number>();
  localized.forEach((item, index) => {
    byId.set(item.id, item);
    originalOrder.set(item.id, index);
  });

  const levelCache = new Map<string, number>();
  const computeLevel = (id: string, visiting = new Set<string>()): number => {
    const cached = levelCache.get(id);
    if (cached !== undefined) return cached;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const node = byId.get(id);
    let maxPred = -1;
    if (node) {
      for (const depId of node.dependsOn) {
        if (byId.has(depId)) {
          maxPred = Math.max(maxPred, computeLevel(depId, visiting));
        }
      }
    }
    visiting.delete(id);
    const level = maxPred + 1;
    levelCache.set(id, level);
    return level;
  };

  for (const item of localized) {
    computeLevel(item.id);
  }

  const unblocksMap = new Map<string, string[]>();
  for (const item of localized) {
    unblocksMap.set(item.id, []);
  }
  for (const item of localized) {
    for (const depId of item.dependsOn) {
      unblocksMap.get(depId)?.push(item.id);
    }
  }

  const orderedItems = [...localized].sort((a, b) => {
    const levelDiff = (levelCache.get(a.id) ?? 0) - (levelCache.get(b.id) ?? 0);
    if (levelDiff !== 0) return levelDiff;
    return (originalOrder.get(a.id) ?? 0) - (originalOrder.get(b.id) ?? 0);
  });

  const stepById = new Map<string, number>();
  orderedItems.forEach((item, index) => {
    stepById.set(item.id, index + 1);
  });

  const nodes: SubMilestoneDependencyNode[] = orderedItems.map((item, index) => {
    const blockedByIds = item.dependsOn.filter((depId) => {
      const pred = byId.get(depId);
      return pred && pred.status !== 'completed';
    });
    const blockedByTitles = blockedByIds
      .map((depId) => byId.get(depId)?.title ?? '')
      .filter(Boolean);

    return {
      id: item.id,
      stepNumber: index + 1,
      title: item.title,
      kind: item.kind,
      ...(item.deliverableSpec ? { deliverableSpec: item.deliverableSpec } : {}),
      status: item.status,
      source: item.source,
      level: levelCache.get(item.id) ?? 0,
      dependsOn: item.dependsOn,
      unblocks: unblocksMap.get(item.id) ?? [],
      blockedByIds,
      blockedByTitles,
      isBlocked: item.status !== 'completed' && blockedByIds.length > 0,
      createdAt: item.createdAt,
    };
  });

  const columns: SubMilestoneDependencyNode[][] = [];
  for (const node of nodes) {
    if (!columns[node.level]) {
      columns[node.level] = [];
    }
    columns[node.level]!.push(node);
  }

  const edges: SubMilestoneDependencyEdge[] = [];
  for (const node of nodes) {
    for (const depId of node.dependsOn) {
      const pred = byId.get(depId);
      if (!pred) continue;
      edges.push({
        fromId: depId,
        toId: node.id,
        fromStep: stepById.get(depId) ?? 1,
        toStep: node.stepNumber,
        satisfied: pred.status === 'completed',
      });
    }
  }

  return {
    nodes,
    columns: columns.filter((col) => Array.isArray(col) && col.length > 0),
    edges,
    hasDependencies: edges.length > 0,
  };
}

export function mergeStageSubMilestones(
  base?: ReadonlyArray<RoadmapSubMilestone>,
  custom?: ReadonlyArray<RoadmapSubMilestone>
): RoadmapSubMilestone[] {
  const merged = new Map<string, RoadmapSubMilestone>();
  if (Array.isArray(base)) {
    for (const sub of base) {
      merged.set(sub.id, {
        ...sub,
        status: isValidSubMilestoneStatus(sub.status) ? sub.status : 'pending',
        source: sub.source ?? 'curated',
      });
    }
  }
  if (Array.isArray(custom)) {
    for (const sub of custom) {
      merged.set(sub.id, {
        ...sub,
        status: isValidSubMilestoneStatus(sub.status) ? sub.status : 'pending',
        source: sub.source ?? 'maker',
      });
    }
  }
  return Array.from(merged.values());
}

export function resolveDynamicMilestoneProgress(
  milestone: Pick<
    ProjectRoadmapMilestone,
    'status' | 'quarter' | 'targetDate' | 'subMilestones'
  >,
  nowMs: number = Date.now()
): DynamicMilestoneProgress {
  const window = resolveMilestoneCompletionWindow(milestone);
  const subSummary = resolveStageSubMilestoneSummary(milestone.subMilestones);
  const daysUntilTarget = window
    ? Math.max(0, Math.ceil((window.endMs - nowMs) / DAY_MS))
    : null;

  if (milestone.status === 'completed') {
    return {
      percent: 100,
      basis: 'status',
      targetLabel: window?.targetLabel ?? (milestone.quarter || null),
      targetDate: window?.explicitTargetDate ?? null,
      daysUntilTarget: 0,
    };
  }

  if (milestone.status === 'in_progress') {
    let basePercent = 50;
    let basis: 'date' | 'status' = 'status';
    let targetLabel: string | null = milestone.quarter || null;
    let targetDate: string | null = null;
    let resolvedDaysUntil: number | null = null;

    if (window && window.endMs > window.startMs) {
      targetLabel = window.targetLabel;
      targetDate = window.explicitTargetDate;
      resolvedDaysUntil = daysUntilTarget;
      if (nowMs >= window.endMs) {
        basePercent = 95;
        basis = 'date';
      } else if (nowMs <= window.startMs) {
        basePercent = 20;
        basis = 'status';
      } else {
        const ratio = (nowMs - window.startMs) / (window.endMs - window.startMs);
        basePercent = Math.min(95, Math.max(15, Math.round(15 + ratio * 80)));
        basis = 'date';
      }
    }

    const percent =
      subSummary.total > 0
        ? Math.min(
            95,
            Math.max(15, Math.round((basePercent + subSummary.completionRatioPercent) / 2))
          )
        : basePercent;

    return {
      percent,
      basis,
      targetLabel,
      targetDate,
      daysUntilTarget: resolvedDaysUntil,
    };
  }

  // planned
  let basePercent = 0;
  let basis: 'date' | 'status' = 'status';
  let targetLabel: string | null = milestone.quarter || null;
  let targetDate: string | null = null;
  let resolvedDaysUntil: number | null = null;

  if (window && window.endMs > window.startMs) {
    basis = 'date';
    targetLabel = window.targetLabel;
    targetDate = window.explicitTargetDate;
    resolvedDaysUntil = daysUntilTarget;
    if (nowMs < window.startMs) {
      basePercent = 0;
    } else if (nowMs >= window.endMs) {
      basePercent = 25;
      resolvedDaysUntil = 0;
    } else {
      const ratio = (nowMs - window.startMs) / (window.endMs - window.startMs);
      basePercent = Math.min(25, Math.max(5, Math.round(ratio * 25)));
    }
  }

  const percent =
    subSummary.total > 0 && subSummary.completed > 0
      ? Math.min(45, Math.max(basePercent, Math.round(subSummary.completionRatioPercent * 0.45)))
      : basePercent;

  return {
    percent,
    basis,
    targetLabel,
    targetDate,
    daysUntilTarget: resolvedDaysUntil,
  };
}

export interface RoadmapCompletionEstimate {
  status: 'empty' | 'completed' | 'scheduled';
  targetLabel: string | null;
  remainingCount: number;
  totalCount: number;
  daysRemaining: number | null;
  weightedPercent: number;
}

export function resolveRoadmapCompletionEstimate(
  milestones: ReadonlyArray<ProjectRoadmapMilestone>,
  nowMs: number = Date.now()
): RoadmapCompletionEstimate {
  const totalCount = milestones.length;
  if (totalCount === 0) {
    return {
      status: 'empty',
      targetLabel: null,
      remainingCount: 0,
      totalCount: 0,
      daysRemaining: null,
      weightedPercent: 0,
    };
  }

  let progressSum = 0;
  for (const item of milestones) {
    progressSum += resolveDynamicMilestoneProgress(item, nowMs).percent;
  }
  const weightedPercent = Math.round(progressSum / totalCount);

  const remaining = sortRoadmapMilestones(
    milestones.filter((item) => item.status !== 'completed')
  );

  if (remaining.length === 0) {
    const sortedAll = sortRoadmapMilestones(milestones);
    const latestCompleted = sortedAll[sortedAll.length - 1]!;
    const latestWindow = resolveMilestoneCompletionWindow(latestCompleted);
    return {
      status: 'completed',
      targetLabel: latestWindow?.targetLabel ?? (latestCompleted.quarter || null),
      remainingCount: 0,
      totalCount,
      daysRemaining: 0,
      weightedPercent: 100,
    };
  }

  let furthestMilestone = remaining[remaining.length - 1]!;
  let furthestWindow = resolveMilestoneCompletionWindow(furthestMilestone);

  for (const item of remaining) {
    const candidateWindow = resolveMilestoneCompletionWindow(item);
    if (
      candidateWindow &&
      (!furthestWindow || candidateWindow.endMs > furthestWindow.endMs)
    ) {
      furthestMilestone = item;
      furthestWindow = candidateWindow;
    }
  }

  const daysRemaining = furthestWindow
    ? Math.max(0, Math.ceil((furthestWindow.endMs - nowMs) / DAY_MS))
    : null;

  return {
    status: 'scheduled',
    targetLabel: furthestWindow?.targetLabel ?? (furthestMilestone.quarter || null),
    remainingCount: remaining.length,
    totalCount,
    daysRemaining,
    weightedPercent,
  };
}

export interface RoadmapStatisticsSummary {
  totalMilestones: number;
  completedMilestones: number;
  inProgressMilestones: number;
  plannedMilestones: number;
  completionPercent: number;
  weightedProgressPercent: number;
  estimate: RoadmapCompletionEstimate;
  earliestDateLabel: string | null;
  furthestDateLabel: string | null;
  dateSpanDays: number | null;
}

export function buildRoadmapStatisticsSummary(
  milestones: ReadonlyArray<ProjectRoadmapMilestone>,
  nowMs: number = Date.now()
): RoadmapStatisticsSummary {
  const stats = summarizeRoadmapMilestones(milestones);
  const estimate = resolveRoadmapCompletionEstimate(milestones, nowMs);

  if (milestones.length === 0) {
    return {
      totalMilestones: 0,
      completedMilestones: 0,
      inProgressMilestones: 0,
      plannedMilestones: 0,
      completionPercent: 0,
      weightedProgressPercent: 0,
      estimate,
      earliestDateLabel: null,
      furthestDateLabel: null,
      dateSpanDays: null,
    };
  }

  const sorted = sortRoadmapMilestones(milestones);
  let minStartMs: number | null = null;
  let maxEndMs: number | null = null;
  let earliestDateLabel: string | null = null;
  let furthestDateLabel: string | null = null;

  for (const item of sorted) {
    const win = resolveMilestoneCompletionWindow(item);
    const label = win?.targetLabel ?? (item.quarter.trim() || null);
    if (!earliestDateLabel && label) {
      earliestDateLabel = label;
    }
    if (label) {
      furthestDateLabel = label;
    }
    if (win) {
      if (minStartMs === null || win.startMs < minStartMs) {
        minStartMs = win.startMs;
        if (label) earliestDateLabel = label;
      }
      if (maxEndMs === null || win.endMs > maxEndMs) {
        maxEndMs = win.endMs;
        if (label) furthestDateLabel = label;
      }
    }
  }

  const dateSpanDays =
    minStartMs !== null && maxEndMs !== null && maxEndMs >= minStartMs
      ? Math.max(1, Math.round((maxEndMs - minStartMs) / DAY_MS))
      : null;

  return {
    totalMilestones: stats.total,
    completedMilestones: stats.completed,
    inProgressMilestones: stats.inProgress,
    plannedMilestones: stats.planned,
    completionPercent: stats.completionPercent,
    weightedProgressPercent: estimate.weightedPercent,
    estimate,
    earliestDateLabel,
    furthestDateLabel,
    dateSpanDays,
  };
}

export const ROADMAP_PRIORITY_CHART_COLORS: Record<RoadmapMilestonePriority, string> = {
  high: '#f43f5e',
  medium: '#f59e0b',
  low: '#0ea5e9',
};

export interface RoadmapPriorityDistributionItem {
  priority: RoadmapMilestonePriority;
  count: number;
  percent: number;
  color: string;
}

export function buildRoadmapPriorityDistribution(
  milestones: ReadonlyArray<Pick<ProjectRoadmapMilestone, 'priority'>>
): RoadmapPriorityDistributionItem[] {
  const counts: Record<RoadmapMilestonePriority, number> = {
    high: 0,
    medium: 0,
    low: 0,
  };
  for (const item of milestones) {
    counts[resolveRoadmapMilestonePriority(item)] += 1;
  }
  const total = milestones.length;
  const order: ReadonlyArray<RoadmapMilestonePriority> = ['high', 'medium', 'low'];
  return order.map((priority) => ({
    priority,
    count: counts[priority],
    percent: total > 0 ? Math.round((counts[priority] / total) * 100) : 0,
    color: ROADMAP_PRIORITY_CHART_COLORS[priority],
  }));
}

export type MilestoneScheduleTrend = 'ahead' | 'on_track' | 'delayed';

export interface MilestoneScheduleTrendInfo {
  trend: MilestoneScheduleTrend;
  dueDateLabel: string;
  deltaDays: number | null;
  expectedPercent: number | null;
  actualPercent: number;
}

export function resolveMilestoneScheduleTrend(
  milestone: Pick<
    ProjectRoadmapMilestone,
    'status' | 'quarter' | 'targetDate' | 'updatedAt' | 'subMilestones'
  >,
  nowMs: number = Date.now()
): MilestoneScheduleTrendInfo {
  const actualPercent = resolveDynamicMilestoneProgress(milestone, nowMs).percent;
  const window = resolveMilestoneCompletionWindow(milestone);

  if (!window) {
    const fallbackLabel = (milestone.targetDate || milestone.quarter || '').trim() || '—';
    return {
      trend: milestone.status === 'completed' ? 'ahead' : 'on_track',
      dueDateLabel: fallbackLabel,
      deltaDays: null,
      expectedPercent: null,
      actualPercent,
    };
  }

  const durationMs = Math.max(DAY_MS, window.endMs - window.startMs);
  const expectedPercent =
    nowMs <= window.startMs
      ? 0
      : nowMs >= window.endMs
        ? 100
        : Math.round(((nowMs - window.startMs) / durationMs) * 100);

  if (milestone.status === 'completed') {
    let deltaDays = 0;
    const rawUpdated = (milestone.updatedAt || '').trim();
    if (rawUpdated) {
      const parsedUpdated = Date.parse(rawUpdated);
      if (Number.isFinite(parsedUpdated)) {
        const d = new Date(parsedUpdated);
        const completedEndMs = Date.UTC(
          d.getUTCFullYear(),
          d.getUTCMonth(),
          d.getUTCDate(),
          23,
          59,
          59,
          999
        );
        deltaDays = Math.round((window.endMs - completedEndMs) / DAY_MS);
      }
    } else if (nowMs <= window.endMs) {
      deltaDays = Math.max(0, Math.floor((window.endMs - nowMs) / DAY_MS));
    }

    const trend: MilestoneScheduleTrend =
      deltaDays >= 3 ? 'ahead' : deltaDays < 0 ? 'delayed' : 'on_track';

    return {
      trend,
      dueDateLabel: window.targetLabel,
      deltaDays,
      expectedPercent,
      actualPercent: 100,
    };
  }

  const rawDaysUntilDue = Math.ceil((window.endMs - nowMs) / DAY_MS);

  if (milestone.status === 'in_progress') {
    if (nowMs > window.endMs) {
      return {
        trend: 'delayed',
        dueDateLabel: window.targetLabel,
        deltaDays: -Math.max(1, Math.ceil((nowMs - window.endMs) / DAY_MS)),
        expectedPercent,
        actualPercent,
      };
    }

    if (nowMs < window.startMs) {
      return {
        trend: 'ahead',
        dueDateLabel: window.targetLabel,
        deltaDays: Math.max(1, rawDaysUntilDue),
        expectedPercent,
        actualPercent,
      };
    }

    const paceGap = actualPercent - expectedPercent;
    const trend: MilestoneScheduleTrend =
      paceGap >= 15
        ? 'ahead'
        : paceGap <= -15 || (rawDaysUntilDue <= 7 && actualPercent < 70)
          ? 'delayed'
          : 'on_track';

    return {
      trend,
      dueDateLabel: window.targetLabel,
      deltaDays: Math.max(0, rawDaysUntilDue),
      expectedPercent,
      actualPercent,
    };
  }

  // planned
  if (nowMs > window.endMs) {
    return {
      trend: 'delayed',
      dueDateLabel: window.targetLabel,
      deltaDays: -Math.max(1, Math.ceil((nowMs - window.endMs) / DAY_MS)),
      expectedPercent,
      actualPercent,
    };
  }

  if (nowMs >= window.startMs && expectedPercent >= 50 && actualPercent === 0) {
    return {
      trend: 'delayed',
      dueDateLabel: window.targetLabel,
      deltaDays: Math.max(0, rawDaysUntilDue),
      expectedPercent,
      actualPercent,
    };
  }

  const plannedTrend: MilestoneScheduleTrend =
    actualPercent - expectedPercent >= 15 ? 'ahead' : 'on_track';

  return {
    trend: plannedTrend,
    dueDateLabel: window.targetLabel,
    deltaDays: Math.max(0, rawDaysUntilDue),
    expectedPercent,
    actualPercent,
  };
}

export function formatRoadmapDurationEstimate(
  daysRemaining: number | null,
  language: AppLanguage
): string {
  if (daysRemaining === null) {
    switch (language) {
      case 'ko':
        return '일정 미정';
      case 'zh':
        return '待定排期';
      case 'ja':
        return '時期未定';
      default:
        return 'Date TBD';
    }
  }

  const days = Math.max(0, Math.round(daysRemaining));
  if (days === 0) {
    switch (language) {
      case 'ko':
        return '목표 기간 내';
      case 'zh':
        return '临近目标日';
      case 'ja':
        return '目標期間内';
      default:
        return 'Due now';
    }
  }

  if (days >= 45) {
    const months = Math.max(1, Math.round(days / 30));
    switch (language) {
      case 'ko':
        return `약 ${months}개월 (${days}일)`;
      case 'zh':
        return `约 ${months} 个月 (${days}天)`;
      case 'ja':
        return `約 ${months}か月 (${days}日)`;
      default:
        return `~${months} mo (${days}d)`;
    }
  }

  if (days >= 14) {
    const weeks = Math.max(2, Math.round(days / 7));
    switch (language) {
      case 'ko':
        return `약 ${weeks}주 (${days}일)`;
      case 'zh':
        return `约 ${weeks} 周 (${days}天)`;
      case 'ja':
        return `約 ${weeks}週間 (${days}日)`;
      default:
        return `~${weeks} wks (${days}d)`;
    }
  }

  switch (language) {
    case 'ko':
      return `${days}일 남음`;
    case 'zh':
      return `剩余 ${days} 天`;
    case 'ja':
      return `残り ${days}日`;
    default:
      return `${days}d left`;
  }
}

export type RoadmapTimelineConnectorState = 'completed' | 'active' | 'upcoming' | 'none';

export interface RoadmapTimelineNode {
  id: string;
  stepNumber: string;
  title: string;
  quarter: string;
  targetDate: string | null;
  category?: string;
  status: RoadmapMilestoneStatus;
  priority: RoadmapMilestonePriority;
  completionPercent: number;
  progressBasis: 'date' | 'status';
  daysUntilTarget: number | null;
  connectorAfter: RoadmapTimelineConnectorState;
  description: string;
  details?: string;
  notes?: string;
  updateNote: string;
  updatedAt: string | null;
  isExplicitNote: boolean;
  achievements: string[];
  subMilestones: ResolvedSubMilestoneItem[];
  pendingSubMilestoneCount: number;
  completedSubMilestoneCount: number;
  totalSubMilestoneCount: number;
  linkUrl?: string;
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

export function resolveRoadmapMilestoneAchievements(
  milestone: Pick<
    ProjectRoadmapMilestone,
    | 'title'
    | 'titleKo'
    | 'summary'
    | 'summaryKo'
    | 'details'
    | 'detailsKo'
    | 'notes'
    | 'notesKo'
    | 'updateNote'
    | 'updateNoteKo'
    | 'achievements'
    | 'achievementsKo'
    | 'updatedAt'
    | 'targetDate'
    | 'status'
    | 'quarter'
    | 'category'
  >,
  language: AppLanguage
): string[] {
  const context = resolveRoadmapMilestoneContext(milestone, language);
  const rawExplicit =
    language === 'ko' && Array.isArray(milestone.achievementsKo) && milestone.achievementsKo.length > 0
      ? milestone.achievementsKo
      : Array.isArray(milestone.achievements)
        ? milestone.achievements
        : [];

  const seen = new Set<string>();
  const items: string[] = [];

  const pushUnique = (candidate?: string) => {
    const trimmed = (candidate || '').trim();
    if (!trimmed) return;
    const normalized = trimmed.toLowerCase();
    if (seen.has(normalized)) return;
    seen.add(normalized);
    items.push(trimmed);
  };

  for (const entry of rawExplicit) {
    pushUnique(entry);
  }
  pushUnique(context.description);
  pushUnique(context.updateNote);

  return items;
}

export function buildRoadmapTimelineNodes(
  milestones: ReadonlyArray<ProjectRoadmapMilestone>,
  language: AppLanguage,
  options: { nowMs?: number } = {}
): RoadmapTimelineNode[] {
  const nowMs = options.nowMs ?? Date.now();
  return milestones.map((milestone, index) => {
    const nextMilestone = milestones[index + 1];
    const localized = resolveRoadmapMilestoneText(milestone, language);
    const context = resolveRoadmapMilestoneContext(milestone, language);
    const achievements = resolveRoadmapMilestoneAchievements(milestone, language);
    const dynamicProgress = resolveDynamicMilestoneProgress(milestone, nowMs);
    const subMilestones = resolveLocalizedSubMilestones(milestone.subMilestones, language);
    const subSummary = resolveStageSubMilestoneSummary(subMilestones);
    const safeLink = milestone.linkUrl
      ? sanitizeExternalUrl(milestone.linkUrl) ?? undefined
      : undefined;

    return {
      id: milestone.id,
      stepNumber: String(index + 1).padStart(2, '0'),
      title: localized.title,
      quarter: milestone.quarter,
      targetDate: dynamicProgress.targetDate,
      category: milestone.category,
      status: milestone.status,
      priority: resolveRoadmapMilestonePriority(milestone),
      completionPercent: dynamicProgress.percent,
      progressBasis: dynamicProgress.basis,
      daysUntilTarget: dynamicProgress.daysUntilTarget,
      connectorAfter: resolveRoadmapTimelineConnectorState(
        milestone.status,
        nextMilestone?.status
      ),
      description: context.description,
      ...(context.details ? { details: context.details } : {}),
      ...(context.notes ? { notes: context.notes } : {}),
      updateNote: context.updateNote,
      updatedAt: context.updatedAt,
      isExplicitNote: context.isExplicitNote,
      achievements,
      subMilestones,
      pendingSubMilestoneCount: subSummary.pending,
      completedSubMilestoneCount: subSummary.completed,
      totalSubMilestoneCount: subSummary.total,
      linkUrl: safeLink,
    };
  });
}

export function resolveRoadmapMilestoneText(
  milestone: Pick<
    ProjectRoadmapMilestone,
    | 'title'
    | 'titleKo'
    | 'summary'
    | 'summaryKo'
    | 'details'
    | 'detailsKo'
    | 'notes'
    | 'notesKo'
    | 'updateNote'
    | 'updateNoteKo'
  >,
  language: AppLanguage
): { title: string; summary: string; details: string; notes: string; updateNote: string } {
  if (language === 'ko') {
    return {
      title: (milestone.titleKo || '').trim() || milestone.title,
      summary: (milestone.summaryKo || '').trim() || milestone.summary,
      details: (milestone.detailsKo || '').trim() || (milestone.details || '').trim(),
      notes: (milestone.notesKo || '').trim() || (milestone.notes || '').trim(),
      updateNote: (milestone.updateNoteKo || '').trim() || (milestone.updateNote || '').trim(),
    };
  }
  return {
    title: milestone.title,
    summary: milestone.summary,
    details: (milestone.details || '').trim(),
    notes: (milestone.notes || '').trim(),
    updateNote: (milestone.updateNote || '').trim(),
  };
}

export interface ResolvedRoadmapMilestoneContext {
  description: string;
  details: string;
  notes: string;
  hasCustomNotesOrDetails: boolean;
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
    | 'details'
    | 'detailsKo'
    | 'notes'
    | 'notesKo'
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
    details: text.details,
    notes: text.notes,
    hasCustomNotesOrDetails: Boolean(text.details || text.notes),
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
    customSubMilestones?: Record<string, ReadonlyArray<RoadmapSubMilestone>>;
    customMilestoneNotes?: Record<string, StoredMilestoneNoteEntry>;
    customPriorities?: Record<string, RoadmapMilestonePriority>;
    customMilestoneStatuses?: Record<string, RoadmapMilestoneStatus>;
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

  const rawBaseList =
    mergedById.size > 0
      ? Array.from(mergedById.values())
      : buildDerivedVerifiedRoadmap(project);

  const customSubMap = options.customSubMilestones ?? {};
  const customNoteMap = options.customMilestoneNotes ?? {};
  const customPriorityMap = options.customPriorities ?? {};
  const customStatusMap = options.customMilestoneStatuses ?? {};
  const baseList = rawBaseList.map((item) => {
    const mergedSubs = mergeStageSubMilestones(item.subMilestones, customSubMap[item.id]);
    const customNote = customNoteMap[item.id];
    const customPriority = customPriorityMap[item.id];
    const customStatus = customStatusMap[item.id];
    const nextItem: ProjectRoadmapMilestone =
      mergedSubs.length > 0 ? { ...item, subMilestones: mergedSubs } : { ...item };

    if (customNote && customNote.note.trim()) {
      const cleanedNote = customNote.note.trim();
      nextItem.updateNote = cleanedNote;
      nextItem.updateNoteKo = cleanedNote;
      if (customNote.updatedAt.trim()) {
        nextItem.updatedAt = customNote.updatedAt.trim().slice(0, 24);
      }
    }

    if (isValidMilestonePriority(customPriority)) {
      nextItem.priority = customPriority;
    }

    if (isValidMilestoneStatus(customStatus)) {
      nextItem.status = customStatus;
    }

    return nextItem;
  });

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

function resolveSafeRoadmapStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadStoredProjectRoadmaps(
  storage?: Pick<Storage, 'getItem'> | null
): StoredRoadmapsByProject {
  const target = storage === undefined ? resolveSafeRoadmapStorage() : storage;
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
          details:
            typeof item.details === 'string' && item.details.trim()
              ? item.details.trim().slice(0, 1200)
              : undefined,
          detailsKo:
            typeof item.detailsKo === 'string' && item.detailsKo.trim()
              ? item.detailsKo.trim().slice(0, 1200)
              : undefined,
          notes:
            typeof item.notes === 'string' && item.notes.trim()
              ? item.notes.trim().slice(0, 800)
              : undefined,
          notesKo:
            typeof item.notesKo === 'string' && item.notesKo.trim()
              ? item.notesKo.trim().slice(0, 800)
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
  const target = storage === undefined ? resolveSafeRoadmapStorage() : storage;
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
  details?: string;
  notes?: string;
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

  const trimmedDetails = input.details?.trim()
    ? input.details.trim().slice(0, 1200)
    : undefined;
  const trimmedNotes = input.notes?.trim()
    ? input.notes.trim().slice(0, 800)
    : undefined;
  const trimmedNote = input.updateNote?.trim()
    ? input.updateNote.trim().slice(0, 300)
    : undefined;

  return {
    valid: true,
    sanitized: {
      title: title.slice(0, 120),
      summary: input.summary.trim().slice(0, 400),
      ...(trimmedDetails ? { details: trimmedDetails } : {}),
      ...(trimmedNotes ? { notes: trimmedNotes } : {}),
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

export function validateSubMilestoneInput(input: {
  title: string;
  kind?: RoadmapSubMilestoneKind;
  deliverableSpec?: string;
  dependsOn?: ReadonlyArray<string>;
}): {
  valid: boolean;
  errorKey?: 'title_required';
  sanitized?: Omit<RoadmapSubMilestone, 'id'>;
} {
  const title = input.title.trim();
  if (title.length < 2) {
    return { valid: false, errorKey: 'title_required' };
  }
  const kind: RoadmapSubMilestoneKind = isValidSubMilestoneKind(input.kind)
    ? input.kind
    : 'subtask';
  const cleanSpec =
    typeof input.deliverableSpec === 'string' && input.deliverableSpec.trim()
      ? input.deliverableSpec.trim().slice(0, 180)
      : undefined;
  const cleanDependsOn = Array.isArray(input.dependsOn)
    ? Array.from(
        new Set(
          input.dependsOn
            .map((id) => (typeof id === 'string' ? id.trim().slice(0, 80) : ''))
            .filter(Boolean)
        )
      )
    : [];

  return {
    valid: true,
    sanitized: {
      title: title.slice(0, 120),
      kind,
      ...(cleanSpec ? { deliverableSpec: cleanSpec } : {}),
      status: 'pending',
      ...(cleanDependsOn.length > 0 ? { dependsOn: cleanDependsOn } : {}),
      createdAt: new Date().toISOString().slice(0, 10),
      source: 'maker',
    },
  };
}

export function loadStoredSubMilestones(
  storage?: Pick<Storage, 'getItem'> | null
): StoredSubMilestonesByProject {
  const target = storage === undefined ? resolveSafeRoadmapStorage() : storage;
  if (!target) return {};
  try {
    const raw = target.getItem(PROJECT_SUB_MILESTONES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

    const clean: StoredSubMilestonesByProject = {};
    for (const [projectId, stageMap] of Object.entries(
      parsed as Record<string, unknown>
    )) {
      if (!stageMap || typeof stageMap !== 'object' || Array.isArray(stageMap)) continue;
      const cleanStages: Record<string, RoadmapSubMilestone[]> = {};
      for (const [milestoneId, list] of Object.entries(
        stageMap as Record<string, unknown>
      )) {
        if (!Array.isArray(list)) continue;
        const validSubs: RoadmapSubMilestone[] = [];
        for (const row of list) {
          if (!row || typeof row !== 'object') continue;
          const item = row as Record<string, unknown>;
          const id = typeof item.id === 'string' ? item.id.trim() : '';
          const title = typeof item.title === 'string' ? item.title.trim() : '';
          if (!id || !title || !isValidSubMilestoneStatus(item.status)) continue;
          const cleanId = id.slice(0, 80);
          const dependsOn = Array.isArray(item.dependsOn)
            ? Array.from(
                new Set(
                  item.dependsOn
                    .filter((dep): dep is string => typeof dep === 'string')
                    .map((dep) => dep.trim().slice(0, 80))
                    .filter((dep) => Boolean(dep) && dep !== cleanId)
                )
              )
            : [];
          const cleanSpec =
            typeof item.deliverableSpec === 'string' && item.deliverableSpec.trim()
              ? item.deliverableSpec.trim().slice(0, 180)
              : undefined;
          validSubs.push({
            id: cleanId,
            title: title.slice(0, 120),
            titleKo:
              typeof item.titleKo === 'string' && item.titleKo.trim()
                ? item.titleKo.trim().slice(0, 120)
                : undefined,
            kind: isValidSubMilestoneKind(item.kind) ? item.kind : 'subtask',
            ...(cleanSpec ? { deliverableSpec: cleanSpec } : {}),
            status: item.status,
            ...(dependsOn.length > 0 ? { dependsOn } : {}),
            createdAt:
              typeof item.createdAt === 'string' && item.createdAt.trim()
                ? item.createdAt.trim().slice(0, 24)
                : undefined,
            source: item.source === 'curated' ? 'curated' : 'maker',
          });
        }
        if (validSubs.length > 0) {
          cleanStages[milestoneId] = validSubs;
        }
      }
      if (Object.keys(cleanStages).length > 0) {
        clean[projectId] = cleanStages;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveStoredSubMilestones(
  map: StoredSubMilestonesByProject,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  const target = storage === undefined ? resolveSafeRoadmapStorage() : storage;
  if (!target) return;
  try {
    target.setItem(PROJECT_SUB_MILESTONES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function validateMilestoneNoteInput(input: { note: string }): {
  valid: boolean;
  errorKey?: 'note_required' | 'note_too_long';
  sanitized?: StoredMilestoneNoteEntry;
} {
  const trimmed = input.note.trim();
  if (trimmed.length < 2) {
    return { valid: false, errorKey: 'note_required' };
  }
  if (trimmed.length > 180) {
    return { valid: false, errorKey: 'note_too_long' };
  }
  return {
    valid: true,
    sanitized: {
      note: trimmed,
      updatedAt: new Date().toISOString().slice(0, 10),
    },
  };
}

export function loadStoredMilestoneNotes(
  storage?: Pick<Storage, 'getItem'> | null
): StoredMilestoneNotesByProject {
  const target = storage === undefined ? resolveSafeRoadmapStorage() : storage;
  if (!target) return {};
  try {
    const raw = target.getItem(PROJECT_MILESTONE_NOTES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

    const clean: StoredMilestoneNotesByProject = {};
    for (const [projectId, stageMap] of Object.entries(
      parsed as Record<string, unknown>
    )) {
      if (!stageMap || typeof stageMap !== 'object' || Array.isArray(stageMap)) continue;
      const cleanStages: Record<string, StoredMilestoneNoteEntry> = {};
      for (const [milestoneId, entry] of Object.entries(
        stageMap as Record<string, unknown>
      )) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
        const row = entry as Record<string, unknown>;
        const note = typeof row.note === 'string' ? row.note.trim() : '';
        if (note.length < 2) continue;
        const updatedAt =
          typeof row.updatedAt === 'string' && row.updatedAt.trim()
            ? row.updatedAt.trim().slice(0, 24)
            : '';
        cleanStages[milestoneId] = {
          note: note.slice(0, 180),
          updatedAt,
        };
      }
      if (Object.keys(cleanStages).length > 0) {
        clean[projectId] = cleanStages;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveStoredMilestoneNotes(
  map: StoredMilestoneNotesByProject,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  const target = storage === undefined ? resolveSafeRoadmapStorage() : storage;
  if (!target) return;
  try {
    target.setItem(PROJECT_MILESTONE_NOTES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadStoredMilestonePriorities(
  storage?: Pick<Storage, 'getItem'> | null
): StoredMilestonePrioritiesByProject {
  const target = storage === undefined ? resolveSafeRoadmapStorage() : storage;
  if (!target) return {};
  try {
    const raw = target.getItem(PROJECT_MILESTONE_PRIORITIES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

    const clean: StoredMilestonePrioritiesByProject = {};
    for (const [projectId, stageMap] of Object.entries(
      parsed as Record<string, unknown>
    )) {
      if (!stageMap || typeof stageMap !== 'object' || Array.isArray(stageMap)) continue;
      const cleanStages: Record<string, RoadmapMilestonePriority> = {};
      for (const [milestoneId, val] of Object.entries(stageMap as Record<string, unknown>)) {
        if (isValidMilestonePriority(val)) {
          cleanStages[milestoneId] = val;
        }
      }
      if (Object.keys(cleanStages).length > 0) {
        clean[projectId] = cleanStages;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveStoredMilestonePriorities(
  map: StoredMilestonePrioritiesByProject,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  const target = storage === undefined ? resolveSafeRoadmapStorage() : storage;
  if (!target) return;
  try {
    target.setItem(PROJECT_MILESTONE_PRIORITIES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadStoredMilestoneStatuses(
  storage?: Pick<Storage, 'getItem'> | null
): StoredMilestoneStatusesByProject {
  const target = storage === undefined ? resolveSafeRoadmapStorage() : storage;
  if (!target) return {};
  try {
    const raw = target.getItem(PROJECT_MILESTONE_STATUSES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

    const clean: StoredMilestoneStatusesByProject = {};
    for (const [projectId, stageMap] of Object.entries(
      parsed as Record<string, unknown>
    )) {
      if (!stageMap || typeof stageMap !== 'object' || Array.isArray(stageMap)) continue;
      const cleanStages: Record<string, RoadmapMilestoneStatus> = {};
      for (const [milestoneId, val] of Object.entries(stageMap as Record<string, unknown>)) {
        if (isValidMilestoneStatus(val)) {
          cleanStages[milestoneId] = val;
        }
      }
      if (Object.keys(cleanStages).length > 0) {
        clean[projectId] = cleanStages;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveStoredMilestoneStatuses(
  map: StoredMilestoneStatusesByProject,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  const target = storage === undefined ? resolveSafeRoadmapStorage() : storage;
  if (!target) return;
  try {
    target.setItem(PROJECT_MILESTONE_STATUSES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export interface CircularProgressGeometry {
  percent: number;
  size: number;
  strokeWidth: number;
  center: number;
  radius: number;
  circumference: number;
  dashOffset: number;
}

export function computeCircularProgressGeometry(
  percent: number,
  options: { size?: number; strokeWidth?: number } = {}
): CircularProgressGeometry {
  const rawSize = Number.isFinite(options.size) ? Number(options.size) : 42;
  const size = Math.max(16, Math.round(rawSize));
  const rawStroke = Number.isFinite(options.strokeWidth) ? Number(options.strokeWidth) : 3.25;
  const strokeWidth = Math.min(Math.max(1, rawStroke), Math.max(1, size / 2 - 2));

  const finitePercent = Number.isFinite(percent) ? percent : 0;
  const clampedPercent = Math.min(100, Math.max(0, Math.round(finitePercent)));

  const center = Number((size / 2).toFixed(3));
  const radius = Number(((size - strokeWidth) / 2).toFixed(3));
  const circumference = Number((2 * Math.PI * radius).toFixed(3));
  const dashOffset = Number((circumference * (1 - clampedPercent / 100)).toFixed(3));

  return {
    percent: clampedPercent,
    size,
    strokeWidth,
    center,
    radius,
    circumference,
    dashOffset,
  };
}



