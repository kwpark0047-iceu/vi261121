import type { GitHubRepoMetadata } from '../types/vibeatlas';

export interface LanguageShareItem {
  name: string;
  bytes: number;
  percentage: number;
  formattedBytes: string;
  color: string;
  isOther: boolean;
}

export type LanguageDistributionStatus = 'ready' | 'empty' | 'unavailable' | 'no_repo';

export interface LanguageDistributionResult {
  status: LanguageDistributionStatus;
  items: LanguageShareItem[];
  totalBytes: number;
  formattedTotalBytes: string;
  languageCount: number;
  primaryLanguage: string | null;
}

const KNOWN_LANGUAGE_COLORS: Record<string, string> = {
  TypeScript: '#2563eb',
  JavaScript: '#eab308',
  Python: '#0284c7',
  Rust: '#ea580c',
  Go: '#06b6d4',
  Java: '#d97706',
  'C++': '#ec4899',
  C: '#64748b',
  'C#': '#7c3aed',
  Ruby: '#e11d48',
  PHP: '#6366f1',
  Swift: '#f97316',
  Kotlin: '#8b5cf6',
  Dart: '#0ea5e9',
  Shell: '#16a34a',
  Bash: '#16a34a',
  HTML: '#dc2626',
  CSS: '#9333ea',
  SCSS: '#db2777',
  Vue: '#10b981',
  Svelte: '#ff3e00',
  Dockerfile: '#0369a1',
  Makefile: '#65a30d',
  MDX: '#f59e0b',
  'Jupyter Notebook': '#ea580c',
  HCL: '#7c3aed',
  Nix: '#4f46e5',
  Lua: '#1d4ed8',
  Zig: '#f59e0b',
  Elixir: '#7e22ce',
  Scala: '#dc2626',
  Haskell: '#6d28d9',
  R: '#2563eb',
  SQL: '#0d9488',
  PowerShell: '#1e40af',
};

const FALLBACK_PALETTE = [
  '#0d9488',
  '#4f46e5',
  '#db2777',
  '#ca8a04',
  '#059669',
  '#7c3aed',
  '#e11d48',
  '#0284c7',
];

const OTHER_COLOR = '#94a3b8';

export function getLanguageColor(language: string, isOther = false): string {
  if (isOther) return OTHER_COLOR;
  const trimmed = language.trim();
  if (!trimmed) return OTHER_COLOR;
  if (KNOWN_LANGUAGE_COLORS[trimmed]) {
    return KNOWN_LANGUAGE_COLORS[trimmed];
  }
  const caseMatch = Object.entries(KNOWN_LANGUAGE_COLORS).find(
    ([key]) => key.toLowerCase() === trimmed.toLowerCase()
  );
  if (caseMatch) {
    return caseMatch[1];
  }

  let hash = 0;
  for (let i = 0; i < trimmed.length; i += 1) {
    hash = (hash * 31 + trimmed.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_PALETTE[hash % FALLBACK_PALETTE.length];
}

export function formatByteCount(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb >= 100 ? Math.round(kb) : Number(kb.toFixed(1))} KB`;
  }
  const mb = kb / 1024;
  return `${mb >= 100 ? Math.round(mb) : Number(mb.toFixed(mb >= 10 ? 1 : 2))} MB`;
}

export function parseGitHubLanguagesMap(raw: unknown): Record<string, number> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const result: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const lang = key.trim();
    if (!lang) continue;
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      result[lang] = Math.round(value);
    }
  }
  return result;
}

export function buildLanguageDistribution(input: {
  githubRepo?: string;
  repoMetadata?: GitHubRepoMetadata | null;
  maxItems?: number;
  otherLabel?: string;
}): LanguageDistributionResult {
  const maxItems = Math.max(2, Math.floor(input.maxItems ?? 7));
  const otherLabel = input.otherLabel?.trim() || 'Other';

  if (!input.githubRepo?.trim()) {
    return {
      status: 'no_repo',
      items: [],
      totalBytes: 0,
      formattedTotalBytes: '0 B',
      languageCount: 0,
      primaryLanguage: null,
    };
  }

  const fallbackPrimary = input.repoMetadata?.language?.trim() || null;
  const rawLanguages = input.repoMetadata?.languages;

  if (rawLanguages === undefined || rawLanguages === null) {
    return {
      status: 'unavailable',
      items: [],
      totalBytes: 0,
      formattedTotalBytes: '0 B',
      languageCount: 0,
      primaryLanguage: fallbackPrimary,
    };
  }

  const sanitized = parseGitHubLanguagesMap(rawLanguages);
  if (sanitized === null) {
    return {
      status: 'unavailable',
      items: [],
      totalBytes: 0,
      formattedTotalBytes: '0 B',
      languageCount: 0,
      primaryLanguage: fallbackPrimary,
    };
  }

  const sortedEntries = Object.entries(sanitized)
    .filter(([, bytes]) => bytes > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  if (sortedEntries.length === 0) {
    return {
      status: 'empty',
      items: [],
      totalBytes: 0,
      formattedTotalBytes: '0 B',
      languageCount: 0,
      primaryLanguage: fallbackPrimary,
    };
  }

  const totalBytes = sortedEntries.reduce((sum, [, bytes]) => sum + bytes, 0);
  const primaryLanguage = sortedEntries[0][0];

  const grouped: Array<{ name: string; bytes: number; isOther: boolean }> = [];
  if (sortedEntries.length <= maxItems) {
    for (const [name, bytes] of sortedEntries) {
      grouped.push({ name, bytes, isOther: false });
    }
  } else {
    const head = sortedEntries.slice(0, maxItems - 1);
    const tail = sortedEntries.slice(maxItems - 1);
    for (const [name, bytes] of head) {
      grouped.push({ name, bytes, isOther: false });
    }
    const otherBytes = tail.reduce((sum, [, bytes]) => sum + bytes, 0);
    if (otherBytes > 0) {
      grouped.push({ name: otherLabel, bytes: otherBytes, isOther: true });
    }
  }

  const items: LanguageShareItem[] = grouped.map((entry) => ({
    name: entry.name,
    bytes: entry.bytes,
    percentage: Math.round((entry.bytes / totalBytes) * 1000) / 10,
    formattedBytes: formatByteCount(entry.bytes),
    color: getLanguageColor(entry.name, entry.isOther),
    isOther: entry.isOther,
  }));

  return {
    status: 'ready',
    items,
    totalBytes,
    formattedTotalBytes: formatByteCount(totalBytes),
    languageCount: sortedEntries.length,
    primaryLanguage,
  };
}
