import test from 'node:test';
import assert from 'node:assert/strict';
import type { CatalogProject, ProjectRoadmapMilestone } from '../types/vibeatlas';
import {
  ALL_ROADMAP_STATUSES,
  applyRoadmapFilterDropdownSelection,
  buildRoadmapTimelineNodes,
  buildSubMilestoneDependencyGraph,
  DEFAULT_ROADMAP_PRIORITY,
  filterRoadmapMilestones,
  filterRoadmapMilestonesByStatuses,
  getNextRoadmapPriority,
  getNextRoadmapStatus,
  getRoadmapMilestoneCompletionPercent,
  isProjectRoadmapEligible,
  loadStoredMilestoneNotes,
  loadStoredProjectRoadmaps,
  loadStoredSubMilestones,
  mergeStageSubMilestones,
  resolveDynamicMilestoneProgress,
  resolveLocalizedSubMilestones,
  resolveMilestoneCompletionWindow,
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
  saveStoredProjectRoadmaps,
  saveStoredSubMilestones,
  sortRoadmapMilestones,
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




