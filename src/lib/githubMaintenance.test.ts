import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMaintenanceSnapshot,
  classifyMaintenanceStatus,
  classifyStarVelocityTier,
  computeStarGrowthTrend30d,
  computeStarVelocity30d,
  computeStarVelocityTrendingStatus,
  formatMaintenanceDateLabel,
  formatMaintenanceRelativeDays,
  formatStarVelocityRate,
  parseGitHubContributorsCount,
} from './githubMaintenance';
import type { GitHubCommitEvent, GitHubRepoMetadata } from '../types/vibeatlas';

function makeRepoMeta(overrides: Partial<GitHubRepoMetadata> = {}): GitHubRepoMetadata {
  return {
    fullName: 'modelcontextprotocol/servers',
    name: 'servers',
    description: 'MCP servers',
    homepage: 'https://modelcontextprotocol.io',
    htmlUrl: 'https://github.com/modelcontextprotocol/servers',
    stars: 92000,
    forks: 12000,
    openIssues: 214,
    watchers: 980,
    contributorsCount: 185,
    defaultBranch: 'main',
    archived: false,
    license: 'MIT',
    language: 'TypeScript',
    topics: ['mcp'],
    ownerLogin: 'modelcontextprotocol',
    pushedAt: '2026-11-28T10:00:00.000Z',
    fetchedAt: '2026-11-29T08:00:00.000Z',
    ...overrides,
  };
}

function makeCommit(overrides: Partial<GitHubCommitEvent> = {}): GitHubCommitEvent {
  return {
    sha: 'abc1234567890def',
    shortSha: 'abc1234',
    messageHeadline: 'fix: improve MCP server transport stability',
    authorLogin: 'octocat',
    authorName: 'Octo Cat',
    htmlUrl: 'https://github.com/modelcontextprotocol/servers/commit/abc1234567890def',
    committedAtIso: '2026-11-29T05:30:00.000Z',
    ...overrides,
  };
}

test('classifyMaintenanceStatus respects active, moderate, stale, archived, and unknown thresholds', () => {
  const nowMs = Date.UTC(2026, 10, 29, 12, 0, 0);

  assert.equal(
    classifyMaintenanceStatus({ latestCommitAt: '2026-11-29T00:00:00Z', nowMs }),
    'active'
  );
  assert.equal(
    classifyMaintenanceStatus({ latestCommitAt: '2026-11-16T00:00:00Z', nowMs }),
    'active'
  );
  assert.equal(
    classifyMaintenanceStatus({ latestCommitAt: '2026-10-25T00:00:00Z', nowMs }),
    'moderate'
  );
  assert.equal(
    classifyMaintenanceStatus({ latestCommitAt: '2026-08-01T00:00:00Z', nowMs }),
    'stale'
  );
  assert.equal(
    classifyMaintenanceStatus({
      latestCommitAt: '2026-11-29T00:00:00Z',
      archived: true,
      nowMs,
    }),
    'archived'
  );
  assert.equal(classifyMaintenanceStatus({ nowMs }), 'unknown');
});

test('buildMaintenanceSnapshot prioritizes latestCommit timestamp and maps openIssues, branch, and watchers', () => {
  const nowMs = Date.UTC(2026, 10, 29, 12, 0, 0);
  const snapshot = buildMaintenanceSnapshot({
    repoMetadata: makeRepoMeta({
      openIssues: 147,
      watchers: 840,
      contributorsCount: 312,
      defaultBranch: 'main',
    }),
    latestCommit: makeCommit({ committedAtIso: '2026-11-27T12:00:00.000Z' }),
    nowMs,
  });

  assert.equal(snapshot.openIssues, 147);
  assert.equal(snapshot.watchers, 840);
  assert.equal(snapshot.contributorsCount, 312);
  assert.equal(snapshot.defaultBranch, 'main');
  assert.equal(snapshot.latestCommitDateYmd, '2026-11-27');
  assert.equal(snapshot.latestCommitIsPushedAtFallback, false);
  assert.equal(snapshot.daysSinceLastCommit, 2);
  assert.equal(snapshot.latestCommitSha, 'abc1234');
  assert.equal(snapshot.latestCommitAuthor, '@octocat');
  assert.equal(snapshot.status, 'active');
});

test('buildMaintenanceSnapshot falls back gracefully to repoMetadata.pushedAt when commits are unavailable', () => {
  const nowMs = Date.UTC(2026, 10, 29, 12, 0, 0);
  const snapshot = buildMaintenanceSnapshot({
    repoMetadata: makeRepoMeta({ pushedAt: '2026-10-20T08:00:00.000Z', openIssues: 32 }),
    latestCommit: null,
    nowMs,
  });

  assert.equal(snapshot.openIssues, 32);
  assert.equal(snapshot.latestCommitDateYmd, '2026-10-20');
  assert.equal(snapshot.latestCommitIsPushedAtFallback, true);
  assert.equal(snapshot.daysSinceLastCommit, 40);
  assert.equal(snapshot.latestCommitSha, null);
  assert.equal(snapshot.status, 'moderate');
});

test('formatMaintenanceDateLabel and formatMaintenanceRelativeDays format cleanly across locales', () => {
  assert.equal(formatMaintenanceDateLabel('2026-11-29T05:30:00.000Z', 'en'), 'Nov 29, 2026');
  assert.equal(formatMaintenanceDateLabel('2026-11-29T05:30:00.000Z', 'ko'), '2026-11-29');
  assert.equal(formatMaintenanceDateLabel(null, 'en'), '—');

  assert.equal(formatMaintenanceRelativeDays(0, 'en'), 'Today');
  assert.equal(formatMaintenanceRelativeDays(0, 'ko'), '오늘');
  assert.equal(formatMaintenanceRelativeDays(1, 'en'), 'Yesterday');
  assert.equal(formatMaintenanceRelativeDays(5, 'en'), '5d ago');
  assert.equal(formatMaintenanceRelativeDays(45, 'ko'), '1개월 전');
  assert.equal(formatMaintenanceRelativeDays(400, 'ja'), '1年前');
});

test('parseGitHubContributorsCount extracts rel="last" page count and handles small/empty/error responses', () => {
  assert.equal(
    parseGitHubContributorsCount({
      status: 200,
      linkHeader:
        '<https://api.github.com/repositories/123/contributors?per_page=1&page=2>; rel="next", <https://api.github.com/repositories/123/contributors?per_page=1&page=428>; rel="last"',
      bodyJson: [{ login: 'octocat' }],
    }),
    428
  );

  assert.equal(
    parseGitHubContributorsCount({
      status: 200,
      linkHeader: null,
      bodyJson: [{ login: 'solo-maker' }],
    }),
    1
  );

  assert.equal(
    parseGitHubContributorsCount({
      status: 204,
      linkHeader: null,
      bodyJson: null,
    }),
    0
  );

  assert.equal(
    parseGitHubContributorsCount({
      status: 403,
      linkHeader: null,
      bodyJson: { message: 'The history or contributor list is too large' },
    }),
    null
  );

  const nullSnapshot = buildMaintenanceSnapshot({
    repoMetadata: makeRepoMeta({ contributorsCount: null }),
    latestCommit: null,
  });
  assert.equal(nullSnapshot.contributorsCount, null);
});

test('computeStarGrowthTrend30d compares current stars to 30-day-ago snapshot for up, down, and flat trends', () => {
  const nowMs = Date.UTC(2026, 10, 29, 12, 0, 0);

  // Upward growth against exact 30-day-ago snapshot (2026-10-30 -> 2026-11-29)
  const upTrend = computeStarGrowthTrend30d({
    project: {
      githubRepo: 'modelcontextprotocol/servers',
      githubStars: 11250,
      lastSyncedAt: '2026-11-29T08:00:00.000Z',
    },
    repoMetadata: makeRepoMeta({ stars: 11250, fetchedAt: '2026-11-29T08:00:00.000Z' }),
    snapshots: {
      '2026-10-01': 8000, // ~59d ago - should NOT be picked over 30d ago
      '2026-10-30': 10000, // exact 30d ago
      '2026-11-15': 10900,
      '2026-11-29': 11250,
    },
    nowMs,
  });

  assert.equal(upTrend.status, 'compared');
  assert.equal(upTrend.direction, 'up');
  assert.equal(upTrend.baselineDate, '2026-10-30');
  assert.equal(upTrend.baselineStars, 10000);
  assert.equal(upTrend.currentStars, 11250);
  assert.equal(upTrend.comparisonDays, 30);
  assert.equal(upTrend.isExact30dWindow, true);
  assert.equal(upTrend.deltaStars, 1250);
  assert.equal(upTrend.pctChange, 12.5);

  // Downward growth against 29-day-ago snapshot (within 30d tolerance window)
  const downTrend = computeStarGrowthTrend30d({
    project: {
      githubRepo: 'example/declining',
      githubStars: 980,
      lastSyncedAt: '2026-11-29T08:00:00.000Z',
    },
    repoMetadata: makeRepoMeta({ stars: 980, fetchedAt: '2026-11-29T08:00:00.000Z' }),
    snapshots: {
      '2026-10-31': 1000,
      '2026-11-29': 980,
    },
    nowMs,
  });

  assert.equal(downTrend.status, 'compared');
  assert.equal(downTrend.direction, 'down');
  assert.equal(downTrend.comparisonDays, 29);
  assert.equal(downTrend.isExact30dWindow, true);
  assert.equal(downTrend.deltaStars, -20);
  assert.equal(downTrend.pctChange, -2);

  // Flat trend when counts match
  const flatTrend = computeStarGrowthTrend30d({
    project: {
      githubRepo: 'example/flat',
      githubStars: 500,
      lastSyncedAt: '2026-11-29T08:00:00.000Z',
    },
    snapshots: {
      '2026-10-30': 500,
      '2026-11-29': 500,
    },
    nowMs,
  });

  assert.equal(flatTrend.status, 'compared');
  assert.equal(flatTrend.direction, 'flat');
  assert.equal(flatTrend.deltaStars, 0);
  assert.equal(flatTrend.pctChange, 0);
});

test('computeStarGrowthTrend30d handles shorter snapshot windows, zero baseline, insufficient history, and unsynced states honestly', () => {
  const nowMs = Date.UTC(2026, 10, 29, 12, 0, 0);

  // Shorter 10-day snapshot baseline flags isExact30dWindow = false
  const shortTrend = computeStarGrowthTrend30d({
    project: {
      githubRepo: 'example/young',
      githubStars: 250,
      lastSyncedAt: '2026-11-29T08:00:00.000Z',
    },
    snapshots: {
      '2026-11-19': 200,
      '2026-11-29': 250,
    },
    nowMs,
  });
  assert.equal(shortTrend.status, 'compared');
  assert.equal(shortTrend.direction, 'up');
  assert.equal(shortTrend.comparisonDays, 10);
  assert.equal(shortTrend.isExact30dWindow, false);
  assert.equal(shortTrend.deltaStars, 50);
  assert.equal(shortTrend.pctChange, 25);

  // Zero-star baseline avoids division by zero (pctChange = null)
  const zeroBaseline = computeStarGrowthTrend30d({
    project: {
      githubRepo: 'example/new',
      githubStars: 12,
      lastSyncedAt: '2026-11-29T08:00:00.000Z',
    },
    snapshots: {
      '2026-10-30': 0,
    },
    nowMs,
  });
  assert.equal(zeroBaseline.status, 'compared');
  assert.equal(zeroBaseline.direction, 'up');
  assert.equal(zeroBaseline.deltaStars, 12);
  assert.equal(zeroBaseline.pctChange, null);

  // Single-day snapshot with zero star deltas in historicalSignals -> insufficient_history
  const singleSnap = computeStarGrowthTrend30d({
    project: {
      githubRepo: 'example/single',
      githubStars: 1400,
      lastSyncedAt: '2026-11-29T08:00:00.000Z',
      historicalSignals: [
        { date: '2026-11-28', githubStarsDelta: 0, internalLikes: 5, internalBookmarks: 10 },
        { date: '2026-11-29', githubStarsDelta: 0, internalLikes: 6, internalBookmarks: 11 },
      ],
    },
    snapshots: {
      '2026-11-29': 1400,
    },
    nowMs,
  });
  assert.equal(singleSnap.status, 'insufficient_history');
  assert.equal(singleSnap.direction, 'unavailable');
  assert.equal(singleSnap.deltaStars, null);

  // Unsynced project -> unsynced
  const unsynced = computeStarGrowthTrend30d({
    project: {
      githubRepo: 'example/unsynced',
      githubStars: 0,
      lastSyncedAt: '',
    },
    snapshots: {},
    nowMs,
  });
  assert.equal(unsynced.status, 'unsynced');
  assert.equal(unsynced.direction, 'unavailable');
});

test('computeStarVelocity30d calculates stars per day, velocity tiers, and formatting cleanly', () => {
  const nowMs = Date.UTC(2026, 10, 29, 12, 0, 0);

  // Surging: +1,250 stars over 30 days = +41.7/day
  const surging = computeStarVelocity30d({
    project: {
      githubRepo: 'modelcontextprotocol/servers',
      githubStars: 11250,
      lastSyncedAt: '2026-11-29T08:00:00.000Z',
    },
    repoMetadata: makeRepoMeta({ stars: 11250, fetchedAt: '2026-11-29T08:00:00.000Z' }),
    snapshots: {
      '2026-10-30': 10000,
      '2026-11-29': 11250,
    },
    nowMs,
  });
  assert.equal(surging.status, 'compared');
  assert.equal(surging.starsPerDay, 41.7);
  assert.equal(surging.tier, 'surging');
  assert.equal(surging.comparisonDays, 30);
  assert.equal(surging.isExact30dWindow, true);
  assert.equal(formatStarVelocityRate(surging.starsPerDay), '+41.7');

  // Trending over shorter 10d window: +50 stars / 10 days = +5.0/day
  const trending = computeStarVelocity30d({
    project: {
      githubRepo: 'example/young',
      githubStars: 250,
      lastSyncedAt: '2026-11-29T08:00:00.000Z',
    },
    snapshots: {
      '2026-11-19': 200,
      '2026-11-29': 250,
    },
    nowMs,
  });
  assert.equal(trending.status, 'compared');
  assert.equal(trending.starsPerDay, 5);
  assert.equal(trending.tier, 'trending');
  assert.equal(trending.isExact30dWindow, false);
  assert.equal(formatStarVelocityRate(trending.starsPerDay), '+5.0');

  // Very low positive velocity: +1 star over 30 days = +0.03/day (not misclassified as flat)
  const tinyGain = computeStarVelocity30d({
    project: {
      githubRepo: 'example/niche',
      githubStars: 101,
      lastSyncedAt: '2026-11-29T08:00:00.000Z',
    },
    snapshots: {
      '2026-10-30': 100,
      '2026-11-29': 101,
    },
    nowMs,
  });
  assert.equal(tinyGain.starsPerDay, 0.03);
  assert.equal(tinyGain.tier, 'growing');
  assert.equal(formatStarVelocityRate(tinyGain.starsPerDay), '+0.03');

  // Cooling: -20 stars over 29 days = -0.7/day
  const cooling = computeStarVelocity30d({
    project: {
      githubRepo: 'example/declining',
      githubStars: 980,
      lastSyncedAt: '2026-11-29T08:00:00.000Z',
    },
    snapshots: {
      '2026-10-31': 1000,
      '2026-11-29': 980,
    },
    nowMs,
  });
  assert.equal(cooling.starsPerDay, -0.7);
  assert.equal(cooling.tier, 'cooling');
  assert.equal(formatStarVelocityRate(cooling.starsPerDay), '-0.7');

  // Flat: 0 delta -> 0.0
  const flat = computeStarVelocity30d({
    project: {
      githubRepo: 'example/flat',
      githubStars: 500,
      lastSyncedAt: '2026-11-29T08:00:00.000Z',
    },
    snapshots: {
      '2026-10-30': 500,
      '2026-11-29': 500,
    },
    nowMs,
  });
  assert.equal(flat.starsPerDay, 0);
  assert.equal(flat.tier, 'flat');
  assert.equal(formatStarVelocityRate(flat.starsPerDay), '0.0');

  // Single snapshot -> unavailable
  const single = computeStarVelocity30d({
    project: {
      githubRepo: 'example/single',
      githubStars: 500,
      lastSyncedAt: '2026-11-29T08:00:00.000Z',
    },
    snapshots: { '2026-11-29': 500 },
    nowMs,
  });
  assert.equal(single.status, 'insufficient_history');
  assert.equal(single.tier, 'unavailable');
  assert.equal(single.starsPerDay, null);
  assert.equal(formatStarVelocityRate(single.starsPerDay), '—');
  assert.equal(classifyStarVelocityTier(120), 'surging');
  assert.equal(formatStarVelocityRate(128.4), '+128');
});

test('computeStarVelocityTrendingStatus flags Trending only when Star Velocity significantly exceeds average and rapid floor', () => {
  const nowMs = Date.UTC(2026, 10, 29, 12, 0, 0);

  const fastRepo = {
    id: 'fast-repo',
    githubRepo: 'org/fast',
    githubStars: 11250,
    lastSyncedAt: '2026-11-29T08:00:00.000Z',
  };
  const steadyRepo = {
    id: 'steady-repo',
    githubRepo: 'org/steady',
    githubStars: 2075,
    lastSyncedAt: '2026-11-29T08:00:00.000Z',
  };
  const quietRepo = {
    id: 'quiet-repo',
    githubRepo: 'org/quiet',
    githubStars: 536,
    lastSyncedAt: '2026-11-29T08:00:00.000Z',
  };
  const unsyncedRepo = {
    id: 'unsynced-repo',
    githubRepo: 'org/unsynced',
    githubStars: 0,
    lastSyncedAt: '',
  };

  const snapshotsByRepo: Record<string, Record<string, number>> = {
    'org/fast': { '2026-10-30': 10000, '2026-11-29': 11250 }, // +41.7/day
    'org/steady': { '2026-10-30': 2000, '2026-11-29': 2075 }, // +2.5/day
    'org/quiet': { '2026-10-30': 500, '2026-11-29': 536 }, // +1.2/day
  };
  const catalog = [fastRepo, steadyRepo, quietRepo, unsyncedRepo];

  // 1. Fast repo (+41.7 vs avg 15.13, 2.8x) -> Trending!
  const fastResult = computeStarVelocityTrendingStatus({
    project: fastRepo,
    allProjects: catalog,
    snapshotsByRepo,
    nowMs,
  });
  assert.equal(fastResult.isTrending, true);
  assert.equal(fastResult.reason, 'above_catalog_average');
  assert.equal(fastResult.projectVelocity, 41.7);
  assert.equal(fastResult.sampleSize, 3); // unsynced excluded from average
  assert.ok(fastResult.ratioToAverage !== null && fastResult.ratioToAverage >= 2.7);

  // 2. Steady repo (+2.5 vs avg 15.13) -> Not trending (below rapid minimum & below avg)
  const steadyResult = computeStarVelocityTrendingStatus({
    project: steadyRepo,
    allProjects: catalog,
    snapshotsByRepo,
    nowMs,
  });
  assert.equal(steadyResult.isTrending, false);
  assert.equal(steadyResult.reason, 'below_minimum_velocity');

  // 3. Moderate repo near catalog average (+12 vs [10, 11, 12] avg 11) -> within_average
  const moderateResult = computeStarVelocityTrendingStatus({
    project: { id: 'm1', githubRepo: 'org/m1', githubStars: 1360, lastSyncedAt: '2026-11-29T08:00:00.000Z' },
    allProjects: [
      { id: 'm1', githubRepo: 'org/m1', githubStars: 1360, lastSyncedAt: '2026-11-29T08:00:00.000Z' },
      { id: 'm2', githubRepo: 'org/m2', githubStars: 1330, lastSyncedAt: '2026-11-29T08:00:00.000Z' },
      { id: 'm3', githubRepo: 'org/m3', githubStars: 1300, lastSyncedAt: '2026-11-29T08:00:00.000Z' },
    ],
    snapshotsByRepo: {
      'org/m1': { '2026-10-30': 1000, '2026-11-29': 1360 }, // +12/day
      'org/m2': { '2026-10-30': 1000, '2026-11-29': 1330 }, // +11/day
      'org/m3': { '2026-10-30': 1000, '2026-11-29': 1300 }, // +10/day
    },
    nowMs,
  });
  assert.equal(moderateResult.isTrending, false);
  assert.equal(moderateResult.reason, 'within_average');

  // 4. Tiny gains relative to even smaller peers (+1 vs [0.1, 0.1] -> below minVelocityStarsPerDay=5)
  const tinyGainResult = computeStarVelocityTrendingStatus({
    project: { id: 't1', githubRepo: 'org/t1', githubStars: 130, lastSyncedAt: '2026-11-29T08:00:00.000Z' },
    allProjects: [
      { id: 't1', githubRepo: 'org/t1', githubStars: 130, lastSyncedAt: '2026-11-29T08:00:00.000Z' },
      { id: 't2', githubRepo: 'org/t2', githubStars: 103, lastSyncedAt: '2026-11-29T08:00:00.000Z' },
    ],
    snapshotsByRepo: {
      'org/t1': { '2026-10-30': 100, '2026-11-29': 130 }, // +1.0/day
      'org/t2': { '2026-10-30': 100, '2026-11-29': 103 }, // +0.1/day
    },
    nowMs,
  });
  assert.equal(tinyGainResult.isTrending, false);
  assert.equal(tinyGainResult.reason, 'below_minimum_velocity');

  // 5. Single-sample surging repo (>= 25/day) qualifies via tier benchmark, while 8/day alone does not
  const loneSurging = computeStarVelocityTrendingStatus({
    project: fastRepo,
    allProjects: [fastRepo],
    snapshotsByRepo,
    nowMs,
  });
  assert.equal(loneSurging.isTrending, true);
  assert.equal(loneSurging.reason, 'above_tier_benchmark');

  const loneModerate = computeStarVelocityTrendingStatus({
    project: { id: 'l1', githubRepo: 'org/l1', githubStars: 1240, lastSyncedAt: '2026-11-29T08:00:00.000Z' },
    allProjects: [],
    snapshotsByRepo: {
      'org/l1': { '2026-10-30': 1000, '2026-11-29': 1240 }, // +8.0/day
    },
    nowMs,
  });
  assert.equal(loneModerate.isTrending, false);
  assert.equal(loneModerate.reason, 'within_average');

  // 6. Unsynced -> false
  const unsyncedResult = computeStarVelocityTrendingStatus({
    project: unsyncedRepo,
    allProjects: catalog,
    snapshotsByRepo,
    nowMs,
  });
  assert.equal(unsyncedResult.isTrending, false);
  assert.equal(unsyncedResult.reason, 'unsynced');
});


