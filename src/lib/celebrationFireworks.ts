export type CelebrationParticleKind = 'spark' | 'confetti' | 'ring';
export type ConfettiShape = 'ribbon' | 'circle' | 'diamond';

export interface CelebrationParticle {
  kind: CelebrationParticleKind;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  color: string;
  alpha: number;
  ageSec: number;
  maxLifeSec: number;
  size: number;
  height: number;
  rotation: number;
  rotationSpeed: number;
  tiltAngle: number;
  tiltSpeed: number;
  wobblePhase: number;
  shape: ConfettiShape;
  maxRadius: number;
  twinklePhase: number;
}

export interface FireworkWaveSpec {
  id: string;
  delayMs: number;
  kind: 'firework' | 'confetti';
  xRatio: number;
  yRatio: number;
  particleCount: number;
  spreadAngleRad?: number;
  baseAngleRad?: number;
}

export const CELEBRATION_DURATION_MS = 4800;

export const CELEBRATION_PALETTE: readonly string[] = [
  '#2563EB', // cobalt blue
  '#0EA5E9', // electric sky
  '#10B981', // emerald
  '#F59E0B', // amber gold
  '#8B5CF6', // violet
  '#F43F5E', // coral rose
];

export const CELEBRATION_BURST_WAVES: readonly FireworkWaveSpec[] = [
  {
    id: 'fw-center-main',
    delayMs: 0,
    kind: 'firework',
    xRatio: 0.5,
    yRatio: 0.34,
    particleCount: 58,
  },
  {
    id: 'confetti-left-cannon',
    delayMs: 60,
    kind: 'confetti',
    xRatio: 0.18,
    yRatio: 0.72,
    particleCount: 56,
    baseAngleRad: -Math.PI * 0.36,
    spreadAngleRad: Math.PI * 0.32,
  },
  {
    id: 'confetti-right-cannon',
    delayMs: 110,
    kind: 'confetti',
    xRatio: 0.82,
    yRatio: 0.72,
    particleCount: 56,
    baseAngleRad: -Math.PI * 0.64,
    spreadAngleRad: Math.PI * 0.32,
  },
  {
    id: 'fw-left-upper',
    delayMs: 300,
    kind: 'firework',
    xRatio: 0.25,
    yRatio: 0.28,
    particleCount: 48,
  },
  {
    id: 'fw-right-upper',
    delayMs: 560,
    kind: 'firework',
    xRatio: 0.75,
    yRatio: 0.3,
    particleCount: 48,
  },
  {
    id: 'confetti-top-finale',
    delayMs: 740,
    kind: 'confetti',
    xRatio: 0.5,
    yRatio: 0.26,
    particleCount: 64,
    baseAngleRad: -Math.PI / 2,
    spreadAngleRad: Math.PI * 1.45,
  },
  {
    id: 'fw-finale-crown',
    delayMs: 1100,
    kind: 'firework',
    xRatio: 0.5,
    yRatio: 0.24,
    particleCount: 60,
  },
];

export interface BurstGenerationOptions {
  x: number;
  y: number;
  count?: number;
  palette?: readonly string[];
  rng?: () => number;
}

export function createFireworkBurst(options: BurstGenerationOptions): CelebrationParticle[] {
  const {
    x,
    y,
    count = 40,
    palette = CELEBRATION_PALETTE,
    rng = Math.random,
  } = options;

  const particles: CelebrationParticle[] = [];
  const ringColor = palette[Math.floor(rng() * palette.length)] ?? '#0EA5E9';

  particles.push({
    kind: 'ring',
    x,
    y,
    prevX: x,
    prevY: y,
    vx: 0,
    vy: 0,
    gravity: 0,
    drag: 1,
    color: ringColor,
    alpha: 0.95,
    ageSec: 0,
    maxLifeSec: 0.78,
    size: 10,
    height: 10,
    rotation: 0,
    rotationSpeed: 0,
    tiltAngle: 0,
    tiltSpeed: 0,
    wobblePhase: 0,
    shape: 'circle',
    maxRadius: 145 + rng() * 55,
    twinklePhase: 0,
  });

  for (let i = 0; i < count; i += 1) {
    const baseAngle = (Math.PI * 2 * i) / count;
    const angle = baseAngle + (rng() - 0.5) * 0.22;
    const speed = 190 + rng() * 380;
    const color = palette[Math.floor(rng() * palette.length)] ?? '#2563EB';
    particles.push({
      kind: 'spark',
      x,
      y,
      prevX: x,
      prevY: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      gravity: 210,
      drag: 0.958,
      color,
      alpha: 1,
      ageSec: 0,
      maxLifeSec: 1.3 + rng() * 0.65,
      size: 3.1 + rng() * 2.3,
      height: 3.1,
      rotation: angle,
      rotationSpeed: 0,
      tiltAngle: 0,
      tiltSpeed: 0,
      wobblePhase: 0,
      shape: 'circle',
      maxRadius: 0,
      twinklePhase: rng() * Math.PI * 2,
    });
  }

  return particles;
}

export interface ConfettiGenerationOptions extends BurstGenerationOptions {
  baseAngleRad?: number;
  spreadAngleRad?: number;
}

const CONFETTI_SHAPES: readonly ConfettiShape[] = ['ribbon', 'ribbon', 'diamond', 'circle'];

export function createConfettiExplosion(
  options: ConfettiGenerationOptions
): CelebrationParticle[] {
  const {
    x,
    y,
    count = 42,
    palette = CELEBRATION_PALETTE,
    baseAngleRad = -Math.PI / 2,
    spreadAngleRad = Math.PI * 0.45,
    rng = Math.random,
  } = options;

  const particles: CelebrationParticle[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = baseAngleRad + (rng() - 0.5) * spreadAngleRad;
    const speed = 320 + rng() * 440;
    const color = palette[Math.floor(rng() * palette.length)] ?? '#10B981';
    const shape = CONFETTI_SHAPES[Math.floor(rng() * CONFETTI_SHAPES.length)] ?? 'ribbon';
    const width = 8 + rng() * 6;
    const height = shape === 'ribbon' ? 13 + rng() * 7 : width;

    particles.push({
      kind: 'confetti',
      x,
      y,
      prevX: x,
      prevY: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      gravity: 310,
      drag: 0.985,
      color,
      alpha: 1,
      ageSec: 0,
      maxLifeSec: 2.25 + rng() * 0.95,
      size: width,
      height,
      rotation: rng() * Math.PI * 2,
      rotationSpeed: (rng() - 0.5) * 9,
      tiltAngle: rng() * Math.PI * 2,
      tiltSpeed: 4 + rng() * 7,
      wobblePhase: rng() * Math.PI * 2,
      shape,
      maxRadius: 0,
      twinklePhase: 0,
    });
  }

  return particles;
}

export function spawnCelebrationWave(
  wave: FireworkWaveSpec,
  viewport: { width: number; height: number },
  rng: () => number = Math.random
): CelebrationParticle[] {
  const safeWidth = Math.max(320, viewport.width);
  const safeHeight = Math.max(240, viewport.height);
  const originX = safeWidth * wave.xRatio;
  const originY = safeHeight * wave.yRatio;

  if (wave.kind === 'firework') {
    return createFireworkBurst({
      x: originX,
      y: originY,
      count: wave.particleCount,
      rng,
    });
  }

  return createConfettiExplosion({
    x: originX,
    y: originY,
    count: wave.particleCount,
    baseAngleRad: wave.baseAngleRad,
    spreadAngleRad: wave.spreadAngleRad,
    rng,
  });
}

export function stepCelebrationParticles(
  particles: ReadonlyArray<CelebrationParticle>,
  dtSec: number,
  viewportHeight: number
): CelebrationParticle[] {
  const clampedDt = Math.max(0, Math.min(0.05, dtSec));
  if (clampedDt === 0) return [...particles];

  const frameDragFactor = clampedDt * 60;
  const next: CelebrationParticle[] = [];

  for (const p of particles) {
    const ageSec = p.ageSec + clampedDt;
    if (ageSec >= p.maxLifeSec) continue;

    const lifeRatio = ageSec / p.maxLifeSec;

    if (p.kind === 'ring') {
      const easedProgress = 1 - Math.pow(1 - lifeRatio, 3);
      next.push({
        ...p,
        ageSec,
        size: p.maxRadius * easedProgress,
        alpha: Math.max(0, 1 - lifeRatio),
      });
      continue;
    }

    const dragMultiplier = Math.pow(p.drag, frameDragFactor);
    const vx = p.vx * dragMultiplier;
    const vy = p.vy * dragMultiplier + p.gravity * clampedDt;
    const wobbleOffset =
      p.kind === 'confetti' ? Math.sin(p.wobblePhase + ageSec * 6.5) * 28 * clampedDt : 0;

    const x = p.x + vx * clampedDt + wobbleOffset;
    const y = p.y + vy * clampedDt;

    if (y > viewportHeight + 80) continue;

    const fadeStart = p.kind === 'spark' ? 0.52 : 0.68;
    const baseAlpha =
      lifeRatio <= fadeStart ? 1 : Math.max(0, 1 - (lifeRatio - fadeStart) / (1 - fadeStart));
    const twinkle =
      p.kind === 'spark' ? 0.78 + 0.22 * Math.sin(p.twinklePhase + ageSec * 22) : 1;

    next.push({
      ...p,
      prevX: p.x,
      prevY: p.y,
      x,
      y,
      vx,
      vy,
      ageSec,
      alpha: Math.max(0, Math.min(1, baseAlpha * twinkle)),
      rotation: p.rotation + p.rotationSpeed * clampedDt,
      tiltAngle: p.tiltAngle + p.tiltSpeed * clampedDt,
    });
  }

  return next;
}
