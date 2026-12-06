import test from 'node:test';
import assert from 'node:assert/strict';
import type { CatalogProject } from '../types/vibeatlas';
import {
  HOME_CATEGORY_FILTERS,
  buildDiscoverPatchForHomeCategory,
  buildHomeSpotlightPool,
  computeHomeCategoryCounts,
  filterHomeSpotlightProjects,
  matchesHomeCategoryFilter,
} from './homeCategoryFilter';

function makeProject(overrides: Partial<CatalogProject> = {}): CatalogProject {
  return {
    id: overrides.id ?? 'p-1',
    slug: overrides.slug ?? 'project-1',
    name: overrides.name ?? 'Sample Project',
    tagline: overrides.tagline ?? 'Sample tagline',
    taglineKo: overrides.taglineKo ?? '샘플 소개',
    description: overrides.description ?? 'Sample description',
    descriptionKo: overrides.descriptionKo ?? '샘플 설명',
    contentType: overrides.contentType ?? 'web_app',
    categories: overrides.categories ?? [],
    techStack: overrides.techStack ?? ['TypeScript'],
    developmentPlatform: overrides.developmentPlatform ?? 'cursor',
    hostingProvider: overrides.hostingProvider ?? 'vercel',
    backendTech: overrides.backendTech ?? 'supabase',
    country: overrides.country ?? 'US',
    language: overrides.language ?? 'en',
    license: overrides.license ?? 'MIT',
    pricingModel: overrides.pricingModel ?? 'free',
    verificationStatus: overrides.verificationStatus ?? 'verified',
    provenanceSource: overrides.provenanceSource ?? 'editorial_curated',
    liveDemoUrl: overrides.liveDemoUrl ?? '',
    websiteUrl: overrides.websiteUrl ?? '',
    githubRepo: overrides.githubRepo ?? '',
    githubUrl: overrides.githubUrl ?? '',
    thumbnailUrl: overrides.thumbnailUrl ?? '',
    makerName: overrides.makerName ?? 'Maker',
    makerHandle: overrides.makerHandle ?? '@maker',
    ownerUid: overrides.ownerUid ?? 'u1',
    githubStars: overrides.githubStars ?? 0,
    githubForks: overrides.githubForks ?? 0,
    likesCount: overrides.likesCount ?? 10,
    bookmarksCount: overrides.bookmarksCount ?? 5,
    lastSyncedAt: overrides.lastSyncedAt ?? '2026-12-01T00:00:00Z',
    createdAtIso: overrides.createdAtIso ?? '2026-12-01T00:00:00Z',
    updatedAtIso: overrides.updatedAtIso ?? '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

test('HOME_CATEGORY_FILTERS surfaces All, Agent, AI Tool, and MCP Server first', () => {
  const firstFour = HOME_CATEGORY_FILTERS.slice(0, 4).map((c) => c.id);
  assert.deepEqual(firstFour, ['all', 'ai_agent', 'ai_tool', 'mcp_server']);
});

test('matchesHomeCategoryFilter accurately classifies Agent, AI Tool, MCP Server, Open Source, and K-Makers', () => {
  const agentProj = makeProject({
    id: 'agent-1',
    contentType: 'ai_agent',
    categories: ['Developer Tools'],
  });
  const aiToolProj = makeProject({
    id: 'tool-1',
    contentType: 'web_app',
    categories: ['AI Tools'],
  });
  const mcpProj = makeProject({
    id: 'mcp-1',
    contentType: 'mcp_server',
    categories: ['MCP Server'],
  });
  const ossKrProj = makeProject({
    id: 'kr-oss-1',
    contentType: 'web_app',
    country: 'KR',
    pricingModel: 'open_source',
    githubRepo: 'maker/kr-oss',
  });

  assert.equal(matchesHomeCategoryFilter(agentProj, 'ai_agent'), true);
  assert.equal(matchesHomeCategoryFilter(agentProj, 'mcp_server'), false);

  assert.equal(matchesHomeCategoryFilter(aiToolProj, 'ai_tool'), true);
  assert.equal(matchesHomeCategoryFilter(aiToolProj, 'ai_agent'), false);

  assert.equal(matchesHomeCategoryFilter(mcpProj, 'mcp_server'), true);
  assert.equal(matchesHomeCategoryFilter(mcpProj, 'ai_tool'), false);

  assert.equal(matchesHomeCategoryFilter(ossKrProj, 'open_source'), true);
  assert.equal(matchesHomeCategoryFilter(ossKrProj, 'korean_builders'), true);
});

test('computeHomeCategoryCounts and filterHomeSpotlightProjects compute accurate counts and slices', () => {
  const catalog = [
    makeProject({ id: '1', contentType: 'ai_agent', githubStars: 120, githubRepo: 'a/1', pricingModel: 'open_source' }),
    makeProject({ id: '2', contentType: 'mcp_server', githubStars: 300, githubRepo: 'a/2', pricingModel: 'open_source' }),
    makeProject({ id: '3', contentType: 'ai_tool', likesCount: 90 }),
    makeProject({ id: '4', contentType: 'ai_tool', likesCount: 40 }),
    makeProject({ id: '5', contentType: 'web_app', country: 'KR', categories: ['CLI Tool'] }),
  ];

  const ossPool = buildHomeSpotlightPool(catalog, 'oss');
  assert.equal(ossPool.length, 2);
  assert.equal(ossPool[0].id, '2');

  const counts = computeHomeCategoryCounts(catalog);
  assert.equal(counts.all, 5);
  assert.equal(counts.ai_agent, 1);
  assert.equal(counts.mcp_server, 1);
  assert.equal(counts.ai_tool, 2);
  assert.equal(counts.cli_tool, 1);
  assert.equal(counts.korean_builders, 1);

  const filteredTools = filterHomeSpotlightProjects(catalog, 'ai_tool', 1);
  assert.equal(filteredTools.totalMatched, 2);
  assert.equal(filteredTools.items.length, 1);
});

test('buildDiscoverPatchForHomeCategory maps categories to valid SearchFilters patches', () => {
  assert.deepEqual(buildDiscoverPatchForHomeCategory('ai_agent'), {
    type: 'all',
    category: 'AI Agent',
    page: 1,
  });
  assert.deepEqual(buildDiscoverPatchForHomeCategory('ai_tool'), {
    type: 'ai_tool',
    category: 'all',
    page: 1,
  });
  assert.deepEqual(buildDiscoverPatchForHomeCategory('mcp_server'), {
    type: 'all',
    category: 'MCP Server',
    page: 1,
  });
  assert.deepEqual(buildDiscoverPatchForHomeCategory('korean_builders'), {
    country: 'KR',
    type: 'all',
    category: 'all',
    page: 1,
  });
});
