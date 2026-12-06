import type { CatalogProject } from '../types/vibeatlas';

function parseIsoMs(iso: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

export interface HeroRollingProjectItem {
  project: CatalogProject;
  isLiveSubmission: boolean;
  isMakerSubmitted: boolean;
  launchDateShort: string;
}

/**
 * Selects newly registered / maker-submitted projects for the hero rolling image showcase.
 * Prioritizes live community submissions first, then maker-submitted entries, newest-first.
 */
export function selectRollingHeroProjects(
  projects: ReadonlyArray<CatalogProject>,
  limit = 6
): HeroRollingProjectItem[] {
  const safeLimit = Math.max(1, limit);
  const seen = new Set<string>();
  const uniqueProjects: CatalogProject[] = [];

  for (const project of projects) {
    if (!project || !project.id || seen.has(project.id)) continue;
    seen.add(project.id);
    uniqueProjects.push(project);
  }

  const ranked = [...uniqueProjects].sort((a, b) => {
    const aLive = a.isCuratedSeed === false;
    const bLive = b.isCuratedSeed === false;
    if (aLive !== bLive) return aLive ? -1 : 1;

    const aMaker = aLive || a.provenanceSource === 'maker_submitted';
    const bMaker = bLive || b.provenanceSource === 'maker_submitted';
    if (aMaker !== bMaker) return aMaker ? -1 : 1;

    const aCreated = parseIsoMs(a.createdAtIso);
    const bCreated = parseIsoMs(b.createdAtIso);
    if (bCreated !== aCreated) return bCreated - aCreated;

    const aUpdated = parseIsoMs(a.updatedAtIso);
    const bUpdated = parseIsoMs(b.updatedAtIso);
    if (bUpdated !== aUpdated) return bUpdated - aUpdated;

    return a.name.localeCompare(b.name);
  });

  return ranked.slice(0, safeLimit).map((project) => {
    const isLiveSubmission = project.isCuratedSeed === false;
    const isMakerSubmitted = isLiveSubmission || project.provenanceSource === 'maker_submitted';
    const createdMs = parseIsoMs(project.createdAtIso);
    const launchDateShort = createdMs ? new Date(createdMs).toISOString().slice(0, 10) : '';
    return {
      project,
      isLiveSubmission,
      isMakerSubmitted,
      launchDateShort,
    };
  });
}

export function clampRollingIndex(index: number, total: number): number {
  if (total <= 0) return 0;
  const mod = index % total;
  return mod < 0 ? mod + total : mod;
}

export function getNextRollingIndex(
  currentIndex: number,
  total: number,
  step = 1
): number {
  if (total <= 1) return 0;
  return clampRollingIndex(currentIndex + step, total);
}
