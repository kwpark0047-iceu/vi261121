import test from 'node:test';
import assert from 'node:assert/strict';
import type { CatalogProject, ProjectRoadmapMilestone } from '../types/vibeatlas';
import {
  filterRoadmapMilestones,
  getNextRoadmapStatus,
  isProjectRoadmapEligible,
  loadStoredProjectRoadmaps,
  resolveProjectRoadmap,
  resolveRoadmapMilestoneText,
  saveStoredProjectRoadmaps,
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
