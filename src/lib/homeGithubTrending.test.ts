import test from 'node:test';
import assert from 'node:assert/strict';
import type { CatalogProject, GitHubAiTrendingRepo } from '../types/vibeatlas';
import { GitHubApiClientError } from './githubApiClient';
import {
  classifyAiTrendingError,
  formatAiTrendingSyncLabel,
  selectTopAiTrendingRepos,
} from './homeGithubTrending';

function makeRepo(overrides: Partial<GitHubAiTrendingRepo> & { id: number; fullName: string }): GitHubAiTrendingRepo {
  return {
    rank: 1,
    name: overrides.fullName.split('/')[1] || overrides.fullName,
    ownerLogin: overrides.fullName.split('/')[0] || 'org',
    ownerAvatarUrl: '',
    description: 'AI repo description',
    htmlUrl: `https://github.com/${overrides.fullName}`,
    homepage: '',
    stars: 1000,
    forks: 100,
    openIssues: 10,
    language: 'Python',
    license: 'MIT',
    topics: ['ai', 'llm'],
    createdAt: '2026-01-01T00:00:00Z',
    pushedAt: '2026-11-28T00:00:00Z',
    dailyStars: 50,
    dailyRateSource: 'daily_velocity_rate',
    ...overrides,
  };
}

test('selectTopAiTrendingRepos returns strictly top 5 ranked by dailyStars then stars and deduplicates', () => {
  const input: GitHubAiTrendingRepo[] = [
    makeRepo({ id: 1, fullName: 'org/alpha', dailyStars: 120, stars: 5000, topics: ['agents', 'ai', 'python', 'extra'] }),
    makeRepo({ id: 2, fullName: 'org/beta', dailyStars: 450, stars: 9000 }),
    makeRepo({ id: 3, fullName: 'org/gamma', dailyStars: 300, stars: 15000 }),
    makeRepo({ id: 4, fullName: 'org/delta', dailyStars: 300, stars: 22000 }),
    makeRepo({ id: 5, fullName: 'org/epsilon', dailyStars: 80, stars: 4000 }),
    makeRepo({ id: 6, fullName: 'org/zeta', dailyStars: 210, stars: 7000 }),
    // Duplicate with higher dailyStars should replace lower one
    makeRepo({ id: 7, fullName: 'ORG/alpha', dailyStars: 500, stars: 5200, topics: ['mcp', 'ai'] }),
  ];

  const top5 = selectTopAiTrendingRepos(input, { limit: 5 });
  assert.equal(top5.length, 5);
  assert.deepEqual(
    top5.map((r) => [r.rank, r.fullName, r.dailyStars]),
    [
      [1, 'ORG/alpha', 500],
      [2, 'org/beta', 450],
      [3, 'org/delta', 300],
      [4, 'org/gamma', 300],
      [5, 'org/zeta', 210],
    ]
  );
  // Prioritizes 'ai' first and limits topics to 3
  assert.deepEqual(top5[0]?.displayTopics, ['ai', 'mcp']);
});

test('selectTopAiTrendingRepos matches catalog project by githubRepo slug', () => {
  const catalog: CatalogProject[] = [
    {
      id: 'p1',
      slug: 'browser-use',
      name: 'Browser Use',
      tagline: 'Make websites accessible for AI agents',
      taglineKo: 'AI 에이전트를 위한 웹 브라우저',
      description: 'desc',
      descriptionKo: 'descKo',
      contentType: 'ai_agent',
      categories: ['AI Agent'],
      techStack: ['Python'],
      developmentPlatform: 'custom',
      hostingProvider: 'self_hosted',
      backendTech: 'none',
      country: 'US',
      language: 'en',
      license: 'MIT',
      pricingModel: 'open_source',
      verificationStatus: 'verified',
      provenanceSource: 'github_sync',
      liveDemoUrl: '',
      websiteUrl: '',
      githubRepo: 'browser-use/browser-use',
      githubUrl: 'https://github.com/browser-use/browser-use',
      thumbnailUrl: '',
      makerName: 'Gregor',
      makerHandle: '@gregpr07',
      ownerUid: 'seed',
      githubStars: 52000,
      githubForks: 5400,
      likesCount: 10,
      bookmarksCount: 5,
      lastSyncedAt: '2026-11-28T00:00:00Z',
      createdAtIso: '2026-11-01T00:00:00Z',
      updatedAtIso: '2026-11-28T00:00:00Z',
    },
  ];

  const entries = selectTopAiTrendingRepos(
    [makeRepo({ id: 9, fullName: 'Browser-Use/Browser-Use', dailyStars: 380, stars: 52100 })],
    { catalogProjects: catalog }
  );
  assert.equal(entries[0]?.matchedCatalogProject?.id, 'p1');
});

test('classifyAiTrendingError distinguishes DATA_UNAVAILABLE, RATE_LIMITED, and generic errors', () => {
  const unavailable = classifyAiTrendingError(
    new GitHubApiClientError('Data unavailable', 503, null, 'DATA_UNAVAILABLE')
  );
  assert.equal(unavailable.kind, 'unavailable');
  assert.equal(unavailable.message, 'Data unavailable');

  const rateLimited = classifyAiTrendingError(
    new GitHubApiClientError('Rate limit reached', 429, '2026-11-28T06:30:00Z', 'RATE_LIMITED')
  );
  assert.equal(rateLimited.kind, 'rate_limited');
  assert.equal(rateLimited.resetAtIso, '2026-11-28T06:30:00Z');

  const generic = classifyAiTrendingError(new Error('Network offline'));
  assert.equal(generic.kind, 'error');
  assert.equal(generic.message, 'Network offline');
});

test('formatAiTrendingSyncLabel formats valid ISO timestamps into UTC label and rejects invalid values', () => {
  assert.equal(formatAiTrendingSyncLabel('2026-11-28T05:45:12.000Z'), '2026-11-28 05:45 UTC');
  assert.equal(formatAiTrendingSyncLabel('not-a-date'), '');
  assert.equal(formatAiTrendingSyncLabel(''), '');
});
