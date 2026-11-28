import test from 'node:test';
import assert from 'node:assert/strict';
import type { GitHubCommitEvent } from '../types/vibeatlas';
import {
  filterRecentGitHubActivityItems,
  formatRateLimitResetLabel,
  isRateLimitErrorMessage,
  mapGitHubPullRequestsToEvents,
  mergeRecentGitHubActivityItems,
  summarizeRecentGitHubActivityCounts,
} from './recentGithubActivity';

test('mapGitHubPullRequestsToEvents classifies open, merged, closed, and draft pull requests accurately', () => {
  const mapped = mapGitHubPullRequestsToEvents(
    [
      {
        id: 1001,
        number: 42,
        title: 'feat: add streaming tool-calling server',
        state: 'closed',
        merged_at: '2026-11-27T10:00:00Z',
        updated_at: '2026-11-27T10:00:00Z',
        created_at: '2026-11-26T09:00:00Z',
        draft: false,
        user: { login: 'alice' },
        html_url: 'https://github.com/org/repo/pull/42',
      },
      {
        id: 1002,
        number: 43,
        title: 'chore: draft refactor WIP',
        state: 'open',
        merged_at: null,
        updated_at: '2026-11-28T05:00:00Z',
        created_at: '2026-11-28T04:00:00Z',
        draft: true,
        user: { login: 'bob' },
        html_url: 'https://github.com/org/repo/pull/43',
      },
      {
        id: 1003,
        number: 41,
        title: 'test: superseded experimental approach',
        state: 'closed',
        merged_at: null,
        updated_at: '2026-11-25T12:00:00Z',
        created_at: '2026-11-24T12:00:00Z',
        draft: false,
        user: { login: 'carol' },
        html_url: 'https://github.com/org/repo/pull/41',
      },
    ],
    'org/repo'
  );

  assert.equal(mapped.length, 3);
  assert.equal(mapped[0]?.state, 'merged');
  assert.equal(mapped[0]?.authorLogin, 'alice');
  assert.equal(mapped[1]?.state, 'open');
  assert.equal(mapped[1]?.draft, true);
  assert.equal(mapped[2]?.state, 'closed');
});

test('mergeRecentGitHubActivityItems sorts commits and PRs newest-first and filters cleanly', () => {
  const commits: GitHubCommitEvent[] = [
    {
      sha: 'aaa111122223333',
      shortSha: 'aaa1111',
      messageHeadline: 'fix: prevent cache miss on concurrent requests',
      authorLogin: 'dev1',
      authorName: 'Dev One',
      htmlUrl: 'https://github.com/org/repo/commit/aaa1111',
      committedAtIso: '2026-11-28T06:30:00Z',
    },
    {
      sha: 'bbb111122223333',
      shortSha: 'bbb1111',
      messageHeadline: 'docs: clarify MCP configuration',
      authorLogin: '',
      authorName: 'Doc Contributor',
      htmlUrl: 'https://github.com/org/repo/commit/bbb1111',
      committedAtIso: '2026-11-26T09:00:00Z',
    },
  ];

  const prs = mapGitHubPullRequestsToEvents(
    [
      {
        id: 901,
        number: 108,
        title: 'feat: support Claude 4 model presets',
        state: 'open',
        merged_at: null,
        updated_at: '2026-11-28T07:00:00Z',
        created_at: '2026-11-28T06:00:00Z',
        draft: false,
        user: { login: 'maintainer' },
      },
    ],
    'org/repo'
  );

  const merged = mergeRecentGitHubActivityItems(commits, prs, 10);
  assert.equal(merged.length, 3);
  assert.equal(merged[0]?.kind, 'pr');
  assert.equal(merged[0]?.prNumber, 108);
  assert.equal(merged[1]?.kind, 'commit');
  assert.equal(merged[1]?.shortSha, 'aaa1111');
  assert.equal(merged[2]?.authorLabel, 'Doc Contributor');

  const counts = summarizeRecentGitHubActivityCounts(merged);
  assert.deepEqual(counts, { all: 3, commits: 2, prs: 1 });

  assert.equal(filterRecentGitHubActivityItems(merged, 'commits').length, 2);
  assert.equal(filterRecentGitHubActivityItems(merged, 'prs').length, 1);
});

test('isRateLimitErrorMessage and formatRateLimitResetLabel handle rate-limit notices cleanly', () => {
  assert.equal(isRateLimitErrorMessage('Rate exceeded.'), true);
  assert.equal(isRateLimitErrorMessage('API rate limit exceeded for IP'), true);
  assert.equal(isRateLimitErrorMessage('HTTP 404 Not Found'), false);

  const nowMs = Date.parse('2026-11-28T07:00:00Z');
  assert.equal(
    formatRateLimitResetLabel('2026-11-28T07:05:00Z', 'en', nowMs),
    'Resets in ~5m'
  );
  assert.equal(
    formatRateLimitResetLabel('2026-11-28T07:00:40Z', 'ko', nowMs),
    '약 40초 후 초기화'
  );
});
