import React, { useMemo, useState } from 'react';
import { Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { buildHighlightSegments, computePillarBreakdown } from '../../utils/highlight';

/**
 * Left-hand pinned source document pane rendering normalised raw_text with interactive
 * quote highlights (green = confirmed, amber = unclear), non-overlapping filter footer,
 * six-pillar readiness breakdown, and verifier proof strip.
 * Props: brief, rawText, items, activeItemId, activeItem, onSelectQuote, quoteRefs.
 */
export function SourcePane({
  brief,
  rawText,
  items,
  activeItemId,
  activeItem,
  onSelectQuote,
  quoteRefs,
}) {
  const [highlightFilter, setHighlightFilter] = useState('all');
  const [showOffsets, setShowOffsets] = useState(false);

  const segments = useMemo(
    () => buildHighlightSegments(rawText, items, highlightFilter),
    [rawText, items, highlightFilter]
  );

  const pillars = useMemo(() => computePillarBreakdown(brief), [brief]);
  const hasSelection = activeItemId !== null;

  const verifiedCount =
    (brief?.confirmed_items || []).filter((i) => i.verified).length +
    (brief?.unclear_items || []).filter((i) => i.verified).length;
  const proof = brief?.verification_proof;
  const blockedCount =
    proof?.unverified_items ??
    (brief?.unverified_items || []).length;
  const totalProposed = verifiedCount + blockedCount;

  return (
    <div className="flex flex-col gap-4">
      <div className="bg-light-paper dark:bg-dark-paper border border-light-outline dark:border-dark-outline rounded-lg overflow-hidden shadow-md">
        <div className="px-4 sm:px-6 py-3 border-b border-light-outline dark:border-dark-outline flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
            <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Client&apos;s message &middot; Normalised &amp; read-only</span>
          </div>
          <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
            {Array.from(rawText || '').length} chars
          </span>
        </div>

        <div className="p-4 sm:p-6 max-h-[300px] lg:max-h-[320px] overflow-y-auto font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface leading-loose whitespace-pre-wrap">
          &ldquo;
          <span>
            {segments.map((seg, idx) => {
              if (!seg.item) {
                return <React.Fragment key={`plain-${idx}`}>{seg.text}</React.Fragment>;
              }
              const item = seg.item;
              const isActive = activeItemId === item.id;
              const markClass = item.status === 'confirmed' ? 'mark-green' : 'mark-amber';
              const stateClass = isActive ? 'mark-active' : hasSelection ? 'mark-dimmed' : '';

              return (
                <React.Fragment key={item.id}>
                  <span
                    ref={(el) => {
                      if (quoteRefs) {
                        quoteRefs.current[item.id] = el;
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectQuote(item.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectQuote(item.id);
                      }
                    }}
                    title={`${item.label} \u00b7 ${item.status === 'confirmed' ? 'Confirmed' : 'Unclear'}`}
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
            })}
          </span>
          &rdquo;
        </div>

        {/* Clean non-overlapping Highlight Filter & Offset Bar */}
        <div className="px-4 py-3 border-t border-light-outline dark:border-dark-outline bg-light-surface-muted/50 dark:bg-dark-surface-muted/50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setHighlightFilter((f) => (f === 'confirmed' ? 'all' : 'confirmed'))}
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
              onClick={() => setHighlightFilter((f) => (f === 'unclear' ? 'all' : 'unclear'))}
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
            {showOffsets ? 'Hide [start-end]' : 'Show [start-end]'}
          </button>
        </div>
      </div>

      {/* Selected Evidence Preview + 6-Pillar Readiness Breakdown + Verifier Proof */}
      <div className="liquid-glass rounded-lg p-4 flex flex-col gap-3">
        {activeItem ? (
          <div className="pb-3 border-b border-light-outline dark:border-dark-outline">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Selected evidence
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                {activeItem.verified && activeItem.start !== null
                  ? `chars ${activeItem.start}\u2013${activeItem.end}`
                  : 'not in message'}
              </span>
            </div>
            <p className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
              {activeItem.label}
            </p>
            {activeItem.reason && (
              <p className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted mt-1">
                {activeItem.reason}
              </p>
            )}
          </div>
        ) : (
          <p className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted pb-3 border-b border-light-outline dark:border-dark-outline">
            Click any highlighted phrase above or use <kbd className="font-mono">J</kbd>/
            <kbd className="font-mono">K</kbd> to inspect quote offsets.
          </p>
        )}

        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-label-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
              Rubric score breakdown
            </span>
            <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Weight &middot; Clarity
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
                ? `${verifiedCount}/${totalProposed} evidence items matched`
                : 'No evidence items to verify'}
            </span>
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
            {blockedCount} blocked
          </span>
          {proof && (
            <div className="w-full flex flex-wrap gap-x-3 gap-y-1 text-light-on-surface-muted dark:text-dark-on-surface-muted">
              <span>{proof.exact_matches} exact</span>
              <span>{proof.tolerant_matches} formatting-tolerant</span>
              <span>
                {proof.normalization_changed
                  ? 'Input normalised'
                  : 'Input unchanged'}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
