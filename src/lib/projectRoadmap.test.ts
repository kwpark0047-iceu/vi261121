import test from 'node:test';
import assert from 'node:assert/strict';
import type {
  CatalogProject,
  ProjectRoadmapMilestone,
  RoadmapSubMilestone,
} from '../types/vibeatlas';
import {
  ALL_ROADMAP_STATUSES,
  applyRoadmapFilterDropdownSelection,
  buildRoadmapPriorityDistribution,
  buildRoadmapStatisticsSummary,
  buildRoadmapTimelineNodes,
  buildSubMilestoneDependencyGraph,
  DEFAULT_ROADMAP_PRIORITY,
  filterRoadmapMilestones,
  filterRoadmapMilestonesByPriority,
  filterRoadmapMilestonesByQuery,
  filterRoadmapMilestonesByStatuses,
  formatRoadmapDurationEstimate,
  getNextRoadmapPriority,
  getNextRoadmapStatus,
  getRoadmapMilestoneCompletionPercent,
  isProjectRoadmapEligible,
  loadStoredMilestoneNotes,
  loadStoredMilestonePriorities,
  loadStoredMilestoneStatuses,
  loadStoredProjectRoadmaps,
  loadStoredSubMilestones,
  mergeStageSubMilestones,
  PROJECT_MILESTONE_PRIORITIES_STORAGE_KEY,
  PROJECT_MILESTONE_STATUSES_STORAGE_KEY,
  resolveDynamicMilestoneProgress,
  resolveLocalizedSubMilestones,
  resolveMilestoneCompletionWindow,
  resolveMilestoneScheduleTrend,
  resolveProjectRoadmap,
  resolveRoadmapCompletionEstimate,
  resolveRoadmapFilterDropdownValue,
  resolveRoadmapMilestoneAchievements,
  resolveRoadmapMilestoneContext,
  resolveRoadmapMilestonePriority,
  resolveRoadmapMilestoneText,
  resolveRoadmapTimelineConnectorState,
  resolveStageSubMilestoneSummary,
  sanitizeSubMilestoneDependencies,
  saveStoredMilestoneNotes,
  saveStoredMilestonePriorities,
  saveStoredMilestoneStatuses,
  saveStoredProjectRoadmaps,
  saveStoredSubMilestones,
  sortRoadmapMilestones,
  summarizeSubMilestoneBreakdown,
  toggleMilestoneCompletionStatus,
  toggleRoadmapStatusVisibility,
  toggleSubMilestoneStatus,
  validateMilestoneNoteInput,
  validateRoadmapMilestoneInput,
  validateSubMilestoneInput,
} from './projectRoadmap';

const BASE_PROJECT: Pick<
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
> = {
  id: 'proj-verified-1',
  name: 'MCP Reference Servers',
  verificationStatus: 'verified',
  createdAtIso: '2026-10-12T08:00:00.000Z',
  lastSyncedAt: '2026-11-28T08:00:00.000Z',
  githubRepo: 'modelcontextprotocol/servers',
  githubUrl: 'https://github.com/modelcontextprotocol/servers',
  liveDemoUrl: '',
  websiteUrl: 'https://modelcontextprotocol.io',
  contentType: 'mcp_server',
};

const SAMPLE_MILESTONES: ProjectRoadmapMilestone[] = [
  {
    id: 'm1',
    title: 'Core Filesystem & Git MCP Transport',
    titleKo: '코어 파일시스템 및 Git MCP 전송 계층',
    summary: 'Stable stdio and SSE tool schemas shipped.',
    summaryKo: '안정화된 stdio 및 SSE 도구 스키마를 출시했습니다.',
    status: 'completed',
    quarter: '2026 Q3',
    category: 'Core',
  },
  {
    id: 'm2',
    title: 'OAuth 2.1 Streamable HTTP Auth',
    titleKo: 'OAuth 2.1 Streamable HTTP 인증',
    summary: 'Implementing scoped token consent for remote MCP servers.',
    summaryKo: '원격 MCP 서버용 범위 지정 토큰 인증을 구현 중입니다.',
    status: 'in_progress',
    quarter: '2026 Q4',
    category: 'Security',
  },
  {
    id: 'm3',
    title: 'Registry Discovery Manifest v1',
    titleKo: '레지스트리 디스커버리 매니페스트 v1',
    summary: 'Standardized server capabilities declaration for directory indexing.',
    summaryKo: '디렉터리 색인을 위한 표준 서버 기능 명세를 계획 중입니다.',
    status: 'planned',
    quarter: '2027 Q1',
    category: 'Ecosystem',
  },
];

test('isProjectRoadmapEligible only unlocks roadmaps for verified catalog or claimed-verified projects', () => {
  assert.deepEqual(
    isProjectRoadmapEligible({ verificationStatus: 'verified' }),
    { eligible: true, reason: 'verified_catalog' }
  );
  assert.deepEqual(
    isProjectRoadmapEligible(
      { verificationStatus: 'unverified' },
      { status: 'claimed_verified' }
    ),
    { eligible: true, reason: 'verified_maker' }
  );
  assert.deepEqual(
    isProjectRoadmapEligible({ verificationStatus: 'pending' }),
    { eligible: false, reason: 'pending' }
  );
  assert.deepEqual(
    isProjectRoadmapEligible({ verificationStatus: 'unverified' }),
    { eligible: false, reason: 'unverified' }
  );
});

test('resolveProjectRoadmap returns empty list for unverified projects and accurate summary for verified ones', () => {
  const unverified = resolveProjectRoadmap({
    ...BASE_PROJECT,
    verificationStatus: 'unverified',
    roadmap: SAMPLE_MILESTONES,
  });
  assert.equal(unverified.eligible, false);
  assert.equal(unverified.milestones.length, 0);
  assert.equal(unverified.summary.total, 0);

  const verified = resolveProjectRoadmap({
    ...BASE_PROJECT,
    roadmap: SAMPLE_MILESTONES,
  });
  assert.equal(verified.eligible, true);
  assert.equal(verified.milestones.length, 3);
  assert.deepEqual(verified.summary, {
    total: 3,
    completed: 1,
    inProgress: 1,
    planned: 1,
    completionPercent: 33,
  });
  assert.deepEqual(
    verified.milestones.map((m) => m.status),
    ['completed', 'in_progress', 'planned']
  );
});

test('resolveProjectRoadmap derives transparent baseline milestones when verified project has no explicit roadmap', () => {
  const resolved = resolveProjectRoadmap({
    ...BASE_PROJECT,
    roadmap: undefined,
  });
  assert.equal(resolved.eligible, true);
  assert.equal(resolved.milestones.length, 3);
  assert.equal(resolved.milestones.every((m) => m.source === 'derived'), true);
  assert.equal(resolved.summary.completed, 1);
  assert.equal(resolved.summary.inProgress, 1);
  assert.equal(resolved.summary.planned, 1);
});

test('filterRoadmapMilestones, getNextRoadmapStatus, and bilingual resolution work properly', () => {
  assert.equal(filterRoadmapMilestones(SAMPLE_MILESTONES, 'all').length, 3);
  assert.equal(filterRoadmapMilestones(SAMPLE_MILESTONES, 'completed')[0]?.id, 'm1');
  assert.equal(filterRoadmapMilestones(SAMPLE_MILESTONES, 'in_progress')[0]?.id, 'm2');
  assert.equal(filterRoadmapMilestones(SAMPLE_MILESTONES, 'planned')[0]?.id, 'm3');

  assert.equal(getNextRoadmapStatus('planned'), 'in_progress');
  assert.equal(getNextRoadmapStatus('in_progress'), 'completed');
  assert.equal(getNextRoadmapStatus('completed'), 'planned');

  const koText = resolveRoadmapMilestoneText(SAMPLE_MILESTONES[0]!, 'ko');
  assert.equal(koText.title, '코어 파일시스템 및 Git MCP 전송 계층');
  const enText = resolveRoadmapMilestoneText(SAMPLE_MILESTONES[0]!, 'en');
  assert.equal(enText.title, 'Core Filesystem & Git MCP Transport');
});

test('validateRoadmapMilestoneInput and storage persistence sanitize URLs and round-trip cleanly', () => {
  const badTitle = validateRoadmapMilestoneInput({
    title: 'ab',
    summary: '',
    quarter: '2027 Q1',
    status: 'planned',
  });
  assert.equal(badTitle.valid, false);
  assert.equal(badTitle.errorKey, 'title_required');

  const badUrl = validateRoadmapMilestoneInput({
    title: 'Add WebSocket Transport',
    summary: 'Support streaming transport',
    quarter: '2027 Q1',
    status: 'planned',
    linkUrl: 'javascript:alert(1)',
  });
  assert.equal(badUrl.valid, false);
  assert.equal(badUrl.errorKey, 'url_invalid');

  const good = validateRoadmapMilestoneInput({
    title: 'Add WebSocket Transport',
    summary: 'Support bidirectional streaming transport',
    quarter: '2027 Q1',
    status: 'in_progress',
    category: 'Protocol',
    linkUrl: 'https://github.com/modelcontextprotocol/servers/issues/42',
  });
  assert.equal(good.valid, true);
  assert.equal(good.sanitized?.status, 'in_progress');

  const memory = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memory.set(k, v);
    },
  };
  saveStoredProjectRoadmaps(
    {
      'proj-verified-1': [
        {
          id: 'rm_custom_1',
          ...good.sanitized!,
        },
      ],
    },
    mockStorage
  );
  const reloaded = loadStoredProjectRoadmaps(mockStorage);
  assert.equal(reloaded['proj-verified-1']?.length, 1);
  assert.equal(reloaded['proj-verified-1']?.[0]?.title, 'Add WebSocket Transport');
});

test('getRoadmapMilestoneCompletionPercent maps status labels to completion percentages consistently', () => {
  assert.equal(getRoadmapMilestoneCompletionPercent('completed'), 100);
  assert.equal(getRoadmapMilestoneCompletionPercent('in_progress'), 50);
  assert.equal(getRoadmapMilestoneCompletionPercent('planned'), 0);

  const step1 = getNextRoadmapStatus('planned');
  const step2 = getNextRoadmapStatus(step1);
  const step3 = getNextRoadmapStatus(step2);

  assert.equal(getRoadmapMilestoneCompletionPercent(step1), 50);
  assert.equal(getRoadmapMilestoneCompletionPercent(step2), 100);
  assert.equal(getRoadmapMilestoneCompletionPercent(step3), 0);
});

test('resolveRoadmapMilestoneContext prefers explicit updateNote and provides localized status fallback', () => {
  const withExplicitNote: ProjectRoadmapMilestone = {
    ...SAMPLE_MILESTONES[1]!,
    updateNote: 'PKCE consent handshake passed staging integration tests.',
    updateNoteKo: '스테이징 환경에서 PKCE 권한 동의 핸드셰이크 통합 테스트를 통과했습니다.',
    updatedAt: '2026-11-28',
  };

  const enExplicit = resolveRoadmapMilestoneContext(withExplicitNote, 'en');
  assert.equal(enExplicit.isExplicitNote, true);
  assert.equal(enExplicit.description, withExplicitNote.summary);
  assert.equal(enExplicit.updateNote, withExplicitNote.updateNote);
  assert.equal(enExplicit.updatedAt, '2026-11-28');

  const koExplicit = resolveRoadmapMilestoneContext(withExplicitNote, 'ko');
  assert.equal(koExplicit.updateNote, withExplicitNote.updateNoteKo);

  const fallbackEn = resolveRoadmapMilestoneContext(SAMPLE_MILESTONES[2]!, 'en');
  assert.equal(fallbackEn.isExplicitNote, false);
  assert.match(fallbackEn.updateNote, /2027 Q1/);

  const validated = validateRoadmapMilestoneInput({
    title: 'Add Streaming Trace Viewer',
    summary: 'Display live token latencies in detail drawer.',
    updateNote: 'Prototype UI verified in local playground.',
    quarter: '2027 Q1',
    status: 'in_progress',
  });
  assert.equal(validated.valid, true);
  assert.equal(validated.sanitized?.updateNote, 'Prototype UI verified in local playground.');
  assert.ok(validated.sanitized?.updatedAt);
});

test('milestone priority resolves defaults, cycles order, sorts within quarter/status, and persists', () => {
  assert.equal(resolveRoadmapMilestonePriority({ priority: undefined }), DEFAULT_ROADMAP_PRIORITY);
  assert.equal(resolveRoadmapMilestonePriority({ priority: 'high' }), 'high');
  assert.equal(resolveRoadmapMilestonePriority({ priority: 'low' }), 'low');

  assert.equal(getNextRoadmapPriority('high'), 'medium');
  assert.equal(getNextRoadmapPriority('medium'), 'low');
  assert.equal(getNextRoadmapPriority('low'), 'high');

  const sorted = sortRoadmapMilestones([
    {
      id: 'p-low',
      title: 'Alpha Polish',
      summary: 'Minor cleanup',
      status: 'planned',
      priority: 'low',
      quarter: '2027 Q1',
    },
    {
      id: 'p-high',
      title: 'Zulu Security Fix',
      summary: 'Critical token scope check',
      status: 'planned',
      priority: 'high',
      quarter: '2027 Q1',
    },
    {
      id: 'p-med',
      title: 'Middle Feature',
      summary: 'Docs improvement',
      status: 'planned',
      priority: 'medium',
      quarter: '2027 Q1',
    },
  ]);
  assert.deepEqual(
    sorted.map((m) => m.id),
    ['p-high', 'p-med', 'p-low']
  );

  const validatedHigh = validateRoadmapMilestoneInput({
    title: 'Zero-Trust Webhook Signatures',
    summary: 'Enforce HMAC verification for webhook triggers.',
    quarter: '2027 Q1',
    status: 'planned',
    priority: 'high',
  });
  assert.equal(validatedHigh.valid, true);
  assert.equal(validatedHigh.sanitized?.priority, 'high');

  const validatedDefault = validateRoadmapMilestoneInput({
    title: 'Default Priority Milestone',
    summary: 'Uses default medium priority when omitted.',
    quarter: '2027 Q1',
    status: 'planned',
  });
  assert.equal(validatedDefault.valid, true);
  assert.equal(validatedDefault.sanitized?.priority, 'medium');

  const memory = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memory.set(k, v);
    },
  };
  saveStoredProjectRoadmaps(
    {
      'proj-verified-1': [
        {
          id: 'rm_prio_1',
          ...validatedHigh.sanitized!,
        },
      ],
    },
    mockStorage
  );
  const reloaded = loadStoredProjectRoadmaps(mockStorage);
  assert.equal(reloaded['proj-verified-1']?.[0]?.priority, 'high');
});

test('toggleRoadmapStatusVisibility and filterRoadmapMilestonesByStatuses toggle individual statuses cleanly', () => {
  assert.deepEqual(ALL_ROADMAP_STATUSES, ['completed', 'in_progress', 'planned']);
  assert.equal(
    filterRoadmapMilestonesByStatuses(SAMPLE_MILESTONES, ALL_ROADMAP_STATUSES).length,
    3
  );

  // Hide completed -> in_progress + planned remain visible
  const withoutCompleted = toggleRoadmapStatusVisibility(ALL_ROADMAP_STATUSES, 'completed');
  assert.deepEqual(withoutCompleted, ['in_progress', 'planned']);
  assert.deepEqual(
    filterRoadmapMilestones(SAMPLE_MILESTONES, withoutCompleted).map((m) => m.id),
    ['m2', 'm3']
  );

  // Hide planned as well -> only in_progress remains
  const onlyInProgress = toggleRoadmapStatusVisibility(withoutCompleted, 'planned');
  assert.deepEqual(onlyInProgress, ['in_progress']);
  assert.deepEqual(
    filterRoadmapMilestonesByStatuses(SAMPLE_MILESTONES, onlyInProgress).map((m) => m.id),
    ['m2']
  );

  // Hide final active status -> empty visible list
  const noneVisible = toggleRoadmapStatusVisibility(onlyInProgress, 'in_progress');
  assert.deepEqual(noneVisible, []);
  assert.equal(filterRoadmapMilestonesByStatuses(SAMPLE_MILESTONES, noneVisible).length, 0);

  // Re-enable completed -> canonical ordering preserved
  const completedRestored = toggleRoadmapStatusVisibility(withoutCompleted, 'completed');
  assert.deepEqual(completedRestored, ['completed', 'in_progress', 'planned']);
});

test('resolveRoadmapTimelineConnectorState and buildRoadmapTimelineNodes compute chronological flow and edge cases', () => {
  assert.equal(resolveRoadmapTimelineConnectorState('completed', 'completed'), 'completed');
  assert.equal(resolveRoadmapTimelineConnectorState('completed', 'in_progress'), 'active');
  assert.equal(resolveRoadmapTimelineConnectorState('in_progress', 'in_progress'), 'active');
  assert.equal(resolveRoadmapTimelineConnectorState('in_progress', 'planned'), 'upcoming');
  assert.equal(resolveRoadmapTimelineConnectorState('completed', 'planned'), 'upcoming');
  assert.equal(resolveRoadmapTimelineConnectorState('planned', 'planned'), 'upcoming');
  assert.equal(resolveRoadmapTimelineConnectorState('planned', null), 'none');

  assert.deepEqual(buildRoadmapTimelineNodes([], 'en'), []);

  const singleNode = buildRoadmapTimelineNodes([SAMPLE_MILESTONES[0]!], 'en');
  assert.equal(singleNode.length, 1);
  assert.equal(singleNode[0]?.stepNumber, '01');
  assert.equal(singleNode[0]?.connectorAfter, 'none');
  assert.equal(singleNode[0]?.completionPercent, 100);

  const flowNowMs = Date.UTC(2026, 10, 15); // Mid Q4 2026
  const flowNodes = buildRoadmapTimelineNodes(SAMPLE_MILESTONES, 'ko', { nowMs: flowNowMs });
  assert.deepEqual(
    flowNodes.map((n) => ({
      id: n.id,
      stepNumber: n.stepNumber,
      connectorAfter: n.connectorAfter,
      priority: n.priority,
      progressBasis: n.progressBasis,
    })),
    [
      {
        id: 'm1',
        stepNumber: '01',
        connectorAfter: 'active',
        priority: 'medium',
        progressBasis: 'status',
      },
      {
        id: 'm2',
        stepNumber: '02',
        connectorAfter: 'upcoming',
        priority: 'medium',
        progressBasis: 'date',
      },
      {
        id: 'm3',
        stepNumber: '03',
        connectorAfter: 'none',
        priority: 'medium',
        progressBasis: 'date',
      },
    ]
  );
  assert.equal(flowNodes[0]?.completionPercent, 100);
  assert.ok((flowNodes[1]?.completionPercent ?? 0) > 40 && (flowNodes[1]?.completionPercent ?? 0) < 70);
  assert.equal(flowNodes[2]?.completionPercent, 0);
  assert.equal(flowNodes[0]?.title, '코어 파일시스템 및 Git MCP 전송 계층');
});

test('resolveRoadmapMilestoneAchievements and buildRoadmapTimelineNodes expose localized stage achievements and sanitized links', () => {
  const richMilestone: ProjectRoadmapMilestone = {
    id: 'ach-1',
    title: 'Zero-Downtime Sync Engine',
    titleKo: '무중단 동기화 엔진 구축',
    summary: 'Delivered incremental snapshot syncing across distributed workers.',
    summaryKo: '분산 워커 환경에서 증분 스냅샷 동기화를 구현했습니다.',
    updateNote: 'Cut median sync latency from 420ms to 85ms in staging benchmarks.',
    updateNoteKo: '스테이징 벤치마크에서 평균 동기화 지연을 420ms에서 85ms로 단축했습니다.',
    achievements: [
      'Shipped idempotent delta checkpointing across 12 shard partitions.',
      'Delivered incremental snapshot syncing across distributed workers.',
    ],
    achievementsKo: [
      '12개 샤드 파티션 대상 멱등 델타 체크포인트 처리를 배포했습니다.',
      '분산 워커 환경에서 증분 스냅샷 동기화를 구현했습니다.',
    ],
    updatedAt: '2026-11-26',
    status: 'completed',
    priority: 'high',
    quarter: '2026 Q4',
    category: 'Sync',
    linkUrl: 'https://github.com/example/repo/releases/tag/v1.4.0',
  };

  const enAchievements = resolveRoadmapMilestoneAchievements(richMilestone, 'en');
  // Deduplicates summary because it matches the second explicit achievement
  assert.deepEqual(enAchievements, [
    'Shipped idempotent delta checkpointing across 12 shard partitions.',
    'Delivered incremental snapshot syncing across distributed workers.',
    'Cut median sync latency from 420ms to 85ms in staging benchmarks.',
  ]);

  const koAchievements = resolveRoadmapMilestoneAchievements(richMilestone, 'ko');
  assert.deepEqual(koAchievements, [
    '12개 샤드 파티션 대상 멱등 델타 체크포인트 처리를 배포했습니다.',
    '분산 워커 환경에서 증분 스냅샷 동기화를 구현했습니다.',
    '스테이징 벤치마크에서 평균 동기화 지연을 420ms에서 85ms로 단축했습니다.',
  ]);

  const unsafeLinkMilestone: ProjectRoadmapMilestone = {
    ...SAMPLE_MILESTONES[1]!,
    linkUrl: 'javascript:alert(1)',
  };

  const nodes = buildRoadmapTimelineNodes([richMilestone, unsafeLinkMilestone], 'en');
  assert.equal(nodes[0]?.description, richMilestone.summary);
  assert.equal(nodes[0]?.updateNote, richMilestone.updateNote);
  assert.equal(nodes[0]?.isExplicitNote, true);
  assert.equal(nodes[0]?.updatedAt, '2026-11-26');
  assert.equal(nodes[0]?.linkUrl, 'https://github.com/example/repo/releases/tag/v1.4.0');
  assert.deepEqual(nodes[0]?.achievements, enAchievements);

  assert.equal(nodes[1]?.linkUrl, undefined);
  assert.equal(nodes[1]?.isExplicitNote, false);
  assert.ok(nodes[1]!.achievements.length >= 2);
});

test('resolveDynamicMilestoneProgress scales dynamically from completion dates and status flags', () => {
  const refNow = Date.UTC(2026, 11, 2, 12, 0, 0); // 2026-12-02

  const completed = resolveDynamicMilestoneProgress(
    { status: 'completed', quarter: '2026 Q3', targetDate: '2026-09-20' },
    refNow
  );
  assert.equal(completed.percent, 100);
  assert.equal(completed.targetDate, '2026-09-20');

  const inProgressQ4 = resolveDynamicMilestoneProgress(
    { status: 'in_progress', quarter: '2026 Q4' },
    refNow
  );
  assert.equal(inProgressQ4.basis, 'date');
  assert.ok(inProgressQ4.percent >= 65 && inProgressQ4.percent <= 75);

  const inProgressExplicitDate = resolveDynamicMilestoneProgress(
    { status: 'in_progress', quarter: '2026 Q4', targetDate: '2026-12-05' },
    refNow
  );
  assert.equal(inProgressExplicitDate.basis, 'date');
  assert.ok(inProgressExplicitDate.percent >= 88 && inProgressExplicitDate.percent <= 95);
  assert.equal(inProgressExplicitDate.targetDate, '2026-12-05');

  const unparseableInProgress = resolveDynamicMilestoneProgress(
    { status: 'in_progress', quarter: 'TBD' },
    refNow
  );
  assert.equal(unparseableInProgress.basis, 'status');
  assert.equal(unparseableInProgress.percent, 50);

  const futurePlanned = resolveDynamicMilestoneProgress(
    { status: 'planned', quarter: '2027 Q1' },
    refNow
  );
  assert.equal(futurePlanned.percent, 0);
  assert.equal(futurePlanned.basis, 'date');

  const activeWindowPlanned = resolveDynamicMilestoneProgress(
    { status: 'planned', quarter: '2026 Q4' },
    refNow
  );
  assert.equal(activeWindowPlanned.basis, 'date');
  assert.ok(activeWindowPlanned.percent >= 5 && activeWindowPlanned.percent <= 25);

  assert.ok(resolveMilestoneCompletionWindow({ quarter: '2026 Q4' }));
});

test('resolveRoadmapCompletionEstimate summarizes remaining horizon, weighted progress, and completed state', () => {
  const refNow = Date.UTC(2026, 11, 2, 12, 0, 0); // 2026-12-02

  const empty = resolveRoadmapCompletionEstimate([], refNow);
  assert.equal(empty.status, 'empty');
  assert.equal(empty.remainingCount, 0);

  const scheduled = resolveRoadmapCompletionEstimate(SAMPLE_MILESTONES, refNow);
  assert.equal(scheduled.status, 'scheduled');
  assert.equal(scheduled.targetLabel, '2027 Q1');
  assert.equal(scheduled.remainingCount, 2);
  assert.equal(scheduled.totalCount, 3);
  assert.ok((scheduled.daysRemaining ?? 0) > 100 && (scheduled.daysRemaining ?? 0) < 130);
  assert.ok(scheduled.weightedPercent > 45 && scheduled.weightedPercent < 70);

  const allDone = resolveRoadmapCompletionEstimate(
    SAMPLE_MILESTONES.map((m) => ({ ...m, status: 'completed' as const })),
    refNow
  );
  assert.equal(allDone.status, 'completed');
  assert.equal(allDone.remainingCount, 0);
  assert.equal(allDone.weightedPercent, 100);
  assert.equal(allDone.targetLabel, '2027 Q1');
});

test('validateSubMilestoneInput, toggleSubMilestoneStatus, and load/saveStoredSubMilestones handle validation and persistence cleanly', () => {
  const tooShort = validateSubMilestoneInput({ title: 'a' });
  assert.equal(tooShort.valid, false);
  assert.equal(tooShort.errorKey, 'title_required');

  const valid = validateSubMilestoneInput({ title: '  Add retry backoff configuration  ' });
  assert.equal(valid.valid, true);
  assert.equal(valid.sanitized?.title, 'Add retry backoff configuration');
  assert.equal(valid.sanitized?.status, 'pending');
  assert.equal(valid.sanitized?.source, 'maker');

  assert.equal(toggleSubMilestoneStatus('pending'), 'completed');
  assert.equal(toggleSubMilestoneStatus('completed'), 'pending');

  const memory = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memory.set(k, v);
    },
  };

  saveStoredSubMilestones(
    {
      'proj-verified-1': {
        m2: [
          {
            id: 'sub_1',
            ...valid.sanitized!,
          },
        ],
      },
    },
    mockStorage
  );

  const reloaded = loadStoredSubMilestones(mockStorage);
  assert.equal(reloaded['proj-verified-1']?.m2?.length, 1);
  assert.equal(reloaded['proj-verified-1']?.m2?.[0]?.status, 'pending');

  // Corrupt / malformed storage payloads are sanitized out cleanly
  memory.set(
    'vibeatlas_project_roadmap_submilestones_v1',
    JSON.stringify({
      badProject: 'not-an-object',
      'proj-verified-1': {
        m2: [
          { id: '', title: 'Missing ID', status: 'pending' },
          { id: 'bad_status', title: 'Invalid status', status: 'unknown' },
          { id: 'good_1', title: 'Valid restored task', status: 'completed', source: 'curated' },
        ],
      },
    })
  );
  const sanitized = loadStoredSubMilestones(mockStorage);
  assert.equal(sanitized.badProject, undefined);
  assert.deepEqual(
    sanitized['proj-verified-1']?.m2?.map((s) => ({ id: s.id, status: s.status, source: s.source })),
    [{ id: 'good_1', status: 'completed', source: 'curated' }]
  );
});

test('resolveProjectRoadmap attaches sub-milestones onto curated & derived stages and builds timeline pending indicators', () => {
  const milestonesWithSubs: ProjectRoadmapMilestone[] = [
    SAMPLE_MILESTONES[0]!,
    {
      ...SAMPLE_MILESTONES[1]!,
      subMilestones: [
        {
          id: 'cur-sub-1',
          title: 'Ship PKCE discovery endpoint',
          titleKo: 'PKCE 디스커버리 엔드포인트 배포',
          status: 'completed',
          source: 'curated',
        },
        {
          id: 'cur-sub-2',
          title: 'Add dynamic client registration fallback',
          titleKo: '동적 클라이언트 등록 폴백 추가',
          status: 'pending',
          source: 'curated',
        },
      ],
    },
    SAMPLE_MILESTONES[2]!,
  ];

  // Merging overrides curated sub-milestone status and appends maker sub-milestone
  const resolvedCurated = resolveProjectRoadmap(
    {
      ...BASE_PROJECT,
      roadmap: milestonesWithSubs,
    },
    {
      customSubMilestones: {
        m2: [
          {
            id: 'cur-sub-2',
            title: 'Add dynamic client registration fallback',
            titleKo: '동적 클라이언트 등록 폴백 추가',
            status: 'completed',
            source: 'curated',
          },
          {
            id: 'maker-sub-3',
            title: 'Audit token refresh edge cases',
            status: 'pending',
            source: 'maker',
          },
        ],
      },
    }
  );

  const stage2 = resolvedCurated.milestones.find((m) => m.id === 'm2');
  assert.ok(stage2?.subMilestones);
  assert.equal(stage2?.subMilestones?.length, 3);
  assert.deepEqual(resolveStageSubMilestoneSummary(stage2?.subMilestones), {
    total: 3,
    completed: 2,
    pending: 1,
    completionRatioPercent: 67,
    hasPending: true,
  });

  // Also works on derived stages when project has no curated roadmap
  const derivedStageId = `drv_telemetry_${BASE_PROJECT.id}`;
  const resolvedDerived = resolveProjectRoadmap(
    {
      ...BASE_PROJECT,
      roadmap: undefined,
    },
    {
      customSubMilestones: {
        [derivedStageId]: [
          {
            id: 'drv-sub-1',
            title: 'Verify webhook retry metrics',
            status: 'pending',
            source: 'maker',
          },
        ],
      },
    }
  );
  const derivedStage = resolvedDerived.milestones.find((m) => m.id === derivedStageId);
  assert.equal(derivedStage?.subMilestones?.length, 1);

  // Timeline nodes expose localized sub-milestones & pending counts
  const koNodes = buildRoadmapTimelineNodes(resolvedCurated.milestones, 'ko');
  const koStage2 = koNodes.find((n) => n.id === 'm2');
  assert.equal(koStage2?.pendingSubMilestoneCount, 1);
  assert.equal(koStage2?.completedSubMilestoneCount, 2);
  assert.equal(koStage2?.totalSubMilestoneCount, 3);
  assert.equal(koStage2?.subMilestones[0]?.title, 'PKCE 디스커버리 엔드포인트 배포');

  // Dynamic progress blends sub-milestone completion on in_progress & planned stages
  const refNow = Date.UTC(2026, 11, 2, 12, 0, 0);
  const inProgressNoDone = resolveDynamicMilestoneProgress(
    {
      status: 'in_progress',
      quarter: '2026 Q4',
      subMilestones: [
        { id: 's1', title: 'Task 1', status: 'pending' },
        { id: 's2', title: 'Task 2', status: 'pending' },
      ],
    },
    refNow
  );
  const inProgressAllDone = resolveDynamicMilestoneProgress(
    {
      status: 'in_progress',
      quarter: '2026 Q4',
      subMilestones: [
        { id: 's1', title: 'Task 1', status: 'completed' },
        { id: 's2', title: 'Task 2', status: 'completed' },
      ],
    },
    refNow
  );
  assert.ok(inProgressAllDone.percent > inProgressNoDone.percent);

  const plannedPartial = resolveDynamicMilestoneProgress(
    {
      status: 'planned',
      quarter: '2027 Q1',
      subMilestones: [
        { id: 's1', title: 'Prep', status: 'completed' },
        { id: 's2', title: 'Build', status: 'pending' },
      ],
    },
    refNow
  );
  assert.ok(plannedPartial.percent > 0 && plannedPartial.percent <= 45);
});

test('resolveRoadmapFilterDropdownValue and applyRoadmapFilterDropdownSelection toggle cleanly between All, Completed, In Progress, Planned, and Custom', () => {
  assert.equal(resolveRoadmapFilterDropdownValue(ALL_ROADMAP_STATUSES), 'all');
  assert.equal(
    resolveRoadmapFilterDropdownValue(['completed', 'completed', 'in_progress', 'planned']),
    'all'
  );
  assert.equal(resolveRoadmapFilterDropdownValue(['completed']), 'completed');
  assert.equal(resolveRoadmapFilterDropdownValue(['in_progress']), 'in_progress');
  assert.equal(resolveRoadmapFilterDropdownValue(['planned']), 'planned');
  assert.equal(resolveRoadmapFilterDropdownValue(['completed', 'in_progress']), 'custom');
  assert.equal(resolveRoadmapFilterDropdownValue([]), 'custom');

  const allSelected = applyRoadmapFilterDropdownSelection('all');
  assert.deepEqual(allSelected, ALL_ROADMAP_STATUSES);
  assert.equal(filterRoadmapMilestonesByStatuses(SAMPLE_MILESTONES, allSelected).length, 3);

  const completedSelected = applyRoadmapFilterDropdownSelection('completed');
  assert.deepEqual(completedSelected, ['completed']);
  assert.deepEqual(
    filterRoadmapMilestonesByStatuses(SAMPLE_MILESTONES, completedSelected).map((m) => m.id),
    ['m1']
  );

  const inProgressSelected = applyRoadmapFilterDropdownSelection('in_progress');
  assert.deepEqual(inProgressSelected, ['in_progress']);
  assert.deepEqual(
    filterRoadmapMilestonesByStatuses(SAMPLE_MILESTONES, inProgressSelected).map((m) => m.id),
    ['m2']
  );

  const plannedSelected = applyRoadmapFilterDropdownSelection('planned');
  assert.deepEqual(plannedSelected, ['planned']);
  assert.deepEqual(
    filterRoadmapMilestonesByStatuses(SAMPLE_MILESTONES, plannedSelected).map((m) => m.id),
    ['m3']
  );
});

test('validateMilestoneNoteInput, load/saveStoredMilestoneNotes, and resolveProjectRoadmap persist and apply owner updates to any milestone', () => {
  const tooShort = validateMilestoneNoteInput({ note: 'x' });
  assert.equal(tooShort.valid, false);
  assert.equal(tooShort.errorKey, 'note_required');

  const tooLong = validateMilestoneNoteInput({ note: 'a'.repeat(181) });
  assert.equal(tooLong.valid, false);
  assert.equal(tooLong.errorKey, 'note_too_long');

  const valid = validateMilestoneNoteInput({
    note: '  Staging soak tests green across 3 regional clusters.  ',
  });
  assert.equal(valid.valid, true);
  assert.equal(
    valid.sanitized?.note,
    'Staging soak tests green across 3 regional clusters.'
  );
  assert.ok(valid.sanitized?.updatedAt);

  const memory = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memory.set(k, v);
    },
  };

  saveStoredMilestoneNotes(
    {
      'proj-verified-1': {
        m2: valid.sanitized!,
      },
    },
    mockStorage
  );

  const reloaded = loadStoredMilestoneNotes(mockStorage);
  assert.equal(
    reloaded['proj-verified-1']?.m2?.note,
    'Staging soak tests green across 3 regional clusters.'
  );

  // Malformed rows sanitized safely
  memory.set(
    'vibeatlas_project_roadmap_notes_v1',
    JSON.stringify({
      badProj: [],
      'proj-verified-1': {
        m1: { note: ' ', updatedAt: '2026-12-01' },
        m2: { note: 'Cutover finished with zero errors.', updatedAt: '2026-12-02' },
      },
    })
  );
  const sanitized = loadStoredMilestoneNotes(mockStorage);
  assert.equal(sanitized.badProj, undefined);
  assert.equal(sanitized['proj-verified-1']?.m1, undefined);
  assert.equal(
    sanitized['proj-verified-1']?.m2?.note,
    'Cutover finished with zero errors.'
  );

  // Custom note merges into curated milestone context and timeline nodes
  const resolved = resolveProjectRoadmap(
    {
      ...BASE_PROJECT,
      roadmap: SAMPLE_MILESTONES,
    },
    {
      customMilestoneNotes: sanitized['proj-verified-1'],
    }
  );
  const updatedStage2 = resolved.milestones.find((m) => m.id === 'm2');
  assert.ok(updatedStage2);
  const ctxEn = resolveRoadmapMilestoneContext(updatedStage2!, 'en');
  const ctxKo = resolveRoadmapMilestoneContext(updatedStage2!, 'ko');
  assert.equal(ctxEn.isExplicitNote, true);
  assert.equal(ctxEn.updateNote, 'Cutover finished with zero errors.');
  assert.equal(ctxKo.updateNote, 'Cutover finished with zero errors.');
  assert.equal(ctxEn.updatedAt, '2026-12-02');
});

test('sanitizeSubMilestoneDependencies and buildSubMilestoneDependencyGraph compute tiers, blocked states, edges, and guard against cycles', () => {
  const sanitized = sanitizeSubMilestoneDependencies([
    { id: 't1', dependsOn: ['t1', 'missing-task'] },
    { id: 't2', dependsOn: ['t1', 't1'] },
    { id: 't3', dependsOn: ['t2'] },
  ]);
  assert.deepEqual(sanitized.get('t1'), []);
  assert.deepEqual(sanitized.get('t2'), ['t1']);
  assert.deepEqual(sanitized.get('t3'), ['t2']);

  // Mutual cycle guard: t2 -> t1 already accepted, so t1 -> t2 must be dropped cleanly
  const cyclic = sanitizeSubMilestoneDependencies([
    { id: 'a', dependsOn: ['b'] },
    { id: 'b', dependsOn: ['a'] },
  ]);
  assert.deepEqual(cyclic.get('a'), ['b']);
  assert.deepEqual(cyclic.get('b'), []);

  const graph = buildSubMilestoneDependencyGraph(
    [
      {
        id: 'bu-1',
        title: 'Finalize JSON trace schema',
        titleKo: 'JSON 트레이스 스키마 확정',
        status: 'completed',
        source: 'curated',
      },
      {
        id: 'bu-3',
        title: 'Add Playwright script export CLI',
        titleKo: 'CLI 내보내기 옵션 추가',
        status: 'pending',
        dependsOn: ['bu-2'],
        source: 'curated',
      },
      {
        id: 'bu-2',
        title: 'Harden SPA selector retries',
        titleKo: 'SPA 셀렉터 재시도 보강',
        status: 'pending',
        dependsOn: ['bu-1'],
        source: 'curated',
      },
    ],
    'en'
  );

  assert.equal(graph.hasDependencies, true);
  assert.equal(graph.columns.length, 3);
  assert.equal(graph.columns[0]?.[0]?.id, 'bu-1');
  assert.equal(graph.columns[1]?.[0]?.id, 'bu-2');
  assert.equal(graph.columns[2]?.[0]?.id, 'bu-3');

  const node2 = graph.nodes.find((n) => n.id === 'bu-2');
  const node3 = graph.nodes.find((n) => n.id === 'bu-3');
  assert.equal(node2?.isBlocked, false); // prerequisite bu-1 is completed
  assert.equal(node3?.isBlocked, true); // prerequisite bu-2 is still pending
  assert.deepEqual(node3?.blockedByIds, ['bu-2']);

  assert.equal(graph.edges.length, 2);
  const edge1to2 = graph.edges.find((e) => e.fromId === 'bu-1' && e.toId === 'bu-2');
  const edge2to3 = graph.edges.find((e) => e.fromId === 'bu-2' && e.toId === 'bu-3');
  assert.equal(edge1to2?.satisfied, true);
  assert.equal(edge2to3?.satisfied, false);

  const koGraph = buildSubMilestoneDependencyGraph(
    [
      { id: 'bu-1', title: 'Finalize schema', titleKo: '스키마 확정', status: 'completed' },
      {
        id: 'bu-2',
        title: 'Harden retries',
        titleKo: '재시도 보강',
        status: 'pending',
        dependsOn: ['bu-1'],
      },
    ],
    'ko'
  );
  assert.equal(koGraph.nodes[0]?.title, '스키마 확정');
  assert.equal(koGraph.nodes[1]?.title, '재시도 보강');

  // validateSubMilestoneInput + storage persistence preserve dependsOn cleanly
  const validatedWithDep = validateSubMilestoneInput({
    title: 'Publish release artifact',
    dependsOn: ['bu-2', 'bu-2'],
  });
  assert.equal(validatedWithDep.valid, true);
  assert.deepEqual(validatedWithDep.sanitized?.dependsOn, ['bu-2']);

  const memory = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memory.set(k, v);
    },
  };
  saveStoredSubMilestones(
    {
      'proj-verified-1': {
        m2: [
          {
            id: 'sub_custom_dep',
            ...validatedWithDep.sanitized!,
          },
        ],
      },
    },
    mockStorage
  );
  const loaded = loadStoredSubMilestones(mockStorage);
  assert.deepEqual(loaded['proj-verified-1']?.m2?.[0]?.dependsOn, ['bu-2']);
});

test('buildRoadmapStatisticsSummary computes milestone counts, completion percentage, date window spans, and edge states', () => {
  const refNow = Date.UTC(2026, 11, 2, 12, 0, 0); // 2026-12-02

  const empty = buildRoadmapStatisticsSummary([], refNow);
  assert.equal(empty.totalMilestones, 0);
  assert.equal(empty.completedMilestones, 0);
  assert.equal(empty.inProgressMilestones, 0);
  assert.equal(empty.plannedMilestones, 0);
  assert.equal(empty.completionPercent, 0);
  assert.equal(empty.weightedProgressPercent, 0);
  assert.equal(empty.estimate.status, 'empty');
  assert.equal(empty.earliestDateLabel, null);
  assert.equal(empty.furthestDateLabel, null);
  assert.equal(empty.dateSpanDays, null);

  const scheduled = buildRoadmapStatisticsSummary(SAMPLE_MILESTONES, refNow);
  assert.equal(scheduled.totalMilestones, 3);
  assert.equal(scheduled.completedMilestones, 1);
  assert.equal(scheduled.inProgressMilestones, 1);
  assert.equal(scheduled.plannedMilestones, 1);
  assert.equal(scheduled.completionPercent, 33);
  assert.ok(scheduled.weightedProgressPercent > 45 && scheduled.weightedProgressPercent < 70);
  assert.equal(scheduled.earliestDateLabel, '2026 Q3');
  assert.equal(scheduled.furthestDateLabel, '2027 Q1');
  assert.ok((scheduled.dateSpanDays ?? 0) >= 270);
  assert.equal(scheduled.estimate.targetLabel, '2027 Q1');
  assert.ok((scheduled.estimate.daysRemaining ?? 0) > 100 && (scheduled.estimate.daysRemaining ?? 0) < 130);

  const allDone = buildRoadmapStatisticsSummary(
    SAMPLE_MILESTONES.map((m) => ({ ...m, status: 'completed' as const })),
    refNow
  );
  assert.equal(allDone.completionPercent, 100);
  assert.equal(allDone.weightedProgressPercent, 100);
  assert.equal(allDone.estimate.status, 'completed');
  assert.equal(allDone.estimate.daysRemaining, 0);
});

test('formatRoadmapDurationEstimate formats TBD, due now, days, weeks, and months across locales', () => {
  assert.equal(formatRoadmapDurationEstimate(null, 'en'), 'Date TBD');
  assert.equal(formatRoadmapDurationEstimate(null, 'ko'), '일정 미정');
  assert.equal(formatRoadmapDurationEstimate(null, 'zh'), '待定排期');
  assert.equal(formatRoadmapDurationEstimate(null, 'ja'), '時期未定');

  assert.equal(formatRoadmapDurationEstimate(0, 'en'), 'Due now');
  assert.equal(formatRoadmapDurationEstimate(0, 'ko'), '목표 기간 내');

  assert.equal(formatRoadmapDurationEstimate(8, 'en'), '8d left');
  assert.equal(formatRoadmapDurationEstimate(8, 'ko'), '8일 남음');

  assert.equal(formatRoadmapDurationEstimate(21, 'en'), '~3 wks (21d)');
  assert.equal(formatRoadmapDurationEstimate(21, 'ko'), '약 3주 (21일)');

  assert.equal(formatRoadmapDurationEstimate(119, 'en'), '~4 mo (119d)');
  assert.equal(formatRoadmapDurationEstimate(119, 'ko'), '약 4개월 (119일)');
  assert.equal(formatRoadmapDurationEstimate(119, 'zh'), '约 4 个月 (119天)');
  assert.equal(formatRoadmapDurationEstimate(119, 'ja'), '約 4か月 (119日)');
});

test('resolveRoadmapMilestoneContext, validateRoadmapMilestoneInput, storage, and timeline nodes handle optional details and notes fields cleanly', () => {
  const withoutOptional: ProjectRoadmapMilestone = {
    id: 'plain-stage',
    title: 'Plain Milestone',
    summary: 'Concise summary only.',
    status: 'planned',
    quarter: '2027 Q2',
  };
  const plainCtx = resolveRoadmapMilestoneContext(withoutOptional, 'en');
  assert.equal(plainCtx.details, '');
  assert.equal(plainCtx.notes, '');
  assert.equal(plainCtx.hasCustomNotesOrDetails, false);

  const withOptional: ProjectRoadmapMilestone = {
    id: 'detailed-stage',
    title: 'Hybrid DOM Parser',
    titleKo: '하이브리드 DOM 파서',
    summary: 'Structured accessibility indexing.',
    summaryKo: '접근성 기반 구조 인덱싱.',
    details: 'Combines accessibility snapshot extraction with selective region screenshots.',
    detailsKo: '접근성 스냅샷 추출과 선택적 영역 스크린샷을 결합합니다.',
    notes: 'Token footprint dropped 51% across 120 test flows.',
    notesKo: '120개 테스트 플로우에서 토큰 사용량 51% 절감.',
    status: 'completed',
    quarter: '2026 Q4',
  };

  const enCtx = resolveRoadmapMilestoneContext(withOptional, 'en');
  assert.equal(
    enCtx.details,
    'Combines accessibility snapshot extraction with selective region screenshots.'
  );
  assert.equal(enCtx.notes, 'Token footprint dropped 51% across 120 test flows.');
  assert.equal(enCtx.hasCustomNotesOrDetails, true);

  const koCtx = resolveRoadmapMilestoneContext(withOptional, 'ko');
  assert.equal(
    koCtx.details,
    '접근성 스냅샷 추출과 선택적 영역 스크린샷을 결합합니다.'
  );
  assert.equal(koCtx.notes, '120개 테스트 플로우에서 토큰 사용량 51% 절감.');
  assert.equal(koCtx.hasCustomNotesOrDetails, true);

  const nodes = buildRoadmapTimelineNodes([withoutOptional, withOptional], 'en');
  assert.equal(nodes[0]?.details, undefined);
  assert.equal(nodes[0]?.notes, undefined);
  assert.equal(
    nodes[1]?.details,
    'Combines accessibility snapshot extraction with selective region screenshots.'
  );
  assert.equal(nodes[1]?.notes, 'Token footprint dropped 51% across 120 test flows.');

  const validated = validateRoadmapMilestoneInput({
    title: 'Security Audit',
    summary: 'External sandbox audit',
    details: '  Covers container egress rules and cookie vault encryption.  ',
    notes: '  Targeted completion ahead of Q2 release.  ',
    quarter: '2027 Q1',
    status: 'planned',
  });
  assert.equal(validated.valid, true);
  assert.equal(
    validated.sanitized?.details,
    'Covers container egress rules and cookie vault encryption.'
  );
  assert.equal(
    validated.sanitized?.notes,
    'Targeted completion ahead of Q2 release.'
  );

  const memory = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memory.set(k, v);
    },
  };
  saveStoredProjectRoadmaps(
    {
      'proj-verified-1': [
        {
          id: 'rm_custom_ctx',
          ...validated.sanitized!,
        },
      ],
    },
    mockStorage
  );
  const reloaded = loadStoredProjectRoadmaps(mockStorage);
  assert.equal(
    reloaded['proj-verified-1']?.[0]?.details,
    'Covers container egress rules and cookie vault encryption.'
  );
  assert.equal(
    reloaded['proj-verified-1']?.[0]?.notes,
    'Targeted completion ahead of Q2 release.'
  );
});

test('filterRoadmapMilestonesByQuery filters milestones by English/Korean name and status keywords', () => {
  assert.equal(filterRoadmapMilestonesByQuery(SAMPLE_MILESTONES, '').length, 3);
  assert.equal(filterRoadmapMilestonesByQuery(SAMPLE_MILESTONES, '   ').length, 3);

  const byEnName = filterRoadmapMilestonesByQuery(SAMPLE_MILESTONES, 'oauth');
  assert.deepEqual(
    byEnName.map((m) => m.id),
    ['m2']
  );

  const byKoName = filterRoadmapMilestonesByQuery(SAMPLE_MILESTONES, '레지스트리');
  assert.deepEqual(
    byKoName.map((m) => m.id),
    ['m3']
  );

  const byStatusCompleted = filterRoadmapMilestonesByQuery(
    SAMPLE_MILESTONES,
    'completed'
  );
  assert.deepEqual(
    byStatusCompleted.map((m) => m.id),
    ['m1']
  );

  const byStatusInProgress = filterRoadmapMilestonesByQuery(
    SAMPLE_MILESTONES,
    'in progress'
  );
  assert.deepEqual(
    byStatusInProgress.map((m) => m.id),
    ['m2']
  );

  const byLocalizedStatus = filterRoadmapMilestonesByQuery(
    SAMPLE_MILESTONES,
    '예정됨',
    {
      statusLabels: {
        completed: '완료',
        in_progress: '진행 중',
        planned: '예정됨',
      },
    }
  );
  assert.deepEqual(
    byLocalizedStatus.map((m) => m.id),
    ['m3']
  );

  const multiToken = filterRoadmapMilestonesByQuery(
    SAMPLE_MILESTONES,
    'planned 2027'
  );
  assert.deepEqual(
    multiToken.map((m) => m.id),
    ['m3']
  );

  assert.deepEqual(
    filterRoadmapMilestonesByQuery(SAMPLE_MILESTONES, 'nonexistent-keyword'),
    []
  );
});

test('validateSubMilestoneInput, loadStoredSubMilestones, buildSubMilestoneDependencyGraph, and summarizeSubMilestoneBreakdown track subtasks and deliverables', () => {
  const defaultTask = validateSubMilestoneInput({
    title: 'Wire rate limiter middleware',
  });
  assert.equal(defaultTask.valid, true);
  assert.equal(defaultTask.sanitized?.kind, 'subtask');
  assert.equal(defaultTask.sanitized?.deliverableSpec, undefined);

  const deliverable = validateSubMilestoneInput({
    title: '  OpenAPI v3 SDK package  ',
    kind: 'deliverable',
    deliverableSpec: `  Published npm tarball with TypeScript declarations ${'x'.repeat(200)}`,
  });
  assert.equal(deliverable.valid, true);
  assert.equal(deliverable.sanitized?.kind, 'deliverable');
  assert.equal(deliverable.sanitized?.title, 'OpenAPI v3 SDK package');
  assert.equal(deliverable.sanitized?.deliverableSpec?.length, 180);

  const memory = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memory.set(k, v);
    },
  };

  saveStoredSubMilestones(
    {
      'proj-verified-1': {
        m1: [
          { id: 'deliv-1', ...deliverable.sanitized! },
          { id: 'task-1', ...defaultTask.sanitized!, dependsOn: ['deliv-1'] },
        ],
      },
    },
    mockStorage
  );

  const reloaded = loadStoredSubMilestones(mockStorage);
  assert.equal(reloaded['proj-verified-1']?.m1?.[0]?.kind, 'deliverable');
  assert.ok(reloaded['proj-verified-1']?.m1?.[0]?.deliverableSpec?.startsWith('Published npm tarball'));
  assert.equal(reloaded['proj-verified-1']?.m1?.[1]?.kind, 'subtask');

  // Unknown kind falls back safely to subtask
  memory.set(
    'vibeatlas_project_roadmap_submilestones_v1',
    JSON.stringify({
      'proj-verified-1': {
        m1: [
          {
            id: 'deliv-x',
            title: 'Release tarball',
            kind: 'unknown_kind',
            deliverableSpec: '  checksum sha256 verified  ',
            status: 'completed',
          },
        ],
      },
    })
  );
  const sanitized = loadStoredSubMilestones(mockStorage);
  assert.equal(sanitized['proj-verified-1']?.m1?.[0]?.kind, 'subtask');
  assert.equal(sanitized['proj-verified-1']?.m1?.[0]?.deliverableSpec, 'checksum sha256 verified');

  const graph = buildSubMilestoneDependencyGraph(
    [
      {
        id: 'd1',
        title: 'API Schema Spec',
        kind: 'deliverable',
        deliverableSpec: 'OpenAPI 3.1 YAML committed',
        status: 'completed',
      },
      {
        id: 't1',
        title: 'Generate client hooks',
        kind: 'subtask',
        status: 'pending',
        dependsOn: ['d1'],
      },
      {
        id: 'd2',
        title: 'SDK Release Artifact',
        kind: 'deliverable',
        deliverableSpec: 'v1.0.0 tag + changelog',
        status: 'pending',
        dependsOn: ['t1'],
      },
    ],
    'en'
  );
  assert.equal(graph.nodes[0]?.kind, 'deliverable');
  assert.equal(graph.nodes[0]?.deliverableSpec, 'OpenAPI 3.1 YAML committed');
  assert.equal(graph.nodes[1]?.kind, 'subtask');
  assert.equal(graph.nodes[2]?.kind, 'deliverable');

  const breakdown = summarizeSubMilestoneBreakdown(graph.nodes);
  assert.deepEqual(breakdown, {
    total: 3,
    completed: 1,
    pending: 2,
    completionRatioPercent: 33,
    hasPending: true,
    deliverablesTotal: 2,
    deliverablesCompleted: 1,
    subtasksTotal: 1,
    subtasksCompleted: 0,
  });
});

test('loadStoredMilestonePriorities, saveStoredMilestonePriorities, resolveProjectRoadmap customPriorities, and priority filtering/search', () => {
  const memory = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memory.set(k, v);
    },
  };

  assert.deepEqual(loadStoredMilestonePriorities(mockStorage), {});

  saveStoredMilestonePriorities(
    {
      'proj-verified-1': {
        m1: 'low',
        m3: 'high',
      },
    },
    mockStorage
  );
  assert.deepEqual(loadStoredMilestonePriorities(mockStorage), {
    'proj-verified-1': {
      m1: 'low',
      m3: 'high',
    },
  });

  // Malformed JSON returns {}
  memory.set(PROJECT_MILESTONE_PRIORITIES_STORAGE_KEY, '{not-valid-json');
  assert.deepEqual(loadStoredMilestonePriorities(mockStorage), {});

  // Invalid priority entries are sanitized out while valid ones survive
  memory.set(
    PROJECT_MILESTONE_PRIORITIES_STORAGE_KEY,
    JSON.stringify({
      'proj-verified-1': {
        m1: 'critical',
        m2: 'high',
        m3: 42,
      },
      'empty-proj': {
        x: 'urgent',
      },
      badList: ['high'],
    })
  );
  assert.deepEqual(loadStoredMilestonePriorities(mockStorage), {
    'proj-verified-1': {
      m2: 'high',
    },
  });

  // resolveProjectRoadmap merges customPriorities onto curated milestones
  const resolved = resolveProjectRoadmap(
    {
      ...BASE_PROJECT,
      roadmap: SAMPLE_MILESTONES,
    },
    {
      customPriorities: {
        m1: 'low',
        m3: 'high',
      },
    }
  );
  const byId = new Map(resolved.milestones.map((m) => [m.id, m.priority]));
  assert.equal(byId.get('m1'), 'low');
  assert.equal(byId.get('m2'), undefined); // falls back to DEFAULT_ROADMAP_PRIORITY ('medium')
  assert.equal(byId.get('m3'), 'high');

  assert.deepEqual(
    filterRoadmapMilestonesByPriority(resolved.milestones, 'all').map((m) => m.id),
    resolved.milestones.map((m) => m.id)
  );
  assert.deepEqual(
    filterRoadmapMilestonesByPriority(resolved.milestones, 'high').map((m) => m.id),
    ['m3']
  );
  assert.deepEqual(
    filterRoadmapMilestonesByPriority(resolved.milestones, 'medium').map((m) => m.id),
    ['m2']
  );
  assert.deepEqual(
    filterRoadmapMilestonesByPriority(resolved.milestones, 'low').map((m) => m.id),
    ['m1']
  );

  // Search filters by English priority keywords and localized priority labels
  assert.deepEqual(
    filterRoadmapMilestonesByQuery(resolved.milestones, 'high').map((m) => m.id),
    ['m3']
  );
  assert.deepEqual(
    filterRoadmapMilestonesByQuery(resolved.milestones, 'low').map((m) => m.id),
    ['m1']
  );
  assert.deepEqual(
    filterRoadmapMilestonesByQuery(resolved.milestones, '높음', {
      priorityLabels: {
        high: '높음',
        medium: '보통',
        low: '낮음',
      },
    }).map((m) => m.id),
    ['m3']
  );
});

test('buildRoadmapPriorityDistribution aggregates ordered High/Medium/Low counts and percentages', () => {
  const empty = buildRoadmapPriorityDistribution([]);
  assert.deepEqual(
    empty.map((item) => ({ priority: item.priority, count: item.count, percent: item.percent })),
    [
      { priority: 'high', count: 0, percent: 0 },
      { priority: 'medium', count: 0, percent: 0 },
      { priority: 'low', count: 0, percent: 0 },
    ]
  );

  const dist = buildRoadmapPriorityDistribution([
    { priority: 'high' },
    { priority: 'high' },
    {},
    { priority: 'low' },
  ]);
  assert.deepEqual(
    dist.map((item) => ({ priority: item.priority, count: item.count, percent: item.percent })),
    [
      { priority: 'high', count: 2, percent: 50 },
      { priority: 'medium', count: 1, percent: 25 },
      { priority: 'low', count: 1, percent: 25 },
    ]
  );
  assert.ok(dist[0]!.color.startsWith('#'));
  assert.ok(dist[1]!.color.startsWith('#'));
  assert.ok(dist[2]!.color.startsWith('#'));
});

test('resolveMilestoneScheduleTrend detects ahead of schedule, on track, and delayed milestones from due dates', () => {
  const nowDec4 = Date.UTC(2026, 11, 4, 12, 0, 0);

  // Completed 5 days before Q3 end (2026-09-30) -> ahead
  const completedEarly = resolveMilestoneScheduleTrend(
    {
      status: 'completed',
      quarter: '2026 Q3',
      updatedAt: '2026-09-25',
    },
    nowDec4
  );
  assert.equal(completedEarly.trend, 'ahead');
  assert.equal(completedEarly.deltaDays, 5);

  // Completed right on target date -> on_track
  const completedExact = resolveMilestoneScheduleTrend(
    {
      status: 'completed',
      quarter: '2026 Q4',
      targetDate: '2026-12-01',
      updatedAt: '2026-12-01',
    },
    nowDec4
  );
  assert.equal(completedExact.trend, 'on_track');

  // Completed after target date -> delayed
  const completedLate = resolveMilestoneScheduleTrend(
    {
      status: 'completed',
      quarter: '2026 Q3',
      targetDate: '2026-09-15',
      updatedAt: '2026-09-22',
    },
    nowDec4
  );
  assert.equal(completedLate.trend, 'delayed');
  assert.equal(completedLate.deltaDays, -7);

  // In progress past due date -> delayed
  const overdueInProgress = resolveMilestoneScheduleTrend(
    {
      status: 'in_progress',
      quarter: '2026 Q4',
      targetDate: '2026-11-20',
    },
    nowDec4
  );
  assert.equal(overdueInProgress.trend, 'delayed');
  assert.ok((overdueInProgress.deltaDays ?? 0) < 0);

  // In progress ahead of elapsed Q4 pace (3/3 subtasks done = 86% vs ~70% elapsed) -> ahead
  const aheadInProgress = resolveMilestoneScheduleTrend(
    {
      status: 'in_progress',
      quarter: '2026 Q4',
      subMilestones: [
        { id: '1', title: 'A', status: 'completed' },
        { id: '2', title: 'B', status: 'completed' },
        { id: '3', title: 'C', status: 'completed' },
      ],
    },
    nowDec4
  );
  assert.equal(aheadInProgress.trend, 'ahead');

  // In progress matching elapsed Q4 pace (2/3 subtasks done = 69% vs ~70% elapsed) -> on_track
  const onTrackInProgress = resolveMilestoneScheduleTrend(
    {
      status: 'in_progress',
      quarter: '2026 Q4',
      subMilestones: [
        { id: '1', title: 'A', status: 'completed' },
        { id: '2', title: 'B', status: 'completed' },
        { id: '3', title: 'C', status: 'pending' },
      ],
    },
    nowDec4
  );
  assert.equal(onTrackInProgress.trend, 'on_track');

  // In progress lagging behind elapsed Q4 pace (1/3 subtasks done = 52% vs ~70% elapsed) -> delayed
  const laggingInProgress = resolveMilestoneScheduleTrend(
    {
      status: 'in_progress',
      quarter: '2026 Q4',
      subMilestones: [
        { id: '1', title: 'A', status: 'completed' },
        { id: '2', title: 'B', status: 'pending' },
        { id: '3', title: 'C', status: 'pending' },
      ],
    },
    nowDec4
  );
  assert.equal(laggingInProgress.trend, 'delayed');

  // In progress started before future quarter window -> ahead
  const earlyStartFuture = resolveMilestoneScheduleTrend(
    {
      status: 'in_progress',
      quarter: '2027 Q1',
    },
    nowDec4
  );
  assert.equal(earlyStartFuture.trend, 'ahead');

  // Planned future milestone -> on_track
  const futurePlanned = resolveMilestoneScheduleTrend(
    {
      status: 'planned',
      quarter: '2027 Q1',
    },
    nowDec4
  );
  assert.equal(futurePlanned.trend, 'on_track');

  // Planned milestone past due date -> delayed
  const overduePlanned = resolveMilestoneScheduleTrend(
    {
      status: 'planned',
      quarter: '2026 Q3',
    },
    nowDec4
  );
  assert.equal(overduePlanned.trend, 'delayed');
});

test('toggleMilestoneCompletionStatus, stored status persistence, and resolveProjectRoadmap update completion summary and progress', () => {
  // Incomplete -> completed, completed -> restores baseline non-completed or falls back to planned
  assert.equal(toggleMilestoneCompletionStatus('planned', 'planned'), 'completed');
  assert.equal(toggleMilestoneCompletionStatus('in_progress', 'in_progress'), 'completed');
  assert.equal(toggleMilestoneCompletionStatus('completed', 'in_progress'), 'in_progress');
  assert.equal(toggleMilestoneCompletionStatus('completed', 'planned'), 'planned');
  assert.equal(toggleMilestoneCompletionStatus('completed', 'completed'), 'planned');
  assert.equal(toggleMilestoneCompletionStatus('completed'), 'planned');

  const memory = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memory.set(k, v);
    },
  };

  assert.deepEqual(loadStoredMilestoneStatuses(mockStorage), {});

  saveStoredMilestoneStatuses(
    {
      'proj-verified-1': {
        m2: 'completed',
        m3: 'completed',
      },
    },
    mockStorage
  );
  assert.deepEqual(loadStoredMilestoneStatuses(mockStorage), {
    'proj-verified-1': {
      m2: 'completed',
      m3: 'completed',
    },
  });

  // Invalid values are sanitized cleanly
  memory.set(
    PROJECT_MILESTONE_STATUSES_STORAGE_KEY,
    JSON.stringify({
      'proj-verified-1': {
        m1: 'invalid_status',
        m2: 'completed',
      },
      badProj: ['completed'],
    })
  );
  assert.deepEqual(loadStoredMilestoneStatuses(mockStorage), {
    'proj-verified-1': {
      m2: 'completed',
    },
  });

  // Applying customMilestoneStatuses recalculates summary.completed and summary.completionPercent
  const twoDone = resolveProjectRoadmap(
    {
      ...BASE_PROJECT,
      roadmap: SAMPLE_MILESTONES,
    },
    {
      customMilestoneStatuses: {
        m2: 'completed',
      },
    }
  );
  assert.equal(twoDone.summary.completed, 2);
  assert.equal(twoDone.summary.inProgress, 0);
  assert.equal(twoDone.summary.planned, 1);
  assert.equal(twoDone.summary.completionPercent, 67);

  const allDone = resolveProjectRoadmap(
    {
      ...BASE_PROJECT,
      roadmap: SAMPLE_MILESTONES,
    },
    {
      customMilestoneStatuses: {
        m2: 'completed',
        m3: 'completed',
      },
    }
  );
  assert.equal(allDone.summary.completed, 3);
  assert.equal(allDone.summary.completionPercent, 100);

  const noneDone = resolveProjectRoadmap(
    {
      ...BASE_PROJECT,
      roadmap: SAMPLE_MILESTONES,
    },
    {
      customMilestoneStatuses: {
        m1: 'planned',
      },
    }
  );
  assert.equal(noneDone.summary.completed, 0);
  assert.equal(noneDone.summary.completionPercent, 0);
});

test('breaking a main milestone into checkable sub-milestones persists cleanly and updates granular progress', () => {
  const memory = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memory.set(k, v);
    },
  };

  // Validate new sub-milestone input cleanly rejects 1-char input and accepts breakdown tasks
  assert.equal(validateSubMilestoneInput({ title: 'a' }).valid, false);
  const sub1Validation = validateSubMilestoneInput({
    title: 'Wire DOM snapshot extractor',
    kind: 'subtask',
  });
  const sub2Validation = validateSubMilestoneInput({
    title: 'Publish benchmark suite report',
    kind: 'deliverable',
    deliverableSpec: 'CI markdown artifact >= 90% pass rate',
  });
  assert.equal(sub1Validation.valid, true);
  assert.equal(sub2Validation.valid, true);

  const stageSubs: Record<string, RoadmapSubMilestone[]> = {
    m2: [
      { id: 'sub_a', ...sub1Validation.sanitized! },
      {
        id: 'sub_b',
        ...sub2Validation.sanitized!,
        dependsOn: ['sub_a'],
      },
    ],
  };
  saveStoredSubMilestones({ 'proj-verified-1': stageSubs }, mockStorage);
  const loaded = loadStoredSubMilestones(mockStorage);
  assert.equal(loaded['proj-verified-1']?.m2?.length, 2);

  // Resolve roadmap onto a milestone that had zero initial sub-milestones
  const initialResolved = resolveProjectRoadmap(
    {
      ...BASE_PROJECT,
      roadmap: SAMPLE_MILESTONES.map((m) => ({ ...m, subMilestones: undefined })),
    },
    { customSubMilestones: loaded['proj-verified-1'] }
  );
  const targetStageBefore = initialResolved.milestones.find((m) => m.id === 'm2')!;
  const beforeBreakdown = summarizeSubMilestoneBreakdown(targetStageBefore.subMilestones);
  assert.equal(beforeBreakdown.total, 2);
  assert.equal(beforeBreakdown.completed, 0);
  assert.equal(beforeBreakdown.pending, 2);
  assert.equal(beforeBreakdown.completionRatioPercent, 0);

  // Check first sub-milestone and ensure blocked second sub-milestone unlocks + dynamic progress increases
  const checkedStageSubs = stageSubs.m2.map((s) =>
    s.id === 'sub_a' ? { ...s, status: toggleSubMilestoneStatus(s.status) } : s
  );
  saveStoredSubMilestones({ 'proj-verified-1': { m2: checkedStageSubs } }, mockStorage);
  const reloaded = loadStoredSubMilestones(mockStorage);
  const updatedResolved = resolveProjectRoadmap(
    {
      ...BASE_PROJECT,
      roadmap: SAMPLE_MILESTONES.map((m) => ({ ...m, subMilestones: undefined })),
    },
    { customSubMilestones: reloaded['proj-verified-1'] }
  );
  const targetStageAfter = updatedResolved.milestones.find((m) => m.id === 'm2')!;
  const afterBreakdown = summarizeSubMilestoneBreakdown(targetStageAfter.subMilestones);
  assert.equal(afterBreakdown.completed, 1);
  assert.equal(afterBreakdown.pending, 1);
  assert.equal(afterBreakdown.completionRatioPercent, 50);

  const progressHalf = resolveDynamicMilestoneProgress(targetStageAfter);
  const checkedAllSubs = checkedStageSubs.map((s) => ({ ...s, status: 'completed' as const }));
  const progressAll = resolveDynamicMilestoneProgress({
    ...targetStageAfter,
    subMilestones: checkedAllSubs,
  });
  assert.ok(progressAll.percent > progressHalf.percent);
});

test('computeCircularProgressGeometry clamps percentages and calculates exact SVG stroke dash offsets', async () => {
  const { computeCircularProgressGeometry } = await import('./projectRoadmap');

  const empty = computeCircularProgressGeometry(0, { size: 42, strokeWidth: 3.25 });
  assert.equal(empty.percent, 0);
  assert.equal(empty.size, 42);
  assert.equal(empty.center, 21);
  assert.equal(empty.radius, 19.375);
  assert.equal(empty.dashOffset, empty.circumference);

  const half = computeCircularProgressGeometry(50, { size: 40, strokeWidth: 4 });
  assert.equal(half.percent, 50);
  assert.equal(half.radius, 18);
  assert.ok(Math.abs(half.dashOffset - half.circumference / 2) < 0.01);

  const full = computeCircularProgressGeometry(142, { size: 42, strokeWidth: 3.25 });
  assert.equal(full.percent, 100);
  assert.equal(full.dashOffset, 0);

  const negative = computeCircularProgressGeometry(-15);
  assert.equal(negative.percent, 0);
  assert.equal(negative.dashOffset, negative.circumference);
});


