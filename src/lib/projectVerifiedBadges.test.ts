import assert from 'node:assert/strict';
import test from 'node:test';
import { CURATED_SEED_PROJECTS } from '../data/seedCatalog';
import type { CatalogProject } from '../types/vibeatlas';
import type { MakerVerificationInfo } from './makerVerification';
import {
  hasVibeCodedMetadata,
  isCuratedCatalogProject,
  resolveProjectVerifiedProvenanceBadges,
} from './projectVerifiedBadges';

const BASE_FIRESTORE_PROJECT: CatalogProject = {
  ...CURATED_SEED_PROJECTS[0],
  id: 'firestore_proj_1',
  slug: 'firestore-proj-1',
  name: 'Firestore App',
  developmentPlatform: 'cursor',
  provenanceSource: 'maker_submitted',
  verificationStatus: 'verified',
  isCuratedSeed: false,
  categories: ['Web Tool'],
  techStack: ['React', 'TypeScript'],
};

const CLAIMED_MAKER: MakerVerificationInfo = {
  status: 'claimed_verified',
  isClaimedByMaker: true,
  method: 'github_repo',
  matchedClaim: null,
  lastRejectedClaim: null,
  isCurrentUserOwner: false,
  makerDisplayName: 'Test Maker',
  makerHandle: '@test',
};

test('hasVibeCodedMetadata detects named AI platforms, explicit flag, and tags while respecting false', () => {
  assert.equal(hasVibeCodedMetadata(BASE_FIRESTORE_PROJECT), true);
  assert.equal(
    hasVibeCodedMetadata({
      developmentPlatform: 'custom',
      categories: ['Productivity'],
      techStack: ['React'],
    }),
    false
  );
  assert.equal(
    hasVibeCodedMetadata({
      developmentPlatform: 'custom',
      categories: ['Vibe-Coded'],
      techStack: [],
    }),
    true
  );
  assert.equal(
    hasVibeCodedMetadata({
      developmentPlatform: 'custom',
      categories: [],
      techStack: [],
      isVibeCoded: true,
    }),
    true
  );
  assert.equal(
    hasVibeCodedMetadata({
      developmentPlatform: 'cursor',
      categories: ['Vibe-Coded'],
      techStack: [],
      isVibeCoded: false,
    }),
    false
  );
});

test('isCuratedCatalogProject identifies editorial_curated, Firestore isCurated, and curated seed items', () => {
  assert.equal(
    isCuratedCatalogProject({
      provenanceSource: 'maker_submitted',
      isCuratedSeed: false,
    }),
    false
  );
  assert.equal(
    isCuratedCatalogProject({
      provenanceSource: 'editorial_curated',
      isCuratedSeed: false,
    }),
    true
  );
  assert.equal(
    isCuratedCatalogProject({
      provenanceSource: 'maker_submitted',
      isCuratedSeed: false,
      isCurated: true,
    }),
    true
  );
  assert.equal(
    isCuratedCatalogProject({
      provenanceSource: 'github_sync',
      isCuratedSeed: true,
    }),
    true
  );
});

test('resolveProjectVerifiedProvenanceBadges returns verified vibe-coded and curated badges accurately', () => {
  const liveVibeCoded = resolveProjectVerifiedProvenanceBadges(BASE_FIRESTORE_PROJECT);
  assert.deepEqual(liveVibeCoded, [
    {
      kind: 'vibe_coded_verified',
      platform: 'cursor',
      source: 'firestore_metadata',
    },
  ]);

  const liveEditorialCustom = resolveProjectVerifiedProvenanceBadges({
    ...BASE_FIRESTORE_PROJECT,
    developmentPlatform: 'custom',
    provenanceSource: 'editorial_curated',
    verificationStatus: 'verified',
  });
  assert.deepEqual(liveEditorialCustom, [
    {
      kind: 'curated_verified',
      source: 'editorial_curated',
    },
  ]);

  const liveEditorialAndVibe = resolveProjectVerifiedProvenanceBadges({
    ...BASE_FIRESTORE_PROJECT,
    developmentPlatform: 'lovable',
    provenanceSource: 'editorial_curated',
    verificationStatus: 'verified',
  });
  assert.deepEqual(
    liveEditorialAndVibe.map((b) => b.kind),
    ['vibe_coded_verified', 'curated_verified']
  );

  const unverifiedDraft = resolveProjectVerifiedProvenanceBadges({
    ...BASE_FIRESTORE_PROJECT,
    verificationStatus: 'unverified',
  });
  assert.deepEqual(unverifiedDraft, []);

  const makerClaimedUnverifiedDoc = resolveProjectVerifiedProvenanceBadges(
    {
      ...BASE_FIRESTORE_PROJECT,
      developmentPlatform: 'bolt',
      verificationStatus: 'unverified',
    },
    { makerVerification: CLAIMED_MAKER }
  );
  assert.deepEqual(makerClaimedUnverifiedDoc, [
    {
      kind: 'vibe_coded_verified',
      platform: 'bolt',
      source: 'maker_verified',
    },
  ]);
});

test('seed catalog curated items never leak verified provenance badges onto unverified or pending entries', () => {
  const cline = CURATED_SEED_PROJECTS.find((p) => p.id === 'cline-coding-agent')!;
  const browserUse = CURATED_SEED_PROJECTS.find((p) => p.id === 'browser-use-agent')!;
  const boltKit = CURATED_SEED_PROJECTS.find((p) => p.id === 'bolt-vite-starter-kit')!;
  const receiptMcp = CURATED_SEED_PROJECTS.find((p) => p.id === 'seoul-mcp-receipt-scanner')!;

  assert.deepEqual(
    resolveProjectVerifiedProvenanceBadges(cline).map((b) => b.kind),
    ['vibe_coded_verified', 'curated_verified']
  );
  assert.deepEqual(
    resolveProjectVerifiedProvenanceBadges(browserUse).map((b) => b.kind),
    ['curated_verified']
  );
  assert.deepEqual(resolveProjectVerifiedProvenanceBadges(boltKit), []);
  assert.deepEqual(resolveProjectVerifiedProvenanceBadges(receiptMcp), []);
});
