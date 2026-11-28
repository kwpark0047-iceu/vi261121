import type { CatalogProject, GitHubAiTrendingRepo } from '../types/vibeatlas';
import { GitHubApiClientError } from './githubApiClient';
import { findCatalogProjectByRepo } from './githubLeaderboard';

export interface HomeGithubTrendingEntry {
  rank: number;
  id: number;
  fullName: string;
  name: string;
  ownerLogin: string;
  ownerAvatarUrl: string;
  description: string;
  htmlUrl: string;
  stars: number;
  forks: number;
  dailyStars: number;
  language: string;
  license: string;
  displayTopics: string[];
  matchedCatalogProject: CatalogProject | null;
}

export interface ClassifiedTrendingError {
  kind: 'unavailable' | 'rate_limited' | 'error';
  message: string;
  resetAtIso: string | null;
}

function normalizeDisplayTopics(topics: ReadonlyArray<string> | undefined, maxCount = 3): string[] {
  if (!Array.isArray(topics) || topics.length === 0) return [];
  const seen = new Set<string>();
  const normalized: string[] = [];

  // Put 'ai' first when present so category context is immediately visible
  const sorted = [...topics].sort((a, b) => {
    const aAi = a.trim().toLowerCase() === 'ai' ? 0 : 1;
    const bAi = b.trim().toLowerCase() === 'ai' ? 0 : 1;
    return aAi - bAi;
  });

  for (const raw of sorted) {
    const clean = String(raw || '').trim().toLowerCase();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    normalized.push(clean);
    if (normalized.length >= maxCount) break;
  }

  return normalized;
}

export function selectTopAiTrendingRepos(
  items: ReadonlyArray<GitHubAiTrendingRepo>,
  options?: {
    catalogProjects?: ReadonlyArray<CatalogProject>;
    limit?: number;
  }
): HomeGithubTrendingEntry[] {
  const limit = Math.max(1, Math.floor(options?.limit ?? 5));
  const catalogProjects = options?.catalogProjects ?? [];
  const dedupedByFullName = new Map<string, GitHubAiTrendingRepo>();

  for (const repo of items) {
    const fullName = String(repo?.fullName || '').trim();
    if (!fullName) continue;
    const key = fullName.toLowerCase();
    const prev = dedupedByFullName.get(key);
    if (
      !prev ||
      repo.dailyStars > prev.dailyStars ||
      (repo.dailyStars === prev.dailyStars && repo.stars > prev.stars)
    ) {
      dedupedByFullName.set(key, repo);
    }
  }

  const ranked = Array.from(dedupedByFullName.values())
    .sort((a, b) => {
      const dailyDiff = (Number(b.dailyStars) || 0) - (Number(a.dailyStars) || 0);
      if (dailyDiff !== 0) return dailyDiff;
      const starDiff = (Number(b.stars) || 0) - (Number(a.stars) || 0);
      if (starDiff !== 0) return starDiff;
      return a.fullName.localeCompare(b.fullName);
    })
    .slice(0, limit);

  return ranked.map((repo, idx) => ({
    rank: idx + 1,
    id: repo.id,
    fullName: repo.fullName,
    name: repo.name || repo.fullName.split('/')[1] || repo.fullName,
    ownerLogin: repo.ownerLogin || repo.fullName.split('/')[0] || '',
    ownerAvatarUrl: repo.ownerAvatarUrl || '',
    description: (repo.description || '').trim(),
    htmlUrl: repo.htmlUrl || `https://github.com/${repo.fullName}`,
    stars: Math.max(0, Number(repo.stars) || 0),
    forks: Math.max(0, Number(repo.forks) || 0),
    dailyStars: Math.max(0, Math.round(Number(repo.dailyStars) || 0)),
    language: (repo.language || '').trim(),
    license: (repo.license || '').trim(),
    displayTopics: normalizeDisplayTopics(repo.topics, 3),
    matchedCatalogProject:
      catalogProjects.length > 0 ? findCatalogProjectByRepo(catalogProjects, repo.fullName) : null,
  }));
}

export function classifyAiTrendingError(err: unknown): ClassifiedTrendingError {
  if (err instanceof GitHubApiClientError) {
    if (err.errorCode === 'DATA_UNAVAILABLE') {
      return {
        kind: 'unavailable',
        message: err.message || 'Data unavailable',
        resetAtIso: err.resetAtIso ?? null,
      };
    }
    if (err.errorCode === 'RATE_LIMITED' || err.status === 429) {
      return {
        kind: 'rate_limited',
        message: err.message,
        resetAtIso: err.resetAtIso ?? null,
      };
    }
    return {
      kind: 'error',
      message: err.message,
      resetAtIso: err.resetAtIso ?? null,
    };
  }

  return {
    kind: 'error',
    message: err instanceof Error ? err.message : 'Unable to load AI trending repositories.',
    resetAtIso: null,
  };
}

export function formatAiTrendingSyncLabel(fetchedAt: string): string {
  if (!fetchedAt) return '';
  const date = new Date(fetchedAt);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.toISOString().replace('T', ' ').slice(0, 16)} UTC`;
}
