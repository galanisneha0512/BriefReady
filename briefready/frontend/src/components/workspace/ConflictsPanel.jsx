import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Copy,
  MessageCircleQuestion,
  MessageSquarePlus,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { getMessageSourceLabel } from '../../utils/highlight';
import { copyToClipboard } from '../../utils/shareLinks';

const SEVERITY_CONFIG = {
  high: {
    label: 'High risk',
    cls: 'bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight border-missing/30',
  },
  medium: {
    label: 'Medium risk',
    cls: 'bg-unclear-tint dark:bg-dark-surface-muted text-unclear dark:text-unclear-highlight border-unclear/30',
  },
  low: {
    label: 'Low risk',
    cls: 'bg-light-surface-muted dark:bg-dark-surface-muted text-light-on-surface-muted dark:text-dark-on-surface-muted border-light-outline dark:border-dark-outline',
  },
};

/**
 * Actionable Conflicts & Feasibility View (Project Insights -> Conflicts):
 * Separates Direct Contradictions from Feasibility Warnings so a freelancer immediately
 * understands what is wrong, why it matters, and what to clarify with the client.
 */
export function ConflictsPanel({
  brief,
  report,
  loading = false,
  reloading = false,
  error = null,
  onReload,
  onInspectQuoteInWorkspace,
  onMergeReplyInWorkspace,
  onNotify,
}) {
  if (loading) {
    return (
      <div className="liquid-glass rounded-xl p-6 flex flex-col gap-3">
        <div className="h-5 w-52 rounded skeleton-shimmer" />
        <div className="h-28 rounded-lg skeleton-shimmer" />
        <div className="h-28 rounded-lg skeleton-shimmer" />
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="liquid-glass rounded-xl p-6 border-l-4 border-l-missing flex flex-col gap-3"
      >
        <p className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
          Could not check conflicts right now
        </p>
        <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
          {error.message}
        </p>
        <div>
          <button
            type="button"
            onClick={onReload}
            className="liquid-glass-primary min-h-[40px] px-4 py-2 rounded-full text-label-sm text-light-on-primary dark:text-dark-on-primary inline-flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Retry conflict scan
          </button>
        </div>
      </div>
    );
  }

  if (!report) {
    return null;
  }

  const conflicts = report.conflicts || [];
  const contradictions = conflicts.filter((c) => c.kind === 'contradiction');
  const feasibilityWarnings = conflicts.filter(
    (c) => c.kind === 'feasibility_warning'
  );

  const handleCopyClarification = async (cf) => {
    const qA = cf?.quote_a?.exact_quote ? `"${cf.quote_a.exact_quote}"` : 'statement A';
    const qB = cf?.quote_b?.exact_quote ? `"${cf.quote_b.exact_quote}"` : 'statement B';
    const text =
      cf.kind === 'contradiction'
        ? `Quick clarification on ${cf.title}: earlier we noted ${qA}, and separately ${qB}. Which of these should we treat as the confirmed requirement before finalizing the quote?`
        : `Quick scope alignment on ${cf.title}: regarding ${qA} alongside ${qB} — ${cf.explanation} Would you like to adjust the timeline/budget or phase features?`;
    await copyToClipboard(text);
    onNotify?.('Copied client clarification note');
  };

  const renderQuoteEvidence = (statementTitle, quote, conflict) => {
    const srcLabel = getMessageSourceLabel(brief, quote.source_id);
    return (
      <div className="rounded-lg border border-light-outline dark:border-dark-outline bg-light-paper dark:bg-dark-paper p-3.5 flex flex-col justify-between gap-2.5">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <span className="text-label-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
              {statementTitle}
            </span>
            <span className="text-mono-sm font-mono text-light-on-surface-muted dark:text-dark-on-surface-muted">
              {srcLabel} &middot; chars {quote.start}&ndash;{quote.end}
            </span>
          </div>
          <blockquote className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface leading-relaxed break-words">
            &ldquo;{quote.exact_quote}&rdquo;
          </blockquote>
        </div>

        {onInspectQuoteInWorkspace && (
          <button
            type="button"
            onClick={() =>
              onInspectQuoteInWorkspace({
                ...quote,
                label: `${conflict.title} (${statementTitle})`,
                explanation: conflict.explanation,
              })
            }
            className="self-start text-label-sm text-light-primary dark:text-dark-primary font-semibold inline-flex items-center gap-1 hover:underline cursor-pointer"
          >
            Inspect in Workspace
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Calm Overview Strip */}
      <section className="liquid-glass rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            Scope Conflicts &amp; Delivery Risks (v{brief?.version || 1})
          </h2>
          <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
            {conflicts.length === 0
              ? 'No contradictions or unrealistic scope combinations detected.'
              : `${contradictions.length} contradiction${
                  contradictions.length === 1 ? '' : 's'
                } and ${feasibilityWarnings.length} feasibility warning${
                  feasibilityWarnings.length === 1 ? '' : 's'
                } grounded in client quotes.`}
          </p>
        </div>

        <button
          type="button"
          disabled={reloading}
          onClick={onReload}
          className="liquid-glass px-3.5 py-2 rounded-full text-label-sm font-semibold text-light-primary dark:text-dark-primary inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${reloading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          {reloading ? 'Checking...' : 'Re-check'}
        </button>
      </section>

      {conflicts.length === 0 ? (
        <section className="bg-light-surface dark:bg-dark-surface border border-confirmed-text/30 rounded-xl p-6 flex items-start gap-3">
          <CheckCircle2 className="w-6 h-6 text-confirmed-text shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
              No conflicting constraints detected
            </h3>
            <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted mt-0.5">
              Client statements across scope, timeline, and budget in v{brief?.version || 1} align
              without detected direct contradictions. Missing requirements may still prevent a reliable quote.
            </p>
          </div>
        </section>
      ) : (
        <>
          {/* Section 1: Direct Contradictions */}
          {contradictions.length > 0 && (
            <section className="flex flex-col gap-3">
              <div className="flex flex-col gap-0.5">
                <h3 className="font-headline text-headline-md text-missing-text dark:text-missing-highlight flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 shrink-0" aria-hidden="true" />
                  Contradictions ({contradictions.length})
                </h3>
                <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Two statements directly oppose each other. Confirm which one applies before
                  quoting.
                </p>
              </div>

              <div className="flex flex-col gap-4">
                {contradictions.map((cf) => {
                  const sev = SEVERITY_CONFIG[cf.severity] || SEVERITY_CONFIG.high;
                  return (
                    <article
                      key={cf.id}
                      className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline border-l-4 border-l-missing rounded-xl p-4 sm:p-5 flex flex-col gap-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h4 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
                          {cf.title}
                        </h4>
                        <span className={`px-2.5 py-0.5 rounded-full border text-label-sm ${sev.cls}`}>
                          {sev.label}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {renderQuoteEvidence('Statement A', cf.quote_a, cf)}
                        {renderQuoteEvidence('Statement B', cf.quote_b, cf)}
                      </div>

                      <div className="rounded-lg bg-light-surface-muted/60 dark:bg-dark-surface-muted/60 p-3.5 flex flex-col gap-2.5 text-body-md">
                        <p className="text-light-on-surface dark:text-dark-on-surface">
                          <strong>Why they contradict:</strong> {cf.explanation}
                        </p>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <p className="text-label-sm text-light-primary dark:text-dark-primary inline-flex items-center gap-1.5 font-semibold">
                            <MessageCircleQuestion className="w-4 h-4 shrink-0" aria-hidden="true" />
                            Confirm which constraint takes priority before locking scope.
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleCopyClarification(cf)}
                              className="liquid-glass px-3 py-1.5 rounded-full text-label-sm text-light-on-surface dark:text-dark-on-surface inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                              Copy clarification note
                            </button>
                            {onMergeReplyInWorkspace && (
                              <button
                                type="button"
                                onClick={onMergeReplyInWorkspace}
                                className="px-3 py-1.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint text-label-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
                                Resolve via reply
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* Section 2: Feasibility Warnings */}
          {feasibilityWarnings.length > 0 && (
            <section className="flex flex-col gap-3">
              <div className="flex flex-col gap-0.5">
                <h3 className="font-headline text-headline-md text-unclear dark:text-unclear-highlight flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
                  Feasibility Warnings ({feasibilityWarnings.length})
                </h3>
                <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Requested complexity may clash with stated timeline or budget expectations.
                </p>
              </div>

              <div className="flex flex-col gap-4">
                {feasibilityWarnings.map((cf) => {
                  const sev = SEVERITY_CONFIG[cf.severity] || SEVERITY_CONFIG.medium;
                  return (
                    <article
                      key={cf.id}
                      className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline border-l-4 border-l-unclear rounded-xl p-4 sm:p-5 flex flex-col gap-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h4 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
                          {cf.title}
                        </h4>
                        <span className={`px-2.5 py-0.5 rounded-full border text-label-sm ${sev.cls}`}>
                          {sev.label}
                        </span>
                      </div>

                      <p className="text-body-md text-light-on-surface dark:text-dark-on-surface">
                        {cf.explanation}
                      </p>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {renderQuoteEvidence('Scope / Expectation', cf.quote_a, cf)}
                        {renderQuoteEvidence('Timeline / Budget Constraint', cf.quote_b, cf)}
                      </div>

                      <div className="rounded-lg bg-light-surface-muted/60 dark:bg-dark-surface-muted/60 p-3.5 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-label-sm text-unclear dark:text-unclear-highlight inline-flex items-center gap-1.5 font-semibold">
                          <MessageCircleQuestion className="w-4 h-4 shrink-0" aria-hidden="true" />
                          Align on phased delivery, revised timeline, or adjusted budget before
                          committing.
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleCopyClarification(cf)}
                            className="liquid-glass px-3 py-1.5 rounded-full text-label-sm text-light-on-surface dark:text-dark-on-surface inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            Copy alignment note
                          </button>
                          {onMergeReplyInWorkspace && (
                            <button
                              type="button"
                              onClick={onMergeReplyInWorkspace}
                              className="px-3 py-1.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint text-label-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
                              Resolve via reply
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
