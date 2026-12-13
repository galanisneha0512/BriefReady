import { useMemo } from 'react';
import {
  CheckCircle2,
  CircleDashed,
  Clock,
  GitCommitHorizontal,
  MessageSquarePlus,
  Pencil,
  PlusCircle,
  RotateCcw,
} from 'lucide-react';
import {
  buildEvolutionEvents,
  formatTimestamp,
  normalizeBriefField,
} from '../../utils/exportBrief';
import { ReplyMergerPanel } from './ReplyMergerPanel';

function deriveVersionHeading(events, fromVersion, toVersion, hasNewMessage) {
  const prefix = `v${fromVersion} \u2192 v${toVersion}`;
  if (hasNewMessage) {
    return `${prefix} \u2014 Client reply merged`;
  }
  if (events.some((e) => e.title.toLowerCase().includes('budget'))) {
    return `${prefix} \u2014 Budget updated`;
  }
  if (
    events.some(
      (e) =>
        e.title.toLowerCase().includes('launch') ||
        e.title.toLowerCase().includes('date')
    )
  ) {
    return `${prefix} \u2014 Timeline updated`;
  }
  if (events.some((e) => e.kind === 'added')) {
    return `${prefix} \u2014 New requirements`;
  }
  if (events.some((e) => e.kind === 'confirmed')) {
    return `${prefix} \u2014 Clarifications confirmed`;
  }
  return `${prefix} \u2014 Scope updated`;
}

/**
 * Brief Evolution Timeline & Multi-Turn Reply Merger:
 * Combines the Paste Client Reply workflow with the v1 -> v2 -> v3 version diff timeline.
 */
export function BriefEvolution({
  brief,
  isSaving = false,
  onRestoreRevision,
  onGoToBriefTab,
  onOpenInsightsPlan,
  pendingProposal = null,
  lastMergedVersion = null,
  submittingReply = false,
  applyingProposal = false,
  replyError = null,
  onSubmitReply,
  onApplyProposal,
  onRejectProposal,
  onDismissReplyError,
}) {
  const fields = useMemo(
    () =>
      Object.entries(brief?.editable_brief || {}).map(([key, field]) =>
        normalizeBriefField(key, field)
      ),
    [brief]
  );

  const initialConfirmed = fields.filter(
    (f) => !f.edited && f.status === 'confirmed'
  );
  const humanConfirmed = fields.filter(
    (f) => f.edited && f.value !== 'To be confirmed'
  );
  const stillPending = fields.filter(
    (f) => !f.edited && f.value === 'To be confirmed'
  );

  const totalFields = Math.max(1, fields.length);
  const initialPct = (initialConfirmed.length / totalFields) * 100;
  const humanPct = (humanConfirmed.length / totalFields) * 100;
  const pendingPct = (stillPending.length / totalFields) * 100;

  const versions = useMemo(() => {
    const revs = brief?.revisions || [];
    return revs.map((rev, idx) => {
      const nextState = idx + 1 < revs.length ? revs[idx + 1] : brief;
      const fromVersion = rev.version ?? idx + 1;
      const toVersion = nextState?.version ?? fromVersion + 1;
      const events = buildEvolutionEvents(rev, nextState);
      const prevMsgCount = rev.analysis_snapshot?.messages?.length ?? 0;
      const nextMsgCount =
        nextState?.analysis_snapshot?.messages?.length ??
        nextState?.messages?.length ??
        prevMsgCount;
      const hasNewMessage = nextMsgCount > prevMsgCount;

      return {
        fromVersion,
        toVersion,
        timestamp: rev.saved_at,
        heading: deriveVersionHeading(events, fromVersion, toVersion, hasNewMessage),
        hasNewMessage,
        scoreBefore: rev.readiness?.score ?? null,
        scoreAfter: nextState?.readiness?.score ?? null,
        events,
        snapshotToRestore: rev,
      };
    });
  }, [brief]);

  const eventBadgeStyle = {
    confirmed:
      'bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight border-confirmed-text/30',
    added:
      'bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint border-light-primary/30',
    modified:
      'bg-unclear-tint dark:bg-dark-surface-muted text-unclear dark:text-unclear-highlight border-unclear/30',
    removed:
      'bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight border-missing/30',
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Round 3 Improvement 1: Multi-Turn Client Reply Merger */}
      {onSubmitReply && (
        <ReplyMergerPanel
          brief={brief}
          pendingProposal={pendingProposal}
          lastMergedVersion={lastMergedVersion}
          submittingReply={submittingReply}
          applyingProposal={applyingProposal}
          replyError={replyError}
          onSubmitReply={onSubmitReply}
          onApplyProposal={onApplyProposal}
          onRejectProposal={onRejectProposal}
          onDismissError={onDismissReplyError}
          onOpenInsightsPlan={onOpenInsightsPlan}
        />
      )}

      {/* Visual Evolution Progress Diagram */}
      <section className="liquid-glass rounded-xl p-4 sm:p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
              Brief evolution overview
            </h2>
            <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Track how unconfirmed gaps turned into agreed scope across replies and edits.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface">
            v{brief?.version || versions.length + 1} &middot; {versions.length + 1} version
            {versions.length === 0 ? '' : 's'}
          </span>
        </div>

        {/* 3-stat visual KPI grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3 rounded-lg bg-confirmed-tint/60 dark:bg-dark-surface-muted border border-confirmed-text/25">
            <span className="text-label-sm text-confirmed dark:text-confirmed-highlight block">
              Verified from quotes
            </span>
            <span className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {initialConfirmed.length} fields
            </span>
          </div>
          <div className="p-3 rounded-lg bg-light-primary-tint/70 dark:bg-dark-primary-tint/70 border border-light-primary/25">
            <span className="text-label-sm text-light-on-primary-tint dark:text-dark-on-primary-tint block">
              Clarified by you
            </span>
            <span className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {humanConfirmed.length} resolved
            </span>
          </div>
          <div className="p-3 rounded-lg bg-missing-tint/60 dark:bg-dark-surface-muted border border-dashed border-missing/40">
            <span className="text-label-sm text-missing-text dark:text-missing-highlight block">
              Still pending
            </span>
            <span className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {stillPending.length} open
            </span>
          </div>
        </div>

        {/* Evolution Progress Bar */}
        <div>
          <div className="h-3 rounded-full overflow-hidden flex gap-1 bg-light-surface-muted dark:bg-dark-surface-muted">
            {initialPct > 0 && (
              <div
                style={{ width: `${initialPct}%` }}
                className="bg-confirmed-text transition-all duration-standard"
                title={`Verified from quotes: ${initialConfirmed.length}`}
              />
            )}
            {humanPct > 0 && (
              <div
                style={{ width: `${humanPct}%` }}
                className="bg-light-primary dark:bg-dark-primary transition-all duration-standard"
                title={`Clarified by you: ${humanConfirmed.length}`}
              />
            )}
            {pendingPct > 0 && (
              <div
                style={{ width: `${pendingPct}%` }}
                className="bg-missing/70 transition-all duration-standard"
                title={`Still pending: ${stillPending.length}`}
              />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-4 mt-2 text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-confirmed-text" />
              Verified from client quotes
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-light-primary dark:bg-dark-primary" />
              Edited manually
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-missing/70" />
              Pending / unclear
            </span>
          </div>
        </div>
      </section>

      {/* Vertical Evolution Timeline */}
      <section className="relative pl-6 flex flex-col gap-5">
        <div
          aria-hidden="true"
          className="absolute left-2.5 top-2 bottom-2 w-0.5 bg-light-outline dark:bg-dark-outline"
        />

        {/* Version 1: Initial Extracted Brief */}
        <article className="relative bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-4 sm:p-5">
          <span className="absolute -left-6 top-5 w-5 h-5 rounded-full bg-confirmed-text text-white flex items-center justify-center shadow-sm">
            <GitCommitHorizontal className="w-3 h-3" aria-hidden="true" />
          </span>

          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
              v1 &mdash; Initial client message audit
            </h3>
            <span className="inline-flex items-center gap-1 text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              {formatTimestamp(brief?.created_at)}
            </span>
          </div>

          <div className="flex flex-wrap gap-2 text-label-sm">
            <span className="px-2.5 py-1 rounded-full bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight">
              {(brief?.revisions?.[0]?.analysis_snapshot?.confirmed_items ||
                brief?.confirmed_items ||
                []).length}{' '}
              quotes verified
            </span>
            <span className="px-2.5 py-1 rounded-full bg-unclear-tint dark:bg-dark-surface-muted text-unclear dark:text-unclear-highlight">
              {(brief?.revisions?.[0]?.analysis_snapshot?.unclear_items ||
                brief?.unclear_items ||
                []).length}{' '}
              unclear terms
            </span>
            <span className="px-2.5 py-1 rounded-full bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight">
              {(brief?.revisions?.[0]?.analysis_snapshot?.missing_items ||
                brief?.missing_items ||
                []).length}{' '}
              missing decisions
            </span>
          </div>
        </article>

        {/* Subsequent Revisions */}
        {versions.length === 0 ? (
          <article className="relative liquid-glass rounded-lg p-4 sm:p-5 border border-dashed border-light-outline dark:border-dark-outline">
            <span className="absolute -left-6 top-5 w-5 h-5 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted border border-light-outline dark:border-dark-outline flex items-center justify-center">
              <Pencil className="w-2.5 h-2.5 text-light-on-surface-muted" aria-hidden="true" />
            </span>
            <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted mb-3">
              No updates recorded yet. Paste a client follow-up reply above or edit any field in{' '}
              <strong>Brief &amp; Checklist</strong> to create v2.
            </p>
            {onGoToBriefTab && (
              <button
                type="button"
                onClick={onGoToBriefTab}
                className="liquid-glass-primary px-4 py-2 rounded-full text-label-sm text-light-on-primary dark:text-dark-on-primary cursor-pointer"
              >
                Edit brief &amp; record v2 &rarr;
              </button>
            )}
          </article>
        ) : (
          versions.map((ver) => (
            <article
              key={`${ver.fromVersion}-${ver.toVersion}-${ver.timestamp}`}
              className="relative bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-4 sm:p-5 flex flex-col gap-3 fade-slide-up"
            >
              <span className="absolute -left-6 top-5 w-5 h-5 rounded-full bg-light-primary dark:bg-dark-primary text-white flex items-center justify-center shadow-sm">
                {ver.hasNewMessage ? (
                  <MessageSquarePlus className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <PlusCircle className="w-3 h-3" aria-hidden="true" />
                )}
              </span>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                      {ver.heading}
                    </h3>
                    {ver.scoreBefore !== null &&
                      ver.scoreAfter !== null &&
                      ver.scoreBefore !== ver.scoreAfter && (
                        <span className="px-2 py-0.5 rounded-full bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight font-mono text-mono-sm">
                          Score {ver.scoreBefore} &rarr; {ver.scoreAfter}
                        </span>
                      )}
                  </div>
                  <span className="inline-flex items-center gap-1 text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    {formatTimestamp(ver.timestamp)}
                  </span>
                </div>

                {onRestoreRevision && (
                  <button
                    type="button"
                    disabled={isSaving || !ver.snapshotToRestore?.analysis_snapshot || !ver.snapshotToRestore?.version}
                    title={
                      ver.snapshotToRestore?.analysis_snapshot && ver.snapshotToRestore?.version
                        ? 'Restore this scope as a new version'
                        : 'Full snapshot unavailable for this older revision'
                    }
                    onClick={() => onRestoreRevision(ver.snapshotToRestore)}
                    className="liquid-glass px-3 py-1 rounded-full text-label-sm text-light-on-surface dark:text-dark-on-surface inline-flex items-center gap-1 cursor-pointer hover:scale-[1.03] transition-transform"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    {ver.snapshotToRestore?.analysis_snapshot && ver.snapshotToRestore?.version
                      ? 'Restore prior'
                      : 'Snapshot unavailable'}
                  </button>
                )}
              </div>

              {ver.events.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {ver.events.map((ev, idx) => (
                    <div
                      key={idx}
                      className={`px-3 py-2 rounded-md border text-body-md flex flex-col gap-0.5 ${
                        eventBadgeStyle[ev.kind] || eventBadgeStyle.modified
                      }`}
                    >
                      <span className="font-semibold text-label-lg">{ev.title}</span>
                      {ev.detail && <span className="font-mono text-mono-sm">{ev.detail}</span>}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Saved checkpoint of brief and checklist.
                </p>
              )}
            </article>
          ))
        )}
      </section>

      {/* Still Pending & Newly Confirmed Summary */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-light-surface dark:bg-dark-surface border border-confirmed-text/30 rounded-lg p-4">
          <div className="flex items-center gap-2 mb-3">
            <CheckCircle2 className="w-4 h-4 text-confirmed-text" aria-hidden="true" />
            <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
              Confirmed details ({initialConfirmed.length + humanConfirmed.length})
            </h3>
          </div>
          <ul className="flex flex-col gap-2 text-body-md">
            {[...humanConfirmed, ...initialConfirmed].slice(0, 6).map((f) => (
              <li key={f.key} className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-2">
                <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted shrink-0">
                  {f.label}:
                </span>
                <span className="font-semibold text-confirmed dark:text-confirmed-highlight sm:text-right break-words">
                  {f.value}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="bg-light-surface dark:bg-dark-surface border border-dashed border-missing/60 rounded-lg p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <CircleDashed className="w-4 h-4 text-missing" aria-hidden="true" />
              <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                Still pending ({stillPending.length})
              </h3>
            </div>
            {onGoToBriefTab && stillPending.length > 0 && (
              <button
                type="button"
                onClick={onGoToBriefTab}
                className="text-label-sm text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
              >
                Resolve &rarr;
              </button>
            )}
          </div>
          {stillPending.length === 0 ? (
            <p className="text-body-md text-confirmed dark:text-confirmed-highlight">
              All brief fields are confirmed! Ready to quote.
            </p>
          ) : (
            <ul className="flex flex-col gap-1.5 text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              {stillPending.map((f) => (
                <li key={f.key} className="flex items-center justify-between gap-2">
                  <span>{f.label}</span>
                  <span
                    className={`text-label-sm px-2 py-0.5 rounded-full ${
                      f.status === 'unclear'
                        ? 'bg-unclear-tint dark:bg-dark-surface-muted text-unclear dark:text-unclear-highlight'
                        : 'bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight'
                    }`}
                  >
                    {f.status === 'unclear' ? 'still unclear' : 'still missing'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
