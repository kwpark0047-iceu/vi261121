import { useEffect, useRef } from 'react';
import {
  AnimatePresence,
  animate,
  cancelFrame,
  frame,
  motion,
  useMotionValue,
  useReducedMotion,
  type FrameData,
} from 'motion/react';
import { PartyPopper, X } from 'lucide-react';
import type { AppLanguage } from '../types/vibeatlas';
import { UI_STRINGS } from '../data/i18n';
import {
  CELEBRATION_BURST_WAVES,
  CELEBRATION_DURATION_MS,
  spawnCelebrationWave,
  stepCelebrationParticles,
  type CelebrationParticle,
} from '../lib/celebrationFireworks';

export interface SubmissionCelebrationEvent {
  id: number;
  projectName: string;
}

interface CelebrationFireworksOverlayProps {
  event: SubmissionCelebrationEvent | null;
  language: AppLanguage;
  onDismiss: () => void;
}

function drawCelebrationParticle(ctx: CanvasRenderingContext2D, p: CelebrationParticle): void {
  if (p.alpha <= 0.01) return;

  if (p.kind === 'ring') {
    ctx.save();
    ctx.globalAlpha = p.alpha * 0.78;
    ctx.strokeStyle = p.color;
    ctx.lineWidth = Math.max(1.5, 3.6 * p.alpha);
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1, p.size), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (p.kind === 'spark') {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.globalAlpha = p.alpha * 0.28;
    ctx.strokeStyle = p.color;
    ctx.lineWidth = Math.max(4.5, p.size * 2.2);
    ctx.beginPath();
    ctx.moveTo(p.prevX, p.prevY);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();

    ctx.globalAlpha = p.alpha;
    ctx.lineWidth = Math.max(2, p.size);
    ctx.beginPath();
    ctx.moveTo(p.prevX, p.prevY);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();

    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1.4, p.size * 0.65), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Confetti particle with 3D-like tilt foreshortening
  ctx.save();
  ctx.globalAlpha = p.alpha;
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rotation);
  const tiltScale = Math.cos(p.tiltAngle);
  ctx.scale(1, Math.abs(tiltScale) < 0.14 ? 0.14 : tiltScale);
  ctx.fillStyle = p.color;

  if (p.shape === 'circle') {
    ctx.beginPath();
    ctx.arc(0, 0, p.size * 0.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (p.shape === 'diamond') {
    const hw = p.size * 0.55;
    const hh = p.height * 0.55;
    ctx.beginPath();
    ctx.moveTo(0, -hh);
    ctx.lineTo(hw, 0);
    ctx.lineTo(0, hh);
    ctx.lineTo(-hw, 0);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillRect(-p.size / 2, -p.height / 2, p.size, p.height);
  }
  ctx.restore();
}

export function CelebrationFireworksOverlay({
  event,
  language,
  onDismiss,
}: CelebrationFireworksOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const prefersReducedMotion = Boolean(useReducedMotion());
  const timelineProgress = useMotionValue(0);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  const copy = UI_STRINGS[language].submit;

  useEffect(() => {
    if (!event) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onDismissRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [event]);

  useEffect(() => {
    if (!event) return;

    let cancelled = false;
    timelineProgress.set(0);
    const controls = animate(timelineProgress, 1, {
      duration: CELEBRATION_DURATION_MS / 1000,
      ease: 'linear',
      onComplete: () => {
        if (!cancelled) {
          onDismissRef.current();
        }
      },
    });

    if (prefersReducedMotion) {
      return () => {
        cancelled = true;
        controls.stop();
      };
    }

    const canvas = canvasRef.current;
    if (!canvas) {
      return () => {
        cancelled = true;
        controls.stop();
      };
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return () => {
        cancelled = true;
        controls.stop();
      };
    }

    let viewportWidth = window.innerWidth || 1280;
    let viewportHeight = window.innerHeight || 720;

    const syncCanvasDimensions = () => {
      viewportWidth = window.innerWidth || 1280;
      viewportHeight = window.innerHeight || 720;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(viewportWidth * dpr);
      canvas.height = Math.round(viewportHeight * dpr);
      canvas.style.width = `${viewportWidth}px`;
      canvas.style.height = `${viewportHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    syncCanvasDimensions();
    window.addEventListener('resize', syncCanvasDimensions);

    let particles: CelebrationParticle[] = [];
    const triggeredWaveIds = new Set<string>();
    let elapsedMs = 0;

    // Emit initial wave immediately so the first frame already shows celebratory sparks
    for (const wave of CELEBRATION_BURST_WAVES) {
      if (wave.delayMs === 0) {
        triggeredWaveIds.add(wave.id);
        particles.push(
          ...spawnCelebrationWave(wave, { width: viewportWidth, height: viewportHeight })
        );
      }
    }

    const renderTick = (frameData: FrameData) => {
      if (cancelled) return;
      const deltaMs = Math.max(0, Math.min(50, frameData.delta || 16.67));
      elapsedMs += deltaMs;

      for (const wave of CELEBRATION_BURST_WAVES) {
        if (!triggeredWaveIds.has(wave.id) && elapsedMs >= wave.delayMs) {
          triggeredWaveIds.add(wave.id);
          particles.push(
            ...spawnCelebrationWave(wave, { width: viewportWidth, height: viewportHeight })
          );
        }
      }

      particles = stepCelebrationParticles(particles, deltaMs / 1000, viewportHeight);

      ctx.clearRect(0, 0, viewportWidth, viewportHeight);
      for (const p of particles) {
        drawCelebrationParticle(ctx, p);
      }

      if (particles.length === 0 && triggeredWaveIds.size >= CELEBRATION_BURST_WAVES.length) {
        cancelFrame(renderTick);
      }
    };

    // Draw an immediate first step synchronously so frame 0 already renders the central burst
    particles = stepCelebrationParticles(particles, 0.016, viewportHeight);
    ctx.clearRect(0, 0, viewportWidth, viewportHeight);
    for (const p of particles) {
      drawCelebrationParticle(ctx, p);
    }

    frame.render(renderTick, true);

    return () => {
      cancelled = true;
      controls.stop();
      cancelFrame(renderTick);
      window.removeEventListener('resize', syncCanvasDimensions);
      ctx.clearRect(0, 0, viewportWidth, viewportHeight);
    };
  }, [event, prefersReducedMotion, timelineProgress]);

  return (
    <>
      <AnimatePresence>
        {event && !prefersReducedMotion && (
          <motion.canvas
            key={`celebration-canvas-${event.id}`}
            ref={canvasRef}
            aria-hidden="true"
            data-testid="submission-celebration-canvas"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-none fixed inset-0 z-[70]"
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {event && (
          <motion.div
            key={`celebration-banner-${event.id}`}
            role="status"
            aria-live="polite"
            data-testid="submission-celebration-banner"
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, y: -20, scale: 0.94 }
            }
            animate={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 1, y: 0, scale: 1 }
            }
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, y: -14, scale: 0.96 }
            }
            transition={{ type: 'spring', stiffness: 380, damping: 26 }}
            className="pointer-events-auto fixed inset-x-4 top-20 z-[71] mx-auto w-auto max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl ring-1 ring-slate-900/5 dark:border-slate-700 dark:bg-slate-900 dark:ring-white/10"
          >
            <div className="flex items-start gap-3 p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-emerald-500 text-white shadow-sm">
                <PartyPopper className="h-5 w-5" aria-hidden="true" />
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {copy.celebrationTitle}
                </p>
                <p className="mt-0.5 truncate text-xs font-semibold text-blue-700 dark:text-sky-300">
                  {event.projectName}
                </p>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                  {copy.celebrationBody}
                </p>
              </div>

              <button
                type="button"
                onClick={onDismiss}
                aria-label={copy.celebrationDismiss}
                data-testid="submission-celebration-dismiss"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <motion.div
              aria-hidden="true"
              style={{ scaleX: timelineProgress }}
              className="h-0.5 w-full origin-left bg-gradient-to-r from-blue-600 via-sky-400 to-emerald-500"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
