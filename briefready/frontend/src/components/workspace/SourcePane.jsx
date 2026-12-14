import React, { useMemo, useState } from 'react';
import { Lock, MessageSquarePlus, ShieldAlert, ShieldCheck } from 'lucide-react';
import { formatTimestamp } from '../../utils/exportBrief';
import {
  buildHighlightSegments,
  computePillarBreakdown,
  getMessageSourceLabel,
} from '../../utils/highlight';

function renderHighlightedSpans({
  segments,
  sourceId,
  activeItemId,
  activeQuoteSpan,
  hasSelection,
  showOffsets,
  onSelectQuote,
  quoteRefs,
}) {
  return segments.map((seg, idx) => {
    if (!seg.item) {
      return <React.Fragment key={`plain-${idx}`}>{seg.text}</React.Fragment>;
    }
    const item = seg.item;
    const isTransient = Boolean(item.isTransientQuote);
    const isActive =
      isTransient ||
      activeItemId === item.id ||
      (activeQuoteSpan &&
        (activeQuoteSpan.source_id ?? null) === (sourceId ?? null) &&
        activeQuoteSpan.start === item.start &&
        activeQuoteSpan.end === item.end);
    const markClass = item.status === 'confirmed' ? 'mark-green' : 'mark-amber';
    const stateClass = isActive ? 'mark-active' : hasSelection ? 'mark-dimmed' : '';
    const refKey = isTransient ? '__conflict_quote__' : item.id;

    return (
      <React.Fragment key={`${item.id}-${item.start}`}>
        <span
          ref={(el) => {
            if (quoteRefs) {
              quoteRefs.current[refKey] = el;
              if (
                activeQuoteSpan &&
                (activeQuoteSpan.source_id ?? null) === (sourceId ?? null) &&
                activeQuoteSpan.start === item.start &&
                activeQuoteSpan.end === item.end
              ) {
                quoteRefs.current.__conflict_quote__ = el;
              }
            }
          }}
          role="button"
          tabIndex={0}
          onClick={() => {
            if (!isTransient) onSelectQuote(item.id);
          }}
          onKeyDown={(e) => {
            if (!isTransient && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              onSelectQuote(item.id);
            }
          }}
          title={`${item.label} \u00b7 ${
            item.status === 'confirmed' ? 'Confirmed' : 'Unclear'
          }`}
          className={`${markClass} ${stateClass} cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary`}
        >
          {seg.text}
        </span>
        {showOffsets && (
          <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted mx-1 select-none">
            [{item.start}-{item.end}]
          </span>
        )}
      </React.Fragment>
    );
  });
}

/**
 * Left-hand pinned source document pane (Round 2 layout preserved).
 * Renders the single Round 2 paper card for initial messages, and neatly appends
 * merged follow-up reply blocks when brief.messages[] is non-empty.
 */
export function SourcePane({
  brief,
  rawText,
  items,
  activeItemId,
  activeItem,
  activeQuoteSpan = null,
  onSelectQuote,
  quoteRefs,
}) {
  const [highlightFilter, setHighlightFilter] = useState('all');
  const [showOffsets, setShowOffsets] = useState(false);
  const [proofOpen, setProofOpen] = useState(false);

  const initialSegments = useMemo(
    () =>
      buildHighlightSegments(
        rawText,
        items,
        highlightFilter,
        null,
        activeQuoteSpan
      ),
    [rawText, items, highlightFilter, activeQuoteSpan]
  );

  const messages = useMemo(() => brief?.messages || [], [brief?.messages]);
  const replySegmentsById = useMemo(() => {
    const map = {};
    for (const msg of messages) {
      map[msg.id] = buildHighlightSegments(
        msg.raw_text,
        items,
        highlightFilter,
        msg.id,
        activeQuoteSpan
      );
    }
    return map;
  }, [messages, items, highlightFilter, activeQuoteSpan]);

  const pillars = useMemo(() => computePillarBreakdown(brief), [brief]);
  const hasSelection = activeItemId !== null || activeQuoteSpan !== null;

  const verifiedCount =
    (brief?.confirmed_items || []).filter((i) => i.verified).length +
    (brief?.unclear_items || []).filter((i) => i.verified).length;
  const proof = brief?.verification_proof;
  const blockedCount =
    proof?.unverified_items ?? (brief?.unverified_items || []).length;
  const totalProposed = verifiedCount + blockedCount;

  const selectedEvidence = activeQuoteSpan
    ? {
        label: activeQuoteSpan.label || 'Conflict quote',
        verified: true,
        start: activeQuoteSpan.start,
        end: activeQuoteSpan.end,
        source_id: activeQuoteSpan.source_id ?? null,
        reason: activeQuoteSpan.explanation || null,
      }
    : activeItem;

  return (
    <div className="flex flex-col gap-4">
      <div className="bg-light-paper dark:bg-dark-paper border border-light-outline dark:border-dark-outline rounded-lg overflow-hidden shadow-md">
        <div className="px-4 sm:px-6 py-3 border-b border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
            <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Client&apos;s original message &middot; Read-only</span>
          </div>
          <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
            {Array.from(rawText || '').length} chars
          </span>
        </div>

        <div className="p-4 sm:p-5 max-h-[260px] lg:max-h-[290px] overflow-y-auto font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface leading-loose whitespace-pre-wrap">
          &ldquo;
          <span>
            {renderHighlightedSpans({
              segments: initialSegments,
              sourceId: null,
              activeItemId,
              activeQuoteSpan,
              hasSelection,
              showOffsets,
              onSelectQuote,
              quoteRefs,
            })}
          </span>
          &rdquo;
        </div>

        {/* Clean non-overlapping Highlight Filter & Offset Bar */}
        <div className="px-4 py-3 border-t border-light-outline dark:border-dark-outline bg-light-surface-muted/50 dark:bg-dark-surface-muted/50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() =>
                setHighlightFilter((f) => (f === 'confirmed' ? 'all' : 'confirmed'))
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-label-sm cursor-pointer transition-colors ${
                highlightFilter === 'confirmed'
                  ? 'bg-confirmed-tint dark:bg-dark-surface text-confirmed dark:text-confirmed-highlight ring-1 ring-confirmed-text/40'
                  : 'text-confirmed dark:text-confirmed-highlight hover:bg-confirmed-tint/50 dark:hover:bg-dark-surface/60'
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-full bg-confirmed-text" />
              Confirmed
            </button>

            <button
              type="button"
              onClick={() =>
                setHighlightFilter((f) => (f === 'unclear' ? 'all' : 'unclear'))
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-label-sm cursor-pointer transition-colors ${
                highlightFilter === 'unclear'
                  ? 'bg-unclear-tint dark:bg-dark-surface text-unclear dark:text-unclear-highlight ring-1 ring-unclear/40'
                  : 'text-unclear dark:text-unclear-highlight hover:bg-unclear-tint/50 dark:hover:bg-dark-surface/60'
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-full bg-unclear" />
              Unclear
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowOffsets((prev) => !prev)}
            className="text-label-sm text-light-primary dark:text-dark-primary font-semibold whitespace-nowrap cursor-pointer px-2 py-1 rounded-full hover:bg-light-primary-tint/50 dark:hover:bg-dark-primary-tint/50"
          >
            {showOffsets ? 'Hide positions' : 'Show positions'}
          </button>
        </div>
      </div>

      {/* Dedicated Follow-Up Replies Card directly below Original Message */}
      {messages.length > 0 && (
        <div className="bg-light-paper dark:bg-dark-paper border border-light-outline dark:border-dark-outline rounded-lg overflow-hidden shadow-md">
          <div className="px-4 sm:px-6 py-2.5 border-b border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-label-sm font-semibold text-light-primary dark:text-dark-primary">
              <MessageSquarePlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Follow-up replies ({messages.length})
            </span>
            <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Verified quotes &middot; Read-only
            </span>
          </div>

          <div className="p-4 sm:p-5 max-h-[240px] overflow-y-auto divide-y divide-dashed divide-light-outline dark:divide-dark-outline font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface leading-loose whitespace-pre-wrap">
            {messages.map((msg, idx) => (
              <div
                key={msg.id}
                className={idx === 0 ? 'pb-3' : 'pt-3 pb-3 last:pb-0'}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5 font-body text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  <span className="font-semibold text-light-on-surface dark:text-dark-on-surface">
                    Reply #{idx + 1}
                    {msg.received_at ? ` \u00b7 ${formatTimestamp(msg.received_at)}` : ''}
                  </span>
                  <span className="font-mono text-mono-sm">
                    {Array.from(msg.raw_text || '').length} chars
                  </span>
                </div>
                <div>
                  &ldquo;
                  <span>
                    {renderHighlightedSpans({
                      segments: replySegmentsById[msg.id] || [],
                      sourceId: msg.id,
                      activeItemId,
                      activeQuoteSpan,
                      hasSelection,
                      showOffsets,
                      onSelectQuote,
                      quoteRefs,
                    })}
                  </span>
                  &rdquo;
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Selected Evidence Preview + 6-Pillar Readiness Breakdown + Verifier Proof */}
      <div className="liquid-glass rounded-lg p-4 flex flex-col gap-3">
        {selectedEvidence ? (
          <div className="pb-3 border-b border-light-outline dark:border-dark-outline">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Selected evidence
                {selectedEvidence.source_id
                  ? ` \u00b7 ${getMessageSourceLabel(brief, selectedEvidence.source_id)}`
                  : ''}
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                {selectedEvidence.verified && selectedEvidence.start !== null
                  ? `chars ${selectedEvidence.start}\u2013${selectedEvidence.end}`
                  : 'not in message'}
              </span>
            </div>
            <p className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface break-words">
              {selectedEvidence.label}
            </p>
            {selectedEvidence.reason && (
              <p className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted mt-1">
                {selectedEvidence.reason}
              </p>
            )}
          </div>
        ) : (
          <p className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted pb-3 border-b border-light-outline dark:border-dark-outline">
            Click any highlighted phrase above to see where it appears and why it matters.
          </p>
        )}

        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-label-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
              What makes up your score
            </span>
            <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Importance
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2">
            {pillars.map((p) => (
              <div key={p.category} className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-label-sm">
                  <span className="text-light-on-surface dark:text-dark-on-surface truncate">
                    {p.title}
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
                    {p.weight}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-standard ${
                      p.pct >= 75
                        ? 'bg-confirmed-text'
                        : p.pct >= 35
                        ? 'bg-unclear'
                        : 'bg-missing'
                    }`}
                    style={{ width: `${Math.max(p.pct, 6)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Anti-Hallucination Substring Verifier Proof Strip */}
        <div
          className={`pt-3 border-t border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-2 text-label-sm ${
            blockedCount > 0
              ? 'text-unverified'
              : 'text-confirmed dark:text-confirmed-highlight'
          }`}
        >
          <span className="inline-flex items-center gap-1.5 font-semibold">
            {blockedCount > 0 ? (
              <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>
              {totalProposed > 0
                ? `${verifiedCount}/${totalProposed} quotes verified in message`
                : 'No quotes to verify yet'}
            </span>
          </span>
          {proof ? (
            <button
              type="button"
              onClick={() => setProofOpen((prev) => !prev)}
              className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted hover:underline cursor-pointer"
            >
              {proofOpen ? 'Hide details' : `${blockedCount} unverified \u00b7 Details`}
            </button>
          ) : (
            <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
              {blockedCount} unverified
            </span>
          )}
          {proof && proofOpen && (
            <div className="w-full flex flex-col gap-1.5 text-light-on-surface-muted dark:text-dark-on-surface-muted pt-1">
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                <span>{proof.exact_matches} exact word matches</span>
                <span>{proof.tolerant_matches} spacing-tolerant</span>
                <span>
                  {proof.normalization_changed ? 'Spacing cleaned up' : 'Text unchanged'}
                </span>
              </div>
              {brief?.normalization?.changed && brief?.normalization?.changes?.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {brief.normalization.changes.map((chg, idx) => (
                    <span
                      key={`${chg.kind || 'norm'}-${idx}`}
                      className="px-2 py-0.5 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted"
                    >
                      {chg.label}
                      {chg.count > 1 ? ` (\u00d7${chg.count})` : ''}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
