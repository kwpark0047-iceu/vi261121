import test from 'node:test';
import assert from 'node:assert/strict';
import type { CatalogProject } from '../types/vibeatlas.ts';
import {
  clampRollingIndex,
  getNextRollingIndex,
  selectRollingHeroProjects,
} from './heroShowcase.ts';

function makeProject(overrides: Partial<CatalogProject>): CatalogProject {
  return {
    id: 'p-default',
    slug: 'p-default',
    name: 'Default Project',
    tagline: 'Tagline',
    taglineKo: '태그라인',
    description: 'Description',
    descriptionKo: '설명',
    contentType: 'web_app',
    categories: ['Web Tool'],
    techStack: ['React'],
    developmentPlatform: 'cursor',
    hostingProvider: 'vercel',
    backendTech: 'supabase',
    country: 'KR',
    language: 'ko',
    license: 'MIT',
    pricingModel: 'free',
    verificationStatus: 'verified',
    provenanceSource: 'editorial_curated',
    liveDemoUrl: '',
    websiteUrl: '',
    githubRepo: '',
    githubUrl: '',
    thumbnailUrl: '',
    makerName: 'Maker',
    makerHandle: '@maker',
    ownerUid: 'u1',
    githubStars: 0,
    githubForks: 0,
    likesCount: 0,
    bookmarksCount: 0,
    lastSyncedAt: '',
    createdAtIso: '2026-11-01T00:00:00.000Z',
    updatedAtIso: '2026-11-01T00:00:00.000Z',
    isCuratedSeed: true,
    ...overrides,
  };
}

test('selectRollingHeroProjects prioritizes live user submissions and maker-submitted projects newest-first', () => {
  const projects: CatalogProject[] = [
    makeProject({
      id: 'seed-old',
      name: 'Seed Old',
      isCuratedSeed: true,
      provenanceSource: 'editorial_curated',
      createdAtIso: '2026-11-20T00:00:00.000Z',
    }),
    makeProject({
      id: 'maker-seed',
      name: 'Maker Seed',
      isCuratedSeed: true,
      provenanceSource: 'maker_submitted',
      createdAtIso: '2026-11-18T00:00:00.000Z',
    }),
    makeProject({
      id: 'live-older',
      name: 'Live Older',
      isCuratedSeed: false,
      provenanceSource: 'maker_submitted',
      createdAtIso: '2026-11-25T00:00:00.000Z',
    }),
    makeProject({
      id: 'live-newest',
      name: 'Live Newest',
      isCuratedSeed: false,
      provenanceSource: 'maker_submitted',
      createdAtIso: '2026-12-01T09:00:00.000Z',
    }),
  ];

  const selected = selectRollingHeroProjects(projects, 3);
  assert.deepEqual(
    selected.map((item) => item.project.id),
    ['live-newest', 'live-older', 'maker-seed']
  );
  assert.equal(selected[0]?.isLiveSubmission, true);
  assert.equal(selected[0]?.launchDateShort, '2026-12-01');
  assert.equal(selected[2]?.isLiveSubmission, false);
  assert.equal(selected[2]?.isMakerSubmitted, true);
});

test('selectRollingHeroProjects deduplicates by id and respects limit', () => {
  const dup = makeProject({ id: 'dup', name: 'Dup' });
  const other = makeProject({ id: 'other', name: 'Other' });
  const selected = selectRollingHeroProjects([dup, dup, other], 5);
  assert.equal(selected.length, 2);
});

test('getNextRollingIndex and clampRollingIndex wrap cleanly in both directions', () => {
  assert.equal(getNextRollingIndex(0, 5, 1), 1);
  assert.equal(getNextRollingIndex(4, 5, 1), 0);
  assert.equal(getNextRollingIndex(0, 5, -1), 4);
  assert.equal(getNextRollingIndex(0, 1, 1), 0);
  assert.equal(clampRollingIndex(-2, 5), 3);
  assert.equal(clampRollingIndex(7, 5), 2);
  assert.equal(clampRollingIndex(2, 0), 0);
});
