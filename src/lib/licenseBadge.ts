export type LicenseBadgeTone = 'permissive' | 'copyleft' | 'proprietary' | 'neutral';

const EXACT_LICENSE_LABELS: Record<string, string> = {
  mit: 'MIT',
  'apache-2.0': 'Apache 2.0',
  'apache 2.0': 'Apache 2.0',
  'gpl-3.0': 'GPL 3.0',
  'gpl-3.0-only': 'GPL 3.0',
  'gpl-3.0-or-later': 'GPL 3.0+',
  'gpl-2.0': 'GPL 2.0',
  'gpl-2.0-only': 'GPL 2.0',
  'gpl-2.0-or-later': 'GPL 2.0+',
  'lgpl-3.0': 'LGPL 3.0',
  'lgpl-3.0-only': 'LGPL 3.0',
  'lgpl-2.1': 'LGPL 2.1',
  'agpl-3.0': 'AGPL 3.0',
  'agpl-3.0-only': 'AGPL 3.0',
  'mpl-2.0': 'MPL 2.0',
  'bsd-3-clause': 'BSD 3-Clause',
  'bsd-2-clause': 'BSD 2-Clause',
  isc: 'ISC',
  unlicense: 'Unlicense',
  'cc0-1.0': 'CC0 1.0',
  'fair-code': 'Fair-Code',
  proprietary: 'Proprietary',
};

const PERMISSIVE_KEYS = new Set([
  'mit',
  'apache-2.0',
  'apache 2.0',
  'bsd-3-clause',
  'bsd-2-clause',
  'isc',
  'unlicense',
  'cc0-1.0',
  '0bsd',
  'wtfpl',
  'zlib',
]);

const COPYLEFT_KEYS = new Set([
  'gpl-3.0',
  'gpl-3.0-only',
  'gpl-3.0-or-later',
  'gpl-2.0',
  'gpl-2.0-only',
  'gpl-2.0-or-later',
  'lgpl-3.0',
  'lgpl-3.0-only',
  'lgpl-2.1',
  'agpl-3.0',
  'agpl-3.0-only',
  'mpl-2.0',
  'fair-code',
  'epl-2.0',
]);

export function formatLicenseBadgeLabel(license?: string | null): string | null {
  if (!license) return null;
  const trimmed = license.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  if (lower === 'unknown' || lower === 'noassertion' || lower === 'none') {
    return null;
  }

  if (EXACT_LICENSE_LABELS[lower]) {
    return EXACT_LICENSE_LABELS[lower];
  }

  return trimmed;
}

export function classifyLicenseTone(license?: string | null): LicenseBadgeTone {
  if (!license) return 'neutral';
  const lower = license.trim().toLowerCase();
  if (!lower || lower === 'unknown' || lower === 'noassertion' || lower === 'none') {
    return 'neutral';
  }
  if (PERMISSIVE_KEYS.has(lower) || lower.startsWith('mit') || lower.startsWith('apache')) {
    return 'permissive';
  }
  if (
    COPYLEFT_KEYS.has(lower) ||
    lower.includes('gpl') ||
    lower.includes('mpl') ||
    lower.includes('fair')
  ) {
    return 'copyleft';
  }
  if (lower === 'proprietary' || lower.includes('commercial')) {
    return 'proprietary';
  }
  return 'neutral';
}
