import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateVibeCheckScore, classifyVibeCheckTier } from './vibeCheck';

const NOW_MS = Date.parse('2026-12-06T00:00:00.000Z');

test('calculateVibeCheckScore identifies a trending project with strong repo activity, star velocity, and community likes', () => {
  const result = calculateVibeCheckScore({
    project: {
      id: 'proj-trending',
      githubRepo: 'acme/trending-agent',
      githubStars: 1200,
      likesCount: 65,
      lastSyncedAt: '2026-12-05T18:00:00.000Z',
      updatedAtIso: '2026-12-05T18:00:00.000Z',
      createdAtIso: '2026-10-01T00:00:00.000Z',
      historicalSignals: [
        { date: '2026-11-22', githubStarsDelta: 10, internalLikes: 40, internalBookmarks: 30 },
        { date: '2026-12-05', githubStarsDelta: 40, internalLikes: 65, internalBookmarks: 55 },
      ],
      isCuratedSeed: true,
    },
    allProjects: [
      {
        id: 'proj-trending',
        githubRepo: 'acme/trending-agent',
        githubStars: 1200,
        likesCount: 65,
        lastSyncedAt: '2026-12-05T18:00:00.000Z',
      },
      {
        id: 'proj-slow',
        githubRepo: 'acme/slow-tool',
        githubStars: 200,
        likesCount: 10,
        lastSyncedAt: '2026-12-05T18:00:00.000Z',
      },
    ],
    repoMetadata: {
      fullName: 'acme/trending-agent',
      name: 'trending-agent',
      description: 'Trending agent repo',
      homepage: '',
      htmlUrl: 'https://github.com/acme/trending-agent',
      stars: 1200,
      forks: 140,
      openIssues: 18,
      watchers: 1200,
      contributorsCount: 14,
      defaultBranch: 'main',
      archived: false,
      pushedAt: '2026-12-05T17:00:00.000Z',
      license: 'MIT',
      language: 'TypeScript',
      languages: { TypeScript: 9000 },
      topics: ['agent'],
      ownerLogin: 'acme',
      fetchedAt: '2026-12-05T18:00:00.000Z',
    },
    recentActivity: {
      repo: 'acme/trending-agent',
      fetchedAt: '2026-12-05T18:00:00.000Z',
      commits: Array.from({ length: 12 }, (_, idx) => ({
        sha: `sha-${idx}`,
        shortSha: `s${idx}`,
        messageHeadline: `feat: update ${idx}`,
        authorName: 'Dev',
        authorLogin: 'dev',
        committedAtIso: '2026-12-04T12:00:00.000Z',
        htmlUrl: 'https://github.com/acme/trending-agent',
      })),
      pullRequests: [
        {
          id: 'pr-101',
          number: 101,
          title: 'Add agent memory',
          state: 'merged',
          draft: false,
          authorLogin: 'dev',
          createdAtIso: '2026-12-02T10:00:00.000Z',
          updatedAtIso: '2026-12-03T10:00:00.000Z',
          mergedAtIso: '2026-12-03T10:00:00.000Z',
          htmlUrl: 'https://github.com/acme/trending-agent/pull/101',
        },
      ],
    },
    snapshotsByRepo: {
      'acme/trending-agent': {
        '2026-11-07': 450,
        '2026-11-22': 820,
        '2026-12-05': 1200,
      },
      'acme/slow-tool': {
        '2026-11-07': 195,
        '2026-12-05': 200,
      },
    },
    nowMs: NOW_MS,
  });

  assert.equal(result.isTrending, true);
  assert.equal(result.tier, 'trending');
  assert.ok(result.score >= 75, `expected score >= 75, got ${result.score}`);
  assert.equal(
    result.factors.repoActivity.points +
      result.factors.starVelocity.points +
      result.factors.communityLikes.points,
    result.score
  );
  assert.equal(result.factors.repoActivity.status, 'active');
  assert.equal(result.factors.starVelocity.status, 'surging');
  assert.equal(result.factors.communityLikes.effectiveLikes, 65);
});

test('calculateVibeCheckScore degrades gracefully for non-GitHub and archived repositories', () => {
  const noRepoResult = calculateVibeCheckScore({
    project: {
      id: 'proj-local',
      githubRepo: '',
      githubStars: 0,
      likesCount: 12,
      lastSyncedAt: '',
      updatedAtIso: '2026-12-04T00:00:00.000Z',
      createdAtIso: '2026-12-01T00:00:00.000Z',
    },
    nowMs: NOW_MS,
  });

  assert.equal(noRepoResult.factors.repoActivity.status, 'no_repo');
  assert.equal(noRepoResult.factors.starVelocity.status, 'no_repo');
  assert.equal(noRepoResult.factors.starVelocity.points, 0);
  assert.equal(noRepoResult.isTrending, false);

  const archivedResult = calculateVibeCheckScore({
    project: {
      id: 'proj-archived',
      githubRepo: 'old/archived-repo',
      githubStars: 500,
      likesCount: 5,
      lastSyncedAt: '2026-12-05T00:00:00.000Z',
      updatedAtIso: '2026-01-01T00:00:00.000Z',
      createdAtIso: '2025-01-01T00:00:00.000Z',
    },
    repoMetadata: {
      fullName: 'old/archived-repo',
      name: 'archived-repo',
      description: 'Old archived repo',
      homepage: '',
      htmlUrl: 'https://github.com/old/archived-repo',
      stars: 500,
      forks: 20,
      openIssues: 0,
      watchers: 500,
      defaultBranch: 'main',
      archived: true,
      pushedAt: '2025-06-01T00:00:00.000Z',
      license: 'MIT',
      language: 'Python',
      languages: { Python: 1000 },
      topics: [],
      ownerLogin: 'old',
      fetchedAt: '2026-12-05T00:00:00.000Z',
    },
    nowMs: NOW_MS,
  });

  assert.equal(archivedResult.factors.repoActivity.status, 'archived');
  assert.equal(archivedResult.isTrending, false);
});

test('calculateVibeCheckScore reflects live like toggle and report penalties accurately', () => {
  const baseProject = {
    id: 'proj-live',
    githubRepo: 'acme/live-app',
    githubStars: 150,
    likesCount: 15,
    lastSyncedAt: '2026-12-05T00:00:00.000Z',
    updatedAtIso: '2026-12-05T00:00:00.000Z',
    createdAtIso: '2026-11-01T00:00:00.000Z',
    isCuratedSeed: false,
  };

  const withoutLike = calculateVibeCheckScore({
    project: baseProject,
    isLiked: false,
    nowMs: NOW_MS,
  });
  const withLike = calculateVibeCheckScore({
    project: baseProject,
    isLiked: true,
    nowMs: NOW_MS,
  });
  const withReports = calculateVibeCheckScore({
    project: baseProject,
    activities: [
      {
        id: 'rep-1',
        projectId: 'proj-live',
        projectSlug: 'live-app',
        actorUid: 'u1',
        actorName: 'Reviewer',
        actorHandle: '@rev1',
        type: 'report',
        reportReason: 'stale_metadata',
        createdAtIso: '2026-12-05T10:00:00.000Z',
        source: 'firestore',
      },
      {
        id: 'rep-2',
        projectId: 'proj-live',
        projectSlug: 'live-app',
        actorUid: 'u2',
        actorName: 'Reviewer 2',
        actorHandle: '@rev2',
        type: 'report',
        reportReason: 'broken_link',
        createdAtIso: '2026-12-05T11:00:00.000Z',
        source: 'firestore',
      },
    ],
    nowMs: NOW_MS,
  });

  assert.equal(withLike.factors.communityLikes.effectiveLikes, 16);
  assert.ok(withLike.factors.communityLikes.score100 >= withoutLike.factors.communityLikes.score100);
  assert.equal(withReports.factors.communityLikes.reportPenalty, 12);
  assert.ok(withReports.factors.communityLikes.score100 < withoutLike.factors.communityLikes.score100);
});

test('classifyVibeCheckTier maps thresholds and velocity overrides cleanly', () => {
  assert.deepEqual(classifyVibeCheckTier(72), { tier: 'trending', isTrending: true });
  assert.deepEqual(classifyVibeCheckTier(56, { isVelocityTrending: true }), {
    tier: 'trending',
    isTrending: true,
  });
  assert.deepEqual(classifyVibeCheckTier(55), { tier: 'rising', isTrending: false });
  assert.deepEqual(classifyVibeCheckTier(32), { tier: 'steady', isTrending: false });
  assert.deepEqual(classifyVibeCheckTier(15), { tier: 'emerging', isTrending: false });
});
