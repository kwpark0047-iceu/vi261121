import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CELEBRATION_BURST_WAVES,
  CELEBRATION_PALETTE,
  createConfettiExplosion,
  createFireworkBurst,
  spawnCelebrationWave,
  stepCelebrationParticles,
} from './celebrationFireworks';

function makeSeededRng(seed = 42): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

test('createFireworkBurst emits an expanding ring plus radial luminous sparks', () => {
  const rng = makeSeededRng(101);
  const burst = createFireworkBurst({ x: 400, y: 200, count: 24, rng });

  assert.equal(burst.length, 25);
  assert.equal(burst[0].kind, 'ring');
  assert.ok(burst[0].maxRadius >= 115);

  const sparks = burst.slice(1);
  assert.ok(sparks.every((p) => p.kind === 'spark'));
  assert.ok(sparks.every((p) => CELEBRATION_PALETTE.includes(p.color)));
  assert.ok(sparks.some((p) => p.vy < 0) && sparks.some((p) => p.vy > 0));
});

test('createConfettiExplosion emits tumbling confetti ribbons with upward launch velocity', () => {
  const rng = makeSeededRng(202);
  const confetti = createConfettiExplosion({
    x: 300,
    y: 700,
    count: 30,
    baseAngleRad: -Math.PI / 2,
    spreadAngleRad: Math.PI * 0.35,
    rng,
  });

  assert.equal(confetti.length, 30);
  assert.ok(confetti.every((p) => p.kind === 'confetti'));
  assert.ok(confetti.every((p) => p.vy < 0));
  assert.ok(confetti.every((p) => p.gravity > 0));
});

test('stepCelebrationParticles advances positions under gravity, fades alpha, and expires particles cleanly', () => {
  const rng = makeSeededRng(303);
  let particles = [
    ...createFireworkBurst({ x: 500, y: 220, count: 16, rng }),
    ...createConfettiExplosion({ x: 500, y: 600, count: 16, rng }),
  ];

  const initialCount = particles.length;
  particles = stepCelebrationParticles(particles, 0.016, 900);
  assert.equal(particles.length, initialCount);

  const ringAfterStep = particles.find((p) => p.kind === 'ring');
  assert.ok(ringAfterStep && ringAfterStep.size > 8);

  // Advance well past all max lifetimes (~3.5s)
  for (let i = 0; i < 90; i += 1) {
    particles = stepCelebrationParticles(particles, 0.05, 900);
  }
  assert.equal(particles.length, 0);
});

test('choreographed burst waves stay bounded inside viewport and include both fireworks and confetti', () => {
  const rng = makeSeededRng(404);
  const kinds = new Set(CELEBRATION_BURST_WAVES.map((w) => w.kind));
  assert.ok(kinds.has('firework'));
  assert.ok(kinds.has('confetti'));

  for (const wave of CELEBRATION_BURST_WAVES) {
    const generated = spawnCelebrationWave(wave, { width: 1440, height: 900 }, rng);
    assert.ok(generated.length >= wave.particleCount);
    assert.ok(generated.every((p) => p.x >= 0 && p.x <= 1440 && p.y >= 0 && p.y <= 900));
  }
});
