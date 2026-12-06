import type { CatalogProject, GitHubRankedRepo } from '../types/vibeatlas';
import { formatLicenseBadgeLabel } from './licenseBadge';

export interface LeaderboardSummary {
  totalRepos: number;
  topStars: number;
  topRepoName: string;
  medianStars: number;
  totalCombinedStars: number;
}

export interface CompactLanguageLicenseSummary {
  languageShort: string;
  languageFull: string;
  licenseShort: string;
  licenseFull: string;
}

const COMPACT_LANGUAGE_ALIASES: Record<string, string> = {
  typescript: 'TS',
  javascript: 'JS',
  'jupyter notebook': 'Jupyter',
  markdown: 'MD',
  'objective-c': 'Obj-C',
  'objective-c++': 'Obj-C++',
  'emacs lisp': 'Elisp',
  'visual basic .net': 'VB.NET',
  coffeescript: 'Coffee',
  dockerfile: 'Docker',
};

const COMPACT_LICENSE_ALIASES: Record<string, string> = {
  'bsd 3-clause': 'BSD-3',
  'bsd-3-clause': 'BSD-3',
  'bsd 2-clause': 'BSD-2',
  'bsd-2-clause': 'BSD-2',
  'apache 2.0': 'Apache-2',
  'apache-2.0': 'Apache-2',
  'gpl 3.0': 'GPL-3',
  'gpl 3.0+': 'GPL-3+',
  'gpl 2.0': 'GPL-2',
  'lgpl 3.0': 'LGPL-3',
  'lgpl 2.1': 'LGPL-2.1',
  'agpl 3.0': 'AGPL-3',
  'mpl 2.0': 'MPL-2',
  'cc0 1.0': 'CC0',
  'cc-by-4.0': 'CC-BY-4',
  'cc-by-sa-4.0': 'CC-BY-SA',
  'epl-2.0': 'EPL-2',
};

export function formatCompactLanguageLabel(language?: string | null): string {
  const trimmed = (language || '').trim();
  if (!trimmed) return '—';
  return COMPACT_LANGUAGE_ALIASES[trimmed.toLowerCase()] ?? trimmed;
}

export function formatCompactLicenseLabel(license?: string | null): string {
  const normalized = formatLicenseBadgeLabel(license);
  if (!normalized) return '—';
  return COMPACT_LICENSE_ALIASES[normalized.toLowerCase()] ?? normalized;
}

export function formatCompactLanguageLicenseSummary(
  language?: string | null,
  license?: string | null
): CompactLanguageLicenseSummary {
  const languageFull = (language || '').trim() || '—';
  const licenseFull = formatLicenseBadgeLabel(license) ?? '—';
  return {
    languageShort: formatCompactLanguageLabel(language),
    languageFull,
    licenseShort: formatCompactLicenseLabel(license),
    licenseFull,
  };
}

export function filterGitHubRankedRepos(
  items: ReadonlyArray<GitHubRankedRepo>,
  query: string,
  languageFilter: string,
  translatedDescriptions?: Readonly<Record<number, string>>
): GitHubRankedRepo[] {
  const normalizedQuery = query.trim().toLowerCase();
  const normalizedLang = languageFilter.trim().toLowerCase();

  return items.filter((repo) => {
    if (normalizedLang && normalizedLang !== 'all') {
      if ((repo.language || '').toLowerCase() !== normalizedLang) {
        return false;
      }
    }
    if (!normalizedQuery) return true;
    const translatedDesc = translatedDescriptions?.[repo.id] ?? '';
    const haystack = [
      repo.fullName,
      repo.description,
      translatedDesc,
      repo.language,
      repo.license,
      repo.ownerLogin,
      ...repo.topics,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  });
}

export function extractLeaderboardLanguages(items: ReadonlyArray<GitHubRankedRepo>): string[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const lang = (item.language || '').trim();
    if (!lang) continue;
    counts.set(lang, (counts.get(lang) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([lang]) => lang);
}

export function computeLeaderboardSummary(items: ReadonlyArray<GitHubRankedRepo>): LeaderboardSummary {
  if (items.length === 0) {
    return {
      totalRepos: 0,
      topStars: 0,
      topRepoName: '',
      medianStars: 0,
      totalCombinedStars: 0,
    };
  }

  const sortedStars = items.map((r) => Math.max(0, r.stars)).sort((a, b) => b - a);
  const mid = Math.floor(sortedStars.length / 2);
  const medianStars =
    sortedStars.length % 2 === 1
      ? sortedStars[mid]!
      : Math.round((sortedStars[mid - 1]! + sortedStars[mid]!) / 2);

  let totalCombinedStars = 0;
  for (const s of sortedStars) totalCombinedStars += s;

  const topRepo = items.reduce((best, cur) => (cur.stars > best.stars ? cur : best), items[0]!);

  return {
    totalRepos: items.length,
    topStars: topRepo.stars,
    topRepoName: topRepo.fullName,
    medianStars,
    totalCombinedStars,
  };
}

export function findCatalogProjectByRepo(
  projects: ReadonlyArray<CatalogProject>,
  fullName: string
): CatalogProject | null {
  const target = fullName.trim().toLowerCase();
  if (!target) return null;
  return (
    projects.find((p) => (p.githubRepo || '').trim().toLowerCase() === target) ?? null
  );
}
