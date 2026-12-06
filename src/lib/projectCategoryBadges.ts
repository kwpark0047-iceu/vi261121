import type { AppLanguage, CatalogProject, ContentType, ProjectCategory } from '../types/vibeatlas';
import { CANONICAL_PROJECT_CATEGORIES, CATEGORY_TAG_ALIASES, resolveCanonicalCategoryTag } from './projectTags';

export type CategoryBadgeTone =
  | 'violet'
  | 'indigo'
  | 'sky'
  | 'cyan'
  | 'emerald'
  | 'amber'
  | 'teal'
  | 'rose'
  | 'orange'
  | 'slate';

export type CategoryBadgeIconKey =
  | 'plug'
  | 'bot'
  | 'wand'
  | 'globe'
  | 'terminal'
  | 'layers'
  | 'smartphone'
  | 'sparkles'
  | 'wrench'
  | 'workflow'
  | 'database'
  | 'package'
  | 'layout'
  | 'compass'
  | 'shield'
  | 'code'
  | 'tag';

export interface ProjectCategoryBadge {
  id: string;
  tag: string;
  canonicalCategory: ProjectCategory | null;
  isAiToolAlias: boolean;
  labelFallback: string;
  icon: CategoryBadgeIconKey;
  tone: CategoryBadgeTone;
  isPrimary: boolean;
}

const CANONICAL_BADGE_VISUALS: Record<
  ProjectCategory,
  { icon: CategoryBadgeIconKey; tone: CategoryBadgeTone }
> = {
  'MCP Server': { icon: 'plug', tone: 'violet' },
  'AI Agent': { icon: 'bot', tone: 'indigo' },
  'Web Tool': { icon: 'globe', tone: 'cyan' },
  'CLI Tool': { icon: 'terminal', tone: 'slate' },
  Framework: { icon: 'layers', tone: 'sky' },
  'Mobile App': { icon: 'smartphone', tone: 'teal' },
  'AI Skills': { icon: 'sparkles', tone: 'rose' },
  'Developer Tools': { icon: 'wrench', tone: 'amber' },
  Workflow: { icon: 'workflow', tone: 'emerald' },
  'Korean Builders': { icon: 'compass', tone: 'sky' },
  Templates: { icon: 'layout', tone: 'rose' },
  Backend: { icon: 'database', tone: 'orange' },
  SDK: { icon: 'package', tone: 'indigo' },
};

const AI_TOOL_RAW_TAGS = new Set(['ai tool', 'ai tools', 'ai-tool', 'ai-tools', 'ai_tool']);

function slugifyBadgeId(raw: string): string {
  return (
    raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9가-힣一-龥ぁ-んァ-ヶ]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'tag'
  );
}

function resolveCustomTagVisual(rawTag: string): {
  icon: CategoryBadgeIconKey;
  tone: CategoryBadgeTone;
} {
  const lower = rawTag.trim().toLowerCase();
  if (/mcp|protocol|server/.test(lower)) return { icon: 'plug', tone: 'violet' };
  if (/agent|autonomous|bot/.test(lower)) return { icon: 'bot', tone: 'indigo' };
  if (/security|auth|oauth|sandbox|privacy/.test(lower)) return { icon: 'shield', tone: 'emerald' };
  if (/db|sql|postgres|supabase|firebase|storage|memory|rag|vector/.test(lower)) {
    return { icon: 'database', tone: 'orange' };
  }
  if (/open[- ]?source|oss|code|lint|compiler/.test(lower)) {
    return { icon: 'code', tone: 'emerald' };
  }
  if (/ai|llm|prompt|model|vision|voice/.test(lower)) {
    return { icon: 'sparkles', tone: 'sky' };
  }
  if (/ui|design|theme|tailwind|animation/.test(lower)) {
    return { icon: 'layout', tone: 'rose' };
  }
  if (/api|sdk|plugin|extension/.test(lower)) {
    return { icon: 'package', tone: 'amber' };
  }
  return { icon: 'tag', tone: 'slate' };
}

/**
 * Derives dynamic visual category badges from a project's tags and contentType so users
 * can scan a project's classification (e.g. MCP Server, AI Agent, AI Tool) at a glance.
 */
export function resolveProjectCategoryBadges(
  project: CatalogProject,
  maxCount: number = 5
): ProjectCategoryBadge[] {
  const limit = Math.max(1, maxCount);
  const canonicalBadges: ProjectCategoryBadge[] = [];
  const customBadges: ProjectCategoryBadge[] = [];
  const seenKeys = new Set<string>();

  const pushBadge = (badge: ProjectCategoryBadge, bucket: ProjectCategoryBadge[]) => {
    const dedupeKey = badge.id.toLowerCase();
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    bucket.push(badge);
  };

  for (const rawCat of project.categories ?? []) {
    const trimmed = rawCat.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();

    if (AI_TOOL_RAW_TAGS.has(lower)) {
      pushBadge(
        {
          id: 'ai-tool',
          tag: 'Web Tool',
          canonicalCategory: 'Web Tool',
          isAiToolAlias: true,
          labelFallback: 'AI Tool',
          icon: 'wand',
          tone: 'sky',
          isPrimary: true,
        },
        canonicalBadges
      );
      continue;
    }

    const canonical = resolveCanonicalCategoryTag(trimmed);
    if (canonical) {
      const visual = CANONICAL_BADGE_VISUALS[canonical];
      pushBadge(
        {
          id: slugifyBadgeId(canonical),
          tag: canonical,
          canonicalCategory: canonical,
          isAiToolAlias: false,
          labelFallback: canonical,
          icon: visual.icon,
          tone: visual.tone,
          isPrimary: true,
        },
        canonicalBadges
      );
    } else {
      const visual = resolveCustomTagVisual(trimmed);
      pushBadge(
        {
          id: slugifyBadgeId(trimmed),
          tag: trimmed,
          canonicalCategory: null,
          isAiToolAlias: false,
          labelFallback: trimmed,
          icon: visual.icon,
          tone: visual.tone,
          isPrimary: false,
        },
        customBadges
      );
    }
  }

  // Ensure contentType-implied category badge is present if tags omitted it
  if (project.contentType === 'ai_tool') {
    pushBadge(
      {
        id: 'ai-tool',
        tag: 'Web Tool',
        canonicalCategory: 'Web Tool',
        isAiToolAlias: true,
        labelFallback: 'AI Tool',
        icon: 'wand',
        tone: 'sky',
        isPrimary: true,
      },
      canonicalBadges
    );
  } else {
    for (const canonical of CANONICAL_PROJECT_CATEGORIES) {
      const spec = CATEGORY_TAG_ALIASES[canonical];
      if (spec.types && spec.types.includes(project.contentType)) {
        const visual = CANONICAL_BADGE_VISUALS[canonical];
        pushBadge(
          {
            id: slugifyBadgeId(canonical),
            tag: canonical,
            canonicalCategory: canonical,
            isAiToolAlias: false,
            labelFallback: canonical,
            icon: visual.icon,
            tone: visual.tone,
            isPrimary: true,
          },
          canonicalBadges
        );
      }
    }
  }

  return [...canonicalBadges, ...customBadges].slice(0, limit);
}

export function resolveCategoryBadgeLabel(
  badge: ProjectCategoryBadge,
  language: AppLanguage,
  categoryLabels: Record<AppLanguage, Record<ProjectCategory, string>>,
  contentTypeLabels: Record<AppLanguage, Record<ContentType, string>>
): string {
  if (badge.isAiToolAlias) {
    if (language === 'en') return 'AI Tool';
    return contentTypeLabels[language].ai_tool || badge.labelFallback;
  }
  if (badge.canonicalCategory) {
    return categoryLabels[language][badge.canonicalCategory] || badge.labelFallback;
  }
  return badge.labelFallback;
}
