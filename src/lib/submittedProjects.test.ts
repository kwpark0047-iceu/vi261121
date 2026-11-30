import test from 'node:test';
import assert from 'node:assert/strict';
import type { CatalogProject } from '../types/vibeatlas';
import { isRegisteredSiteProject, selectRegisteredSiteProjects } from './submittedProjects';

function makeProject(overrides: Partial<CatalogProject> = {}): CatalogProject {
  return {
    id: 'proj_1',
    slug: 'sample-project',
    name: 'Sample Project',
    tagline: 'A registered community AI tool',
    taglineKo: '커뮤니티에 등록된 AI 도구',
    description: 'Full description for registered project testing.',
    descriptionKo: '등록 프로젝트 테스트를 위한 상세 설명입니다.',
    contentType: 'web_app',
    categories: ['Web Tool'],
    techStack: ['React', 'TypeScript'],
    developmentPlatform: 'cursor',
    hostingProvider: 'vercel',
    backendTech: 'firebase',
    country: 'KR',
    language: 'ko',
    license: 'MIT',
    pricingModel: 'free',
    verificationStatus: 'unverified',
    provenanceSource: 'maker_submitted',
    liveDemoUrl: 'https://demo.example.com',
    websiteUrl: '',
    githubRepo: 'owner/repo',
    githubUrl: 'https://github.com/owner/repo',
    thumbnailUrl: '',
    makerName: 'Tester',
    makerHandle: '@tester',
    ownerUid: 'user_1',
    githubStars: 12,
    githubForks: 2,
    likesCount: 4,
    bookmarksCount: 2,
    lastSyncedAt: '2026-11-29T00:00:00.000Z',
    createdAtIso: '2026-11-29T00:00:00.000Z',
    updatedAtIso: '2026-11-29T01:00:00.000Z',
    isCuratedSeed: false,
    ...overrides,
  };
}

test('isRegisteredSiteProject includes only live site-registered projects (isCuratedSeed === false)', () => {
  assert.equal(isRegisteredSiteProject(makeProject({ isCuratedSeed: false })), true);
  assert.equal(
    isRegisteredSiteProject(makeProject({ isCuratedSeed: false, provenanceSource: 'github_sync' })),
    true
  );
  assert.equal(
    isRegisteredSiteProject(makeProject({ isCuratedSeed: true, provenanceSource: 'maker_submitted' })),
    false
  );
  assert.equal(isRegisteredSiteProject(makeProject({ isCuratedSeed: undefined })), false);
  assert.equal(isRegisteredSiteProject(null), false);
});

test('selectRegisteredSiteProjects excludes curated seeds and returns all registered entries without pagination cutoff', () => {
  const registeredList = Array.from({ length: 14 }, (_, idx) =>
    makeProject({
      id: `proj_${idx + 1}`,
      slug: `proj-${idx + 1}`,
      name: `Registered App ${idx + 1}`,
      contentType: idx % 2 === 0 ? 'web_app' : 'ai_agent',
      likesCount: idx,
      bookmarksCount: idx + 1,
      liveDemoUrl: idx % 3 === 0 ? 'https://app.example.com' : '',
      createdAtIso: new Date(Date.UTC(2026, 10, idx + 1)).toISOString(),
      updatedAtIso: new Date(Date.UTC(2026, 10, idx + 1)).toISOString(),
      isCuratedSeed: false,
    })
  );

  const curatedSeeds = [
    makeProject({ id: 'seed_1', slug: 'seed-1', name: 'Seed Maker Submitted', isCuratedSeed: true }),
    makeProject({
      id: 'seed_2',
      slug: 'seed-2',
      name: 'Seed Editorial',
      provenanceSource: 'editorial_curated',
      isCuratedSeed: true,
    }),
  ];

  const result = selectRegisteredSiteProjects([...curatedSeeds, ...registeredList]);
  assert.equal(result.totalRegistered, 14);
  assert.equal(result.items.length, 14);
  assert.equal(result.items.some((p) => p.id.startsWith('seed_')), false);
  assert.equal(result.items[0].id, 'proj_14');
  assert.equal(result.typeCounts.all, 14);
  assert.equal(result.typeCounts.web_app, 7);
  assert.equal(result.typeCounts.ai_agent, 7);
  assert.equal(result.demoReadyCount, 5);
});

test('selectRegisteredSiteProjects filters by query, content type, and sorts properly', () => {
  const p1 = makeProject({
    id: 'p1',
    slug: 'alpha-agent',
    name: 'Alpha Agent',
    contentType: 'ai_agent',
    likesCount: 5,
    bookmarksCount: 10,
    githubStars: 20,
    isCuratedSeed: false,
  });
  const p2 = makeProject({
    id: 'p2',
    slug: 'beta-agent',
    name: 'Beta Agent',
    taglineKo: '초고속 스튜디오 워크플로 도구',
    contentType: 'ai_agent',
    likesCount: 15,
    bookmarksCount: 3,
    githubStars: 50,
    isCuratedSeed: false,
  });
  const p3 = makeProject({
    id: 'p3',
    slug: 'gamma-web',
    name: 'Gamma Web',
    contentType: 'web_app',
    likesCount: 99,
    bookmarksCount: 99,
    isCuratedSeed: false,
  });

  const byTypeAndLikes = selectRegisteredSiteProjects([p1, p2, p3], {
    type: 'ai_agent',
    sort: 'most_liked',
  });
  assert.deepEqual(
    byTypeAndLikes.items.map((p) => p.id),
    ['p2', 'p1']
  );

  const byQuery = selectRegisteredSiteProjects([p1, p2, p3], {
    q: '워크플로',
    sort: 'most_bookmarked',
  });
  assert.deepEqual(
    byQuery.items.map((p) => p.id),
    ['p2']
  );
});
