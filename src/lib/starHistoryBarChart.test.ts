import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStarHistoryBarSeries,
  computeStarBarDomain,
} from './starHistoryBarChart';
import type { DailySignalPoint } from '../types/vibeatlas';

test('buildStarHistoryBarSeries returns no_repo when githubRepo is empty', () => {
  const result = buildStarHistoryBarSeries({
    githubRepo: '',
    githubStars: 0,
    lastSyncedAt: '',
    historicalSignals: [],
  });

  assert.equal(result.status, 'no_repo');
  assert.equal(result.points.length, 0);
  assert.equal(result.latestStars, 0);
});

test('buildStarHistoryBarSeries returns unsynced when repo has no snapshots or star deltas', () => {
  const signals: DailySignalPoint[] = [
    { date: '2026-11-28', githubStarsDelta: 0, internalLikes: 10, internalBookmarks: 5 },
    { date: '2026-11-29', githubStarsDelta: 0, internalLikes: 12, internalBookmarks: 6 },
  ];

  const result = buildStarHistoryBarSeries(
    {
      githubRepo: 'modelcontextprotocol/servers',
      githubStars: 0,
      lastSyncedAt: '',
      historicalSignals: signals,
    },
    { snapshots: {}, nowIso: '2026-11-29T12:00:00.000Z' }
  );

  assert.equal(result.status, 'unsynced');
  assert.equal(result.points.length, 0);
});

test('buildStarHistoryBarSeries handles single snapshot cleanly without fabricating growth', () => {
  const result = buildStarHistoryBarSeries(
    {
      githubRepo: 'cline/cline',
      githubStars: 18400,
      lastSyncedAt: '2026-11-29T08:30:00.000Z',
      historicalSignals: [],
    },
    { snapshots: {}, range: '30d', nowIso: '2026-11-29T12:00:00.000Z' }
  );

  assert.equal(result.status, 'single_snapshot');
  assert.equal(result.snapshotCount, 1);
  assert.equal(result.latestStars, 18400);
  assert.equal(result.netGain, 0);
  assert.equal(result.points.length, 1);
  assert.equal(result.points[0]?.date, '2026-11-29');
  assert.equal(result.points[0]?.stars, 18400);
  assert.equal(result.points[0]?.dailyGain, 0);
});

test('buildStarHistoryBarSeries computes daily gain bars, forward-filled stars, and peak day from snapshots', () => {
  const snapshots: Record<string, number> = {
    '2026-11-20': 1000,
    '2026-11-22': 1080,
    '2026-11-24': 1320,
    '2026-11-26': 1390,
  };

  const result = buildStarHistoryBarSeries(
    {
      githubRepo: 'example/star-bar',
      githubStars: 1390,
      lastSyncedAt: '2026-11-26T09:00:00.000Z',
      historicalSignals: [],
    },
    { snapshots, range: '30d', nowIso: '2026-11-29T12:00:00.000Z' }
  );

  assert.equal(result.status, 'trend');
  assert.equal(result.snapshotCount, 4);
  assert.equal(result.baselineStars, 1000);
  assert.equal(result.latestStars, 1390);
  assert.equal(result.netGain, 390);
  assert.equal(result.points.length, 7); // Nov 20 through Nov 26 inclusive
  assert.equal(result.peakGain?.date, '2026-11-24');
  assert.equal(result.peakGain?.delta, 240);

  const nov21 = result.points.find((p) => p.date === '2026-11-21');
  assert.equal(nov21?.isSnapshot, false);
  assert.equal(nov21?.stars, 1000);
  assert.equal(nov21?.dailyGain, 0);

  const nov24 = result.points.find((p) => p.date === '2026-11-24');
  assert.equal(nov24?.isSnapshot, true);
  assert.equal(nov24?.dailyGain, 240);
  assert.equal(nov24?.isPeak, true);
});

test('buildStarHistoryBarSeries respects 14d vs all range and uses prior baseline accurately', () => {
  const snapshots: Record<string, number> = {
    '2026-10-10': 500,
    '2026-11-18': 820,
    '2026-11-28': 950,
  };

  const range14 = buildStarHistoryBarSeries(
    {
      githubRepo: 'example/range-check',
      githubStars: 950,
      lastSyncedAt: '2026-11-28T10:00:00.000Z',
    },
    { snapshots, range: '14d', nowIso: '2026-11-29T10:00:00.000Z' }
  );

  assert.equal(range14.status, 'trend');
  assert.equal(range14.snapshotCount, 2);
  assert.equal(range14.baselineStars, 500);
  assert.equal(range14.netGain, 450);

  const rangeAll = buildStarHistoryBarSeries(
    {
      githubRepo: 'example/range-check',
      githubStars: 950,
      lastSyncedAt: '2026-11-28T10:00:00.000Z',
    },
    { snapshots, range: 'all', nowIso: '2026-11-29T10:00:00.000Z' }
  );

  assert.equal(rangeAll.status, 'trend');
  assert.equal(rangeAll.snapshotCount, 3);
  assert.equal(rangeAll.points.length, 3); // Span > 35d switches cleanly to snapshot-anchored bars
  assert.equal(rangeAll.peakGain?.date, '2026-11-18');
  assert.equal(rangeAll.peakGain?.delta, 320);
});

test('buildStarHistoryBarSeries reconstructs trend from historicalSignals when star deltas exist', () => {
  const signals: DailySignalPoint[] = [
    { date: '2026-11-25', githubStarsDelta: 10, internalLikes: 1, internalBookmarks: 1 },
    { date: '2026-11-26', githubStarsDelta: 25, internalLikes: 2, internalBookmarks: 1 },
    { date: '2026-11-27', githubStarsDelta: 60, internalLikes: 3, internalBookmarks: 2 },
  ];

  const result = buildStarHistoryBarSeries(
    {
      githubRepo: 'example/signals-only',
      githubStars: 200,
      lastSyncedAt: '2026-11-27T08:00:00.000Z',
      historicalSignals: signals,
    },
    { snapshots: {}, range: '14d', nowIso: '2026-11-27T12:00:00.000Z' }
  );

  assert.equal(result.status, 'trend');
  assert.equal(result.points.length, 3);
  assert.equal(result.points[0]?.stars, 115);
  assert.equal(result.points[1]?.stars, 140);
  assert.equal(result.points[2]?.stars, 200);
  assert.equal(result.peakGain?.date, '2026-11-27');
  assert.equal(result.peakGain?.delta, 60);
});

test('computeStarBarDomain returns clean zero-anchored bounds for stars and signed bounds for dailyGain', () => {
  const res = buildStarHistoryBarSeries(
    {
      githubRepo: 'example/domain',
      githubStars: 1120,
      lastSyncedAt: '2026-11-25T10:00:00.000Z',
    },
    {
      snapshots: {
        '2026-11-22': 1000,
        '2026-11-24': 1150,
        '2026-11-25': 1120, // slight drop (-30)
      },
      nowIso: '2026-11-25T12:00:00.000Z',
    }
  );

  const starsDomain = computeStarBarDomain(res.points, 'stars');
  assert.equal(starsDomain[0], 0);
  assert.ok(starsDomain[1] > 1150);

  const gainDomain = computeStarBarDomain(res.points, 'dailyGain');
  assert.ok(gainDomain[0] < -30);
  assert.ok(gainDomain[1] > 150);
});
