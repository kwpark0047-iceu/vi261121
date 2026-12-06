import {
  Bot,
  Code2,
  Compass,
  Database,
  Globe,
  Layers,
  LayoutGrid,
  Package,
  Plug,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tag,
  Terminal,
  Wand2,
  Workflow,
  Wrench,
} from 'lucide-react';
import { CONTENT_TYPE_LABELS, PROJECT_CATEGORY_LABELS } from '../data/i18n';
import {
  resolveCategoryBadgeLabel,
  type CategoryBadgeIconKey,
  type CategoryBadgeTone,
  type ProjectCategoryBadge,
} from '../lib/projectCategoryBadges';
import type { AppLanguage } from '../types/vibeatlas';

interface ProjectCategoryBadgesProps {
  badges: ReadonlyArray<ProjectCategoryBadge>;
  language: AppLanguage;
  onSelectTag?: (tag: string) => void;
  className?: string;
}

const TONE_CLASS_MAP: Record<CategoryBadgeTone, string> = {
  violet:
    'border-violet-200 bg-violet-50/95 text-violet-800 hover:border-violet-300 hover:bg-violet-100/80 dark:border-violet-800/80 dark:bg-violet-950/60 dark:text-violet-200 dark:hover:border-violet-700',
  indigo:
    'border-indigo-200 bg-indigo-50/95 text-indigo-800 hover:border-indigo-300 hover:bg-indigo-100/80 dark:border-indigo-800/80 dark:bg-indigo-950/60 dark:text-indigo-200 dark:hover:border-indigo-700',
  sky:
    'border-sky-200 bg-sky-50/95 text-sky-800 hover:border-sky-300 hover:bg-sky-100/80 dark:border-sky-800/80 dark:bg-sky-950/60 dark:text-sky-200 dark:hover:border-sky-700',
  cyan:
    'border-cyan-200 bg-cyan-50/95 text-cyan-800 hover:border-cyan-300 hover:bg-cyan-100/80 dark:border-cyan-800/80 dark:bg-cyan-950/60 dark:text-cyan-200 dark:hover:border-cyan-700',
  emerald:
    'border-emerald-200 bg-emerald-50/95 text-emerald-800 hover:border-emerald-300 hover:bg-emerald-100/80 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-200 dark:hover:border-emerald-700',
  amber:
    'border-amber-200 bg-amber-50/95 text-amber-900 hover:border-amber-300 hover:bg-amber-100/80 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:border-amber-700',
  teal:
    'border-teal-200 bg-teal-50/95 text-teal-800 hover:border-teal-300 hover:bg-teal-100/80 dark:border-teal-800/80 dark:bg-teal-950/60 dark:text-teal-200 dark:hover:border-teal-700',
  rose:
    'border-rose-200 bg-rose-50/95 text-rose-800 hover:border-rose-300 hover:bg-rose-100/80 dark:border-rose-800/80 dark:bg-rose-950/60 dark:text-rose-200 dark:hover:border-rose-700',
  orange:
    'border-orange-200 bg-orange-50/95 text-orange-800 hover:border-orange-300 hover:bg-orange-100/80 dark:border-orange-800/80 dark:bg-orange-950/60 dark:text-orange-200 dark:hover:border-orange-700',
  slate:
    'border-slate-200 bg-slate-100/90 text-slate-800 hover:border-slate-300 hover:bg-slate-200/75 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600',
};

const GROUP_ARIA_LABELS: Record<AppLanguage, string> = {
  ko: '프로젝트 카테고리 배지',
  en: 'Project category badges',
  zh: '项目分类徽章',
  ja: 'プロジェクトカテゴリバッジ',
};

function CategoryBadgeIcon({ icon }: { icon: CategoryBadgeIconKey }) {
  const cls = 'h-3.5 w-3.5 shrink-0';
  switch (icon) {
    case 'plug':
      return <Plug className={cls} aria-hidden="true" />;
    case 'bot':
      return <Bot className={cls} aria-hidden="true" />;
    case 'wand':
      return <Wand2 className={cls} aria-hidden="true" />;
    case 'globe':
      return <Globe className={cls} aria-hidden="true" />;
    case 'terminal':
      return <Terminal className={cls} aria-hidden="true" />;
    case 'layers':
      return <Layers className={cls} aria-hidden="true" />;
    case 'smartphone':
      return <Smartphone className={cls} aria-hidden="true" />;
    case 'sparkles':
      return <Sparkles className={cls} aria-hidden="true" />;
    case 'wrench':
      return <Wrench className={cls} aria-hidden="true" />;
    case 'workflow':
      return <Workflow className={cls} aria-hidden="true" />;
    case 'database':
      return <Database className={cls} aria-hidden="true" />;
    case 'package':
      return <Package className={cls} aria-hidden="true" />;
    case 'layout':
      return <LayoutGrid className={cls} aria-hidden="true" />;
    case 'compass':
      return <Compass className={cls} aria-hidden="true" />;
    case 'shield':
      return <ShieldCheck className={cls} aria-hidden="true" />;
    case 'code':
      return <Code2 className={cls} aria-hidden="true" />;
    default:
      return <Tag className={cls} aria-hidden="true" />;
  }
}

export function ProjectCategoryBadges({
  badges,
  language,
  onSelectTag,
  className = '',
}: ProjectCategoryBadgesProps) {
  if (!badges || badges.length === 0) return null;

  return (
    <div
      data-testid="detail-category-badges"
      aria-label={GROUP_ARIA_LABELS[language]}
      className={`flex flex-wrap items-center gap-1.5 ${className}`.trim()}
    >
      {badges.map((badge) => {
        const label = resolveCategoryBadgeLabel(
          badge,
          language,
          PROJECT_CATEGORY_LABELS,
          CONTENT_TYPE_LABELS
        );
        const sharedClass = `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-semibold leading-none transition-colors ${TONE_CLASS_MAP[badge.tone]}`;

        if (onSelectTag) {
          return (
            <button
              key={badge.id}
              type="button"
              data-testid={`category-badge-${badge.id}`}
              data-category-primary={badge.isPrimary ? 'true' : 'false'}
              title={label}
              onClick={() => onSelectTag(badge.tag)}
              className={`${sharedClass} cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500`}
            >
              <CategoryBadgeIcon icon={badge.icon} />
              <span>{label}</span>
            </button>
          );
        }

        return (
          <span
            key={badge.id}
            data-testid={`category-badge-${badge.id}`}
            data-category-primary={badge.isPrimary ? 'true' : 'false'}
            title={label}
            className={sharedClass}
          >
            <CategoryBadgeIcon icon={badge.icon} />
            <span>{label}</span>
          </span>
        );
      })}
    </div>
  );
}
