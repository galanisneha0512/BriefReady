import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Columns3,
  Copy,
  Download,
  ExternalLink,
  GitFork,
  Hammer,
  Layers,
  Link2,
  ListChecks,
  MessageSquarePlus,
  Network,
  Play,
  RefreshCw,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import { buildPlanMarkdown } from '../../utils/exportBrief';
import { getAllAuditItems, getBriefTitle } from '../../utils/highlight';
import { copyToClipboard } from '../../utils/shareLinks';

/**
 * Interactive Milestone & Dependency Flow Visualization (Project Insights -> Plan):
 * - High-readability typography and clear visual hierarchy (Client Prerequisites vs Builder Tasks)
 * - 4-phase horizontal execution pipeline on desktop/tablet with focused SVG dependency arrows
 * - Dedicated vertical connected timeline on mobile (<md) with expandable task details
 */
export function PlanPanel({
  brief,
  plan,
  loading = false,
  generating = false,
  error = null,
  contradictionsCount = 0,
  onOpenConflicts,
  onMergeReplyInWorkspace,
  onGeneratePlan,
  onInspectItemInWorkspace,
  onNotify,
}) {
  const [viewMode, setViewMode] = useState('handoff');
  const [filter, setFilter] = useState('all');
  const [userSelectedTaskId, setUserSelectedTaskId] = useState(null);
  const [hoveredTaskId, setHoveredTaskId] = useState(null);
  const [collapsedPhases, setCollapsedPhases] = useState({});
  const [edges, setEdges] = useState([]);

  const canvasRef = useRef(null);
  const nodeRefs = useRef({});

  const itemMap = useMemo(
    () => new Map(getAllAuditItems(brief).map((item) => [item.id, item])),
    [brief]
  );

  const tasks = useMemo(() => plan?.tasks || [], [plan]);
  const taskMap = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  const orderedMilestones = useMemo(
    () => (plan?.milestones || []).slice().sort((a, b) => a.order - b.order),
    [plan]
  );

  const milestoneById = useMemo(
    () => new Map(orderedMilestones.map((m) => [m.id, m])),
    [orderedMilestones]
  );

  const downstreamById = useMemo(() => {
    const map = new Map(tasks.map((t) => [t.id, []]));
    for (const t of tasks) {
      for (const depId of t.depends_on || []) {
        if (map.has(depId)) map.get(depId).push(t.id);
      }
    }
    return map;
  }, [tasks]);

  // Default selected task: first blocked task or first ready starting task
  const selectedTaskId = useMemo(() => {
    if (userSelectedTaskId && taskMap.has(userSelectedTaskId)) {
      return userSelectedTaskId;
    }
    const firstBlocked = tasks.find((t) => t.blocked);
    return firstBlocked?.id || tasks[0]?.id || null;
  }, [userSelectedTaskId, taskMap, tasks]);

  const selectedTask = selectedTaskId ? taskMap.get(selectedTaskId) || null : null;
  const focusTaskId = hoveredTaskId || selectedTaskId;

  // Compute transitive upstream & downstream sets for focusTaskId
  const { upstreamSet, downstreamSet } = useMemo(() => {
    const up = new Set();
    const down = new Set();
    if (!focusTaskId || !taskMap.has(focusTaskId)) {
      return { upstreamSet: up, downstreamSet: down };
    }
    const upQueue = [...(taskMap.get(focusTaskId)?.depends_on || [])];
    while (upQueue.length > 0) {
      const cur = upQueue.shift();
      if (up.has(cur)) continue;
      up.add(cur);
      for (const next of taskMap.get(cur)?.depends_on || []) {
        upQueue.push(next);
      }
    }
    const downQueue = [...(downstreamById.get(focusTaskId) || [])];
    while (downQueue.length > 0) {
      const cur = downQueue.shift();
      if (down.has(cur)) continue;
      down.add(cur);
      for (const next of downstreamById.get(cur) || []) {
        downQueue.push(next);
      }
    }
    return { upstreamSet: up, downstreamSet: down };
  }, [focusTaskId, taskMap, downstreamById]);

  const isTaskVisible = useCallback(
    (task) => {
      if (filter === 'ready') return !task.blocked;
      if (filter === 'blocked') return Boolean(task.blocked);
      if (filter === 'client') return task.owner === 'client';
      if (filter === 'builder') return task.owner === 'builder';
      return true;
    },
    [filter]
  );

  // Measure DOM node positions for focused SVG curved dependency connectors (lg+)
  const computeEdges = useCallback(() => {
    const container = canvasRef.current;
    if (!container || tasks.length === 0) {
      setEdges([]);
      return;
    }
    const containerRect = container.getBoundingClientRect();
    if (containerRect.width < 900) {
      setEdges([]);
      return;
    }
    const nextEdges = [];
    for (const target of tasks) {
      if (!isTaskVisible(target)) continue;
      const toEl = nodeRefs.current[target.id];
      if (!toEl) continue;
      const toRect = toEl.getBoundingClientRect();

      for (const depId of target.depends_on || []) {
        const source = taskMap.get(depId);
        if (!source || !isTaskVisible(source)) continue;
        const fromEl = nodeRefs.current[depId];
        if (!fromEl) continue;
        const fromRect = fromEl.getBoundingClientRect();

        const sameColumn = Math.abs(fromRect.left - toRect.left) < 24;
        let x1;
        let y1;
        let x2;
        let y2;
        let d;

        if (sameColumn) {
          x1 = fromRect.left + fromRect.width / 2 - containerRect.left;
          y1 = fromRect.bottom - containerRect.top;
          x2 = toRect.left + toRect.width / 2 - containerRect.left;
          y2 = toRect.top - containerRect.top;
          const midY = (y1 + y2) / 2;
          d = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
        } else {
          const goRight = fromRect.left < toRect.left;
          x1 = (goRight ? fromRect.right : fromRect.left) - containerRect.left;
          y1 = fromRect.top + fromRect.height / 2 - containerRect.top;
          x2 = (goRight ? toRect.left : toRect.right) - containerRect.left;
          y2 = toRect.top + toRect.height / 2 - containerRect.top;
          const dx = Math.max(40, Math.abs(x2 - x1) * 0.45);
          const c1x = goRight ? x1 + dx : x1 - dx;
          const c2x = goRight ? x2 - dx : x2 + dx;
          d = `M ${x1} ${y1} C ${c1x} ${y1}, ${c2x} ${y2}, ${x2} ${y2}`;
        }

        nextEdges.push({
          id: `${depId}->${target.id}`,
          fromId: depId,
          toId: target.id,
          blocked: Boolean(target.blocked),
          d,
        });
      }
    }
    setEdges(nextEdges);
  }, [tasks, taskMap, isTaskVisible]);

  useEffect(() => {
    const raf = requestAnimationFrame(computeEdges);
    const observer =
      typeof ResizeObserver !== 'undefined' && canvasRef.current
        ? new ResizeObserver(() => computeEdges())
        : null;
    if (observer && canvasRef.current) {
      observer.observe(canvasRef.current);
    }
    window.addEventListener('resize', computeEdges);
    return () => {
      cancelAnimationFrame(raf);
      if (observer) observer.disconnect();
      window.removeEventListener('resize', computeEdges);
    };
  }, [computeEdges, plan, filter, viewMode]);

  const handleCopyClientChecklist = async () => {
    if (!plan) return;
    const clientItems = tasks.filter((t) => t.owner === 'client');
    const lines = [
      `Client Action Items (${getBriefTitle(brief)}):`,
      ...clientItems.map(
        (t, idx) =>
          `${idx + 1}. ${t.title}${t.blocked && t.blocker_reason ? ` — Note: ${t.blocker_reason}` : ''}`
      ),
    ];
    await copyToClipboard(lines.join('\n'));
    onNotify?.('Copied client prerequisites checklist');
  };

  const handleCopyPlan = async () => {
    if (!plan) return;
    await copyToClipboard(buildPlanMarkdown(brief, plan));
    onNotify?.('Copied milestone plan as Markdown');
  };

  const handleDownloadPlan = () => {
    if (!plan) return;
    const md = buildPlanMarkdown(brief, plan);
    const slug =
      getBriefTitle(brief)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'project';
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-plan.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify?.('Downloaded milestone plan (.md)');
  };

  if (loading) {
    return (
      <div className="liquid-glass rounded-xl p-6 flex flex-col gap-4">
        <div className="h-6 w-56 rounded skeleton-shimmer" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="h-52 rounded-lg skeleton-shimmer" />
          <div className="h-52 rounded-lg skeleton-shimmer" />
          <div className="h-52 rounded-lg skeleton-shimmer" />
          <div className="h-52 rounded-lg skeleton-shimmer" />
        </div>
      </div>
    );
  }

  if (error && error.code !== 'PLAN_NOT_FOUND') {
    return (
      <div
        role="alert"
        className="liquid-glass rounded-xl p-6 border-l-4 border-l-missing flex flex-col gap-3"
      >
        <p className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
          Could not load execution plan
        </p>
        <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
          {error.message}
        </p>
        <div>
          <button
            type="button"
            disabled={generating}
            onClick={onGeneratePlan}
            className="liquid-glass-primary min-h-[42px] px-5 py-2 rounded-full text-label-lg text-light-on-primary dark:text-dark-on-primary inline-flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Try generating plan
          </button>
        </div>
      </div>
    );
  }

  if (!plan) {
    const version = brief?.version || 1;
    const isUpdatedVersion = version > 1;
    return (
      <section className="liquid-glass rounded-xl p-6 sm:p-8 flex flex-col items-start gap-4">
        <div className="w-12 h-12 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-primary dark:text-dark-primary flex items-center justify-center">
          <GitFork className="w-6 h-6" aria-hidden="true" />
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
              {isUpdatedVersion
                ? `Sync Execution Plan to v${version}`
                : 'Visual Execution & Dependency Map'}
            </h2>
            {isUpdatedVersion && (
              <span className="px-2.5 py-0.5 rounded-full bg-unclear-tint dark:bg-dark-surface-muted text-unclear dark:text-unclear-highlight text-label-sm font-semibold">
                Scope updated
              </span>
            )}
          </div>
          <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted max-w-2xl leading-relaxed">
            {isUpdatedVersion ? (
              <>
                This brief moved to <strong>v{version}</strong>. Regenerate the dependency plan so
                newly verified quotes spawn build tasks and resolved client decisions clear open
                blockers &mdash; 100% grounded in verified quotes.
              </>
            ) : (
              <>
                Turn confirmed scope in <strong>v{version}</strong> into an interactive milestone
                pipeline and status board separating <strong>Client Prerequisites</strong> from{' '}
                <strong>Builder Tasks</strong>, with deterministic dependency and blocker checks.
              </>
            )}
          </p>
        </div>
        <button
          type="button"
          disabled={generating}
          onClick={onGeneratePlan}
          className="liquid-glass-primary min-h-[44px] px-6 py-2.5 rounded-full text-label-lg text-light-on-primary dark:text-dark-on-primary inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
        >
          {generating ? (
            <>
              <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
              Building dependency workflow...
            </>
          ) : (
            <>
              <Layers className="w-4 h-4" aria-hidden="true" />
              {isUpdatedVersion
                ? `Regenerate plan for v${version}`
                : `Generate visual plan for v${version}`}
            </>
          )}
        </button>
      </section>
    );
  }

  const summary = plan.summary || {
    total_tasks: 0,
    builder_tasks: 0,
    client_prerequisites: 0,
    ready_tasks: 0,
    blocked_tasks: 0,
    dropped_untraced_tasks: 0,
  };

  // Focus-only edges to avoid visual clutter
  const focusedEdges = edges.filter((edge) => {
    if (!focusTaskId) return false;
    return (
      edge.fromId === focusTaskId ||
      edge.toId === focusTaskId ||
      ((upstreamSet.has(edge.fromId) || edge.fromId === focusTaskId) &&
        (upstreamSet.has(edge.toId) || edge.toId === focusTaskId)) ||
      ((downstreamSet.has(edge.fromId) || edge.fromId === focusTaskId) &&
        (downstreamSet.has(edge.toId) || edge.toId === focusTaskId))
    );
  });

  const renderCompactNode = (task) => {
    const isClient = task.owner === 'client';
    const isSelected = selectedTaskId === task.id;
    const isFocused = focusTaskId === task.id;
    const isUpstream = upstreamSet.has(task.id);
    const isDownstream = downstreamSet.has(task.id);
    const isRelated = !focusTaskId || isFocused || isUpstream || isDownstream;
    const downCount = (downstreamById.get(task.id) || []).length;
    const upCount = (task.depends_on || []).length;
    const canStartImmediately = !task.blocked && upCount === 0;

    return (
      <button
        key={task.id}
        ref={(el) => {
          nodeRefs.current[task.id] = el;
        }}
        type="button"
        onClick={() => setUserSelectedTaskId(task.id)}
        onMouseEnter={() => setHoveredTaskId(task.id)}
        onMouseLeave={() => setHoveredTaskId(null)}
        aria-pressed={isSelected}
        className={`relative z-10 w-full text-left rounded-xl border p-3.5 transition-all duration-micro cursor-pointer bg-light-surface dark:bg-dark-surface ${
          isSelected
            ? 'ring-2 ring-light-primary dark:ring-dark-primary border-light-primary dark:border-dark-primary shadow-md'
            : isUpstream
            ? 'border-light-primary/65 dark:border-dark-primary/65 bg-light-primary-tint/35 dark:bg-dark-primary-tint/35'
            : isDownstream
            ? 'border-ocean/65 dark:border-ocean-light/65'
            : 'border-light-outline dark:border-dark-outline hover:border-light-primary/45 dark:hover:border-dark-primary/45'
        } ${isRelated ? 'opacity-100' : 'opacity-45'}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-label-sm font-semibold ${
              task.blocked
                ? 'bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight'
                : 'bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                task.blocked ? 'bg-missing' : 'bg-confirmed-text'
              }`}
            />
            {task.blocked ? 'Blocked' : canStartImmediately ? 'Start now' : 'Queued'}
          </span>

          <span
            className={`px-2.5 py-0.5 rounded-full text-label-sm font-medium ${
              isClient
                ? 'bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint'
                : 'bg-ocean-light/40 dark:bg-dark-surface-muted text-ocean dark:text-ocean-light'
            }`}
          >
            {isClient ? 'Client' : 'Builder'}
          </span>
        </div>

        <p className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface leading-snug">
          {task.title}
        </p>

        {(upCount > 0 || downCount > 0) && (
          <div className="flex flex-wrap items-center gap-3 mt-2.5 text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
            {upCount > 0 && (
              <span>
                Depends on {upCount} {upCount === 1 ? 'task' : 'tasks'}
              </span>
            )}
            {downCount > 0 && <span>Unlocks {downCount}</span>}
          </div>
        )}
      </button>
    );
  };

  const renderTaskInspector = ({ compact = false, extraClass = 'flex' } = {}) => {
    if (!selectedTask) return null;
    return (
      <section
        aria-label="Selected task details"
        className={`liquid-glass rounded-xl p-5 flex-col gap-4 fade-slide-up ${extraClass}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2 text-label-sm">
              <span className="px-2.5 py-0.5 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted text-light-on-surface-muted dark:text-dark-on-surface-muted font-medium">
                Phase {milestoneById.get(selectedTask.milestone_id)?.order || ''}:{' '}
                {milestoneById.get(selectedTask.milestone_id)?.title || selectedTask.phase}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full font-semibold ${
                  selectedTask.owner === 'client'
                    ? 'bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint'
                    : 'bg-ocean-light/40 dark:bg-dark-surface-muted text-ocean dark:text-ocean-light'
                }`}
              >
                {selectedTask.owner === 'client' ? 'Client Prerequisite' : 'Builder Task'}
              </span>
              {selectedTask.blocked ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight font-semibold">
                  <AlertOctagon className="w-3.5 h-3.5" aria-hidden="true" />
                  Blocked
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  {(selectedTask.depends_on || []).length === 0
                    ? 'Start immediately'
                    : 'Ready after prereqs'}
                </span>
              )}
            </div>
            <h3 className="font-headline text-headline-sm sm:text-headline-md text-light-on-surface dark:text-dark-on-surface">
              {selectedTask.title}
            </h3>
          </div>
        </div>

        {selectedTask.description && (
          <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted leading-relaxed">
            {selectedTask.description}
          </p>
        )}

        {selectedTask.blocked && (
          <div className="rounded-lg bg-missing-tint/70 dark:bg-dark-surface-muted border border-dashed border-missing/55 px-4 py-3 flex flex-col gap-2.5 text-body-md text-missing-text dark:text-missing-highlight">
            <div>
              <strong>Blocker reason:</strong>{' '}
              {selectedTask.blocker_reason ||
                'Awaiting open client decision or upstream prerequisite.'}
            </div>
            {onMergeReplyInWorkspace && (
              <button
                type="button"
                onClick={onMergeReplyInWorkspace}
                className="self-start px-3.5 py-1.5 rounded-full bg-light-surface dark:bg-dark-surface border border-missing/40 text-missing-text dark:text-missing-highlight text-label-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:brightness-95"
              >
                <MessageSquarePlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Paste client reply to unblock &rarr;
              </button>
            )}
          </div>
        )}

        <div className={`grid grid-cols-1 ${compact ? '' : 'lg:grid-cols-2'} gap-3.5 pt-1`}>
          <div className="rounded-lg border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface p-4 flex flex-col gap-2.5">
            <span className="text-label-lg text-light-on-surface dark:text-dark-on-surface">
              Execution dependencies
            </span>
            {(selectedTask.depends_on || []).length === 0 &&
            (downstreamById.get(selectedTask.id) || []).length === 0 ? (
              <span className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Independent task &mdash; can proceed without waiting on other tasks.
              </span>
            ) : (
              <div className="flex flex-wrap gap-2 text-label-sm">
                {(selectedTask.depends_on || []).map((depId) => {
                  const dep = taskMap.get(depId);
                  return (
                    <button
                      key={depId}
                      type="button"
                      onClick={() => setUserSelectedTaskId(depId)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint hover:underline cursor-pointer text-left"
                    >
                      <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      Requires: {dep?.title || depId}
                    </button>
                  );
                })}
                {(downstreamById.get(selectedTask.id) || []).map((childId) => {
                  const child = taskMap.get(childId);
                  return (
                    <button
                      key={childId}
                      type="button"
                      onClick={() => setUserSelectedTaskId(childId)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted text-light-on-surface dark:text-dark-on-surface hover:underline cursor-pointer text-left"
                    >
                      Unlocks: {child?.title || childId} &rarr;
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-lg border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface p-4 flex flex-col gap-2.5">
            <span className="text-label-lg text-light-on-surface dark:text-dark-on-surface">
              Brief traceability
            </span>
            {(selectedTask.source_item_ids || []).length === 0 &&
            (selectedTask.blocked_by_item_ids || []).length === 0 ? (
              <span className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Standard client readiness prerequisite.
              </span>
            ) : (
              <div className="flex flex-wrap gap-2 text-label-sm">
                {(() => {
                  const blockedSet = new Set(selectedTask.blocked_by_item_ids || []);
                  const confirmedSources = (selectedTask.source_item_ids || []).filter((itemId) => {
                    if (blockedSet.has(itemId)) return false;
                    const item = itemMap.get(itemId);
                    return !item || item.status === 'confirmed';
                  });
                  return confirmedSources.map((itemId) => {
                    const item = itemMap.get(itemId);
                    return (
                      <button
                        key={`src-${itemId}`}
                        type="button"
                        onClick={() => onInspectItemInWorkspace?.(itemId)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight hover:underline cursor-pointer text-left"
                      >
                        Confirmed: {item?.label || itemId}
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      </button>
                    );
                  });
                })()}
                {(selectedTask.blocked_by_item_ids || []).map((itemId) => {
                  const item = itemMap.get(itemId);
                  return (
                    <button
                      key={`blk-${itemId}`}
                      type="button"
                      onClick={() => onInspectItemInWorkspace?.(itemId)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-unclear-tint dark:bg-dark-surface-muted text-unclear dark:text-unclear-highlight hover:underline cursor-pointer text-left"
                    >
                      Open gap: {item?.label || itemId}
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>
    );
  };

  const visibleTasks = tasks.filter(isTaskVisible);
  const startNowTasks = visibleTasks.filter(
    (t) => !t.blocked && (t.depends_on || []).length === 0
  );
  const queuedTasks = visibleTasks.filter(
    (t) => !t.blocked && (t.depends_on || []).length > 0
  );
  const blockedTasks = visibleTasks.filter((t) => Boolean(t.blocked));

  return (
    <div className="flex flex-col gap-6">
      {/* Conflict Guardrail inside Plan (Connects Improvement 2 & 3) */}
      {contradictionsCount > 0 && (
        <section
          role="status"
          className="rounded-xl border border-missing/35 bg-missing-tint/70 dark:bg-dark-surface-muted px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-label-sm text-missing-text dark:text-missing-highlight">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              <strong>
                {contradictionsCount} direct contradiction{contradictionsCount === 1 ? '' : 's'}
              </strong>{' '}
              found in this brief. Settle conflicting client statements via Reply Merger before
              locking this execution schedule.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenConflicts && (
              <button
                type="button"
                onClick={onOpenConflicts}
                className="liquid-glass px-3 py-1.5 rounded-full text-label-sm font-semibold text-missing-text dark:text-missing-highlight cursor-pointer"
              >
                Review Conflicts
              </button>
            )}
            {onMergeReplyInWorkspace && (
              <button
                type="button"
                onClick={onMergeReplyInWorkspace}
                className="px-3 py-1.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint text-label-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
                Merge reply &rarr;
              </button>
            )}
          </div>
        </section>
      )}

      {/* Vague Scope Notice when 0 Builder Tasks exist */}
      {orderedMilestones.length > 0 && summary.builder_tasks === 0 && (
        <section className="rounded-xl border border-unclear/35 bg-unclear-tint/65 dark:bg-dark-surface-muted px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-label-sm text-unclear dark:text-unclear-highlight">
            <strong>No quote-verified Builder Tasks yet</strong> &mdash; BriefReady never invents
            unquoted deliverables. Send open questions or paste a client reply to unlock build
            nodes.
          </p>
          {onMergeReplyInWorkspace && (
            <button
              type="button"
              onClick={onMergeReplyInWorkspace}
              className="px-3.5 py-1.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint text-label-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
              Paste client reply &rarr;
            </button>
          )}
        </section>
      )}

      {/* Top Control & Legend Bar */}
      <section className="liquid-glass rounded-xl p-4 sm:p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
              Execution Sequence &amp; Dependency Map
            </h2>
            <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted mt-0.5">
              {viewMode === 'map'
                ? 'Click any task node to trace upstream prerequisites, blockers, and downstream work.'
                : viewMode === 'board'
                ? 'System-verified readiness columns grounded in confirmed quotes — zero unquoted edits.'
                : 'Separated operational queues for client follow-up and studio delivery.'}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full lg:w-auto">
            {/* View Mode Toggle: Client vs Builder | Status Board | Workflow Map */}
            <div
              role="group"
              aria-label="Plan view mode"
              className="rounded-full bg-light-surface-muted dark:bg-dark-surface-muted p-1 grid grid-cols-3 sm:inline-flex items-center gap-0.5 w-full sm:w-auto"
            >
              <button
                type="button"
                onClick={() => setViewMode('handoff')}
                className={`min-h-[38px] sm:min-h-0 px-2 sm:px-3 py-1.5 rounded-full text-label-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  viewMode === 'handoff'
                    ? 'bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface shadow-sm'
                    : 'text-light-on-surface-muted dark:text-dark-on-surface-muted'
                }`}
              >
                <ListChecks className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="sm:hidden">Owners</span>
                <span className="hidden sm:inline">Client vs Builder</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('board')}
                className={`min-h-[38px] sm:min-h-0 px-2 sm:px-3 py-1.5 rounded-full text-label-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  viewMode === 'board'
                    ? 'bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface shadow-sm'
                    : 'text-light-on-surface-muted dark:text-dark-on-surface-muted'
                }`}
              >
                <Columns3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="sm:hidden">Board</span>
                <span className="hidden sm:inline">Status Board</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('map')}
                className={`min-h-[38px] sm:min-h-0 px-2 sm:px-3 py-1.5 rounded-full text-label-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  viewMode === 'map'
                    ? 'bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface shadow-sm'
                    : 'text-light-on-surface-muted dark:text-dark-on-surface-muted'
                }`}
              >
                <Network className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="sm:hidden">Map</span>
                <span className="hidden sm:inline">Workflow Map</span>
              </button>
            </div>

            <div className="grid grid-cols-3 sm:flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleCopyPlan}
                className="liquid-glass min-h-[38px] sm:min-h-0 px-2.5 sm:px-3.5 py-2 rounded-full text-label-sm text-light-on-surface dark:text-dark-on-surface inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Copy .md</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadPlan}
                className="liquid-glass min-h-[38px] sm:min-h-0 px-2.5 sm:px-3.5 py-2 rounded-full text-label-sm text-light-on-surface dark:text-dark-on-surface inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Export</span>
              </button>
              <button
                type="button"
                disabled={generating}
                onClick={onGeneratePlan}
                className="liquid-glass min-h-[38px] sm:min-h-0 px-2.5 sm:px-3.5 py-2 rounded-full text-label-sm font-semibold text-light-primary dark:text-dark-primary inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 shrink-0 ${generating ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-light-outline dark:border-dark-outline">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              ['all', `All (${summary.total_tasks})`],
              ['ready', `Can start (${summary.ready_tasks})`],
              ['blocked', `Waiting on client (${summary.blocked_tasks})`],
              ['client', `Client (${summary.client_prerequisites})`],
              ['builder', `Builder (${summary.builder_tasks})`],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3.5 py-1.5 rounded-full text-label-sm cursor-pointer transition-colors ${
                  filter === key
                    ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                    : 'bg-light-surface-muted dark:bg-dark-surface-muted text-light-on-surface dark:text-dark-on-surface'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
            <span className="inline-flex items-center gap-1.5">
              <Play className="w-3.5 h-3.5 text-confirmed-text" aria-hidden="true" />
              Start now / Ready
            </span>
            <span className="inline-flex items-center gap-1.5">
              <AlertOctagon className="w-3.5 h-3.5 text-missing" aria-hidden="true" />
              Waiting on client (blocked)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <UserCheck
                className="w-4 h-4 text-light-primary dark:text-dark-primary"
                aria-hidden="true"
              />
              Client prerequisite
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Hammer className="w-4 h-4 text-ocean dark:text-ocean-light" aria-hidden="true" />
              Builder task
            </span>
          </div>
        </div>
      </section>

      {orderedMilestones.length === 0 ? (
        <div className="liquid-glass rounded-xl p-6 text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
          No confirmed deliverables yet to build an execution graph. Confirm scope or merge a reply
          in Workspace first.
        </div>
      ) : viewMode === 'board' ? (
        /* VERIFIED STATUS BOARD (Kanban Columns + Docked Task Inspector) */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {[
              {
                key: 'start-now',
                title: 'Start Immediately',
                subtitle: 'No blockers or prereqs',
                borderCls: 'border-t-confirmed-text',
                badgeCls:
                  'bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight',
                items: startNowTasks,
              },
              {
                key: 'after-prereq',
                title: 'After Prerequisites',
                subtitle: 'Waits on upstream node',
                borderCls: 'border-t-ocean dark:border-t-ocean-light',
                badgeCls:
                  'bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint',
                items: queuedTasks,
              },
              {
                key: 'blocked',
                title: 'Blocked on Client',
                subtitle: 'Needs reply to unlock',
                borderCls: 'border-t-missing',
                badgeCls:
                  'bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight',
                items: blockedTasks,
              },
            ].map((col) => (
              <section
                key={col.key}
                className={`rounded-xl border border-light-outline dark:border-dark-outline border-t-4 ${col.borderCls} bg-light-paper/90 dark:bg-dark-paper/90 p-3.5 flex flex-col gap-3`}
              >
                <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-light-outline dark:border-dark-outline">
                  <div>
                    <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                      {col.title}
                    </h3>
                    <p className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                      {col.subtitle}
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-label-sm tabular-nums shrink-0 ${col.badgeCls}`}
                  >
                    {col.items.length}
                  </span>
                </div>

                {col.items.length === 0 ? (
                  <p className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted italic py-2">
                    None right now
                  </p>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {col.items.map((task) => {
                      const selected = selectedTaskId === task.id;
                      const phaseOrder = milestoneById.get(task.milestone_id)?.order || '';
                      const inspectableId =
                        task.blocked_by_item_ids?.[0] || task.source_item_ids?.[0] || null;
                      return (
                        <div
                          key={task.id}
                          className={`w-full rounded-xl border transition-all duration-micro bg-light-surface dark:bg-dark-surface ${
                            selected
                              ? 'ring-2 ring-light-primary dark:ring-dark-primary border-light-primary dark:border-dark-primary shadow-sm'
                              : 'border-light-outline dark:border-dark-outline hover:border-light-primary/45 dark:hover:border-dark-primary/45'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setUserSelectedTaskId(task.id)}
                            aria-pressed={selected}
                            className="w-full text-left p-3 cursor-pointer"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5 text-label-sm">
                              <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                                P{phaseOrder}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full font-medium ${
                                  task.owner === 'client'
                                    ? 'bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint'
                                    : 'bg-ocean-light/40 dark:bg-dark-surface-muted text-ocean dark:text-ocean-light'
                                }`}
                              >
                                {task.owner === 'client' ? 'Client' : 'Builder'}
                              </span>
                            </div>
                            <p className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface leading-snug">
                              {task.title}
                            </p>
                            {task.blocked && task.blocker_reason && !selected && (
                              <p className="mt-2 text-label-sm text-missing-text dark:text-missing-highlight line-clamp-2">
                                {task.blocker_reason}
                              </p>
                            )}
                          </button>

                          {selected && (
                            <div className="lg:hidden px-3 pb-3 pt-2 border-t border-light-outline dark:border-dark-outline flex flex-col gap-2 text-label-sm">
                              {task.description && (
                                <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted leading-relaxed">
                                  {task.description}
                                </p>
                              )}
                              {task.blocked && (
                                <div className="rounded-lg bg-missing-tint/70 dark:bg-dark-surface-muted p-2.5 text-missing-text dark:text-missing-highlight flex flex-col gap-1.5">
                                  <p>
                                    <strong>Blocker:</strong>{' '}
                                    {task.blocker_reason || 'Awaiting client input.'}
                                  </p>
                                  {onMergeReplyInWorkspace && (
                                    <button
                                      type="button"
                                      onClick={onMergeReplyInWorkspace}
                                      className="self-start inline-flex items-center gap-1 font-semibold underline cursor-pointer"
                                    >
                                      <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
                                      Paste client reply to unblock &rarr;
                                    </button>
                                  )}
                                </div>
                              )}
                              {(task.depends_on || []).length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {task.depends_on.map((depId) => (
                                    <span
                                      key={depId}
                                      className="px-2 py-0.5 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted text-light-on-surface-muted dark:text-dark-on-surface-muted"
                                    >
                                      Requires: {taskMap.get(depId)?.title || depId}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {inspectableId && onInspectItemInWorkspace && (
                                <button
                                  type="button"
                                  onClick={() => onInspectItemInWorkspace(inspectableId)}
                                  className="self-start inline-flex items-center gap-1 font-semibold text-light-primary dark:text-dark-primary cursor-pointer"
                                >
                                  Inspect in Workspace
                                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            ))}
          </div>

          {/* Sticky Docked Task Inspector (Side-by-Side on Desktop) */}
          <div className="hidden lg:block lg:col-span-4 lg:sticky lg:top-24">
            {renderTaskInspector({ compact: true })}
          </div>
        </div>
      ) : viewMode === 'handoff' ? (
        /* OWNER HANDOFF QUEUES (Client Prerequisites vs Builder Delivery Queue) */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Client Prerequisites & Decisions Needed */}
          <section className="lg:col-span-5 liquid-glass rounded-xl p-5 flex flex-col gap-4 border-t-4 border-t-light-primary dark:border-t-dark-primary">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-primary dark:text-dark-primary flex items-center justify-center">
                  <UserCheck className="w-4 h-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                    Send to Client ({summary.client_prerequisites})
                  </h3>
                  <p className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                    Assets, approvals &amp; credentials required
                  </p>
                </div>
              </div>
              {summary.client_prerequisites > 0 && (
                <button
                  type="button"
                  onClick={handleCopyClientChecklist}
                  className="liquid-glass px-3 py-1.5 rounded-full text-label-sm font-semibold text-light-primary dark:text-dark-primary inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  Copy client list
                </button>
              )}
            </div>

            <div className="flex flex-col gap-2.5">
              {tasks.filter((t) => t.owner === 'client' && isTaskVisible(t)).length === 0 ? (
                <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted py-2">
                  No client prerequisites match the active filter.
                </p>
              ) : (
                tasks
                  .filter((t) => t.owner === 'client' && isTaskVisible(t))
                  .map((task) => {
                    const phaseTitle =
                      milestoneById.get(task.milestone_id)?.title || task.phase;
                    const unlocksCount = (downstreamById.get(task.id) || []).length;
                    return (
                      <div
                        key={task.id}
                        className="rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface p-3.5 flex flex-col gap-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                            {phaseTitle}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-label-sm font-semibold ${
                              task.blocked
                                ? 'bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight'
                                : 'bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight'
                            }`}
                          >
                            {task.blocked ? 'Awaiting confirmation' : 'Ready to request'}
                          </span>
                        </div>
                        <p className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
                          {task.title}
                        </p>
                        {task.description && (
                          <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted leading-relaxed">
                            {task.description}
                          </p>
                        )}
                        {task.blocked && task.blocker_reason && (
                          <p className="text-label-sm text-missing-text dark:text-missing-highlight bg-missing-tint/55 dark:bg-dark-surface-muted rounded-lg px-2.5 py-2">
                            <strong>Blocker:</strong> {task.blocker_reason}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-label-sm">
                          <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">
                            {unlocksCount > 0
                              ? `Unlocks ${unlocksCount} downstream task${unlocksCount === 1 ? '' : 's'}`
                              : 'Standalone prerequisite'}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setUserSelectedTaskId(task.id);
                              setViewMode('map');
                            }}
                            className="text-light-primary dark:text-dark-primary font-semibold hover:underline cursor-pointer"
                          >
                            View in map &rarr;
                          </button>
                        </div>
                      </div>
                    );
                  })
              )}
            </div>
          </section>

          {/* Right: Builder Delivery Roadmap */}
          <section className="lg:col-span-7 liquid-glass rounded-xl p-5 flex flex-col gap-4 border-t-4 border-t-ocean dark:border-t-ocean-light">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-full bg-ocean-light/40 dark:bg-dark-surface-muted text-ocean dark:text-ocean-light flex items-center justify-center">
                <Hammer className="w-4 h-4" aria-hidden="true" />
              </span>
              <div>
                <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                  Builder Execution Queue ({summary.builder_tasks})
                </h3>
                <p className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Ordered by dependency readiness so developers never stall mid-build
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              {tasks.filter((t) => t.owner === 'builder' && isTaskVisible(t)).length === 0 ? (
                <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted py-2">
                  No builder tasks match the active filter.
                </p>
              ) : (
                tasks
                  .filter((t) => t.owner === 'builder' && isTaskVisible(t))
                  .map((task, idx) => {
                    const phaseOrder = milestoneById.get(task.milestone_id)?.order || '';
                    const phaseTitle =
                      milestoneById.get(task.milestone_id)?.title || task.phase;
                    const deps = task.depends_on || [];
                    const canStartNow = !task.blocked && deps.length === 0;
                    const inspectableId =
                      task.blocked_by_item_ids?.[0] || task.source_item_ids?.[0] || null;

                    return (
                      <div
                        key={task.id}
                        className="rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface p-4 flex flex-col gap-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-mono-sm px-2 py-0.5 rounded bg-light-surface-muted dark:bg-dark-surface-muted text-light-on-surface-muted dark:text-dark-on-surface-muted">
                              #{idx + 1} &middot; Phase {phaseOrder} ({phaseTitle})
                            </span>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-label-sm font-semibold ${
                              task.blocked
                                ? 'bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight'
                                : 'bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight'
                            }`}
                          >
                            {task.blocked
                              ? 'Blocked'
                              : canStartNow
                              ? 'Start immediately'
                              : 'Queued'}
                          </span>
                        </div>

                        <p className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
                          {task.title}
                        </p>

                        {task.description && (
                          <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted leading-relaxed">
                            {task.description}
                          </p>
                        )}

                        {task.blocked && (
                          <div className="rounded-lg bg-missing-tint/65 dark:bg-dark-surface-muted border border-dashed border-missing/45 px-3 py-2 text-label-sm text-missing-text dark:text-missing-highlight">
                            <strong>Blocked reason:</strong>{' '}
                            {task.blocker_reason || 'Waiting on client decision.'}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap gap-1.5">
                            {deps.map((depId) => (
                              <span
                                key={depId}
                                className="px-2.5 py-0.5 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted"
                              >
                                Waits on: {taskMap.get(depId)?.title || depId}
                              </span>
                            ))}
                          </div>
                          <div className="flex items-center gap-3 text-label-sm">
                            {inspectableId && onInspectItemInWorkspace && (
                              <button
                                type="button"
                                onClick={() => onInspectItemInWorkspace(inspectableId)}
                                className="text-light-primary dark:text-dark-primary font-semibold inline-flex items-center gap-1 hover:underline cursor-pointer"
                              >
                                Inspect source
                                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setUserSelectedTaskId(task.id);
                                setViewMode('map');
                              }}
                              className="text-light-on-surface dark:text-dark-on-surface font-semibold hover:underline cursor-pointer"
                            >
                              Trace in map &rarr;
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
              )}
            </div>
          </section>
        </div>
      ) : (
        <>
          {/* DESKTOP / TABLET VISUAL WORKFLOW PIPELINE (md+) */}
          <div
            ref={canvasRef}
            className="hidden md:block relative rounded-xl border border-light-outline dark:border-dark-outline bg-light-paper/85 dark:bg-dark-paper/85 p-4 sm:p-5 overflow-hidden"
          >
            {/* Focused SVG Dependency Arrows (lg+) — drawn ONLY for selected/hovered task */}
            {focusedEdges.length > 0 && (
              <svg
                aria-hidden="true"
                className="hidden lg:block absolute inset-0 w-full h-full pointer-events-none z-20"
              >
                <defs>
                  <marker
                    id="arrow-active"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#4F46E5" />
                  </marker>
                  <marker
                    id="arrow-blocked"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#E11D48" />
                  </marker>
                </defs>
                {focusedEdges.map((edge) => (
                  <path
                    key={edge.id}
                    d={edge.d}
                    fill="none"
                    stroke={edge.blocked ? '#E11D48' : '#4F46E5'}
                    strokeWidth={2.4}
                    strokeOpacity={0.85}
                    strokeDasharray={edge.blocked ? '6 4' : undefined}
                    markerEnd={edge.blocked ? 'url(#arrow-blocked)' : 'url(#arrow-active)'}
                  />
                ))}
              </svg>
            )}

            {/* Active-Phase Grid Columns (hides empty phases once tasks exist so canvas stays focused) */}
            {(() => {
              const allSlots = [
                { phase: 'kickoff', title: 'Kickoff & Alignment', order: 1 },
                { phase: 'design_content', title: 'Design & Content', order: 2 },
                { phase: 'build', title: 'Core Build', order: 3 },
                { phase: 'launch', title: 'Launch & Handover', order: 4 },
              ].map((slot) => {
                const milestone =
                  orderedMilestones.find((m) => m.phase === slot.phase) || {
                    id: `ms_${slot.phase}`,
                    title: slot.title,
                    phase: slot.phase,
                    order: slot.order,
                    task_ids: [],
                    ready_count: 0,
                    blocked_count: 0,
                  };
                const mTasks = (milestone.task_ids || [])
                  .map((tid) => taskMap.get(tid))
                  .filter((t) => t && isTaskVisible(t));
                return { slot, milestone, mTasks };
              });
              const nonEmptySlots = allSlots.filter((entry) => entry.mTasks.length > 0);
              const visibleSlots = nonEmptySlots.length > 0 ? nonEmptySlots : allSlots;
              const gridColsClass =
                {
                  1: 'grid-cols-1',
                  2: 'grid-cols-1 md:grid-cols-2',
                  3: 'grid-cols-1 md:grid-cols-3',
                  4: 'grid-cols-2 lg:grid-cols-4',
                }[visibleSlots.length] || 'grid-cols-2 lg:grid-cols-4';

              return (
                <div className={`relative z-10 grid ${gridColsClass} gap-3.5 items-stretch`}>
                  {visibleSlots.map(({ slot, milestone, mTasks }, mIdx) => {
                    const clientTasks = mTasks.filter((t) => t.owner === 'client');
                    const builderTasks = mTasks.filter((t) => t.owner === 'builder');
                    const isEmptyPhase = mTasks.length === 0;

                return (
                  <div
                    key={milestone.id}
                    className={`flex flex-col gap-3.5 rounded-xl border border-light-outline dark:border-dark-outline p-3.5 ${
                      isEmptyPhase
                        ? 'bg-light-surface/45 dark:bg-dark-surface/45 border-dashed'
                        : 'bg-light-surface/80 dark:bg-dark-surface/80'
                    }`}
                  >
                    {/* Milestone Header */}
                    <div className="flex flex-col gap-2 pb-3 border-b border-light-outline dark:border-dark-outline">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2.5 py-0.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-headline text-label-sm">
                          Phase {slot.order}
                        </span>
                        {mIdx < visibleSlots.length - 1 && (
                          <ArrowRight
                            className="hidden lg:block w-4 h-4 text-light-on-surface-muted shrink-0"
                            aria-hidden="true"
                          />
                        )}
                      </div>

                      <h3 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface leading-snug">
                        {milestone.title}
                      </h3>

                      <div className="flex flex-wrap items-center gap-2 text-label-sm">
                        {isEmptyPhase ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted text-light-on-surface-muted dark:text-dark-on-surface-muted">
                            0 tasks
                          </span>
                        ) : (
                          <>
                            <span className="px-2.5 py-0.5 rounded-full bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight">
                              {milestone.ready_count} ready
                            </span>
                            {milestone.blocked_count > 0 && (
                              <span className="px-2.5 py-0.5 rounded-full bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight">
                                {milestone.blocked_count} blocked
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {/* Swimlane 1: Client Prerequisites */}
                    <div className="flex flex-col gap-2.5">
                      <span className="text-label-sm font-bold uppercase tracking-wider text-light-primary dark:text-dark-primary inline-flex items-center gap-1.5">
                        <UserCheck className="w-4 h-4" aria-hidden="true" />
                        Client prerequisites
                      </span>
                      {clientTasks.length > 0 ? (
                        <div className="flex flex-col gap-2.5">
                          {clientTasks.map(renderCompactNode)}
                        </div>
                      ) : (
                        <p className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted italic px-1">
                          None in this phase
                        </p>
                      )}
                    </div>

                    {/* Swimlane 2: Builder Tasks */}
                    <div className="flex flex-col gap-2.5 pt-3 border-t border-dashed border-light-outline dark:border-dark-outline">
                      <span className="text-label-sm font-bold uppercase tracking-wider text-ocean dark:text-ocean-light inline-flex items-center gap-1.5">
                        <Hammer className="w-4 h-4" aria-hidden="true" />
                        Builder tasks
                      </span>
                      {builderTasks.length > 0 ? (
                        <div className="flex flex-col gap-2.5">
                          {builderTasks.map(renderCompactNode)}
                        </div>
                      ) : (
                        <p className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted italic px-1">
                          None in this phase
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
                </div>
              );
            })()}
          </div>

          {/* DESKTOP / TABLET SELECTED TASK INSPECTOR (Readable detail panel) */}
          {renderTaskInspector({ compact: false, extraClass: 'hidden md:flex' })}

          {/* MOBILE DEDICATED VERTICAL CONNECTED TIMELINE (< md) */}
          <div className="md:hidden flex flex-col gap-4">
            {orderedMilestones.map((milestone) => {
              const mTasks = (milestone.task_ids || [])
                .map((tid) => taskMap.get(tid))
                .filter((t) => t && isTaskVisible(t));
              if (mTasks.length === 0) return null;

              const isCollapsed = Boolean(collapsedPhases[milestone.id]);
              const clientTasks = mTasks.filter((t) => t.owner === 'client');
              const builderTasks = mTasks.filter((t) => t.owner === 'builder');

              return (
                <section
                  key={`mobile-${milestone.id}`}
                  className="bg-light-paper dark:bg-dark-paper border border-light-outline dark:border-dark-outline rounded-xl overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedPhases((prev) => ({
                        ...prev,
                        [milestone.id]: !prev[milestone.id],
                      }))
                    }
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-7 h-7 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-primary dark:text-dark-primary font-headline text-label-sm flex items-center justify-center shrink-0">
                        {milestone.order}
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                          {milestone.title}
                        </h3>
                        <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                          {milestone.ready_count} ready &middot; {milestone.blocked_count} blocked
                        </span>
                      </div>
                    </div>
                    <ChevronDown
                      className={`w-5 h-5 text-light-on-surface-muted shrink-0 transition-transform ${
                        isCollapsed ? '' : 'rotate-180'
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {!isCollapsed && (
                    <div className="px-4 pb-4 pt-2 border-t border-light-outline dark:border-dark-outline flex flex-col gap-4">
                      {[
                        ['Client prerequisites', clientTasks, true],
                        ['Builder tasks', builderTasks, false],
                      ].map(([laneLabel, laneTasks, isClientLane]) => {
                        if (laneTasks.length === 0) return null;
                        return (
                          <div key={laneLabel} className="flex flex-col gap-2.5">
                            <span
                              className={`text-label-sm font-bold uppercase tracking-wider ${
                                isClientLane
                                  ? 'text-light-primary dark:text-dark-primary'
                                  : 'text-ocean dark:text-ocean-light'
                              }`}
                            >
                              {laneLabel}
                            </span>
                            <div className="relative pl-5 flex flex-col gap-2.5">
                              <div
                                aria-hidden="true"
                                className="absolute left-1.5 top-2 bottom-2 w-0.5 bg-light-outline dark:bg-dark-outline"
                              />
                              {laneTasks.map((task) => {
                                const expanded = selectedTaskId === task.id;
                                return (
                                  <div
                                    key={task.id}
                                    className={`relative rounded-xl border bg-light-surface dark:bg-dark-surface p-3.5 ${
                                      expanded
                                        ? 'border-light-primary dark:border-dark-primary'
                                        : 'border-light-outline dark:border-dark-outline'
                                    }`}
                                  >
                                    <span
                                      aria-hidden="true"
                                      className={`absolute -left-4 top-4 w-3 h-3 rounded-full ${
                                        task.blocked ? 'bg-missing' : 'bg-confirmed-text'
                                      }`}
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setUserSelectedTaskId(expanded ? null : task.id)
                                      }
                                      className="w-full text-left flex items-start justify-between gap-2 cursor-pointer"
                                    >
                                      <span className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface leading-snug">
                                        {task.title}
                                      </span>
                                      <span
                                        className={`px-2.5 py-0.5 rounded-full text-label-sm shrink-0 ${
                                          task.blocked
                                            ? 'bg-missing-tint text-missing-text dark:bg-dark-surface-muted dark:text-missing-highlight'
                                            : 'bg-confirmed-tint text-confirmed dark:bg-dark-surface-muted dark:text-confirmed-highlight'
                                        }`}
                                      >
                                        {task.blocked ? 'Blocked' : 'Ready'}
                                      </span>
                                    </button>

                                    {expanded && (
                                      <div className="mt-3 pt-3 border-t border-light-outline dark:border-dark-outline flex flex-col gap-2.5 text-body-md">
                                        {task.description && (
                                          <p className="text-light-on-surface-muted dark:text-dark-on-surface-muted leading-relaxed">
                                            {task.description}
                                          </p>
                                        )}
                                        {task.blocked && (
                                          <div className="text-label-sm text-missing-text dark:text-missing-highlight bg-missing-tint/65 dark:bg-dark-surface-muted rounded-lg p-3 flex flex-col gap-2">
                                            <p>
                                              <strong>Blocker:</strong>{' '}
                                              {task.blocker_reason || 'Awaiting client input.'}
                                            </p>
                                            {onMergeReplyInWorkspace && (
                                              <button
                                                type="button"
                                                onClick={onMergeReplyInWorkspace}
                                                className="self-start inline-flex items-center gap-1 font-semibold underline cursor-pointer"
                                              >
                                                <MessageSquarePlus
                                                  className="w-3.5 h-3.5 shrink-0"
                                                  aria-hidden="true"
                                                />
                                                Paste client reply to unblock &rarr;
                                              </button>
                                            )}
                                          </div>
                                        )}
                                        {(task.depends_on || []).length > 0 && (
                                          <div className="flex flex-wrap gap-1.5">
                                            {task.depends_on.map((depId) => (
                                              <span
                                                key={depId}
                                                className="px-2.5 py-1 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted text-light-on-surface-muted dark:text-dark-on-surface-muted text-label-sm"
                                              >
                                                Requires: {taskMap.get(depId)?.title || depId}
                                              </span>
                                            ))}
                                          </div>
                                        )}
                                        {[
                                          ...(task.source_item_ids || []),
                                          ...(task.blocked_by_item_ids || []),
                                        ].length > 0 && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const first =
                                                task.blocked_by_item_ids?.[0] ||
                                                task.source_item_ids?.[0];
                                              if (first) onInspectItemInWorkspace?.(first);
                                            }}
                                            className="self-start text-label-sm text-light-primary dark:text-dark-primary font-semibold inline-flex items-center gap-1 cursor-pointer"
                                          >
                                            Inspect in Workspace
                                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
