import { CheckCircle2, CircleDashed, HelpCircle, ShieldAlert } from 'lucide-react';
import { CATEGORY_TITLES } from '../../utils/highlight';

/**
 * Renders one audited item card (confirmed, unclear, missing, or unverified).
 * Props: item (Item from API), isSelected (boolean), isUnverified (boolean),
 *        onSelect ((item) => void), cardRef ((el) => void).
 */
export function ItemCard({ item, isSelected, isUnverified = false, onSelect, cardRef }) {
  const categoryLabel = CATEGORY_TITLES[item.category] || item.category;

  if (isUnverified) {
    return (
      <article
        ref={cardRef}
        className="bg-light-surface dark:bg-dark-surface border border-dashed border-unverified rounded-lg p-4 fade-slide-up"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert className="w-4 h-4 text-unverified shrink-0" aria-hidden="true" />
            <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface break-words">
              {item.label} &middot; Could not be verified
            </h3>
          </div>
          <span className="px-2 py-1 rounded-full bg-unverified-tint dark:bg-dark-surface-muted text-unverified text-label-sm whitespace-nowrap shrink-0">
            Guardrail flag
          </span>
        </div>
        {item.exact_quote && (
          <p className="font-mono text-mono-sm text-unverified mb-1">
            Quoted phrase: &ldquo;{item.exact_quote}&rdquo;
          </p>
        )}
        <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
          {item.reason ||
            'The AI cited wording that does not appear verbatim in the message, so it was excluded from evidence.'}
        </p>
      </article>
    );
  }

  if (item.status === 'missing') {
    return (
      <article
        ref={cardRef}
        onClick={() => onSelect?.(item)}
        className={`interactive-card bg-light-surface dark:bg-dark-surface border border-dashed border-missing rounded-lg p-4 cursor-pointer ${
          isSelected ? 'ring-2 ring-light-primary dark:ring-dark-primary' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <CircleDashed className="w-4 h-4 text-missing shrink-0" aria-hidden="true" />
            <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface break-words">
              {item.label}
            </h3>
          </div>
          <span className="px-2 py-1 rounded-full bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight text-label-sm whitespace-nowrap shrink-0">
            To be confirmed
          </span>
        </div>
        <div className="border border-dashed border-missing/70 rounded-md px-3 py-2 bg-missing-tint dark:bg-dark-surface-muted mb-2">
          <p className="text-body-md text-missing-text dark:text-missing-highlight">
            Not mentioned in the message
          </p>
        </div>
        {item.reason && (
          <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
            {item.reason}
          </p>
        )}
      </article>
    );
  }

  const isConfirmed = item.status === 'confirmed';

  return (
    <article
      ref={cardRef}
      onClick={() => onSelect?.(item)}
      className={`interactive-card cursor-pointer bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline border-l-4 rounded-lg p-4 ${
        isConfirmed ? 'border-l-confirmed-text' : 'border-l-unclear'
      } ${isSelected ? 'ring-2 ring-light-primary dark:ring-dark-primary' : ''}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {isConfirmed ? (
            <CheckCircle2 className="w-4 h-4 text-confirmed-text shrink-0" aria-hidden="true" />
          ) : (
            <HelpCircle className="w-4 h-4 text-unclear shrink-0" aria-hidden="true" />
          )}
          <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface break-words">
            {item.label}
          </h3>
          {item.polarity === 'excluded' && (
            <span className="px-2 py-0.5 rounded-full bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight text-label-sm whitespace-nowrap">
              Excluded
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {item.source_id && (
            <span className="px-2 py-0.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint text-label-sm whitespace-nowrap font-mono">
              {item.source_id}
            </span>
          )}
          <span className="px-2 py-1 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted text-light-on-surface-muted dark:text-dark-on-surface-muted text-label-sm whitespace-nowrap">
            {categoryLabel}
          </span>
        </div>
      </div>

      {item.exact_quote && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-md px-3 py-2 ${
            isConfirmed
              ? 'bg-confirmed-tint dark:bg-dark-surface-muted'
              : 'bg-unclear-tint dark:bg-dark-surface-muted mb-2'
          }`}
        >
          <code
            className={`font-mono text-mono-sm min-w-0 break-words ${
              isConfirmed
                ? 'text-confirmed dark:text-confirmed-highlight'
                : 'text-unclear dark:text-unclear-highlight'
            }`}
          >
            &ldquo;{item.exact_quote}&rdquo;
          </code>
          <span
            className={`text-label-sm whitespace-nowrap shrink-0 ${
              isConfirmed
                ? 'text-confirmed dark:text-confirmed-highlight'
                : 'text-unclear dark:text-unclear-highlight'
            }`}
          >
            {isConfirmed ? '\u2713 Verified' : 'Jump to quote \u2197'}
          </span>
        </div>
      )}

      {!isConfirmed && item.reason && (
        <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
          {item.reason}
        </p>
      )}
    </article>
  );
}
