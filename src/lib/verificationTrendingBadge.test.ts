import assert from 'node:assert/strict';
import test from 'node:test';
import { CURATED_SEED_PROJECTS } from '../data/seedCatalog';
import type { CatalogProject } from '../types/vibeatlas';
import type { MakerVerificationInfo } from './makerVerification';
import { resolveVerificationTrendingBadgeState } from './verificationTrendingBadge';

const BASE_PROJECT: CatalogProject = {
  ...CURATED_SEED_PROJECTS[0],
  id: 'test-proj',
  slug: 'test-proj',
  githubRepo: 'org/test-proj',
  githubStars: 1200,
  lastSyncedAt: '2026-11-30T00:00:00.000Z',
  verificationStatus: 'unverified',
  historicalSignals: [],
};

const NOW_MS = Date.parse('2026-11-30T12:00:00.000Z');

test('resolveVerificationTrendingBadgeState returns verified state for catalog or maker verified projects', () => {
  const catalogVerified = resolveVerificationTrendingBadgeState(
    { ...BASE_PROJECT, verificationStatus: 'verified' },
    { nowMs: NOW_MS }
  );
  assert.equal(catalogVerified.mode, 'verified');
  assert.equal(catalogVerified.isVerified, true);
  assert.equal(catalogVerified.verificationSource, 'catalog');
  assert.equal(catalogVerified.hasHighStarGrowth, false);

  const claimedMaker: MakerVerificationInfo = {
    status: 'claimed_verified',
    isClaimedByMaker: true,
    method: 'github_repo',
    matchedClaim: null,
    lastRejectedClaim: null,
    makerDisplayName: 'Test Maker',
    makerHandle: '@test',
    isCurrentUserOwner: false,
  };

  const bothVerified = resolveVerificationTrendingBadgeState(
    { ...BASE_PROJECT, verificationStatus: 'verified' },
    { makerVerification: claimedMaker, nowMs: NOW_MS }
  );
  assert.equal(bothVerified.mode, 'verified');
  assert.equal(bothVerified.verificationSource, 'maker_and_catalog');

  const unverifiedFlat = resolveVerificationTrendingBadgeState(BASE_PROJECT, { nowMs: NOW_MS });
  assert.equal(unverifiedFlat.mode, 'none');
  assert.equal(unverifiedFlat.isVerified, false);
  assert.equal(unverifiedFlat.hasHighStarGrowth, false);
});

test('resolveVerificationTrendingBadgeState highlights high 7-day star growth from snapshots or trending info', () => {
  const snapshotTrending = resolveVerificationTrendingBadgeState(
    { ...BASE_PROJECT, verificationStatus: 'unverified', githubStars: 1380 },
    {
      starSnapshots: {
        '2026-11-23': 1200,
        '2026-11-30': 1380,
      },
      nowMs: NOW_MS,
    }
  );
  assert.equal(snapshotTrending.mode, 'trending');
  assert.equal(snapshotTrending.hasHighStarGrowth, true);
  assert.equal(snapshotTrending.starGrowthDelta, 180);
  assert.equal(snapshotTrending.growthWindowDays, 7);
  assert.equal(snapshotTrending.growthSource, 'star_gain_7d');
  assert.equal(snapshotTrending.starVelocityPerDay, 25.7);
  assert.equal(snapshotTrending.isSurging, true);

  const rankedTrending = resolveVerificationTrendingBadgeState(
    { ...BASE_PROJECT, verificationStatus: 'verified' },
    {
      starTrending: { rank: 2, starsGained7d: 95 },
      nowMs: NOW_MS,
    }
  );
  assert.equal(rankedTrending.mode, 'verified_and_trending');
  assert.equal(rankedTrending.isVerified, true);
  assert.equal(rankedTrending.hasHighStarGrowth, true);
  assert.equal(rankedTrending.starGrowthDelta, 95);
  assert.equal(rankedTrending.growthSource, 'catalog_trending');
  assert.equal(rankedTrending.starVelocityPerDay, 13.6);
});

test('resolveVerificationTrendingBadgeState detects 30-day high star velocity even when 7-day gain is modest', () => {
  const velocityProject: CatalogProject = {
    ...BASE_PROJECT,
    verificationStatus: 'verified',
    githubStars: 2600,
    lastSyncedAt: '2026-11-30T00:00:00.000Z',
  };

  const state = resolveVerificationTrendingBadgeState(velocityProject, {
    starSnapshots: {
      '2026-10-31': 2000,
      '2026-11-22': 2575,
      '2026-11-26': 2580,
      '2026-11-30': 2600, // only +25 in last 7d, but +600 over 30d (20★/day)
    },
    nowMs: NOW_MS,
  });

  assert.equal(state.mode, 'verified_and_trending');
  assert.equal(state.hasHighStarGrowth, true);
  assert.equal(state.growthSource, 'star_velocity_30d');
  assert.equal(state.starGrowthDelta, 600);
  assert.equal(state.growthWindowDays, 30);
  assert.equal(state.starVelocityPerDay, 20);
  assert.equal(state.isSurging, true);
});

test('resolveVerificationTrendingBadgeState ignores low or negative star changes', () => {
  const lowGrowth = resolveVerificationTrendingBadgeState(
    { ...BASE_PROJECT, verificationStatus: 'unverified', githubStars: 1210 },
    {
      starSnapshots: {
        '2026-10-31': 1200,
        '2026-11-30': 1210,
      },
      nowMs: NOW_MS,
    }
  );
  assert.equal(lowGrowth.mode, 'none');
  assert.equal(lowGrowth.hasHighStarGrowth, false);

  const negativeGrowth = resolveVerificationTrendingBadgeState(
    { ...BASE_PROJECT, verificationStatus: 'verified', githubStars: 1100 },
    {
      starSnapshots: {
        '2026-10-31': 1300,
        '2026-11-30': 1100,
      },
      nowMs: NOW_MS,
    }
  );
  assert.equal(negativeGrowth.mode, 'verified');
  assert.equal(negativeGrowth.hasHighStarGrowth, false);
});
