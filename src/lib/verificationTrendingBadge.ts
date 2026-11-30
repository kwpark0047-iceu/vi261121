import type { CatalogProject } from '../types/vibeatlas';
import { computeStarVelocity30d } from './githubMaintenance';
import type { MakerVerificationInfo } from './makerVerification';
import { computeWeeklyStarGain, type TrendingProjectInfo } from './trendingStars';

export type VerificationTrendingBadgeMode =
  | 'verified_and_trending'
  | 'trending'
  | 'verified'
  | 'none';

export type VerificationSourceKind = 'maker_and_catalog' | 'maker' | 'catalog' | 'none';

export type StarGrowthSourceKind =
  | 'star_velocity_30d'
  | 'star_gain_7d'
  | 'catalog_trending'
  | 'none';

export interface VerificationTrendingBadgeState {
  mode: VerificationTrendingBadgeMode;
  isVerified: boolean;
  verificationSource: VerificationSourceKind;
  hasHighStarGrowth: boolean;
  starGrowthDelta: number;
  starVelocityPerDay: number | null;
  growthWindowDays: number | null;
  growthSource: StarGrowthSourceKind;
  isSurging: boolean;
}

export interface ResolveVerificationTrendingOptions {
  starTrending?: TrendingProjectInfo;
  makerVerification?: MakerVerificationInfo;
  starSnapshots?: Record<string, number>;
  nowMs?: number;
  highStarGrowthThreshold7d?: number;
  highStarGrowthThreshold30d?: number;
  highVelocityStarsPerDayThreshold?: number;
}

const DEFAULT_HIGH_STAR_GROWTH_7D = 50;
const DEFAULT_HIGH_STAR_GROWTH_30D = 100;
const DEFAULT_HIGH_VELOCITY_PER_DAY = 5;
const SURGING_VELOCITY_THRESHOLD = 25;
const SURGING_DELTA_THRESHOLD = 500;

function roundVelocity(raw: number): number {
  const abs = Math.abs(raw);
  if (abs > 0 && abs < 0.1) {
    return Number(raw.toFixed(2));
  }
  return Number(raw.toFixed(1));
}

/**
 * Resolves the dynamic Verification & Star-Growth Trending state for a project card
 * using verifiable repository verification status, maker claims, 7-day star gains,
 * and multi-day / 30-day star growth velocity snapshots.
 */
export function resolveVerificationTrendingBadgeState(
  project: Pick<
    CatalogProject,
    'id' | 'verificationStatus' | 'githubRepo' | 'githubStars' | 'lastSyncedAt' | 'historicalSignals'
  >,
  options: ResolveVerificationTrendingOptions = {}
): VerificationTrendingBadgeState {
  const {
    starTrending,
    makerVerification,
    starSnapshots,
    nowMs = Date.now(),
    highStarGrowthThreshold7d = DEFAULT_HIGH_STAR_GROWTH_7D,
    highStarGrowthThreshold30d = DEFAULT_HIGH_STAR_GROWTH_30D,
    highVelocityStarsPerDayThreshold = DEFAULT_HIGH_VELOCITY_PER_DAY,
  } = options;

  const catalogVerified = project.verificationStatus === 'verified';
  const makerVerified = makerVerification?.status === 'claimed_verified';
  const isVerified = catalogVerified || makerVerified;
  const verificationSource: VerificationSourceKind =
    catalogVerified && makerVerified
      ? 'maker_and_catalog'
      : makerVerified
        ? 'maker'
        : catalogVerified
          ? 'catalog'
          : 'none';

  const weeklyGain7d = computeWeeklyStarGain(
    project as CatalogProject,
    starSnapshots ?? {},
    nowMs,
    7
  );
  const rankedStarGain7d =
    starTrending && starTrending.starsGained7d > 0 ? Math.round(starTrending.starsGained7d) : 0;
  const effectiveGain7d = Math.max(weeklyGain7d, rankedStarGain7d);

  const velocity30d = computeStarVelocity30d({
    project,
    snapshots: starSnapshots,
    nowMs,
  });

  const velocityDelta =
    velocity30d.status === 'compared' &&
    velocity30d.deltaStars !== null &&
    velocity30d.deltaStars > 0
      ? Math.round(velocity30d.deltaStars)
      : 0;
  const velocityRate =
    velocity30d.status === 'compared' &&
    velocity30d.starsPerDay !== null &&
    velocity30d.starsPerDay > 0
      ? velocity30d.starsPerDay
      : null;

  const has30dHighGrowth =
    velocityDelta > 0 &&
    ((velocityRate !== null && velocityRate >= highVelocityStarsPerDayThreshold) ||
      velocityDelta >= highStarGrowthThreshold30d);

  const has7dHighGrowth =
    rankedStarGain7d > 0 || effectiveGain7d >= highStarGrowthThreshold7d;

  let hasHighStarGrowth = false;
  let starGrowthDelta = 0;
  let starVelocityPerDay: number | null = null;
  let growthWindowDays: number | null = null;
  let growthSource: StarGrowthSourceKind = 'none';

  if (has30dHighGrowth && has7dHighGrowth) {
    // Prefer longer multi-day / 30d trend when it captures strictly more growth across > 7 days
    if (
      velocity30d.comparisonDays !== null &&
      velocity30d.comparisonDays > 7 &&
      (velocityDelta > effectiveGain7d ||
        (velocityDelta === effectiveGain7d && rankedStarGain7d === 0))
    ) {
      hasHighStarGrowth = true;
      starGrowthDelta = velocityDelta;
      starVelocityPerDay = velocityRate;
      growthWindowDays = velocity30d.comparisonDays;
      growthSource = 'star_velocity_30d';
    } else if (rankedStarGain7d >= effectiveGain7d && rankedStarGain7d > 0) {
      hasHighStarGrowth = true;
      starGrowthDelta = rankedStarGain7d;
      starVelocityPerDay = roundVelocity(rankedStarGain7d / 7);
      growthWindowDays = 7;
      growthSource = 'catalog_trending';
    } else {
      hasHighStarGrowth = true;
      starGrowthDelta = effectiveGain7d;
      starVelocityPerDay = roundVelocity(effectiveGain7d / 7);
      growthWindowDays = 7;
      growthSource = 'star_gain_7d';
    }
  } else if (has7dHighGrowth) {
    hasHighStarGrowth = true;
    if (rankedStarGain7d >= effectiveGain7d && rankedStarGain7d > 0) {
      starGrowthDelta = rankedStarGain7d;
      starVelocityPerDay = roundVelocity(rankedStarGain7d / 7);
      growthWindowDays = 7;
      growthSource = 'catalog_trending';
    } else {
      starGrowthDelta = effectiveGain7d;
      starVelocityPerDay = roundVelocity(effectiveGain7d / 7);
      growthWindowDays = 7;
      growthSource = 'star_gain_7d';
    }
  } else if (has30dHighGrowth) {
    hasHighStarGrowth = true;
    starGrowthDelta = velocityDelta;
    starVelocityPerDay = velocityRate;
    growthWindowDays = velocity30d.comparisonDays ?? 30;
    growthSource = 'star_velocity_30d';
  }

  const isSurging =
    hasHighStarGrowth &&
    ((starVelocityPerDay !== null && starVelocityPerDay >= SURGING_VELOCITY_THRESHOLD) ||
      starGrowthDelta >= SURGING_DELTA_THRESHOLD ||
      starTrending?.rank === 1);

  const mode: VerificationTrendingBadgeMode =
    isVerified && hasHighStarGrowth
      ? 'verified_and_trending'
      : hasHighStarGrowth
        ? 'trending'
        : isVerified
          ? 'verified'
          : 'none';

  return {
    mode,
    isVerified,
    verificationSource,
    hasHighStarGrowth,
    starGrowthDelta,
    starVelocityPerDay,
    growthWindowDays,
    growthSource,
    isSurging,
  };
}
