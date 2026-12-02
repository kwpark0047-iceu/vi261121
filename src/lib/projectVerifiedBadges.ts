import type { CatalogProject, DevelopmentPlatform } from '../types/vibeatlas';
import type { MakerVerificationInfo } from './makerVerification';

export type VerifiedProvenanceBadgeKind = 'vibe_coded_verified' | 'curated_verified';

export type VerifiedProvenanceSource =
  | 'firestore_metadata'
  | 'maker_verified'
  | 'editorial_curated'
  | 'curated_catalog';

export interface ProjectVerifiedProvenanceBadge {
  kind: VerifiedProvenanceBadgeKind;
  platform?: DevelopmentPlatform;
  source: VerifiedProvenanceSource;
}

export const VIBE_CODING_PLATFORMS: ReadonlySet<DevelopmentPlatform> = new Set([
  'lovable',
  'cursor',
  'windsurf',
  'bolt',
  'v0',
  'claude_code',
  'replit',
]);

const VIBE_CODED_TAG_TOKENS = new Set([
  'vibe-coded',
  'vibe_coded',
  'vibe coded',
  'vibe-coding',
  'vibe_coding',
  'vibe coding',
  '바이브코딩',
  '바이브 코딩',
]);

/**
 * Determines whether a project has verifiable vibe-coded build metadata
 * from Firestore project fields (`isVibeCoded`, named AI builder platform, or tags).
 */
export function hasVibeCodedMetadata(
  project: Pick<
    CatalogProject,
    'developmentPlatform' | 'categories' | 'techStack' | 'isVibeCoded'
  >
): boolean {
  if (project.isVibeCoded === true) return true;
  if (project.isVibeCoded === false) return false;
  if (VIBE_CODING_PLATFORMS.has(project.developmentPlatform)) return true;

  const combinedTags = [...(project.categories ?? []), ...(project.techStack ?? [])];
  return combinedTags.some((tag) => VIBE_CODED_TAG_TOKENS.has(tag.trim().toLowerCase()));
}

/**
 * Determines whether a project originates from editorial curation or the curated catalog.
 */
export function isCuratedCatalogProject(
  project: Pick<CatalogProject, 'provenanceSource' | 'isCuratedSeed' | 'isCurated'>
): boolean {
  if (project.provenanceSource === 'editorial_curated') return true;
  if (project.isCurated === true) return true;
  if (project.isCurated === false) return false;
  return project.isCuratedSeed === true;
}

/**
 * Derives verified provenance badges ('vibe_coded_verified' and 'curated_verified')
 * directly from Firestore project metadata and maker verification records.
 * Unverified or pending projects never receive verified provenance badges.
 */
export function resolveProjectVerifiedProvenanceBadges(
  project: Pick<
    CatalogProject,
    | 'verificationStatus'
    | 'provenanceSource'
    | 'developmentPlatform'
    | 'categories'
    | 'techStack'
    | 'isCuratedSeed'
    | 'isCurated'
    | 'isVibeCoded'
  >,
  options: {
    makerVerification?: MakerVerificationInfo | null;
  } = {}
): ProjectVerifiedProvenanceBadge[] {
  const badges: ProjectVerifiedProvenanceBadge[] = [];
  const isMakerVerified = options.makerVerification?.status === 'claimed_verified';
  const isCatalogVerified = project.verificationStatus === 'verified';
  const isVerified = isCatalogVerified || isMakerVerified;

  if (isVerified && hasVibeCodedMetadata(project)) {
    badges.push({
      kind: 'vibe_coded_verified',
      platform:
        project.developmentPlatform && project.developmentPlatform !== 'custom'
          ? project.developmentPlatform
          : undefined,
      source:
        isMakerVerified && !isCatalogVerified ? 'maker_verified' : 'firestore_metadata',
    });
  }

  const isEditorial = project.provenanceSource === 'editorial_curated';
  const isCuratedVerified =
    isCuratedCatalogProject(project) &&
    (isVerified || (isEditorial && project.verificationStatus !== 'pending'));

  if (isCuratedVerified) {
    badges.push({
      kind: 'curated_verified',
      source: isEditorial ? 'editorial_curated' : 'curated_catalog',
    });
  }

  return badges;
}
