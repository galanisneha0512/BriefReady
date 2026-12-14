import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCheck,
  ChevronDown,
  GitFork,
  MessageSquarePlus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { buildHighlightSegments, CATEGORY_TITLES } from '../../utils/highlight';

const SAMPLE_FOLLOW_UP =
  'Budget is Rs 35,000, 6 pages (Home, About, Menu, Order, Gallery, Contact), we have all cake photos and menu text ready, and launch on 15 November. Customers should order via WhatsApp enquiry.';

const CHANGE_BADGE = {
  resolved: {
    label: 'Newly confirmed',
    cls: 'bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight border-confirmed-text/30',
  },
  added: {
    label: 'Added scope',
    cls: 'bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint border-light-primary/30',
  },
  updated: {
    label: 'Updated',
    cls: 'bg-unclear-tint dark:bg-dark-surface-muted text-unclear dark:text-unclear-highlight border-unclear/30',
  },
  reopened: {
    label: 'Reopened',
    cls: 'bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight border-missing/30',
  },
};

/**
 * Multi-Turn Client Reply Merger inside Brief Evolution:
 * Uses progressive disclosure so the Evolution overview remains primary, expanding cleanly
 * when the user clicks to paste a client follow-up reply or review a pending diff proposal.
 */
export function ReplyMergerPanel({
  brief,
  pendingProposal,
  lastMergedVersion = null,
  submittingReply = false,
  applyingProposal = false,
  replyError = null,
  onSubmitReply,
  onApplyProposal,
  onRejectProposal,
  onDismissError,
  onOpenInsightsPlan,
}) {
  const [composerOpen, setComposerOpen] = useState(true);
  const [replyText, setReplyText] = useState('');
  const [lastSubmittedReply, setLastSubmittedReply] = useState('');
  const [selectedChangeId, setSelectedChangeId] = useState(null);
  const [selectionState, setSelectionState] = useState({ proposalId: null, ids: [] });

  const isExpanded = Boolean(pendingProposal) || Boolean(replyError) || composerOpen;

  const selectedChangeIds = useMemo(() => {
    if (!pendingProposal?.changes) return [];
    if (selectionState.proposalId === pendingProposal.proposal_id) {
      return selectionState.ids;
    }
    return pendingProposal.changes.map((c) => c.id);
  }, [pendingProposal, selectionState]);

  const replySegments = useMemo(() => {
    if (!pendingProposal?.message) return [];
    const afterItems = (pendingProposal.changes || []).map((c) => c.after);
    return buildHighlightSegments(
      pendingProposal.message.raw_text,
      afterItems,
      'all',
      pendingProposal.message.id
    );
  }, [pendingProposal]);

  const charCount = Array.from(replyText).length;
  const tooLong = charCount > 5000;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = replyText.trim();
    if (!trimmed || tooLong || submittingReply) return;
    setLastSubmittedReply(trimmed);
    const ok = await onSubmitReply?.(trimmed);
    if (ok) {
      setReplyText('');
    }
  };

  const toggleChangeId = (changeId) => {
    if (!pendingProposal) return;
    const nextIds = selectedChangeIds.includes(changeId)
      ? selectedChangeIds.filter((id) => id !== changeId)
      : [...selectedChangeIds, changeId];
    setSelectionState({
      proposalId: pendingProposal.proposal_id,
      ids: nextIds,
    });
  };

  const allSelected =
    (pendingProposal?.changes?.length || 0) > 0 &&
    selectedChangeIds.length === pendingProposal.changes.length;

  return (
    <section className="bg-light-surface dark:bg-dark-surface border border-light-primary/35 dark:border-dark-primary/35 rounded-xl p-4 sm:p-5 flex flex-col gap-4 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <span className="w-8 h-8 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0 mt-0.5">
            <MessageSquarePlus className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                Merge a client follow-up reply
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint text-label-sm">
                Reply Merger
              </span>
            </div>
            <p className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted mt-0.5">
              Paste a new WhatsApp or email reply into v{brief?.version || 1} &mdash; verified
              answers promote open items automatically.
            </p>
          </div>
        </div>

        {!pendingProposal && (
          <button
            type="button"
            onClick={() => setComposerOpen((prev) => !prev)}
            className="liquid-glass px-3.5 py-2 rounded-full text-label-sm font-semibold text-light-primary dark:text-dark-primary inline-flex items-center justify-center gap-1.5 self-start sm:self-auto shrink-0 cursor-pointer"
          >
            <span>{isExpanded ? 'Hide reply box' : 'Paste client reply'}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-micro ${
                isExpanded ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>
        )}
      </div>

      {replyError && (
        <div
          role="alert"
          className="rounded-lg border border-missing/40 bg-missing-tint/70 dark:bg-dark-surface-muted p-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2 text-label-sm text-missing-text dark:text-missing-highlight min-w-0 flex-1">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{replyError.message || 'Could not process client reply.'}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {lastSubmittedReply && !pendingProposal && (
              <button
                type="button"
                disabled={submittingReply}
                onClick={() => onSubmitReply?.(lastSubmittedReply)}
                className="px-3 py-1 rounded-full bg-light-surface dark:bg-dark-surface border border-missing/40 text-missing-text dark:text-missing-highlight text-label-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                Retry
              </button>
            )}
            {onDismissError && (
              <button
                type="button"
                onClick={onDismissError}
                aria-label="Dismiss reply error"
                className="text-missing-text dark:text-missing-highlight cursor-pointer p-0.5"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      {!pendingProposal && lastMergedVersion && lastMergedVersion === (brief?.version || 1) && (
        <div className="rounded-lg border border-confirmed-text/35 bg-confirmed-tint/70 dark:bg-dark-surface-muted p-3.5 flex flex-wrap items-center justify-between gap-3 fade-slide-up">
          <div className="flex items-start gap-2.5 text-label-sm text-confirmed dark:text-confirmed-highlight">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              <strong>Synced to v{lastMergedVersion}.</strong> New verified quotes are now part of
              this brief &mdash; regenerate your dependency plan to update build tasks &amp; unblock
              items.
            </span>
          </div>
          {onOpenInsightsPlan && (
            <button
              type="button"
              onClick={onOpenInsightsPlan}
              className="liquid-glass-primary px-4 py-2 rounded-full text-label-sm text-light-on-primary dark:text-dark-on-primary inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <GitFork className="w-3.5 h-3.5" aria-hidden="true" />
              Open Insights &amp; Regenerate Plan &rarr;
            </button>
          )}
        </div>
      )}

      {isExpanded && !pendingProposal && (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 pt-2 border-t border-light-outline dark:border-dark-outline fade-slide-up">
          <div className="flex items-center justify-between gap-2">
            <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Compares this reply against all existing items (including confirmed ones) to catch answers, updates, or contradictions.
            </span>
            <button
              type="button"
              onClick={() => setReplyText(SAMPLE_FOLLOW_UP)}
              className="text-label-sm text-light-primary dark:text-dark-primary font-semibold inline-flex items-center gap-1 cursor-pointer hover:underline shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              Fill sample
            </button>
          </div>

          <textarea
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            rows={3}
            placeholder='e.g. "Budget is Rs 35k, 6 pages, we have photos ready and launch on 15 Nov..."'
            aria-label="Client follow-up reply"
            className="w-full rounded-lg bg-light-paper dark:bg-dark-paper border border-light-outline dark:border-dark-outline p-3 text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary resize-y"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`font-mono text-mono-sm tabular-nums ${
                tooLong
                  ? 'text-missing-text dark:text-missing-highlight font-semibold'
                  : 'text-light-on-surface-muted dark:text-dark-on-surface-muted'
              }`}
            >
              {charCount}/5000 chars
            </span>

            <button
              type="submit"
              disabled={!replyText.trim() || tooLong || submittingReply}
              className="w-full sm:w-auto liquid-glass-primary min-h-[42px] px-5 py-2 rounded-full text-label-sm font-semibold text-light-on-primary dark:text-dark-on-primary inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45"
            >
              {submittingReply ? (
                <>
                  <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
                  Extracting &amp; verifying diff...
                </>
              ) : (
                <>
                  <MessageSquarePlus className="w-4 h-4" aria-hidden="true" />
                  Analyze reply &amp; preview diff
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {pendingProposal && (
        <div className="flex flex-col gap-4 pt-2 border-t border-light-outline dark:border-dark-outline fade-slide-up">
          {/* Projected Readiness Score Diff */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="p-3 rounded-lg bg-light-paper dark:bg-dark-paper border border-light-outline dark:border-dark-outline">
              <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted block">
                Projected readiness
              </span>
              <div className="flex items-center gap-2 mt-1">
                <span className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                  {pendingProposal.score_diff.score_before}
                </span>
                <ArrowRight className="w-4 h-4 text-light-on-surface-muted" aria-hidden="true" />
                <span className="font-headline text-headline-md text-confirmed dark:text-confirmed-highlight tabular-nums">
                  {pendingProposal.score_diff.score_after}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full font-mono text-mono-sm ${
                    pendingProposal.score_diff.score_delta >= 0
                      ? 'bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight'
                      : 'bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight'
                  }`}
                >
                  {pendingProposal.score_diff.score_delta >= 0 ? '+' : ''}
                  {pendingProposal.score_diff.score_delta}
                </span>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-light-paper dark:bg-dark-paper border border-light-outline dark:border-dark-outline">
              <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted block">
                Open decisions
              </span>
              <div className="flex items-center gap-2 mt-1 font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                <span>{pendingProposal.score_diff.open_decisions_before}</span>
                <ArrowRight className="w-4 h-4 text-light-on-surface-muted" aria-hidden="true" />
                <span>{pendingProposal.score_diff.open_decisions_after}</span>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-light-paper dark:bg-dark-paper border border-light-outline dark:border-dark-outline">
              <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted block">
                Reply verifier proof
              </span>
              <div className="flex items-center gap-1.5 mt-1 text-label-lg text-confirmed dark:text-confirmed-highlight">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {pendingProposal.changes.length} verified &middot;{' '}
                  {pendingProposal.unverified_claims?.length || 0} blocked
                </span>
              </div>
            </div>
          </div>

          {/* Normalised Reply with Verified Quote Offsets */}
          <div className="bg-light-paper dark:bg-dark-paper border border-light-outline dark:border-dark-outline rounded-lg p-3.5">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-label-sm font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Normalised reply ({pendingProposal.message.id})
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                {Array.from(pendingProposal.message.raw_text || '').length} chars
              </span>
            </div>
            <p className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface leading-relaxed whitespace-pre-wrap">
              &ldquo;
              {replySegments.map((seg, i) => {
                const activeChg = pendingProposal.changes?.find((c) => c.id === selectedChangeId);
                const isActiveSeg =
                  seg.item &&
                  activeChg &&
                  activeChg.after.start === seg.item.start &&
                  activeChg.after.end === seg.item.end;
                return seg.item ? (
                  <span
                    key={`${seg.item.id}-${i}`}
                    className={`${
                      seg.item.status === 'confirmed' ? 'mark-green' : 'mark-amber'
                    } ${isActiveSeg ? 'mark-active' : ''}`}
                    title={`${seg.item.label} [${seg.item.start}-${seg.item.end}]`}
                  >
                    {seg.text}
                  </span>
                ) : (
                  <React.Fragment key={`r-plain-${i}`}>{seg.text}</React.Fragment>
                );
              })}
              &rdquo;
            </p>
          </div>

          {/* Unverified Claims Warning */}
          {pendingProposal.unverified_claims?.length > 0 && (
            <div className="rounded-lg border border-dashed border-unverified bg-unverified-tint/60 dark:bg-dark-surface-muted p-3 flex flex-col gap-1">
              <div className="flex items-center gap-2 text-label-sm font-semibold text-unverified">
                <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {pendingProposal.unverified_claims.length} unverified claim
                  {pendingProposal.unverified_claims.length === 1 ? '' : 's'} quarantined
                </span>
              </div>
              <ul className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted list-disc pl-5 space-y-0.5">
                {pendingProposal.unverified_claims.map((claim) => (
                  <li key={claim.id}>
                    <strong>{claim.label}:</strong>{' '}
                    {claim.reason || 'Quote not found verbatim in reply message.'}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Proposed Changes Diff List */}
          {pendingProposal.changes.length === 0 ? (
            <div className="rounded-lg border border-dashed border-light-outline dark:border-dark-outline p-4 text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              No new verified brief changes were detected in this reply. Reject this proposal to
              keep the current brief unchanged.
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-label-lg text-light-on-surface dark:text-dark-on-surface">
                  Review proposed changes ({selectedChangeIds.length}/
                  {pendingProposal.changes.length} selected)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectionState({
                      proposalId: pendingProposal.proposal_id,
                      ids: allSelected ? [] : pendingProposal.changes.map((c) => c.id),
                    })
                  }
                  className="text-label-sm text-light-primary dark:text-dark-primary font-semibold hover:underline cursor-pointer"
                >
                  {allSelected ? 'Clear all' : 'Select all'}
                </button>
              </div>

              {pendingProposal.changes.map((chg) => {
                const checked = selectedChangeIds.includes(chg.id);
                const badge = CHANGE_BADGE[chg.change_type] || CHANGE_BADGE.updated;
                const catTitle =
                  CATEGORY_TITLES[chg.after.category] || chg.after.category;

                return (
                  <label
                    key={chg.id}
                    onMouseEnter={() => setSelectedChangeId(chg.id)}
                    onClick={() => setSelectedChangeId(chg.id)}
                    className={`block rounded-lg border p-3 cursor-pointer transition-colors bg-light-paper dark:bg-dark-paper ${
                      checked
                        ? 'border-light-primary/50 dark:border-dark-primary/50'
                        : 'border-light-outline dark:border-dark-outline opacity-65'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleChangeId(chg.id)}
                          className="w-4 h-4 rounded accent-light-primary dark:accent-dark-primary cursor-pointer"
                        />
                        <span className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                          {chg.after.label}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full border text-label-sm ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                        {chg.after.polarity === 'excluded' && (
                          <span className="px-2 py-0.5 rounded-full bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight text-label-sm">
                            Excluded
                          </span>
                        )}
                      </div>
                      <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                        {catTitle}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 sm:pl-6">
                      <div className="rounded-md bg-light-surface-muted/60 dark:bg-dark-surface-muted/60 px-3 py-2 text-label-sm">
                        <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted block mb-0.5">
                          Before ({chg.before ? chg.before.status : 'not in brief'})
                        </span>
                        <span className="text-light-on-surface dark:text-dark-on-surface break-words">
                          {chg.before?.exact_quote
                            ? `"${chg.before.exact_quote}"`
                            : chg.before?.reason || 'Not mentioned in initial message'}
                        </span>
                      </div>

                      <div className="rounded-md bg-confirmed-tint/70 dark:bg-dark-surface-muted px-3 py-2 text-label-sm border border-confirmed-text/25">
                        <span className="text-confirmed dark:text-confirmed-highlight block mb-0.5 font-semibold">
                          After ({chg.after.status} &middot; chars {chg.after.start}
                          &ndash;{chg.after.end})
                        </span>
                        <code className="font-mono text-mono-sm text-confirmed dark:text-confirmed-highlight break-words">
                          &ldquo;{chg.after.exact_quote}&rdquo;
                        </code>
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}

          {/* Updated Remaining Clarifying Questions Preview */}
          {pendingProposal.proposed_questions?.length > 0 && (
            <div className="rounded-lg border border-light-outline dark:border-dark-outline bg-light-paper dark:bg-dark-paper p-3.5 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-label-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                  Updated follow-up questions after merge ({pendingProposal.proposed_questions.length})
                </span>
                <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Prioritised P1&ndash;P5
                </span>
              </div>
              <ul className="flex flex-col gap-1.5">
                {pendingProposal.proposed_questions.slice(0, 4).map((q, idx) => (
                  <li
                    key={q.id || `${q.priority ?? 'q'}-${idx}`}
                    className="flex items-start gap-2 text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted"
                  >
                    <span className="px-2 py-0.5 rounded bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-mono text-mono-sm shrink-0">
                      P{q.priority ?? 3}
                    </span>
                    <span className="text-light-on-surface dark:text-dark-on-surface">{q.text}</span>
                  </li>
                ))}
                {pendingProposal.proposed_questions.length > 4 && (
                  <li className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted pl-1">
                    +{pendingProposal.proposed_questions.length - 4} more in the Questions tab after merging
                  </li>
                )}
              </ul>
            </div>
          )}

          {/* Approval Gate Actions */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2 border-t border-light-outline dark:border-dark-outline">
            <button
              type="button"
              disabled={applyingProposal}
              onClick={() => onRejectProposal?.(pendingProposal)}
              className="w-full sm:w-auto liquid-glass min-h-[42px] px-4 py-2 rounded-full text-label-sm text-missing-text dark:text-missing-highlight inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              <X className="w-4 h-4" aria-hidden="true" />
              Reject proposal
            </button>

            {pendingProposal.changes.length > 0 && (
              <button
                type="button"
                disabled={applyingProposal || selectedChangeIds.length === 0}
                onClick={() => onApplyProposal?.(pendingProposal, selectedChangeIds)}
                className="w-full sm:w-auto liquid-glass-primary min-h-[42px] px-5 py-2 rounded-full text-label-sm text-light-on-primary dark:text-dark-on-primary inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                {applyingProposal ? (
                  <>
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" />
                    Applying merge...
                  </>
                ) : selectedChangeIds.length === pendingProposal.changes.length ? (
                  <>
                    <CheckCheck className="w-4 h-4" aria-hidden="true" />
                    Approve &amp; merge all ({selectedChangeIds.length})
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" aria-hidden="true" />
                    Approve selected ({selectedChangeIds.length})
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
