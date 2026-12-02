import { BadgeCheck, Flame, ShieldCheck, TrendingUp } from 'lucide-react';
import { UI_STRINGS } from '../data/i18n';
import { formatCompactCount } from '../lib/catalogEngine';
import { formatStarVelocityRate } from '../lib/githubMaintenance';
import type { VerificationTrendingBadgeState } from '../lib/verificationTrendingBadge';
import type { AppLanguage } from '../types/vibeatlas';

interface VerificationTrendingBadgeProps {
  state: VerificationTrendingBadgeState;
  language: AppLanguage;
  variant?: 'card' | 'compact';
  inlineLayout?: 'group' | 'contents';
  className?: string;
}

export function VerificationTrendingBadge({
  state,
  language,
  variant = 'card',
  inlineLayout = 'group',
  className = '',
}: VerificationTrendingBadgeProps) {
  if (state.mode === 'none') return null;

  const copy = UI_STRINGS[language].card;
  const sizeClass =
    variant === 'compact' ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]';
  const iconClass = variant === 'compact' ? 'h-3 w-3' : 'h-3.5 w-3.5';

  const verifiedTooltip =
    state.verificationSource === 'maker_and_catalog'
      ? copy.verifiedMakerTooltip
      : copy.verifiedTooltip;

  const rateText = formatStarVelocityRate(state.starVelocityPerDay ?? 0).replace(/^\+/, '');
  const trendingTooltip =
    state.growthWindowDays && state.growthWindowDays !== 7
      ? copy.trendingStarGrowthDaysTooltip
          .replace('{days}', String(state.growthWindowDays))
          .replace('{stars}', state.starGrowthDelta.toLocaleString())
          .replace('{rate}', rateText)
      : copy.trendingStarGrowth7dTooltip
          .replace('{stars}', state.starGrowthDelta.toLocaleString())
          .replace('{rate}', rateText);

  const isDual = state.mode === 'verified_and_trending';

  return (
    <div
      data-testid="verification-trending-badge"
      data-badge-mode={state.mode}
      role="group"
      aria-label={copy.verificationTrendingLabel}
      className={
        inlineLayout === 'contents'
          ? `contents ${className}`.trim()
          : `inline-flex flex-wrap items-center gap-1.5 ${className}`.trim()
      }
    >
      {state.isVerified && (
        <span
          data-testid="card-verified-badge"
          data-verification-source={state.verificationSource}
          title={verifiedTooltip}
          aria-label={verifiedTooltip}
          className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border font-semibold leading-none transition-colors ${sizeClass} ${
            isDual
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 shadow-2xs dark:border-emerald-700/80 dark:bg-emerald-950/70 dark:text-emerald-200'
              : 'border-emerald-200 bg-emerald-50/95 text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-200'
          }`}
        >
          {state.verificationSource === 'maker' ||
          state.verificationSource === 'maker_and_catalog' ? (
            <BadgeCheck className={`${iconClass} shrink-0`} aria-hidden="true" />
          ) : (
            <ShieldCheck className={`${iconClass} shrink-0`} aria-hidden="true" />
          )}
          <span>{copy.verifiedLabel}</span>
        </span>
      )}

      {state.hasHighStarGrowth && (
        <span
          data-testid="card-trending-badge"
          data-growth-source={state.growthSource}
          data-surging={state.isSurging ? 'true' : 'false'}
          title={trendingTooltip}
          aria-label={trendingTooltip}
          className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border font-semibold leading-none transition-colors ${sizeClass} ${
            state.isSurging
              ? 'border-orange-300 bg-gradient-to-r from-amber-50 to-orange-50 text-orange-900 shadow-2xs dark:border-orange-700/80 dark:from-amber-950/70 dark:to-orange-950/70 dark:text-orange-200'
              : 'border-amber-300 bg-amber-50/95 text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-200'
          }`}
        >
          {state.isSurging ? (
            <Flame className={`${iconClass} shrink-0 text-orange-600 dark:text-orange-400`} aria-hidden="true" />
          ) : (
            <TrendingUp className={`${iconClass} shrink-0`} aria-hidden="true" />
          )}
          <span>{copy.trendingBadge}</span>
          <span className="font-mono tabular-nums">
            +{formatCompactCount(state.starGrowthDelta)}★
          </span>
        </span>
      )}
    </div>
  );
}
