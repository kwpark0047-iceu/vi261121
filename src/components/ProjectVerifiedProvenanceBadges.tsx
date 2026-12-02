import { BookmarkCheck, Sparkles } from 'lucide-react';
import { PLATFORM_LABELS, UI_STRINGS } from '../data/i18n';
import type { ProjectVerifiedProvenanceBadge } from '../lib/projectVerifiedBadges';
import type { AppLanguage } from '../types/vibeatlas';

interface ProjectVerifiedProvenanceBadgesProps {
  badges: ReadonlyArray<ProjectVerifiedProvenanceBadge>;
  language: AppLanguage;
  variant?: 'card' | 'compact' | 'detail';
  inlineLayout?: 'group' | 'contents';
  className?: string;
}

export function ProjectVerifiedProvenanceBadges({
  badges,
  language,
  variant = 'card',
  inlineLayout = 'group',
  className = '',
}: ProjectVerifiedProvenanceBadgesProps) {
  if (!badges || badges.length === 0) return null;

  const copy = UI_STRINGS[language].card;
  const sizeClass =
    variant === 'detail'
      ? 'px-2 py-1 text-xs'
      : variant === 'compact'
        ? 'px-1.5 py-0.5 text-[10px]'
        : 'px-1.5 py-0.5 text-[11px]';
  const iconClass =
    variant === 'detail' ? 'h-3.5 w-3.5' : variant === 'compact' ? 'h-2.5 w-2.5' : 'h-3 w-3';

  return (
    <div
      data-testid={
        variant === 'detail' ? 'detail-verified-provenance-badges' : 'card-verified-provenance-badges'
      }
      aria-label={copy.verifiedProvenanceLabel}
      className={
        inlineLayout === 'contents'
          ? `contents ${className}`.trim()
          : `inline-flex flex-wrap items-center gap-1.5 ${className}`.trim()
      }
    >
      {badges.map((badge) => {
        if (badge.kind === 'vibe_coded_verified') {
          const platformName = badge.platform ? PLATFORM_LABELS[badge.platform] : '';
          const label = platformName
            ? copy.vibeCodedVerifiedWithPlatformBadge.replace('{platform}', platformName)
            : copy.vibeCodedVerifiedBadge;
          const tooltip = platformName
            ? copy.vibeCodedVerifiedPlatformTooltip.replace('{platform}', platformName)
            : copy.vibeCodedVerifiedTooltip;

          return (
            <span
              key="vibe_coded_verified"
              data-testid="card-badge-vibe-coded-verified"
              data-provenance-source={badge.source}
              data-platform={badge.platform ?? 'custom'}
              title={tooltip}
              aria-label={tooltip}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-violet-200 bg-violet-50/95 font-semibold leading-none text-violet-800 dark:border-violet-800/80 dark:bg-violet-950/60 dark:text-violet-200 ${sizeClass}`}
            >
              <Sparkles className={`${iconClass} shrink-0`} aria-hidden="true" />
              <span>{label}</span>
            </span>
          );
        }

        const curatedTooltip =
          badge.source === 'editorial_curated'
            ? copy.curatedEditorialTooltip
            : copy.curatedVerifiedTooltip;

        return (
          <span
            key="curated_verified"
            data-testid="card-badge-curated-verified"
            data-provenance-source={badge.source}
            title={curatedTooltip}
            aria-label={curatedTooltip}
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-teal-200 bg-teal-50/95 font-semibold leading-none text-teal-800 dark:border-teal-800/80 dark:bg-teal-950/60 dark:text-teal-200 ${sizeClass}`}
          >
            <BookmarkCheck className={`${iconClass} shrink-0`} aria-hidden="true" />
            <span>{copy.curatedVerifiedBadge}</span>
          </span>
        );
      })}
    </div>
  );
}
