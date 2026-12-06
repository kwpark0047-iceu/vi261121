export type CardHoverVariant = 'catalog' | 'compact';

export interface CardHoverMotionOptions {
  variant?: CardHoverVariant;
  isDark?: boolean;
  reducedMotion?: boolean;
}

export interface CardHoverMotionConfig {
  initial: {
    scale: number;
    y: number;
    boxShadow: string;
  };
  whileHover: {
    scale: number;
    y: number;
    boxShadow: string;
  };
  whileTap: {
    scale: number;
    y: number;
  };
  transition: {
    duration: number;
    ease: readonly [number, number, number, number];
  };
}

export const CARD_HOVER_EASE: readonly [number, number, number, number] = [0.16, 1, 0.3, 1];
export const CARD_HOVER_DURATION_S = 0.2;

const SHADOW_TOKENS: Record<
  CardHoverVariant,
  {
    lightRest: string;
    lightHover: string;
    darkRest: string;
    darkHover: string;
  }
> = {
  catalog: {
    lightRest:
      '0 1px 3px 0 rgba(15, 23, 42, 0.06), 0 1px 2px -1px rgba(15, 23, 42, 0.04)',
    lightHover:
      '0 22px 44px -12px rgba(15, 23, 42, 0.22), 0 10px 22px -6px rgba(37, 99, 235, 0.14)',
    darkRest:
      '0 2px 6px -1px rgba(2, 6, 23, 0.45), 0 1px 3px -1px rgba(2, 6, 23, 0.3)',
    darkHover:
      '0 24px 48px -12px rgba(2, 6, 23, 0.85), 0 10px 24px -6px rgba(56, 189, 248, 0.18)',
  },
  compact: {
    lightRest: '0 0 0 0 rgba(15, 23, 42, 0), 0 1px 2px 0 rgba(15, 23, 42, 0.03)',
    lightHover:
      '0 14px 30px -10px rgba(15, 23, 42, 0.16), 0 6px 14px -4px rgba(59, 130, 246, 0.12)',
    darkRest: '0 0 0 0 rgba(2, 6, 23, 0), 0 1px 2px 0 rgba(2, 6, 23, 0.25)',
    darkHover:
      '0 16px 32px -10px rgba(2, 6, 23, 0.78), 0 6px 16px -4px rgba(56, 189, 248, 0.16)',
  },
};

const SCALE_TARGETS: Record<CardHoverVariant, { scale: number; y: number; tapScale: number }> = {
  catalog: { scale: 1.024, y: -4, tapScale: 0.992 },
  compact: { scale: 1.012, y: -2, tapScale: 0.995 },
};

export function buildCardHoverMotionConfig(
  options: CardHoverMotionOptions = {}
): CardHoverMotionConfig {
  const variant = options.variant ?? 'catalog';
  const isDark = Boolean(options.isDark);
  const reducedMotion = Boolean(options.reducedMotion);

  const shadows = SHADOW_TOKENS[variant];
  const restShadow = isDark ? shadows.darkRest : shadows.lightRest;
  const hoverShadow = isDark ? shadows.darkHover : shadows.lightHover;
  const target = SCALE_TARGETS[variant];

  return {
    initial: {
      scale: 1,
      y: 0,
      boxShadow: restShadow,
    },
    whileHover: {
      scale: reducedMotion ? 1 : target.scale,
      y: reducedMotion ? 0 : target.y,
      boxShadow: hoverShadow,
    },
    whileTap: {
      scale: reducedMotion ? 1 : target.tapScale,
      y: reducedMotion ? 0 : -1,
    },
    transition: {
      duration: reducedMotion ? 0.01 : CARD_HOVER_DURATION_S,
      ease: CARD_HOVER_EASE,
    },
  };
}
