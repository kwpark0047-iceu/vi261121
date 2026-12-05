import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  ArrowRight,
  CheckCircle2,
  CircleDashed,
  GitBranch,
  Lock,
  Package,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  AppLanguage,
  RoadmapSubMilestone,
  RoadmapSubMilestoneKind,
} from '../types/vibeatlas';
import { UI_STRINGS } from '../data/i18n';
import {
  buildSubMilestoneDependencyGraph,
  summarizeSubMilestoneBreakdown,
  type SubMilestoneDependencyNode,
} from '../lib/projectRoadmap';

interface MeasuredEdgeLine {
  key: string;
  fromId: string;
  toId: string;
  fromStep: number;
  toStep: number;
  satisfied: boolean;
  orientation: 'horizontal' | 'vertical';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface SubMilestoneDependencyPanelProps {
  milestoneId: string;
  subMilestones?: ReadonlyArray<RoadmapSubMilestone>;
  language: AppLanguage;
  variant: 'list' | 'timeline';
  canManage?: boolean;
  canEditSubMilestones?: boolean;
  onAddSubMilestone?: (
    milestoneId: string,
    title: string,
    dependsOn?: string[],
    options?: {
      kind?: RoadmapSubMilestoneKind;
      deliverableSpec?: string;
    }
  ) => { valid: boolean; error?: string };
  onToggleSubMilestone?: (milestoneId: string, subId: string) => void;
  onDeleteSubMilestone?: (milestoneId: string, subId: string) => void;
}

export function SubMilestoneDependencyPanel({
  milestoneId,
  subMilestones,
  language,
  variant,
  canManage = false,
  canEditSubMilestones = false,
  onAddSubMilestone,
  onToggleSubMilestone,
  onDeleteSubMilestone,
}: SubMilestoneDependencyPanelProps) {
  const copy = UI_STRINGS[language].detail;

  const [newTitle, setNewTitle] = useState('');
  const [selectedKind, setSelectedKind] = useState<RoadmapSubMilestoneKind>('subtask');
  const [newDeliverableSpec, setNewDeliverableSpec] = useState('');
  const [selectedPrereqId, setSelectedPrereqId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const canModifySubTasks = Boolean(canEditSubMilestones || canManage);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const [svgBounds, setSvgBounds] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [edgeLines, setEdgeLines] = useState<MeasuredEdgeLine[]>([]);

  const graph = useMemo(
    () => buildSubMilestoneDependencyGraph(subMilestones, language),
    [subMilestones, language]
  );
  const subSummary = useMemo(
    () => summarizeSubMilestoneBreakdown(subMilestones),
    [subMilestones]
  );

  const nodeById = useMemo(() => {
    const map = new Map<string, SubMilestoneDependencyNode>();
    for (const node of graph.nodes) {
      map.set(node.id, node);
    }
    return map;
  }, [graph.nodes]);

  useEffect(() => {
    setNewTitle('');
    setSelectedKind('subtask');
    setNewDeliverableSpec('');
    setSelectedPrereqId('');
    setFormError(null);
  }, [milestoneId]);

  useEffect(() => {
    if (selectedPrereqId && !nodeById.has(selectedPrereqId)) {
      setSelectedPrereqId('');
    }
  }, [selectedPrereqId, nodeById]);

  const measureConnectorGeometry = useCallback(() => {
    const track = trackRef.current;
    if (!track || !graph.hasDependencies) {
      setEdgeLines([]);
      setSvgBounds({ width: 0, height: 0 });
      return;
    }

    const trackRect = track.getBoundingClientRect();
    const width = Math.max(track.scrollWidth, Math.round(trackRect.width));
    const height = Math.max(track.scrollHeight, Math.round(trackRect.height));

    const rectById = new Map<string, DOMRect>();
    const nodeElements = track.querySelectorAll<HTMLElement>('[data-dep-node-id]');
    nodeElements.forEach((el) => {
      const id = el.getAttribute('data-dep-node-id');
      if (id) {
        rectById.set(id, el.getBoundingClientRect());
      }
    });

    const lines: MeasuredEdgeLine[] = [];
    for (const edge of graph.edges) {
      const fromRect = rectById.get(edge.fromId);
      const toRect = rectById.get(edge.toId);
      if (!fromRect || !toRect) continue;

      const isHorizontal = toRect.left >= fromRect.right - 4;
      const orientation: 'horizontal' | 'vertical' = isHorizontal ? 'horizontal' : 'vertical';

      const x1 = isHorizontal
        ? Math.round(fromRect.right - trackRect.left)
        : Math.round(fromRect.left - trackRect.left + fromRect.width / 2);
      const y1 = isHorizontal
        ? Math.round(fromRect.top - trackRect.top + fromRect.height / 2)
        : Math.round(fromRect.bottom - trackRect.top);
      const x2 = isHorizontal
        ? Math.round(toRect.left - trackRect.left)
        : Math.round(toRect.left - trackRect.left + toRect.width / 2);
      const y2 = isHorizontal
        ? Math.round(toRect.top - trackRect.top + toRect.height / 2)
        : Math.round(toRect.top - trackRect.top);

      if (Number.isFinite(x1) && Number.isFinite(y1) && Number.isFinite(x2) && Number.isFinite(y2)) {
        lines.push({
          key: `${edge.fromId}->${edge.toId}`,
          fromId: edge.fromId,
          toId: edge.toId,
          fromStep: edge.fromStep,
          toStep: edge.toStep,
          satisfied: edge.satisfied,
          orientation,
          x1,
          y1,
          x2,
          y2,
        });
      }
    }

    setSvgBounds({ width, height });
    setEdgeLines(lines);
  }, [graph.edges, graph.hasDependencies]);

  useLayoutEffect(() => {
    measureConnectorGeometry();
  }, [measureConnectorGeometry, graph.nodes, language]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || !graph.hasDependencies) return;

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => measureConnectorGeometry());
      observer.observe(track);
    } else if (typeof window !== 'undefined') {
      window.addEventListener('resize', measureConnectorGeometry);
    }

    return () => {
      if (observer) {
        observer.disconnect();
      } else if (typeof window !== 'undefined') {
        window.removeEventListener('resize', measureConnectorGeometry);
      }
    };
  }, [graph.hasDependencies, measureConnectorGeometry]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!onAddSubMilestone || !canModifySubTasks) return;
    const dependsOn = selectedPrereqId ? [selectedPrereqId] : undefined;
    const cleanedSpec =
      selectedKind === 'deliverable' && newDeliverableSpec.trim()
        ? newDeliverableSpec.trim()
        : undefined;
    const result = onAddSubMilestone(milestoneId, newTitle, dependsOn, {
      kind: selectedKind,
      deliverableSpec: cleanedSpec,
    });
    if (!result.valid) {
      setFormError(result.error ?? copy.roadmapSubMilestoneTitleRequired);
      return;
    }
    setFormError(null);
    setNewTitle('');
    setNewDeliverableSpec('');
    setSelectedPrereqId('');
  };

  if (subSummary.total === 0 && !canModifySubTasks) {
    return null;
  }

  const containerTestId =
    variant === 'timeline' ? 'roadmap-timeline-submilestones' : 'roadmap-submilestones-section';
  const rowTestId =
    variant === 'timeline' ? 'roadmap-timeline-submilestone-row' : 'roadmap-submilestone-item';
  const testIdPrefix =
    variant === 'timeline' ? 'roadmap-timeline-submilestone' : 'roadmap-submilestone';

  return (
    <div
      data-testid={containerTestId}
      className={
        variant === 'timeline'
          ? 'mt-3 rounded-md border border-slate-200/80 bg-white/80 p-2.5 dark:border-slate-800 dark:bg-slate-950/60'
          : 'rounded-md border border-slate-200/80 bg-white px-2.5 py-2 sm:px-3 sm:py-2.5 dark:border-slate-800 dark:bg-slate-950/60'
      }
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={
              variant === 'timeline'
                ? 'text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300'
                : 'text-[11px] font-semibold text-slate-700 dark:text-slate-200'
            }
          >
            {copy.roadmapSubMilestonesTitle}
          </span>
          <span
            data-testid={`${testIdPrefix}-fraction`}
            className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400"
          >
            {subSummary.completed}/{subSummary.total}
            {subSummary.total > 0 ? ` (${subSummary.completionRatioPercent}%)` : ''}
          </span>
          {subSummary.deliverablesTotal > 0 && (
            <span
              data-testid={`${testIdPrefix}-deliverables-summary`}
              className="inline-flex items-center gap-1 rounded-[4px] border border-indigo-200/80 bg-indigo-50/80 px-1.5 py-0.5 text-[10px] font-semibold tracking-[0.01em] text-indigo-700 dark:border-indigo-800/80 dark:bg-indigo-950/60 dark:text-indigo-300"
            >
              <Package className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
              <span>
                {copy.roadmapSubDeliverablesSummaryBadge
                  .replace('{done}', String(subSummary.deliverablesCompleted))
                  .replace('{total}', String(subSummary.deliverablesTotal))}
              </span>
            </span>
          )}
        </div>

        {subSummary.pending > 0 && (
          <span className="inline-flex items-center gap-1 rounded-[4px] border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-amber-800 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-300">
            <CircleDashed className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>
              {copy.roadmapPendingTasksBadge.replace('{count}', String(subSummary.pending))}
            </span>
          </span>
        )}
      </div>

      {/* Granular Sub-Task & Deliverable Progress Track */}
      {subSummary.total > 0 && (
        <div
          role="progressbar"
          data-testid={`${testIdPrefix}-progress`}
          data-completed={subSummary.completed}
          data-total={subSummary.total}
          aria-label={copy.roadmapSubProgressBarAria.replace(
            '{percent}',
            String(subSummary.completionRatioPercent)
          )}
          aria-valuenow={subSummary.completionRatioPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/85 dark:bg-slate-800"
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              subSummary.completionRatioPercent === 100
                ? 'bg-emerald-600 dark:bg-emerald-500'
                : 'bg-blue-600 dark:bg-sky-400'
            }`}
            style={{ width: `${subSummary.completionRatioPercent}%` }}
          />
        </div>
      )}

      {/* Visual Dependency Flow Diagram with Directional Connecting Arrows */}
      {graph.hasDependencies && (
        <div
          data-testid="submilestone-dependency-flow"
          data-edge-count={graph.edges.length}
          className="mt-2.5 rounded-md border border-slate-200/80 bg-slate-50/75 p-2.5 dark:border-slate-800 dark:bg-slate-900/55"
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
              <GitBranch
                className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-sky-400"
                aria-hidden="true"
              />
              <span>{copy.roadmapSubDependencyFlowLabel}</span>
            </span>

            <div className="flex flex-wrap items-center gap-3 text-[10px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <svg
                  width="18"
                  height="8"
                  viewBox="0 0 18 8"
                  aria-hidden="true"
                  className="shrink-0 text-emerald-600 dark:text-emerald-400"
                >
                  <line
                    x1="0"
                    y1="4"
                    x2="13"
                    y2="4"
                    stroke="currentColor"
                    strokeWidth="1.75"
                  />
                  <polygon points="18,4 12,1 12,7" fill="currentColor" />
                </svg>
                <span>{copy.roadmapSubDependencyLegendDone}</span>
              </span>

              <span className="inline-flex items-center gap-1">
                <svg
                  width="18"
                  height="8"
                  viewBox="0 0 18 8"
                  aria-hidden="true"
                  className="shrink-0 text-amber-600 dark:text-amber-400"
                >
                  <line
                    x1="0"
                    y1="4"
                    x2="13"
                    y2="4"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeDasharray="3 2"
                  />
                  <polygon points="18,4 12,1 12,7" fill="currentColor" />
                </svg>
                <span>{copy.roadmapSubDependencyLegendBlocked}</span>
              </span>
            </div>
          </div>

          <div className="overflow-x-auto pb-1">
            <div
              ref={trackRef}
              className="relative flex w-full flex-col gap-6 py-1 sm:w-max sm:min-w-full sm:flex-row sm:items-center sm:gap-10 sm:pr-1"
            >
              {/* Directional SVG Connectors Layer */}
              {svgBounds.width > 0 && svgBounds.height > 0 && edgeLines.length > 0 && (
                <svg
                  data-testid="submilestone-dependency-svg"
                  width={svgBounds.width}
                  height={svgBounds.height}
                  viewBox={`0 0 ${svgBounds.width} ${svgBounds.height}`}
                  className="pointer-events-none absolute inset-0 overflow-visible"
                  aria-hidden="true"
                >
                  {edgeLines.map((edge) => {
                    let pathD = '';
                    let arrowPoints = '';

                    if (edge.orientation === 'horizontal') {
                      const startX = edge.x1 + 2;
                      const endX = Math.max(startX + 8, edge.x2 - 2);
                      const deltaX = Math.max(14, (endX - startX) * 0.45);
                      const tipX = endX;
                      const shaftEndX = Math.max(startX + 2, tipX - 6);
                      pathD =
                        edge.y1 === edge.y2
                          ? `M ${startX} ${edge.y1} L ${shaftEndX} ${edge.y2}`
                          : `M ${startX} ${edge.y1} C ${startX + deltaX} ${edge.y1}, ${endX - deltaX} ${edge.y2}, ${shaftEndX} ${edge.y2}`;
                      arrowPoints = `${tipX},${edge.y2} ${tipX - 7},${edge.y2 - 3.75} ${tipX - 7},${edge.y2 + 3.75}`;
                    } else {
                      const startY = edge.y1 + 2;
                      const endY = Math.max(startY + 8, edge.y2 - 2);
                      const deltaY = Math.max(10, (endY - startY) * 0.45);
                      const tipY = endY;
                      const shaftEndY = Math.max(startY + 2, tipY - 6);
                      pathD =
                        edge.x1 === edge.x2
                          ? `M ${edge.x1} ${startY} L ${edge.x2} ${shaftEndY}`
                          : `M ${edge.x1} ${startY} C ${edge.x1} ${startY + deltaY}, ${edge.x2} ${endY - deltaY}, ${edge.x2} ${shaftEndY}`;
                      arrowPoints = `${edge.x2},${tipY} ${edge.x2 - 3.75},${tipY - 7} ${edge.x2 + 3.75},${tipY - 7}`;
                    }

                    const edgeColorClass = edge.satisfied
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400';

                    const edgeAria = copy.roadmapSubDependencyArrowAria
                      .replace('{from}', `#${String(edge.fromStep).padStart(2, '0')}`)
                      .replace('{to}', `#${String(edge.toStep).padStart(2, '0')}`);

                    return (
                      <g
                        key={edge.key}
                        data-testid="submilestone-dependency-arrow"
                        data-from={edge.fromId}
                        data-to={edge.toId}
                        data-orientation={edge.orientation}
                        data-satisfied={edge.satisfied ? 'true' : 'false'}
                        aria-label={edgeAria}
                        className={edgeColorClass}
                      >
                        <path
                          d={pathD}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={1.75}
                          strokeLinecap="round"
                          strokeDasharray={edge.satisfied ? undefined : '4 3'}
                        />
                        <polygon points={arrowPoints} fill="currentColor" />
                      </g>
                    );
                  })}
                </svg>
              )}

              {/* Topological Tier Columns (vertical stack on mobile, horizontal columns on sm+) */}
              {graph.columns.map((column, colIndex) => (
                <div
                  key={`dep-col-${milestoneId}-${colIndex}`}
                  data-testid="submilestone-dependency-tier"
                  data-tier={colIndex}
                  className="relative z-10 flex shrink-0 flex-row flex-wrap items-stretch justify-center gap-2 sm:flex-col sm:justify-center sm:gap-2.5"
                >
                  {column.map((node) => {
                    const isDone = node.status === 'completed';
                    const stepText = String(node.stepNumber).padStart(2, '0');
                    const cardTone = isDone
                      ? 'border-emerald-200/90 bg-white dark:border-emerald-800/80 dark:bg-slate-950'
                      : node.isBlocked
                        ? 'border-amber-200/90 bg-amber-50/40 dark:border-amber-900/70 dark:bg-amber-950/25'
                        : 'border-blue-200 bg-white dark:border-sky-800/80 dark:bg-slate-950';

                    const prereqSteps = node.dependsOn
                      .map((depId) => nodeById.get(depId)?.stepNumber)
                      .filter((n): n is number => typeof n === 'number')
                      .map((n) => `#${String(n).padStart(2, '0')}`);

                    return (
                      <div
                        key={node.id}
                        data-dep-node-id={node.id}
                        data-testid="submilestone-dependency-node"
                        data-sub-status={node.status}
                        data-blocked={node.isBlocked ? 'true' : 'false'}
                        className={`min-w-[140px] flex-1 rounded-md border px-2.5 py-2 transition-colors sm:w-[188px] sm:flex-none ${cardTone}`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="font-mono text-[10px] font-semibold tabular-nums text-slate-400 dark:text-slate-500">
                            {stepText}
                          </span>

                          <div className="flex items-center gap-1">
                            {isDone ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span>{copy.roadmapSubMilestoneDoneStatus}</span>
                              </span>
                            ) : node.isBlocked ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span>{copy.roadmapSubDependencyBlockedLabel}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700 dark:text-sky-300">
                                <CircleDashed className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span>{copy.roadmapSubDependencyReadyLabel}</span>
                              </span>
                            )}
                          </div>
                        </div>

                        <p
                          className={`mt-1 line-clamp-2 text-[11px] font-semibold leading-snug ${
                            isDone
                              ? 'text-slate-500 line-through dark:text-slate-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {node.title}
                        </p>

                        {node.kind === 'deliverable' && (
                          <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px] text-indigo-700 dark:text-indigo-300">
                            <Package className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                            <span className="font-semibold">{copy.roadmapSubKindDeliverable}</span>
                            {node.deliverableSpec && (
                              <span className="truncate text-slate-500 dark:text-slate-400">
                                · {node.deliverableSpec}
                              </span>
                            )}
                          </div>
                        )}

                        {prereqSteps.length > 0 && (
                          <p className="mt-1 flex items-center gap-1 font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                            <ArrowRight className="h-2.5 w-2.5 shrink-0 opacity-75" aria-hidden="true" />
                            <span>
                              {copy.roadmapSubDependencyRequiresPrefix} {prereqSteps.join(', ')}
                            </span>
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Interactive Checklist of Sub-Milestones */}
      {graph.nodes.length > 0 ? (
        <ul
          data-testid={variant === 'list' ? 'roadmap-submilestone-list' : undefined}
          className="mt-2 space-y-1.5"
        >
          {graph.nodes.map((sub) => {
            const isDone = sub.status === 'completed';
            const stepText = String(sub.stepNumber).padStart(2, '0');
            const prereqLabels = sub.dependsOn
              .map((depId) => nodeById.get(depId)?.stepNumber)
              .filter((n): n is number => typeof n === 'number')
              .map((n) => `#${String(n).padStart(2, '0')}`);

            return (
              <li
                key={sub.id}
                data-testid={rowTestId}
                data-sub-id={sub.id}
                data-sub-kind={sub.kind}
                data-sub-status={sub.status}
                data-sub-blocked={sub.isBlocked ? 'true' : 'false'}
                className="flex items-start justify-between gap-2 text-xs"
              >
                <div className="flex min-w-0 flex-1 items-start gap-2">
                  {canModifySubTasks && onToggleSubMilestone ? (
                    <label
                      title={copy.roadmapSubMilestoneToggleAria.replace('{title}', sub.title)}
                      className="mt-0.5 inline-flex shrink-0 cursor-pointer items-center justify-center rounded p-1 -m-1 transition-colors hover:bg-slate-200/60 dark:hover:bg-slate-800/70"
                    >
                      <input
                        type="checkbox"
                        data-testid={`${testIdPrefix}-toggle`}
                        data-sub-id={sub.id}
                        checked={isDone}
                        aria-label={copy.roadmapSubMilestoneToggleAria.replace('{title}', sub.title)}
                        onChange={() => onToggleSubMilestone(milestoneId, sub.id)}
                        className={`h-4 w-4 cursor-pointer rounded border-slate-300 focus-visible:outline-none focus-visible:ring-2 dark:border-slate-600 dark:bg-slate-900 ${
                          isDone
                            ? 'text-emerald-600 accent-emerald-600 focus-visible:ring-emerald-500 dark:accent-emerald-500'
                            : sub.isBlocked
                              ? 'text-amber-600 accent-amber-600 focus-visible:ring-amber-500 dark:accent-amber-500'
                              : 'text-blue-600 accent-blue-600 focus-visible:ring-blue-500 dark:accent-sky-400'
                        }`}
                      />
                    </label>
                  ) : isDone ? (
                    <CheckCircle2
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                  ) : sub.isBlocked ? (
                    <Lock
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                      aria-hidden="true"
                    />
                  ) : (
                    <CircleDashed
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-sky-400"
                      aria-hidden="true"
                    />
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="shrink-0 font-mono text-[10px] font-semibold tabular-nums text-slate-400 dark:text-slate-500">
                        #{stepText}
                      </span>

                      {sub.kind === 'deliverable' && (
                        <span
                          data-testid={`${testIdPrefix}-deliverable-badge`}
                          className="inline-flex shrink-0 items-center gap-1 rounded-[4px] border border-indigo-200/90 bg-indigo-50/80 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:border-indigo-800/70 dark:bg-indigo-950/60 dark:text-indigo-300"
                        >
                          <Package className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                          <span>{copy.roadmapSubKindDeliverable}</span>
                        </span>
                      )}

                      <span
                        className={`min-w-0 basis-full break-words sm:basis-auto ${
                          isDone
                            ? 'text-slate-400 line-through dark:text-slate-500'
                            : 'font-medium text-slate-800 dark:text-slate-100'
                        }`}
                      >
                        {sub.title}
                      </span>

                      {prereqLabels.length > 0 && (
                        <span className="hidden shrink-0 items-center gap-1 font-mono text-[10px] tabular-nums text-slate-400 sm:inline-flex dark:text-slate-500">
                          <ArrowRight className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                          <span>
                            {copy.roadmapSubDependencyRequiresPrefix} {prereqLabels.join(', ')}
                          </span>
                        </span>
                      )}
                    </div>

                    {sub.deliverableSpec && (
                      <p
                        data-testid={`${testIdPrefix}-spec`}
                        className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400"
                      >
                        {sub.deliverableSpec}
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-0.5 flex shrink-0 items-center gap-1.5">
                  <span
                    className={`text-[10px] font-semibold ${
                      isDone
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : sub.isBlocked
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-blue-700 dark:text-sky-300'
                    }`}
                  >
                    {isDone
                      ? copy.roadmapSubMilestoneDoneStatus
                      : sub.isBlocked
                        ? copy.roadmapSubDependencyBlockedLabel
                        : copy.roadmapSubMilestonePendingStatus}
                  </span>
                  {canModifySubTasks && onDeleteSubMilestone && sub.source === 'maker' && (
                    <button
                      type="button"
                      data-testid={`${testIdPrefix}-delete`}
                      aria-label={copy.roadmapSubMilestoneDeleteAria.replace('{title}', sub.title)}
                      onClick={() => onDeleteSubMilestone(milestoneId, sub.id)}
                      className="inline-flex h-5 w-5 items-center justify-center rounded text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-1.5 text-[11px] text-slate-400 dark:text-slate-500">
          {copy.roadmapSubMilestonesEmpty}
        </p>
      )}

      {/* User Add Sub-Task / Deliverable Form with Kind Toggle, Optional Output Spec & Prerequisite */}
      {canModifySubTasks && onAddSubMilestone && (
        <form
          data-testid={`${testIdPrefix}-form`}
          onSubmit={handleSubmit}
          className="mt-2.5 space-y-2 border-t border-slate-100 pt-2.5 dark:border-slate-800"
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div
              role="group"
              aria-label={copy.roadmapSubKindLabel}
              className="inline-flex shrink-0 items-center rounded-md border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-900"
            >
              <button
                type="button"
                data-testid={`${testIdPrefix}-kind-subtask`}
                aria-pressed={selectedKind === 'subtask'}
                onClick={() => setSelectedKind('subtask')}
                className={`rounded-[4px] px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                  selectedKind === 'subtask'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {copy.roadmapSubKindSubtask}
              </button>
              <button
                type="button"
                data-testid={`${testIdPrefix}-kind-deliverable`}
                aria-pressed={selectedKind === 'deliverable'}
                onClick={() => setSelectedKind('deliverable')}
                className={`inline-flex items-center gap-1 rounded-[4px] px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                  selectedKind === 'deliverable'
                    ? 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Package className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{copy.roadmapSubKindDeliverable}</span>
              </button>
            </div>

            {graph.nodes.length > 0 && (
              <select
                aria-label={copy.roadmapSubDependencySelectLabel}
                data-testid={`${testIdPrefix}-dependency-select`}
                value={selectedPrereqId}
                onChange={(e) => setSelectedPrereqId(e.target.value)}
                className="max-w-full shrink-0 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-700 focus:border-blue-500 focus:outline-none sm:max-w-[220px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value="">{copy.roadmapSubDependencyNoneOption}</option>
                {graph.nodes.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    #{String(candidate.stepNumber).padStart(2, '0')} · {candidate.title}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
            <input
              id={variant === 'list' ? `roadmap-submilestone-input-${milestoneId}` : undefined}
              type="text"
              data-testid={`${testIdPrefix}-input`}
              aria-label={
                selectedKind === 'deliverable'
                  ? copy.roadmapAddDeliverablePlaceholder
                  : copy.roadmapAddSubMilestonePlaceholder
              }
              maxLength={120}
              value={newTitle}
              onChange={(e) => {
                setNewTitle(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder={
                selectedKind === 'deliverable'
                  ? copy.roadmapAddDeliverablePlaceholder
                  : copy.roadmapAddSubMilestonePlaceholder
              }
              className="w-full min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none sm:py-1 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />

            <button
              type="submit"
              data-testid={`${testIdPrefix}-submit`}
              className="inline-flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 sm:py-1 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              <span>{copy.roadmapAddSubMilestoneButton}</span>
            </button>
          </div>

          {selectedKind === 'deliverable' && (
            <input
              type="text"
              data-testid={`${testIdPrefix}-spec-input`}
              aria-label={copy.roadmapSubDeliverableSpecPlaceholder}
              maxLength={180}
              value={newDeliverableSpec}
              onChange={(e) => setNewDeliverableSpec(e.target.value)}
              placeholder={copy.roadmapSubDeliverableSpecPlaceholder}
              className="w-full rounded-md border border-indigo-200/90 bg-indigo-50/40 px-2.5 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-indigo-900/70 dark:bg-indigo-950/30 dark:text-slate-100 dark:focus:bg-slate-900"
            />
          )}
        </form>
      )}
      {formError && (
        <p role="alert" className="mt-1 text-[11px] font-medium text-rose-700 dark:text-rose-400">
          {formError}
        </p>
      )}
    </div>
  );
}
