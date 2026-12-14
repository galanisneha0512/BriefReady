import { CheckCircle2, CircleDashed, HelpCircle, ShieldAlert } from 'lucide-react';
import { CATEGORY_TITLES, getMessageSourceLabel } from '../../utils/highlight';

function findManuallyFilledField(brief, item) {
  if (!brief?.editable_brief || !item) return null;
  const targetLabel = (item.label || '').trim().toLowerCase();
  for (const field of Object.values(brief.editable_brief)) {
    if (!field?.edited || !field?.value || field.value === 'To be confirmed') continue;
    const fieldLabel = (field.label || '').trim().toLowerCase();
    if (
      (field.item_id && field.item_id === item.id) ||
      (targetLabel && fieldLabel && (fieldLabel === targetLabel || fieldLabel.includes(targetLabel) || targetLabel.includes(fieldLabel)))
    ) {
      return field;
    }
  }
  return null;
}

/**
 * Renders one audited item card (confirmed, unclear, missing, or unverified).
 * Props: brief, item (Item from API), isSelected (boolean), isUnverified (boolean),
 *        onSelect ((item) => void), onResolveInBrief, onAskClient, cardRef ((el) => void).
 */
export function ItemCard({
  brief = null,
  item,
  isSelected,
  isUnverified = false,
  onSelect,
  onResolveInBrief,
  onAskClient,
  cardRef,
}) {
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

  const filledField = item.status === 'missing' || item.status === 'unclear' ? findManuallyFilledField(brief, item) : null;

  if (item.status === 'missing') {
    return (
      <article
        ref={cardRef}
        onClick={() => onSelect?.(item)}
        className={`interactive-card bg-light-surface dark:bg-dark-surface border border-dashed ${
          filledField ? 'border-confirmed-text/60' : 'border-missing'
        } rounded-lg p-4 cursor-pointer ${
          isSelected ? 'ring-2 ring-light-primary dark:ring-dark-primary' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            {filledField ? (
              <CheckCircle2 className="w-4 h-4 text-confirmed-text shrink-0" aria-hidden="true" />
            ) : (
              <CircleDashed className="w-4 h-4 text-missing shrink-0" aria-hidden="true" />
            )}
            <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface break-words">
              {item.label}
            </h3>
          </div>
          {filledField ? (
            <span className="px-2 py-1 rounded-full bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight text-label-sm whitespace-nowrap shrink-0">
              Filled in Brief
            </span>
          ) : (
            <span className="px-2 py-1 rounded-full bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight text-label-sm whitespace-nowrap shrink-0">
              To be confirmed
            </span>
          )}
        </div>
        {filledField ? (
          <div className="rounded-md px-3 py-2 bg-confirmed-tint/70 dark:bg-dark-surface-muted mb-2">
            <p className="text-body-md font-medium text-confirmed dark:text-confirmed-highlight">
              Set in Brief: &ldquo;{filledField.value}&rdquo;
            </p>
          </div>
        ) : (
          <div className="border border-dashed border-missing/70 rounded-md px-3 py-2 bg-missing-tint dark:bg-dark-surface-muted mb-2">
            <p className="text-body-md text-missing-text dark:text-missing-highlight">
              Not mentioned in the message
            </p>
          </div>
        )}
        {item.reason && (
          <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
            {item.reason}
          </p>
        )}
        {(onResolveInBrief || onAskClient) && (
          <div className="flex flex-wrap items-center gap-3 mt-2.5 pt-2 border-t border-light-outline/60 dark:border-dark-outline/60 text-label-sm">
            {onResolveInBrief && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onResolveInBrief(item);
                }}
                className="font-semibold text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
              >
                Fill in Brief &rarr;
              </button>
            )}
            {onAskClient && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onAskClient(item);
                }}
                className="font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-on-surface dark:hover:text-dark-on-surface hover:underline cursor-pointer"
              >
                Ask in Questions &rarr;
              </button>
            )}
          </div>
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
          {filledField && (
            <span className="px-2 py-0.5 rounded-full bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight text-label-sm whitespace-nowrap">
              Filled in Brief
            </span>
          )}
          {item.source_id && (
            <span className="px-2 py-0.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint text-label-sm whitespace-nowrap">
              {getMessageSourceLabel(brief, item.source_id)}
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
      {!isConfirmed && (onResolveInBrief || onAskClient) && (
        <div className="flex flex-wrap items-center gap-3 mt-2.5 pt-2 border-t border-light-outline/60 dark:border-dark-outline/60 text-label-sm">
          {onResolveInBrief && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onResolveInBrief(item);
              }}
              className="font-semibold text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
            >
              Clarify in Brief &rarr;
            </button>
          )}
          {onAskClient && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAskClient(item);
              }}
              className="font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-on-surface dark:hover:text-dark-on-surface hover:underline cursor-pointer"
            >
              Ask in Questions &rarr;
            </button>
          )}
        </div>
      )}
    </article>
  );
}
