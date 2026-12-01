import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isSafeHttpUrl,
  validateProjectSubmissionInput,
  type ProjectSubmissionInput,
} from './validation.ts';

function createValidInput(): ProjectSubmissionInput {
  return {
    slug: 'vibeatlas-mcp-ab12',
    name: 'VibeAtlas MCP Bridge',
    tagline: 'Verified MCP server bridge for Korean and English tooling.',
    taglineKo: '한영 도구 연동을 위한 검증된 MCP 서버 브리지',
    description:
      'A production-ready MCP bridge exposing safe filesystem and Postgres read queries for coding agents.',
    descriptionKo: '',
    contentType: 'mcp_server',
    categories: ['MCP', 'Developer Tools'],
    techStack: ['TypeScript', 'Node.js'],
    developmentPlatform: 'claude_code',
    hostingProvider: 'vercel',
    backendTech: 'postgresql',
    country: 'KR',
    language: 'bilingual',
    license: 'MIT',
    pricingModel: 'open_source',
    liveDemoUrl: 'https://demo.example.com',
    websiteUrl: 'https://example.com',
    githubUrl: 'https://github.com/example/vibeatlas-mcp',
    makerName: 'Seoul Builder',
    makerHandle: '@seoulbuilder',
  };
}

test('isSafeHttpUrl permits empty or http/https URLs and rejects malformed or unsafe schemes', () => {
  assert.equal(isSafeHttpUrl(''), true);
  assert.equal(isSafeHttpUrl('https://vibeatlas.dev/demo'), true);
  assert.equal(isSafeHttpUrl('http://localhost:3000'), true);
  assert.equal(isSafeHttpUrl('not-a-valid-url'), false);
  assert.equal(isSafeHttpUrl('https://missing-tld'), false);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('ftp://files.example.com'), false);
});

test('validateProjectSubmissionInput passes for valid submission input', () => {
  const result = validateProjectSubmissionInput(createValidInput(), 'en');
  assert.equal(result.success, true);
});

test('validateProjectSubmissionInput flags missing required fields and malformed URLs', () => {
  const invalid: ProjectSubmissionInput = {
    ...createValidInput(),
    name: '',
    tagline: 'Hi',
    description: 'Too short',
    categories: [],
    country: '1',
    license: '',
    liveDemoUrl: 'not-a-url',
    websiteUrl: 'javascript:alert(1)',
    githubUrl: 'github.com/missing-scheme',
    makerName: '',
  };

  const result = validateProjectSubmissionInput(invalid, 'en');
  assert.equal(result.success, false);
  if (!result.success) {
    assert.ok(result.fieldErrors.name);
    assert.ok(result.fieldErrors.tagline);
    assert.ok(result.fieldErrors.description);
    assert.ok(result.fieldErrors.categories);
    assert.ok(result.fieldErrors.country);
    assert.ok(result.fieldErrors.license);
    assert.ok(result.fieldErrors.liveDemoUrl);
    assert.ok(result.fieldErrors.websiteUrl);
    assert.ok(result.fieldErrors.githubUrl);
    assert.ok(result.fieldErrors.makerName);
    assert.ok(result.summaryMessage.length > 0);
  }
});

test('validateProjectSubmissionInput enforces max categories and techStack limits with Korean copy', () => {
  const result = validateProjectSubmissionInput(
    {
      ...createValidInput(),
      categories: ['A', 'B', 'C', 'D', 'E', 'F', 'G'],
      techStack: Array.from({ length: 13 }, (_, i) => `Tech${i + 1}`),
    },
    'ko'
  );
  assert.equal(result.success, false);
  if (!result.success) {
    assert.match(result.fieldErrors.categories || '', /최대 6개/);
    assert.match(result.fieldErrors.techStack || '', /최대 12개/);
  }
});

test('validateProjectSubmissionInput emits localized error copy for zh and ja', () => {
  const zhResult = validateProjectSubmissionInput(
    { ...createValidInput(), name: '' },
    'zh'
  );
  assert.equal(zhResult.success, false);
  if (!zhResult.success) {
    assert.match(zhResult.fieldErrors.name || '', /项目名称/);
  }

  const jaResult = validateProjectSubmissionInput(
    { ...createValidInput(), name: '' },
    'ja'
  );
  assert.equal(jaResult.success, false);
  if (!jaResult.success) {
    assert.match(jaResult.fieldErrors.name || '', /プロジェクト名/);
  }
});

test('validateProjectSubmissionInput accepts uploaded project image paths and rejects unsafe thumbnail URLs', () => {
  const withUploaded = validateProjectSubmissionInput(
    {
      ...createValidInput(),
      thumbnailUrl: '/uploads/projects/proj-0123456789abcdef01234567.webp',
    },
    'ko'
  );
  assert.equal(withUploaded.success, true);
  if (withUploaded.success) {
    assert.equal(
      withUploaded.data.thumbnailUrl,
      '/uploads/projects/proj-0123456789abcdef01234567.webp'
    );
  }

  const withUnsafeThumb = validateProjectSubmissionInput(
    {
      ...createValidInput(),
      thumbnailUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    },
    'ko'
  );
  assert.equal(withUnsafeThumb.success, false);
  if (!withUnsafeThumb.success) {
    assert.ok(withUnsafeThumb.fieldErrors.thumbnailUrl);
  }
});


