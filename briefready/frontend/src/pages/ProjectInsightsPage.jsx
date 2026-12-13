import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertOctagon,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  GitFork,
  Info,
  MessageSquarePlus,
  Scale,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { ErrorMessage } from '../components/common/ErrorMessage';
import { WorkspaceSkeleton } from '../components/common/Spinner';
import { ConflictsPanel } from '../components/workspace/ConflictsPanel';
import { PlanPanel } from '../components/workspace/PlanPanel';
import { ReadinessBadge } from '../components/workspace/ReadinessBadge';
import { useBriefWorkspace } from '../context/briefWorkspaceStore';
import { useAnalysis } from '../hooks/useAnalysis';
import { PROJECT_TYPE_LABELS, getBriefTitle } from '../utils/highlight';

/**
 * Page 2 — Project Insights (/insights/:id):
 * Houses Conflicts (Contradictions & Feasibility Warnings) and Visual Execution Plan
 * while sharing cached Brief, ConflictReport, and ProjectPlan state with WorkspacePage.
 */
export function ProjectInsightsPage({ onNotify }) {
  const { id } = useParams();
  const { activeBriefId } = useBriefWorkspace();
  const targetId = id || activeBriefId || 'demo';

  return <ProjectInsightsContent key={targetId} id={targetId} onNotify={onNotify} />;
}

function ProjectInsightsContent({ id, onNotify }) {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    briefsById,
    cacheBrief,
    setActiveBriefId,
    plansByKey,
    planMissingKeys,
    cachePlan,
    markPlanMissing,
    conflictsByKey,
    cacheConflicts,
    invalidateVersionCaches,
  } = useBriefWorkspace();

  const { fetchBrief, fetchConflicts, fetchPlan, createPlan } = useAnalysis();

  const cachedBrief = briefsById[id] || null;
  const [brief, setBrief] = useState(cachedBrief);
  const [loadingBrief, setLoadingBrief] = useState(true);
  const [briefError, setBriefError] = useState(null);

  const [activeSection, setActiveSection] = useState(
    () => location.state?.initialSection || 'conflicts'
  );
  const [guideOpen, setGuideOpen] = useState(true);
  const [reloadingConflicts, setReloadingConflicts] = useState(false);
  const [conflictsError, setConflictsError] = useState(null);
  const [planGenerating, setPlanGenerating] = useState(false);
  const [planError, setPlanError] = useState(null);

  useEffect(() => {
    setActiveBriefId(id);
  }, [id, setActiveBriefId]);

  useEffect(() => {
    let active = true;
    setLoadingBrief(true);
    setBriefError(null);
    fetchBrief(id)
      .then((data) => {
        if (!active) return;
        setBrief(data);
        cacheBrief(data);
        setBriefError(null);
        setLoadingBrief(false);
      })
      .catch((err) => {
        if (!active) return;
        setBriefError(err);
        setLoadingBrief(false);
      });
    return () => {
      active = false;
    };
  }, [id, fetchBrief, cacheBrief]);

  const version = brief?.version || 1;
  const versionKey = `${id}:${version}`;
  const conflictsReport = conflictsByKey[versionKey] || null;
  const plan = plansByKey[versionKey] || null;
  const isPlanKnownMissing = Boolean(planMissingKeys[versionKey]);

  // Fetch cached/new conflicts once per (briefId, version)
  useEffect(() => {
    if (loadingBrief || !brief || conflictsReport || conflictsError) return;
    let active = true;
    fetchConflicts(brief.id, brief)
      .then((report) => {
        if (!active) return;
        cacheConflicts(brief.id, brief.version || 1, report);
      })
      .catch((err) => {
        if (!active) return;
        setConflictsError(err);
      });
    return () => {
      active = false;
    };
  }, [loadingBrief, brief, conflictsReport, conflictsError, fetchConflicts, cacheConflicts]);

  // Check if a persisted plan already exists for (briefId, version) without invoking Gemini
  useEffect(() => {
    if (loadingBrief || !brief || plan || isPlanKnownMissing || planError) return;
    let active = true;
    fetchPlan(brief.id, brief)
      .then((data) => {
        if (!active) return;
        cachePlan(brief.id, brief.version || 1, data);
      })
      .catch((err) => {
        if (!active) return;
        if (err?.code === 'PLAN_NOT_FOUND' || err?.status === 404) {
          markPlanMissing(brief.id, brief.version || 1);
          return;
        }
        setPlanError(err);
      });
    return () => {
      active = false;
    };
  }, [loadingBrief, brief, plan, isPlanKnownMissing, planError, fetchPlan, cachePlan, markPlanMissing]);

  const handleReloadConflicts = async () => {
    const active = briefsById[id] || brief;
    if (!active) return;
    setReloadingConflicts(true);
    setConflictsError(null);
    try {
      const report = await fetchConflicts(active.id, active);
      cacheConflicts(active.id, active.version || 1, report);
      const total = report?.summary?.total ?? (report?.conflicts?.length || 0);
      onNotify?.(
        `Re-checked v${active.version || 1} \u00b7 ${total} conflict${total === 1 ? '' : 's'} found`
      );
    } catch (err) {
      setConflictsError(err);
    } finally {
      setReloadingConflicts(false);
    }
  };

  const handleGeneratePlan = async () => {
    if (!brief) return;
    setPlanGenerating(true);
    setPlanError(null);
    try {
      const generated = await createPlan(brief.id, brief);
      cachePlan(brief.id, brief.version || 1, generated);
      onNotify?.(`Execution plan ready for v${brief.version || 1}`);
    } catch (err) {
      if (err?.code === 'VERSION_CONFLICT') {
        const latest = err?.details?.current_brief;
        if (latest) {
          invalidateVersionCaches(brief.id, brief.version || 1);
          setBrief(latest);
          cacheBrief(latest);
          onNotify?.(`Brief updated to v${latest.version} — refreshed`);
          return;
        }
      }
      setPlanError(err);
    } finally {
      setPlanGenerating(false);
    }
  };

  const handleInspectQuoteInWorkspace = (quote) => {
    navigate(`/workspace/${encodeURIComponent(id)}`, {
      state: { brief, focusQuote: quote },
    });
  };

  const handleInspectItemInWorkspace = (itemId) => {
    navigate(`/workspace/${encodeURIComponent(id)}`, {
      state: { brief, focusItemId: itemId },
    });
  };

  const handleOpenReplyMergerInWorkspace = () => {
    navigate(`/workspace/${encodeURIComponent(id)}`, {
      state: { brief, initialTab: 'evolution' },
    });
  };

  const title = getBriefTitle(brief);
  const projectLabel = PROJECT_TYPE_LABELS[brief?.project_type] || 'Project';
  const contradictionCount = conflictsReport?.summary?.contradictions ?? null;
  const warningCount = conflictsReport?.summary?.feasibility_warnings ?? null;
  const conflictCount = conflictsReport?.summary?.total ?? null;
  const readyCount = plan?.summary?.ready_tasks ?? null;
  const blockedCount = plan?.summary?.blocked_tasks ?? null;
  const conflictsLoading = Boolean(brief && !conflictsReport && !conflictsError);
  const planLoading = Boolean(
    brief && !plan && !isPlanKnownMissing && !planError
  );

  const readinessScore = brief?.readiness?.score ?? 0;
  const openDecisions = brief?.readiness?.open_decisions ?? 0;
  let quoteVerdict = {
    label: 'Scanning constraints...',
    detail: 'Evaluating client quotes and execution dependencies.',
    tone: 'neutral',
  };
  if (conflictsError) {
    quoteVerdict = {
      label: 'Conflict check unavailable',
      detail: 'Retry the conflict scan before committing to a quote.',
      tone: 'warn',
    };
  } else if (conflictsReport) {
    if ((contradictionCount || 0) > 0) {
      quoteVerdict = {
        label: 'Resolve Contradictions',
        detail: `${contradictionCount} opposing requirement${contradictionCount === 1 ? '' : 's'} must be settled before quoting.`,
        tone: 'danger',
      };
    } else if ((blockedCount || 0) > 0 || (warningCount || 0) > 0) {
      quoteVerdict = {
        label: 'Conditional / Clarify',
        detail: [
          blockedCount ? `${blockedCount} task${blockedCount === 1 ? '' : 's'} blocked` : null,
          warningCount ? `${warningCount} feasibility risk${warningCount === 1 ? '' : 's'}` : null,
        ]
          .filter(Boolean)
          .join(' \u00b7 '),
        tone: 'warn',
      };
    } else if (!plan && readinessScore >= 75) {
      quoteVerdict = {
        label: 'Check delivery readiness',
        detail: 'Generate an execution plan before committing to delivery.',
        tone: 'warn',
      };
    } else if (readinessScore >= 75 && plan) {
      quoteVerdict = {
        label: 'Ready for final review',
        detail: 'No detected conflicts or plan blockers. Review remaining decisions and confirm scope with the client.',
        tone: 'ok',
      };
    } else {
      quoteVerdict = {
        label: 'Finish Discovery',
        detail: `${openDecisions} open decision${openDecisions === 1 ? '' : 's'} still pending in Workspace.`,
        tone: 'warn',
      };
    }
  }

  const verdictToneStyle = {
    danger:
      'bg-missing-tint/70 dark:bg-dark-surface-muted border-missing/35 text-missing-text dark:text-missing-highlight',
    warn: 'bg-unclear-tint/70 dark:bg-dark-surface-muted border-unclear/35 text-unclear dark:text-unclear-highlight',
    ok: 'bg-confirmed-tint/70 dark:bg-dark-surface-muted border-confirmed-text/35 text-confirmed dark:text-confirmed-highlight',
    neutral:
      'bg-light-paper dark:bg-dark-paper border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface',
  }[quoteVerdict.tone];

  return (
    <main className="no-print relative z-10 max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-32 md:pb-12">
      {loadingBrief ? (
        <WorkspaceSkeleton />
      ) : briefError ? (
        <div className="max-w-xl mx-auto pt-6">
          <ErrorMessage
            error={briefError}
            onRetry={() => window.location.reload()}
            onBack={() => navigate('/')}
            onUseDemo={() => navigate('/insights/demo')}
          />
        </div>
      ) : brief ? (
        <>
          {/* Insights Header Capsule (Consistent with Round 2 Workspace Capsule) */}
          <section className="liquid-glass rounded-xl p-4 sm:p-6 mb-6 flex flex-col gap-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                <nav
                  aria-label="Breadcrumb"
                  className="flex flex-wrap items-center gap-1.5 text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted"
                >
                  <Link
                    to={`/workspace/${encodeURIComponent(brief.id)}`}
                    className="hover:text-light-on-surface dark:hover:text-dark-on-surface"
                  >
                    Workspace
                  </Link>
                  <span>/</span>
                  <span className="font-semibold text-light-on-surface dark:text-dark-on-surface">
                    Project Insights
                  </span>
                  <span>/</span>
                  <span className="px-2 py-0.5 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted text-label-sm">
                    {projectLabel}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted font-mono text-mono-sm">
                    v{version}
                  </span>
                  {brief.is_demo && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint">
                      <Sparkles className="w-3 h-3" aria-hidden="true" />
                      Demo preview — simulated results
                    </span>
                  )}
                </nav>

                <h1 className="font-headline text-headline-md sm:text-headline-lg text-light-on-surface dark:text-dark-on-surface break-words">
                  {title}
                </h1>
                <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted max-w-3xl">
                  Check conflicting client requirements before quoting, and track your
                  quote-grounded build phases, dependencies, and client blockers.
                </p>
              </div>

              <ReadinessBadge readiness={brief.readiness} />
            </div>

            <div className="pt-3 border-t border-light-outline dark:border-dark-outline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              {/* Two-section Switcher: Conflicts | Plan */}
              <div
                role="tablist"
                aria-label="Project insights sections"
                className="liquid-glass solid-navigation rounded-full p-1 grid grid-cols-2 sm:inline-flex items-center gap-1 w-full sm:w-auto"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSection === 'conflicts'}
                  onClick={() => setActiveSection('conflicts')}
                  className={`min-h-[42px] sm:min-h-0 px-3 sm:px-4 py-2 rounded-full inline-flex items-center justify-center gap-2 text-label-lg cursor-pointer transition-all duration-micro ${
                    activeSection === 'conflicts'
                      ? 'liquid-glass text-light-on-surface dark:text-dark-on-surface'
                      : 'text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-on-surface dark:hover:text-dark-on-surface'
                  }`}
                >
                  <Scale className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Conflicts</span>
                  {conflictCount !== null && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-label-sm tabular-nums ${
                        conflictCount > 0
                          ? 'bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight'
                          : 'bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight'
                      }`}
                    >
                      {conflictCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSection === 'plan'}
                  onClick={() => setActiveSection('plan')}
                  className={`min-h-[42px] sm:min-h-0 px-3 sm:px-4 py-2 rounded-full inline-flex items-center justify-center gap-2 text-label-lg cursor-pointer transition-all duration-micro ${
                    activeSection === 'plan'
                      ? 'liquid-glass text-light-on-surface dark:text-dark-on-surface'
                      : 'text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-on-surface dark:hover:text-dark-on-surface'
                  }`}
                >
                  <GitFork className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Plan</span>
                  {blockedCount !== null && (
                    <span className="px-2 py-0.5 rounded-full text-label-sm tabular-nums bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint">
                      {blockedCount} blocked
                    </span>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={handleOpenReplyMergerInWorkspace}
                  className="min-h-[40px] px-3 sm:px-3.5 py-2 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint text-label-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:brightness-95 transition-all"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">Merge reply</span>
                </button>
                <Link
                  to={`/workspace/${encodeURIComponent(brief.id)}`}
                  className="liquid-glass min-h-[40px] px-3 sm:px-4 py-2 rounded-full text-label-sm font-semibold text-light-on-surface dark:text-dark-on-surface inline-flex items-center justify-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">Workspace</span>
                </Link>
              </div>
            </div>
          </section>

          {/* Dedicated Description Box: What Project Insights Does & How It Works */}
          <section
            aria-label="About Project Insights"
            className="liquid-glass rounded-xl p-4 sm:p-5 mb-6 border-l-4 border-l-light-primary dark:border-l-dark-primary flex flex-col gap-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0">
                  <Info className="w-4 h-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
                    About Project Insights &mdash; What it does &amp; how it works
                  </h2>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setGuideOpen((prev) => !prev)}
                className="liquid-glass px-3 py-1 rounded-full text-label-sm text-light-primary dark:text-dark-primary inline-flex items-center gap-1 cursor-pointer"
              >
                <span>{guideOpen ? 'Hide guide' : 'Show guide'}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-micro ${
                    guideOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>
            </div>

            {guideOpen && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-2 border-t border-light-outline dark:border-dark-outline">
                <div className="rounded-lg bg-light-paper/85 dark:bg-dark-paper/85 border border-light-outline dark:border-dark-outline p-3.5 flex flex-col gap-1.5">
                  <span className="text-label-sm font-bold text-light-primary dark:text-dark-primary">
                    What this page does
                  </span>
                  <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted leading-relaxed">
                    <strong className="text-light-on-surface dark:text-dark-on-surface">
                      Conflicts
                    </strong>{' '}
                    flags opposing client promises and unrealistic scope/budget/timeline risks side
                    by side.{' '}
                    <strong className="text-light-on-surface dark:text-dark-on-surface">Plan</strong>{' '}
                    turns confirmed scope into ordered phases separating{' '}
                    <strong>Client Prerequisites</strong> from <strong>Builder Tasks</strong>.
                  </p>
                </div>

                <div className="rounded-lg bg-light-paper/85 dark:bg-dark-paper/85 border border-light-outline dark:border-dark-outline p-3.5 flex flex-col gap-1.5">
                  <span className="text-label-sm font-bold text-confirmed dark:text-confirmed-highlight">
                    How evidence-grounded planning works
                  </span>
                  <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted leading-relaxed">
                    Every risk and build task stays tied to verbatim client quotes &mdash; unsupported
                    claims are filtered, but the resulting plan still needs human review. To unblock tasks or resolve conflicts, use{' '}
                    <strong className="text-light-on-surface dark:text-dark-on-surface">
                      Merge client reply
                    </strong>{' '}
                    (<code className="font-mono text-mono-sm">v1 &rarr; v2</code>) and regenerate the
                    plan.
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* Industry Decision & Quote-Readiness Executive Strip */}
          <section
            aria-label="Project decision summary"
            className="grid grid-cols-2 lg:grid-cols-6 gap-3 mb-6"
          >
            <div className={`col-span-2 rounded-xl border p-3.5 sm:p-4 flex flex-col justify-center gap-1 ${verdictToneStyle}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-label-sm font-bold uppercase tracking-wider opacity-85">
                  Quote &amp; Delivery Verdict
                </span>
                {quoteVerdict.tone === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : quoteVerdict.tone === 'danger' ? (
                  <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertOctagon className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
              </div>
              <p className="font-headline text-headline-sm">{quoteVerdict.label}</p>
              <p className="text-body-md opacity-90">{quoteVerdict.detail}</p>
            </div>

            <button
              type="button"
              onClick={() => setActiveSection('conflicts')}
              className="text-left rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface p-3.5 flex flex-col justify-between gap-1 hover:border-light-primary/45 dark:hover:border-dark-primary/45 cursor-pointer transition-colors"
            >
              <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Contradictions
              </span>
              <span
                className={`font-headline text-headline-md tabular-nums ${
                  (contradictionCount || 0) > 0
                    ? 'text-missing-text dark:text-missing-highlight'
                    : 'text-light-on-surface dark:text-dark-on-surface'
                }`}
              >
                {contradictionCount ?? (conflictsLoading ? '...' : '—')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection('conflicts')}
              className="text-left rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface p-3.5 flex flex-col justify-between gap-1 hover:border-light-primary/45 dark:hover:border-dark-primary/45 cursor-pointer transition-colors"
            >
              <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Feasibility risks
              </span>
              <span
                className={`font-headline text-headline-md tabular-nums ${
                  (warningCount || 0) > 0
                    ? 'text-unclear dark:text-unclear-highlight'
                    : 'text-light-on-surface dark:text-dark-on-surface'
                }`}
              >
                {warningCount ?? (conflictsLoading ? '...' : '—')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection('plan')}
              className="text-left rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface p-3.5 flex flex-col justify-between gap-1 hover:border-light-primary/45 dark:hover:border-dark-primary/45 cursor-pointer transition-colors"
            >
              <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Ready tasks
              </span>
              <span className="font-headline text-headline-md text-confirmed dark:text-confirmed-highlight tabular-nums">
                {readyCount !== null ? readyCount : planLoading ? '...' : 'Run'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection('plan')}
              className="text-left rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface p-3.5 flex flex-col justify-between gap-1 hover:border-light-primary/45 dark:hover:border-dark-primary/45 cursor-pointer transition-colors"
            >
              <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Blocked tasks
              </span>
              <span
                className={`font-headline text-headline-md tabular-nums ${
                  (blockedCount || 0) > 0
                    ? 'text-missing-text dark:text-missing-highlight'
                    : 'text-light-on-surface dark:text-dark-on-surface'
                }`}
              >
                {blockedCount !== null ? blockedCount : planLoading ? '...' : '—'}
              </span>
            </button>
          </section>

          {activeSection === 'conflicts' ? (
            <ConflictsPanel
              brief={brief}
              report={conflictsReport}
              loading={conflictsLoading}
              reloading={reloadingConflicts}
              error={conflictsError}
              onReload={handleReloadConflicts}
              onInspectQuoteInWorkspace={handleInspectQuoteInWorkspace}
              onMergeReplyInWorkspace={handleOpenReplyMergerInWorkspace}
              onNotify={onNotify}
            />
          ) : (
            <PlanPanel
              brief={brief}
              plan={plan}
              loading={planLoading}
              generating={planGenerating}
              error={planError}
              contradictionsCount={contradictionCount || 0}
              onOpenConflicts={() => setActiveSection('conflicts')}
              onMergeReplyInWorkspace={handleOpenReplyMergerInWorkspace}
              onGeneratePlan={handleGeneratePlan}
              onInspectItemInWorkspace={handleInspectItemInWorkspace}
              onNotify={onNotify}
            />
          )}
        </>
      ) : null}
    </main>
  );
}
