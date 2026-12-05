import type { RoadmapMilestoneStatus } from '../types/vibeatlas';
import { computeCircularProgressGeometry } from '../lib/projectRoadmap';

interface CircularProgressRingProps {
  percent: number;
  status: RoadmapMilestoneStatus;
  ariaLabel: string;
  milestoneId?: string;
  size?: number;
  strokeWidth?: number;
}

const ARC_STROKE_CLASSES: Record<RoadmapMilestoneStatus, string> = {
  completed: 'text-emerald-600 dark:text-emerald-400',
  in_progress: 'text-blue-600 dark:text-sky-400',
  planned: 'text-amber-500 dark:text-amber-400',
};

const LABEL_TEXT_CLASSES: Record<RoadmapMilestoneStatus, string> = {
  completed: 'text-emerald-700 dark:text-emerald-300',
  in_progress: 'text-blue-700 dark:text-sky-300',
  planned: 'text-amber-700 dark:text-amber-300',
};

export function CircularProgressRing({
  percent,
  status,
  ariaLabel,
  milestoneId,
  size = 42,
  strokeWidth = 3.25,
}: CircularProgressRingProps) {
  const geometry = computeCircularProgressGeometry(percent, { size, strokeWidth });
  const isZeroPlanned = status === 'planned' && geometry.percent === 0;
  const arcColorClass = isZeroPlanned
    ? 'text-slate-300 dark:text-slate-700'
    : ARC_STROKE_CLASSES[status];
  const labelColorClass = isZeroPlanned
    ? 'text-slate-500 dark:text-slate-400'
    : LABEL_TEXT_CLASSES[status];

  return (
    <div
      data-testid="roadmap-milestone-circular-progress"
      data-milestone-id={milestoneId}
      data-progress-percent={geometry.percent}
      data-progress-status={status}
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuenow={geometry.percent}
      aria-valuemin={0}
      aria-valuemax={100}
      title={ariaLabel}
      style={{ width: `${geometry.size}px`, height: `${geometry.size}px` }}
      className="relative inline-flex shrink-0 select-none items-center justify-center rounded-full bg-white/80 dark:bg-slate-950/75"
    >
      <svg
        width={geometry.size}
        height={geometry.size}
        viewBox={`0 0 ${geometry.size} ${geometry.size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={geometry.center}
          cy={geometry.center}
          r={geometry.radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={geometry.strokeWidth}
          className="text-slate-200/90 dark:text-slate-800"
        />
        <circle
          data-testid="roadmap-milestone-circular-progress-arc"
          cx={geometry.center}
          cy={geometry.center}
          r={geometry.radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={geometry.strokeWidth}
          strokeLinecap="round"
          strokeDasharray={geometry.circumference}
          strokeDashoffset={geometry.dashOffset}
          className={`transition-[stroke-dashoffset] duration-300 ease-out ${arcColorClass}`}
        />
      </svg>
      <span
        data-testid="roadmap-milestone-circular-progress-value"
        className={`absolute inset-0 flex items-center justify-center font-mono text-[10px] font-bold leading-none tracking-tight tabular-nums ${labelColorClass}`}
      >
        {geometry.percent}%
      </span>
    </div>
  );
}
