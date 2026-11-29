import test from 'node:test';
import assert from 'node:assert/strict';
import type { GitHubRepoMetadata } from '../types/vibeatlas';
import {
  buildLanguageDistribution,
  formatByteCount,
  getLanguageColor,
  parseGitHubLanguagesMap,
} from './languageDistribution';

function makeMeta(overrides: Partial<GitHubRepoMetadata> = {}): GitHubRepoMetadata {
  return {
    fullName: 'acme/ai-toolkit',
    name: 'ai-toolkit',
    description: 'AI developer toolkit',
    homepage: '',
    htmlUrl: 'https://github.com/acme/ai-toolkit',
    stars: 4200,
    forks: 310,
    openIssues: 12,
    watchers: 95,
    contributorsCount: 44,
    defaultBranch: 'main',
    archived: false,
    license: 'MIT',
    language: 'TypeScript',
    topics: ['ai'],
    ownerLogin: 'acme',
    pushedAt: '2026-11-28T00:00:00Z',
    fetchedAt: '2026-11-29T00:00:00Z',
    ...overrides,
  };
}

test('formatByteCount formats B, KB, and MB cleanly', () => {
  assert.equal(formatByteCount(0), '0 B');
  assert.equal(formatByteCount(512), '512 B');
  assert.equal(formatByteCount(1536), '1.5 KB');
  assert.equal(formatByteCount(250 * 1024), '250 KB');
  assert.equal(formatByteCount(1.5 * 1024 * 1024), '1.5 MB');
  assert.equal(formatByteCount(12.4 * 1024 * 1024), '12.4 MB');
});

test('parseGitHubLanguagesMap sanitizes valid entries and preserves empty objects', () => {
  assert.equal(parseGitHubLanguagesMap(null), null);
  assert.equal(parseGitHubLanguagesMap([]), null);
  assert.deepEqual(parseGitHubLanguagesMap({}), {});
  assert.deepEqual(
    parseGitHubLanguagesMap({
      TypeScript: 120000,
      ' Python ': 45000.6,
      InvalidNaN: Number.NaN,
      ZeroLang: 0,
      NegLang: -10,
      StringLang: '500',
    }),
    {
      TypeScript: 120000,
      Python: 45001,
    }
  );
});

test('buildLanguageDistribution returns no_repo when project has no GitHub slug', () => {
  const result = buildLanguageDistribution({
    githubRepo: '',
    repoMetadata: null,
  });
  assert.equal(result.status, 'no_repo');
  assert.deepEqual(result.items, []);
  assert.equal(result.totalBytes, 0);
});

test('buildLanguageDistribution returns unavailable when languages metadata is missing or null', () => {
  const missing = buildLanguageDistribution({
    githubRepo: 'acme/ai-toolkit',
    repoMetadata: makeMeta({ languages: undefined, language: 'Rust' }),
  });
  assert.equal(missing.status, 'unavailable');
  assert.equal(missing.primaryLanguage, 'Rust');
  assert.deepEqual(missing.items, []);

  const nulled = buildLanguageDistribution({
    githubRepo: 'acme/ai-toolkit',
    repoMetadata: makeMeta({ languages: null, language: 'Python' }),
  });
  assert.equal(nulled.status, 'unavailable');
  assert.equal(nulled.primaryLanguage, 'Python');
});

test('buildLanguageDistribution returns empty when repository has 0 code bytes', () => {
  const result = buildLanguageDistribution({
    githubRepo: 'acme/docs-only',
    repoMetadata: makeMeta({ languages: {}, language: '' }),
  });
  assert.equal(result.status, 'empty');
  assert.equal(result.languageCount, 0);
  assert.deepEqual(result.items, []);
});

test('buildLanguageDistribution sorts descending and computes accurate percentages', () => {
  const result = buildLanguageDistribution({
    githubRepo: 'acme/ai-toolkit',
    repoMetadata: makeMeta({
      languages: {
        Shell: 5000,
        TypeScript: 65000,
        Python: 30000,
      },
    }),
  });
  assert.equal(result.status, 'ready');
  assert.equal(result.totalBytes, 100000);
  assert.equal(result.languageCount, 3);
  assert.equal(result.primaryLanguage, 'TypeScript');
  assert.deepEqual(
    result.items.map((item) => [item.name, item.percentage, item.isOther]),
    [
      ['TypeScript', 65, false],
      ['Python', 30, false],
      ['Shell', 5, false],
    ]
  );
  assert.equal(result.items[0].color, getLanguageColor('TypeScript'));
});

test('buildLanguageDistribution groups overflow tail into localized Other bucket when exceeding maxItems', () => {
  const result = buildLanguageDistribution({
    githubRepo: 'acme/polyglot',
    maxItems: 4,
    otherLabel: '기타',
    repoMetadata: makeMeta({
      languages: {
        TypeScript: 500,
        Python: 300,
        Rust: 100,
        Go: 50,
        Shell: 30,
        CSS: 20,
      },
    }),
  });
  assert.equal(result.status, 'ready');
  assert.equal(result.languageCount, 6);
  assert.equal(result.items.length, 4);
  assert.deepEqual(
    result.items.map((item) => [item.name, item.bytes, item.percentage, item.isOther]),
    [
      ['TypeScript', 500, 50, false],
      ['Python', 300, 30, false],
      ['Rust', 100, 10, false],
      ['기타', 100, 10, true],
    ]
  );
  assert.equal(result.items[3].color, getLanguageColor('기타', true));
});
