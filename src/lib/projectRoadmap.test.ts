import test from 'node:test';
import assert from 'node:assert/strict';
import type { CatalogProject, ProjectRoadmapMilestone } from '../types/vibeatlas';
import {
  ALL_ROADMAP_STATUSES,
  buildRoadmapTimelineNodes,
  DEFAULT_ROADMAP_PRIORITY,
  filterRoadmapMilestones,
  filterRoadmapMilestonesByStatuses,
  getNextRoadmapPriority,
  getNextRoadmapStatus,
  getRoadmapMilestoneCompletionPercent,
  isProjectRoadmapEligible,
  loadStoredProjectRoadmaps,
  resolveProjectRoadmap,
  resolveRoadmapMilestoneContext,
  resolveRoadmapMilestonePriority,
  resolveRoadmapMilestoneText,
  resolveRoadmapTimelineConnectorState,
  saveStoredProjectRoadmaps,
  sortRoadmapMilestones,
  toggleRoadmapStatusVisibility,
  validateRoadmapMilestoneInput,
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

  const flowNodes = buildRoadmapTimelineNodes(SAMPLE_MILESTONES, 'ko');
  assert.deepEqual(
    flowNodes.map((n) => ({
      id: n.id,
      stepNumber: n.stepNumber,
      connectorAfter: n.connectorAfter,
      completionPercent: n.completionPercent,
      priority: n.priority,
    })),
    [
      {
        id: 'm1',
        stepNumber: '01',
        connectorAfter: 'active',
        completionPercent: 100,
        priority: 'medium',
      },
      {
        id: 'm2',
        stepNumber: '02',
        connectorAfter: 'upcoming',
        completionPercent: 50,
        priority: 'medium',
      },
      {
        id: 'm3',
        stepNumber: '03',
        connectorAfter: 'none',
        completionPercent: 0,
        priority: 'medium',
      },
    ]
  );
  assert.equal(flowNodes[0]?.title, '코어 파일시스템 및 Git MCP 전송 계층');
});
