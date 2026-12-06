import assert from 'node:assert/strict';
import test from 'node:test';
import { CONTENT_TYPE_LABELS, PROJECT_CATEGORY_LABELS } from '../data/i18n.ts';
import type { CatalogProject } from '../types/vibeatlas.ts';
import {
  resolveCategoryBadgeLabel,
  resolveProjectCategoryBadges,
} from './projectCategoryBadges.ts';

function makeProject(overrides: Partial<CatalogProject> = {}): CatalogProject {
  return {
    id: 'test-proj',
    slug: 'test-proj',
    name: 'Test Project',
    tagline: 'Test tagline',
    taglineKo: '테스트 소개',
    description: 'Test description',
    descriptionKo: '테스트 설명',
    contentType: 'web_app',
    categories: [],
    techStack: ['TypeScript'],
    developmentPlatform: 'cursor',
    hostingProvider: 'vercel',
    backendTech: 'supabase',
    country: 'KR',
    language: 'ko',
    license: 'MIT',
    pricingModel: 'open_source',
    verificationStatus: 'verified',
    provenanceSource: 'github_sync',
    liveDemoUrl: '',
    websiteUrl: '',
    githubRepo: 'owner/repo',
    githubUrl: 'https://github.com/owner/repo',
    thumbnailUrl: '',
    makerName: 'Maker',
    makerHandle: '@maker',
    ownerUid: 'u1',
    githubStars: 120,
    githubForks: 12,
    likesCount: 5,
    bookmarksCount: 3,
    lastSyncedAt: '2026-12-01T00:00:00.000Z',
    createdAtIso: '2026-11-01T00:00:00.000Z',
    updatedAtIso: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

test('maps MCP, Agent, and CLI tags to canonical dynamic category visual badges', () => {
  const project = makeProject({
    contentType: 'mcp_server',
    categories: ['MCP', 'Agent', 'CLI Tool', 'Protocol'],
  });

  const badges = resolveProjectCategoryBadges(project, 5);
  assert.deepEqual(
    badges.map((b) => ({
      id: b.id,
      canonical: b.canonicalCategory,
      icon: b.icon,
      tone: b.tone,
      primary: b.isPrimary,
    })),
    [
      { id: 'mcp-server', canonical: 'MCP Server', icon: 'plug', tone: 'violet', primary: true },
      { id: 'ai-agent', canonical: 'AI Agent', icon: 'bot', tone: 'indigo', primary: true },
      { id: 'cli-tool', canonical: 'CLI Tool', icon: 'terminal', tone: 'slate', primary: true },
    ]
  );
});

test('recognizes AI Tool tags and ai_tool contentType with dedicated AI Tool badge', () => {
  const project = makeProject({
    contentType: 'ai_tool',
    categories: ['AI Tools', 'Workflow', 'RAG'],
  });

  const badges = resolveProjectCategoryBadges(project, 5);
  assert.equal(badges[0]?.id, 'ai-tool');
  assert.equal(badges[0]?.isAiToolAlias, true);
  assert.equal(badges[0]?.icon, 'wand');
  assert.equal(badges[0]?.tone, 'sky');
  assert.equal(
    resolveCategoryBadgeLabel(badges[0]!, 'en', PROJECT_CATEGORY_LABELS, CONTENT_TYPE_LABELS),
    'AI Tool'
  );
  assert.equal(
    resolveCategoryBadgeLabel(badges[0]!, 'ko', PROJECT_CATEGORY_LABELS, CONTENT_TYPE_LABELS),
    'AI 툴'
  );
  assert.equal(
    resolveCategoryBadgeLabel(badges[0]!, 'zh', PROJECT_CATEGORY_LABELS, CONTENT_TYPE_LABELS),
    'AI 工具'
  );
  assert.equal(
    resolveCategoryBadgeLabel(badges[0]!, 'ja', PROJECT_CATEGORY_LABELS, CONTENT_TYPE_LABELS),
    'AI ツール'
  );
});

test('deduplicates repeated aliases and prioritizes canonical categories over custom tags', () => {
  const project = makeProject({
    contentType: 'ai_agent',
    categories: ['Security', 'Autonomous-Agent', 'AI Agent', 'MCP-Server'],
  });

  const badges = resolveProjectCategoryBadges(project, 4);
  assert.deepEqual(
    badges.map((b) => b.id),
    ['ai-agent', 'mcp-server', 'security']
  );
  assert.equal(badges[2]?.icon, 'shield');
  assert.equal(badges[2]?.tone, 'emerald');
  assert.equal(badges[2]?.isPrimary, false);
});

test('falls back to contentType implied category when categories array is empty', () => {
  const project = makeProject({
    contentType: 'mobile_app',
    categories: [],
  });

  const badges = resolveProjectCategoryBadges(project, 5);
  assert.equal(badges.length, 1);
  assert.equal(badges[0]?.canonicalCategory, 'Mobile App');
  assert.equal(badges[0]?.icon, 'smartphone');
  assert.equal(badges[0]?.tone, 'teal');
});
