import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCardHoverMotionConfig,
  CARD_HOVER_DURATION_S,
  CARD_HOVER_EASE,
} from './cardHoverMotion';

test('catalog card hover scales up smoothly and strengthens box shadow in light mode', () => {
  const cfg = buildCardHoverMotionConfig({ variant: 'catalog', isDark: false });

  assert.equal(cfg.initial.scale, 1);
  assert.equal(cfg.initial.y, 0);
  assert.ok(cfg.whileHover.scale > 1.01 && cfg.whileHover.scale <= 1.05);
  assert.ok(cfg.whileHover.y < 0);
  assert.notEqual(cfg.whileHover.boxShadow, cfg.initial.boxShadow);
  assert.ok(cfg.whileHover.boxShadow.includes('22px'));
  assert.equal(cfg.transition.duration, CARD_HOVER_DURATION_S);
  assert.ok(cfg.transition.duration <= 0.2);
  assert.deepEqual(cfg.transition.ease, CARD_HOVER_EASE);
});

test('dark mode returns dedicated deeper elevation shadow on hover', () => {
  const light = buildCardHoverMotionConfig({ variant: 'catalog', isDark: false });
  const dark = buildCardHoverMotionConfig({ variant: 'catalog', isDark: true });

  assert.notEqual(dark.initial.boxShadow, light.initial.boxShadow);
  assert.notEqual(dark.whileHover.boxShadow, light.whileHover.boxShadow);
  assert.notEqual(dark.whileHover.boxShadow, dark.initial.boxShadow);
});

test('compact variant applies subtler scale-up and vertical lift for dense list cards', () => {
  const catalog = buildCardHoverMotionConfig({ variant: 'catalog' });
  const compact = buildCardHoverMotionConfig({ variant: 'compact' });

  assert.ok(compact.whileHover.scale > 1);
  assert.ok(compact.whileHover.scale < catalog.whileHover.scale);
  assert.ok(Math.abs(compact.whileHover.y) < Math.abs(catalog.whileHover.y));
});

test('reducedMotion disables scale and translation offsets while staying within instant budget', () => {
  const cfg = buildCardHoverMotionConfig({
    variant: 'catalog',
    isDark: false,
    reducedMotion: true,
  });

  assert.equal(cfg.whileHover.scale, 1);
  assert.equal(cfg.whileHover.y, 0);
  assert.equal(cfg.whileTap.scale, 1);
  assert.ok(cfg.transition.duration <= 0.02);
});
