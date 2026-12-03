import test from 'node:test';
import assert from 'node:assert/strict';
import type { CatalogProject, ProjectRoadmapMilestone } from '../types/vibeatlas';
import {
  buildRoadmapExportFilename,
  buildRoadmapExportPayload,
  formatRoadmapExportJson,
  formatRoadmapExportText,
  sanitizeRoadmapExportSlug,
  type RoadmapExportLabels,
} from './projectRoadmapExport';
import { summarizeRoadmapMilestones } from './projectRoadmap';

const SAMPLE_PROJECT: Pick<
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
> = {
  id: 'proj_browser_use',
  slug: 'browser-use',
  name: 'Browser Use',
  tagline: 'Make websites accessible for AI agents.',
  taglineKo: 'AI 에이전트가 웹사이트를 직접 조작할 수 있도록 돕는 오픈소스 도구입니다.',
  verificationStatus: 'verified',
  githubRepo: 'browser-use/browser-use',
  liveDemoUrl: 'https://browser-use.com',
  websiteUrl: 'https://browser-use.com',
  githubUrl: 'https://github.com/browser-use/browser-use',
};

const SAMPLE_MILESTONES: ProjectRoadmapMilestone[] = [
  {
    id: 'bu-rm-1',
    title: 'Core DOM Action Loop',
    titleKo: '핵심 DOM 제어 루프 출시',
    summary: 'Shipped multi-tab agent action engine.',
    summaryKo: '멀티 탭 에이전트 제어 엔진을 배포했습니다.',
    updateNote: 'Production telemetry verified at 99.4% task completion.',
    updateNoteKo: '실환경 작업 완료율 99.4% 검증 완료.',
    updatedAt: '2026-10-12',
    status: 'completed',
    priority: 'high',
    quarter: '2026 Q3',
    category: 'Core Engine',
    achievements: ['Released Playwright action runner v1'],
    achievementsKo: ['Playwright 액션 러너 v1 배포'],
    source: 'curated',
  },
  {
    id: 'bu-rm-2',
    title: 'Action Trace Replay',
    titleKo: '실행 트레이스 리플레이',
    summary: 'Record deterministic selectors and replay flows.',
    summaryKo: '결정론적 셀렉터 기록 및 리플레이 기능을 개발 중입니다.',
    status: 'in_progress',
    priority: 'high',
    quarter: '2026 Q4',
    targetDate: '2026-12-20',
    category: 'Developer Tools',
    linkUrl: 'https://github.com/browser-use/browser-use/milestones',
    subMilestones: [
      {
        id: 'bu-sub-1',
        title: 'Finalize JSON trace schema',
        titleKo: 'JSON 트레이스 스키마 확정',
        status: 'completed',
        source: 'curated',
      },
      {
        id: 'bu-sub-2',
        title: 'Harden SPA selector retries',
        titleKo: 'SPA 셀렉터 재시도 보강',
        status: 'pending',
        dependsOn: ['bu-sub-1'],
        source: 'curated',
      },
      {
        id: 'bu-sub-3',
        title: 'Add Playwright script export CLI',
        titleKo: 'Playwright 스크립트 내보내기 CLI 추가',
        status: 'pending',
        dependsOn: ['bu-sub-2'],
        source: 'curated',
      },
    ],
    source: 'curated',
  },
];

const EN_LABELS: RoadmapExportLabels = {
  statusLabels: {
    completed: 'Completed',
    in_progress: 'In Progress',
    planned: 'Planned',
  },
  priorityLabels: {
    high: 'High Priority',
    medium: 'Medium Priority',
    low: 'Low Priority',
  },
  roadmapTitle: 'Development Roadmap',
  completionPercentLabel: 'Completion',
  completionEstimateLabel: 'Completion Estimate',
  completionEstimateText: 'Est. 2026-12-20 · 18d left (1 remaining)',
  scopeLabel: 'Exported scope',
  scopeValueLabel: 'All (2)',
  exportedAtLabel: 'Exported at',
  milestonesHeading: 'Milestones',
  descriptionLabel: 'Overview',
  updateNoteLabel: 'Latest Update',
  achievementsLabel: 'Key Achievements',
  subTasksLabel: 'Sub-milestones',
  blockedLabel: 'Blocked',
  readyLabel: 'Ready',
  doneLabel: 'Done',
  requiresPrefix: 'Requires',
  linkLabel: 'Reference',
  emptyMilestonesLabel: 'No milestones match the selected filter.',
};

test('sanitizeRoadmapExportSlug and buildRoadmapExportFilename generate safe filenames', () => {
  assert.equal(sanitizeRoadmapExportSlug('  Browser Use (v2.1)! '), 'browser-use-v2-1');
  assert.equal(sanitizeRoadmapExportSlug('바이브 코딩 프로젝트'), 'project');

  assert.equal(
    buildRoadmapExportFilename(SAMPLE_PROJECT, 'json', '2026-12-02T08:30:00.000Z'),
    'browser-use-roadmap-2026-12-02.json'
  );
  assert.equal(
    buildRoadmapExportFilename(
      { id: 'p_kr', slug: '', name: '한글 프로젝트' },
      'txt',
      '2026-12-02T08:30:00.000Z'
    ),
    'project-roadmap-2026-12-02.txt'
  );
});

test('buildRoadmapExportPayload and formatRoadmapExportJson serialize milestones, dependencies, and status accurately', () => {
  const summary = summarizeRoadmapMilestones(SAMPLE_MILESTONES);
  const payload = buildRoadmapExportPayload({
    project: SAMPLE_PROJECT,
    milestones: SAMPLE_MILESTONES,
    summary,
    language: 'en',
    scope: 'all',
    statusLabels: EN_LABELS.statusLabels,
    priorityLabels: EN_LABELS.priorityLabels,
    exportedAtIso: '2026-12-02T08:30:00.000Z',
    nowMs: Date.parse('2026-12-02T08:30:00.000Z'),
  });

  assert.equal(payload.schemaVersion, '1.0');
  assert.equal(payload.project.name, 'Browser Use');
  assert.equal(payload.summary.completionPercent, 50);
  assert.equal(payload.milestones.length, 2);

  const stage2 = payload.milestones[1]!;
  assert.equal(stage2.stepNumber, '02');
  assert.equal(stage2.subMilestones.length, 3);
  assert.equal(stage2.subMilestones[1]?.isBlocked, false);
  assert.equal(stage2.subMilestones[2]?.isBlocked, true);
  assert.deepEqual(stage2.subMilestones[2]?.blockedByIds, ['bu-sub-2']);

  const parsed = JSON.parse(formatRoadmapExportJson(payload));
  assert.equal(parsed.project.slug, 'browser-use');
  assert.equal(parsed.milestones[0].updateNote, 'Production telemetry verified at 99.4% task completion.');
});

test('formatRoadmapExportText produces readable plain-text milestone report with Korean localization and dependency markers', () => {
  const summary = summarizeRoadmapMilestones(SAMPLE_MILESTONES);
  const payloadEn = buildRoadmapExportPayload({
    project: SAMPLE_PROJECT,
    milestones: SAMPLE_MILESTONES,
    summary,
    language: 'en',
    scope: 'all',
    statusLabels: EN_LABELS.statusLabels,
    priorityLabels: EN_LABELS.priorityLabels,
    exportedAtIso: '2026-12-02T08:30:00.000Z',
    nowMs: Date.parse('2026-12-02T08:30:00.000Z'),
  });

  const textEn = formatRoadmapExportText(payloadEn, EN_LABELS);
  assert.match(textEn, /Browser Use — Development Roadmap/);
  assert.match(textEn, /Completion: 50% \(1\/2\)/);
  assert.match(textEn, /\[01\] Core DOM Action Loop — Completed \(100%\)/);
  assert.match(textEn, /\[x\] #01 Finalize JSON trace schema \[Done\]/);
  assert.match(
    textEn,
    /\[ \] #02 Harden SPA selector retries \[Ready\] \(Requires: #01 Finalize JSON trace schema\)/
  );
  assert.match(
    textEn,
    /\[ \] #03 Add Playwright script export CLI \[Blocked\] \(Requires: #02 Harden SPA selector retries\)/
  );

  const koLabels: RoadmapExportLabels = {
    ...EN_LABELS,
    statusLabels: { completed: '완료', in_progress: '진행 중', planned: '예정' },
    priorityLabels: { high: '높음', medium: '보통', low: '낮음' },
    roadmapTitle: '개발 로드맵',
    blockedLabel: '선행 대기',
    readyLabel: '진행 가능',
    doneLabel: '완료',
    requiresPrefix: '선행 필수',
  };
  const payloadKo = buildRoadmapExportPayload({
    project: SAMPLE_PROJECT,
    milestones: SAMPLE_MILESTONES,
    summary,
    language: 'ko',
    scope: 'all',
    statusLabels: koLabels.statusLabels,
    priorityLabels: koLabels.priorityLabels,
    exportedAtIso: '2026-12-02T08:30:00.000Z',
    nowMs: Date.parse('2026-12-02T08:30:00.000Z'),
  });

  const textKo = formatRoadmapExportText(payloadKo, koLabels);
  assert.match(textKo, /핵심 DOM 제어 루프 출시 — 완료 \(100%\)/);
  assert.match(textKo, /Playwright 스크립트 내보내기 CLI 추가 \[선행 대기\]/);

  const withDeliverable: ProjectRoadmapMilestone[] = [
    {
      ...SAMPLE_MILESTONES[0]!,
      subMilestones: [
        {
          id: 'deliv-json',
          title: 'OpenAPI Telemetry Schema',
          kind: 'deliverable',
          deliverableSpec: 'JSON schema v1.2 validated in CI',
          status: 'completed',
          source: 'maker',
        },
      ],
    },
  ];
  const delivPayload = buildRoadmapExportPayload({
    project: SAMPLE_PROJECT,
    milestones: withDeliverable,
    summary: summarizeRoadmapMilestones(withDeliverable),
    language: 'en',
    scope: 'all',
    statusLabels: EN_LABELS.statusLabels,
    priorityLabels: EN_LABELS.priorityLabels,
  });
  assert.equal(delivPayload.milestones[0]?.subMilestones[0]?.kind, 'deliverable');
  assert.equal(
    delivPayload.milestones[0]?.subMilestones[0]?.deliverableSpec,
    'JSON schema v1.2 validated in CI'
  );
  const delivText = formatRoadmapExportText(delivPayload, EN_LABELS);
  assert.match(
    delivText,
    /\[x\] #01 \[Deliverable\] OpenAPI Telemetry Schema \[Done\] — JSON schema v1\.2 validated in CI/
  );
});

