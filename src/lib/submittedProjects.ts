import type { CatalogProject, ContentType } from '../types/vibeatlas';
import { computeRelevanceScore, sortProjects } from './catalogEngine';
import { sanitizeExternalUrl } from './validation';

export type SubmittedProjectsSortOption =
  | 'recently_added'
  | 'recently_updated'
  | 'most_liked'
  | 'most_bookmarked'
  | 'most_starred';

export interface SubmittedProjectsResult {
  items: CatalogProject[];
  totalRegistered: number;
  demoReadyCount: number;
  totalLikes: number;
  totalBookmarks: number;
  typeCounts: Record<ContentType | 'all', number>;
}

const ALL_CONTENT_TYPES: ReadonlyArray<ContentType> = [
  'web_app',
  'mobile_app',
  'ai_tool',
  'mcp_server',
  'ai_skill',
  'ai_agent',
  'template',
  'open_source',
];

/**
 * Returns true strictly for projects created through the site's registration flow
 * (stored in live Firestore `projects` collection), excluding curated seed entries.
 */
export function isRegisteredSiteProject(
  project: Pick<CatalogProject, 'isCuratedSeed'> | null | undefined
): boolean {
  if (!project) return false;
  return project.isCuratedSeed === false;
}

export function selectRegisteredSiteProjects(
  projects: ReadonlyArray<CatalogProject>,
  options: {
    q?: string;
    type?: ContentType | 'all';
    sort?: SubmittedProjectsSortOption;
  } = {}
): SubmittedProjectsResult {
  const registered = projects.filter((project) => isRegisteredSiteProject(project));
  const q = options.q?.trim() ?? '';
  const typeFilter = options.type ?? 'all';
  const sort = options.sort ?? 'recently_added';

  const typeCounts: Record<ContentType | 'all', number> = {
    all: registered.length,
    web_app: 0,
    mobile_app: 0,
    ai_tool: 0,
    mcp_server: 0,
    ai_skill: 0,
    ai_agent: 0,
    template: 0,
    open_source: 0,
  };

  let demoReadyCount = 0;
  let totalLikes = 0;
  let totalBookmarks = 0;

  for (const proj of registered) {
    if (ALL_CONTENT_TYPES.includes(proj.contentType)) {
      typeCounts[proj.contentType] += 1;
    }
    if (
      Boolean(sanitizeExternalUrl(proj.liveDemoUrl)) ||
      Boolean(sanitizeExternalUrl(proj.mobileConfig?.mobileDemoUrl ?? ''))
    ) {
      demoReadyCount += 1;
    }
    totalLikes += Math.max(0, proj.likesCount || 0);
    totalBookmarks += Math.max(0, proj.bookmarksCount || 0);
  }

  const filtered = registered.filter((proj) => {
    if (typeFilter !== 'all' && proj.contentType !== typeFilter) return false;
    if (q && computeRelevanceScore(proj, q) <= 0) return false;
    return true;
  });

  const sorted = sortProjects(filtered, sort, q);

  return {
    items: sorted,
    totalRegistered: registered.length,
    demoReadyCount,
    totalLikes,
    totalBookmarks,
    typeCounts,
  };
}
