import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRepoPulseChartGeometry,
  classifyPulseActivityTier,
  computeRepoPulseSummary,
} from './repoPulse';
import type {
  GitHubRecentActivityPayload,
  GitHubRepoMetadata,
  GitHubRepoPulsePayload,
} from '../types/vibeatlas';

const DAY_MS = 86_400_000;

function makeProject(githubRepo: string) {
  return {
    githubRepo,
    lastSyncedAt: '2026-12-05T09:00:00Z',
    updatedAtIso: '2026-12-05T09:00:00Z',
    createdAtIso: '2026-01-01T00:00:00Z',
  };
}

function makeBaseRepoMetadata(overrides: Partial<GitHubRepoMetadata> = {}): GitHubRepoMetadata {
  return {
    fullName: 'modelcontextprotocol/servers',
    name: 'servers',
    description: 'Model Context Protocol servers',
    homepage: 'https://modelcontextprotocol.io',
    htmlUrl: 'https://github.com/modelcontextprotocol/servers',
    stars: 42000,
    forks: 4800,
    openIssues: 64,
    watchers: 520,
    defaultBranch: 'main',
    archived: false,
    license: 'MIT',
    language: 'TypeScript',
    topics: ['mcp'],
    ownerLogin: 'modelcontextprotocol',
    pushedAt: '2026-12-05T08:00:00Z',
    fetchedAt: '2026-12-05T09:00:00Z',
    contributorsCount: 185,
    ...overrides,
  };
}

test('computeRepoPulseSummary computes 30d and 14d timelines with weekly buckets, tail live commit merge, and rolling average', () => {
  const nowMs = Date.UTC(2026, 11, 5, 12, 0, 0); // 2026-12-05
  // Sunday 2026-11-29 UTC
  const week0Sec = Math.floor(Date.UTC(2026, 10, 15) / 1000); // 2026-11-15
  const week1Sec = Math.floor(Date.UTC(2026, 10, 22) / 1000); // 2026-11-22
  const week2Sec = Math.floor(Date.UTC(2026, 10, 29) / 1000); // 2026-11-29 (through Dec 5)

  const pulsePayload: GitHubRepoPulsePayload = {
    repo: 'modelcontextprotocol/servers',
    fetchedAt: '2026-12-05T09:00:00Z',
    pushedAt: '2026-12-05T08:00:00Z',
    weeklyCommitActivity: [
      { weekStartSec: week0Sec, total: 14, days: [1, 2, 3, 2, 2, 2, 2] },
      { weekStartSec: week1Sec, total: 21, days: [2, 3, 4, 3, 4, 3, 2] },
      { weekStartSec: week2Sec, total: 16, days: [3, 2, 3, 4, 2, 1, 1] },
    ],
    recentCommits: [
      // Tail day 2026-12-05 has 4 unique live commits vs 1 in bucket (bucket lags by a few hours)
      {
        sha: 'aaa1111',
        shortSha: 'aaa1111',
        messageHeadline: 'feat: add pulse endpoint',
        authorLogin: 'alice',
        authorName: 'Alice',
        htmlUrl: 'https://github.com/modelcontextprotocol/servers/commit/aaa1111',
        committedAtIso: '2026-12-05T04:00:00Z',
      },
      {
        sha: 'bbb2222',
        shortSha: 'bbb2222',
        messageHeadline: 'fix: tighten validation',
        authorLogin: 'bob',
        authorName: 'Bob',
        htmlUrl: 'https://github.com/modelcontextprotocol/servers/commit/bbb2222',
        committedAtIso: '2026-12-05T05:00:00Z',
      },
      {
        sha: 'ccc3333',
        shortSha: 'ccc3333',
        messageHeadline: 'chore: update lockfile',
        authorLogin: 'carol',
        authorName: 'Carol',
        htmlUrl: 'https://github.com/modelcontextprotocol/servers/commit/ccc3333',
        committedAtIso: '2026-12-05T06:00:00Z',
      },
      {
        sha: 'ddd4444',
        shortSha: 'ddd4444',
        messageHeadline: 'docs: update readme',
        authorLogin: 'dave',
        authorName: 'Dave',
        htmlUrl: 'https://github.com/modelcontextprotocol/servers/commit/ddd4444',
        committedAtIso: '2026-12-05T07:00:00Z',
      },
    ],
  };

  // Duplicate sha 'aaa1111' inside recentActivity.commits must be deduplicated
  const recentActivity: GitHubRecentActivityPayload = {
    repo: 'modelcontextprotocol/servers',
    fetchedAt: '2026-12-05T09:00:00Z',
    commits: [
      pulsePayload.recentCommits[0]!,
    ],
    pullRequests: [
      {
        id: '404',
        number: 404,
        title: 'Improve server stability',
        state: 'merged',
        authorLogin: 'alice',
        htmlUrl: 'https://github.com/modelcontextprotocol/servers/pull/404',
        createdAtIso: '2026-12-03T10:00:00Z',
        updatedAtIso: '2026-12-04T12:00:00Z',
        mergedAtIso: '2026-12-04T12:00:00Z',
        draft: false,
      },
    ],
  };

  const summary30 = computeRepoPulseSummary({
    project: makeProject('modelcontextprotocol/servers'),
    repoMetadata: makeBaseRepoMetadata(),
    pulsePayload,
    recentActivity,
    timeframe: '30d',
    nowMs,
  });

  assert.equal(summary30.dataSource, 'commit_stats');
  assert.equal(summary30.points.length, 30);
  // 2026-12-05 is index 29; live commit merge raises 1 -> 4 (and no double count of aaa1111)
  const tailPoint = summary30.points[29]!;
  assert.equal(tailPoint.key, '2026-12-05');
  assert.equal(tailPoint.updates, 4);
  assert.equal(tailPoint.isPushMetadataDay, true);
  // 2026-12-04 has prUpdates === 1
  assert.equal(summary30.points[28]?.prUpdates, 1);
  // Total = 14 + 21 + (16 - 1 + 4) = 54
  assert.equal(summary30.totalUpdates, 54);
  assert.equal(summary30.activePeriods, 21);
  assert.equal(summary30.activeCadencePct, 70);
  assert.equal(summary30.activityTier, 'high');
  assert.equal(summary30.daysSinceLastPush, 0);
  assert.equal(summary30.contributorsCount, 185);
  assert.equal(summary30.openIssues, 64);
  assert.equal(summary30.defaultBranch, 'main');
  assert.ok(summary30.peakPoint && summary30.peakPoint.isPeak);
  assert.equal(summary30.peakPoint.updates, 4);

  // Rolling 7d average check on tail point
  // Last 7 days: Nov 29(3), Nov 30(2), Dec 1(3), Dec 2(4), Dec 3(2), Dec 4(1), Dec 5(4) => sum 19 / 7 = 2.7
  assert.equal(tailPoint.rollingAvg, 2.7);

  // Check 14d timeframe
  const summary14 = computeRepoPulseSummary({
    project: makeProject('modelcontextprotocol/servers'),
    repoMetadata: makeBaseRepoMetadata(),
    pulsePayload,
    recentActivity,
    timeframe: '14d',
    nowMs,
  });
  assert.equal(summary14.points.length, 14);
  assert.equal(summary14.totalUpdates, 40); // week1 (Nov 22..28: 21) + week2 (Nov 29..Dec 5: 19)
  assert.equal(summary14.points[0]?.key, '2026-11-22');
  assert.equal(summary14.points[13]?.key, '2026-12-05');
});

test('computeRepoPulseSummary handles 12w timeframe and recent_events / pushed_at_only / unavailable fallbacks', () => {
  const nowMs = Date.UTC(2026, 11, 5, 12, 0, 0);

  // 1. 12w with 14 weekly buckets slices to latest 12 and computes 4-week rollingAvg
  const baseSundayMs = Date.UTC(2026, 8, 6); // 2026-09-06
  const buckets = Array.from({ length: 14 }, (_, idx) => ({
    weekStartSec: Math.floor((baseSundayMs + idx * 7 * DAY_MS) / 1000),
    total: idx + 1,
    days: [0, 0, 0, 0, 0, 0, idx + 1] as [number, number, number, number, number, number, number],
  }));

  const summary12w = computeRepoPulseSummary({
    project: makeProject('acme/agent'),
    repoMetadata: makeBaseRepoMetadata({ pushedAt: '2026-12-04T10:00:00Z' }),
    pulsePayload: {
      repo: 'acme/agent',
      fetchedAt: '2026-12-05T00:00:00Z',
      pushedAt: '2026-12-04T10:00:00Z',
      weeklyCommitActivity: buckets,
      recentCommits: [],
    },
    timeframe: '12w',
    nowMs,
  });

  assert.equal(summary12w.dataSource, 'commit_stats');
  assert.equal(summary12w.points.length, 12);
  assert.equal(summary12w.points[0]?.updates, 3);
  assert.equal(summary12w.points[11]?.updates, 14);
  // Last 4 weeks: 11, 12, 13, 14 => avg 12.5
  assert.equal(summary12w.points[11]?.rollingAvg, 12.5);
  assert.equal(summary12w.momentum, 'accelerating');

  // 2. Stats pending (202): falls back cleanly to recent_events from commits/PRs
  const summaryRecent = computeRepoPulseSummary({
    project: makeProject('acme/pending'),
    repoMetadata: makeBaseRepoMetadata({ pushedAt: '2026-12-04T10:00:00Z' }),
    pulsePayload: {
      repo: 'acme/pending',
      fetchedAt: '2026-12-05T00:00:00Z',
      pushedAt: '2026-12-04T10:00:00Z',
      weeklyCommitActivity: [],
      recentCommits: [
        {
          sha: '1111111',
          shortSha: '1111111',
          messageHeadline: 'feat: initial commit',
          authorLogin: 'alice',
          authorName: 'Alice',
          htmlUrl: 'https://github.com/acme/pending/commit/1111111',
          committedAtIso: '2026-12-01T10:00:00Z',
        },
      ],
      statsPending: true,
    },
    recentActivity: {
      repo: 'acme/pending',
      fetchedAt: '2026-12-05T00:00:00Z',
      commits: [],
      pullRequests: [
        {
          id: '7',
          number: 7,
          title: 'PR update',
          state: 'open',
          authorLogin: 'bob',
          htmlUrl: 'https://github.com/acme/pending/pull/7',
          createdAtIso: '2026-12-03T10:00:00Z',
          updatedAtIso: '2026-12-03T11:00:00Z',
          mergedAtIso: '',
          draft: false,
        },
      ],
    },
    timeframe: '14d',
    nowMs,
  });

  assert.equal(summaryRecent.dataSource, 'recent_events');
  assert.equal(summaryRecent.statsPending, true);
  assert.equal(summaryRecent.totalUpdates, 2);

  // 3. pushed_at_only fallback when neither stats nor commits exist
  const summaryPushedOnly = computeRepoPulseSummary({
    project: makeProject('acme/quiet'),
    repoMetadata: makeBaseRepoMetadata({ pushedAt: '2026-11-25T10:00:00Z', contributorsCount: 3 }),
    pulsePayload: null,
    recentActivity: null,
    timeframe: '30d',
    nowMs,
  });
  assert.equal(summaryPushedOnly.dataSource, 'pushed_at_only');
  assert.equal(summaryPushedOnly.totalUpdates, 1);
  assert.equal(summaryPushedOnly.daysSinceLastPush, 10);

  // 4. unavailable when project has no githubRepo
  const summaryNoRepo = computeRepoPulseSummary({
    project: makeProject(''),
    repoMetadata: null,
    pulsePayload: null,
    timeframe: '30d',
    nowMs,
  });
  assert.equal(summaryNoRepo.dataSource, 'unavailable');
  assert.equal(summaryNoRepo.activityTier, 'unavailable');
  assert.equal(summaryNoRepo.points.length, 0);
});

test('classifyPulseActivityTier classifies high, steady, low, dormant, and unavailable accurately', () => {
  assert.equal(
    classifyPulseActivityTier({
      hasRepo: false,
      archived: false,
      updates14d: 25,
      updates30d: 40,
      activeDays30d: 20,
      daysSinceLastPush: 0,
    }),
    'unavailable'
  );
  assert.equal(
    classifyPulseActivityTier({
      hasRepo: true,
      archived: true,
      updates14d: 25,
      updates30d: 40,
      activeDays30d: 20,
      daysSinceLastPush: 0,
    }),
    'dormant'
  );
  assert.equal(
    classifyPulseActivityTier({
      hasRepo: true,
      archived: false,
      updates14d: 10,
      updates30d: 14,
      activeDays30d: 6,
      daysSinceLastPush: 1,
    }),
    'high'
  );
  assert.equal(
    classifyPulseActivityTier({
      hasRepo: true,
      archived: false,
      updates14d: 2,
      updates30d: 4,
      activeDays30d: 3,
      daysSinceLastPush: 8,
    }),
    'steady'
  );
  assert.equal(
    classifyPulseActivityTier({
      hasRepo: true,
      archived: false,
      updates14d: 0,
      updates30d: 0,
      activeDays30d: 0,
      daysSinceLastPush: 60,
    }),
    'low'
  );
  assert.equal(
    classifyPulseActivityTier({
      hasRepo: true,
      archived: false,
      updates14d: 0,
      updates30d: 0,
      activeDays30d: 0,
      daysSinceLastPush: 180,
    }),
    'dormant'
  );
});

test('buildRepoPulseChartGeometry anchors Y axis at 0, preserves strictly increasing X coords, and generates D3 SVG paths', () => {
  const nowMs = Date.UTC(2026, 11, 5, 12, 0, 0);
  const weekStartSec = Math.floor(Date.UTC(2026, 10, 22) / 1000);
  const summary = computeRepoPulseSummary({
    project: makeProject('acme/chart'),
    repoMetadata: makeBaseRepoMetadata(),
    pulsePayload: {
      repo: 'acme/chart',
      fetchedAt: '2026-12-05T00:00:00Z',
      pushedAt: '2026-12-05T00:00:00Z',
      weeklyCommitActivity: [
        { weekStartSec, total: 17, days: [0, 3, 1, 6, 2, 0, 5] },
      ],
      recentCommits: [],
    },
    timeframe: '14d',
    nowMs,
  });

  const geometry = buildRepoPulseChartGeometry(summary, { width: 640, height: 220 });
  assert.equal(geometry.yScale.domain()[0], 0);
  assert.ok(geometry.maxY >= 6);
  assert.ok(geometry.yTicks.includes(0));
  assert.ok(geometry.yTicks.every((t) => Number.isInteger(t) && t >= 0));
  assert.equal(geometry.plotPoints.length, 14);
  assert.ok(geometry.updatesLinePath.startsWith('M'));
  assert.ok(geometry.updatesAreaPath.startsWith('M'));
  assert.ok(geometry.rollingLinePath.startsWith('M'));
  assert.ok(geometry.xTickLabels.length >= 2 && geometry.xTickLabels.length <= 6);

  for (let i = 1; i < geometry.plotPoints.length; i += 1) {
    assert.ok(
      geometry.plotPoints[i]!.x > geometry.plotPoints[i - 1]!.x,
      'x coordinates must be strictly increasing'
    );
  }
});
