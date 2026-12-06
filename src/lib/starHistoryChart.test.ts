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
  assert.equal(growthDomain[0], 0);
  assert.ok(growthDomain[1] > 200);

  const starsDomain = computeStarHistoryDomain(res.points, 'stars');
  assert.ok(starsDomain[0] < 2000);
  assert.ok(starsDomain[1] > 2200);

  const deltaDomain = computeStarHistoryDomain(res.points, 'dailyDelta');
  assert.equal(deltaDomain[0], 0);
  assert.ok(deltaDomain[1] > 200);
});

test('buildLast30DaysStarHistory supports 7d and all ranges cleanly with peak tagging', () => {
  const snapshots: Record<string, number> = {
    '2026-09-01': 400,
    '2026-10-15': 750,
    '2026-11-20': 980,
    '2026-11-24': 1120,
    '2026-11-29': 1300,
  };

  const range7d = buildLast30DaysStarHistory(
    {
      githubRepo: 'example/ranges',
      githubStars: 1300,
      lastSyncedAt: '2026-11-29T08:00:00.000Z',
    },
    { snapshots, range: '7d', nowIso: '2026-11-29T10:00:00.000Z' }
  );

  assert.equal(range7d.status, 'trend');
  assert.equal(range7d.range, '7d');
  assert.equal(range7d.points.length, 7);
  assert.equal(range7d.baselineStars, 980);
  assert.equal(range7d.netGrowth30d, 320);
  assert.equal(range7d.peakGain?.date, '2026-11-29');
  assert.equal(range7d.peakGain?.delta, 180);
  assert.equal(range7d.points.find((p) => p.date === '2026-11-29')?.isPeak, true);

  const rangeAll = buildLast30DaysStarHistory(
    {
      githubRepo: 'example/ranges',
      githubStars: 1300,
      lastSyncedAt: '2026-11-29T08:00:00.000Z',
    },
    { snapshots, range: 'all', nowIso: '2026-11-29T10:00:00.000Z' }
  );

  assert.equal(rangeAll.status, 'trend');
  assert.equal(rangeAll.range, 'all');
  assert.equal(rangeAll.points.length, 5); // span > 45 days switches cleanly to snapshot-anchored line points
  assert.equal(rangeAll.baselineStars, 400);
  assert.equal(rangeAll.netGrowth30d, 900);
  assert.equal(rangeAll.peakGain?.date, '2026-10-15');
  assert.equal(rangeAll.peakGain?.delta, 350);
});

test('buildLast30DaysStarHistory reconstructs star line history from historicalSignals deltas when snapshots are absent', () => {
  const res = buildLast30DaysStarHistory(
    {
      githubRepo: 'example/signals-line',
      githubStars: 500,
      lastSyncedAt: '2026-11-29T09:00:00.000Z',
      historicalSignals: [
        { date: '2026-11-26', githubStarsDelta: 15, internalLikes: 2, internalBookmarks: 1 },
        { date: '2026-11-27', githubStarsDelta: 30, internalLikes: 3, internalBookmarks: 2 },
        { date: '2026-11-28', githubStarsDelta: 45, internalLikes: 4, internalBookmarks: 3 },
        { date: '2026-11-29', githubStarsDelta: 25, internalLikes: 5, internalBookmarks: 4 },
      ],
    },
    { snapshots: {}, range: '30d', nowIso: '2026-11-29T12:00:00.000Z' }
  );

  assert.equal(res.status, 'trend');
  assert.equal(res.points.length, 4);
  assert.equal(res.baselineStars, 400);
  assert.equal(res.latestStars, 500);
  assert.equal(res.netGrowth30d, 100);
  assert.deepEqual(
    res.points.map((p) => p.stars),
    [400, 430, 475, 500]
  );
  assert.equal(res.peakGain?.date, '2026-11-28');
  assert.equal(res.peakGain?.delta, 45);
});
