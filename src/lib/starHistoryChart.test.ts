import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLast30DaysStarHistory, computeStarHistoryDomain } from './starHistoryChart';

test('buildLast30DaysStarHistory returns no_repo when githubRepo is empty', () => {
  const res = buildLast30DaysStarHistory({
    githubRepo: '',
    githubStars: 0,
    lastSyncedAt: '',
  });
  assert.equal(res.status, 'no_repo');
  assert.equal(res.points.length, 0);
});

test('buildLast30DaysStarHistory returns unsynced when no snapshots or synced timestamp exist', () => {
  const res = buildLast30DaysStarHistory(
    {
      githubRepo: 'modelcontextprotocol/servers',
      githubStars: 0,
      lastSyncedAt: '',
    },
    { snapshots: {}, nowIso: '2026-11-29T10:00:00.000Z' }
  );
  assert.equal(res.status, 'unsynced');
  assert.equal(res.points.length, 0);
});

test('buildLast30DaysStarHistory produces 30-day points with accurate growth from multi-day snapshots', () => {
  const snapshots: Record<string, number> = {
    '2026-10-20': 900, // outside 30d window (acts as prior baseline)
    '2026-11-05': 980,
    '2026-11-18': 1110,
    '2026-11-29': 1250,
  };

  const res = buildLast30DaysStarHistory(
    {
      githubRepo: 'example/repo',
      githubStars: 1250,
      lastSyncedAt: '2026-11-29T08:00:00.000Z',
    },
    { snapshots, nowIso: '2026-11-29T10:00:00.000Z' }
  );

  assert.equal(res.status, 'trend');
  assert.equal(res.points.length, 30);
  assert.equal(res.windowStartDate, '2026-10-31');
  assert.equal(res.windowEndDate, '2026-11-29');
  assert.equal(res.baselineStars, 900);
  assert.equal(res.latestStars, 1250);
  assert.equal(res.netGrowth30d, 350);
  assert.equal(res.snapshotCount, 3);
  assert.equal(res.peakGain?.date, '2026-11-29');
  assert.equal(res.peakGain?.delta, 140);

  const nov05 = res.points.find((p) => p.date === '2026-11-05');
  assert.equal(nov05?.isSnapshot, true);
  assert.equal(nov05?.stars, 980);
  assert.equal(nov05?.growth, 80);

  const nov06 = res.points.find((p) => p.date === '2026-11-06');
  assert.equal(nov06?.isSnapshot, false);
  assert.equal(nov06?.stars, 980);
  assert.equal(nov06?.growth, 80);
});

test('buildLast30DaysStarHistory handles single snapshot cleanly without fabricating past deltas', () => {
  const res = buildLast30DaysStarHistory(
    {
      githubRepo: 'example/repo',
      githubStars: 5400,
      lastSyncedAt: '2026-11-29T08:00:00.000Z',
    },
    { snapshots: {}, nowIso: '2026-11-29T10:00:00.000Z' }
  );

  assert.equal(res.status, 'single_snapshot');
  assert.equal(res.points.length, 30);
  assert.equal(res.snapshotCount, 1);
  assert.equal(res.latestStars, 5400);
  assert.equal(res.netGrowth30d, 0);
  const nonNull = res.points.filter((p) => p.stars !== null);
  assert.equal(nonNull.length, 1);
  assert.equal(nonNull[0]?.date, '2026-11-29');
  assert.equal(nonNull[0]?.isSnapshot, true);
});

test('computeStarHistoryDomain returns legible padded bounds for growth and total stars', () => {
  const res = buildLast30DaysStarHistory(
    {
      githubRepo: 'example/repo',
      githubStars: 2200,
      lastSyncedAt: '2026-11-29T08:00:00.000Z',
    },
    {
      snapshots: {
        '2026-11-10': 2000,
        '2026-11-29': 2200,
      },
      nowIso: '2026-11-29T10:00:00.000Z',
    }
  );
  const growthDomain = computeStarHistoryDomain(res.points, 'growth');
  assert.ok(growthDomain[0] <= 0);
  assert.ok(growthDomain[1] > 200);

  const starsDomain = computeStarHistoryDomain(res.points, 'stars');
  assert.ok(starsDomain[0] < 2000);
  assert.ok(starsDomain[1] > 2200);
});
