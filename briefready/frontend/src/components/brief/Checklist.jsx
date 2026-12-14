import { useState } from 'react';
import { CheckCircle2, Plus } from 'lucide-react';

/**
 * Confirmed deliverables checklist built from verified confirmed items (Deliverables & Functional Scope),
 * with support for toggling completion and adding custom deliverables persisted via PATCH.
 * Props: items (ChecklistEntry[]), onToggle ((id: string) => void),
 *        onAddItem ((text: string) => Promise<void>), onInspectItem ((itemId: string) => void).
 */
export function Checklist({ items = [], disabled = false, onToggle, onAddItem, onInspectItem }) {
  const [draft, setDraft] = useState('');
  const [adding, setAdding] = useState(false);

  const doneCount = items.filter((i) => i.done).length;
  const confirmedCount = items.filter((i) => Boolean(i.item_id)).length;

  const handleAdd = async (e) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || !onAddItem) return;
    setAdding(true);
    try {
      await onAddItem(trimmed);
      setDraft('');
    } finally {
      setAdding(false);
    }
  };

  return (
    <section className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h3 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            Deliverables checklist
          </h3>
          <p className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
            {confirmedCount} item{confirmedCount === 1 ? '' : 's'} guaranteed from confirmed client
            quotes.
          </p>
        </div>
        <span className="px-3 py-1 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
          {doneCount} of {items.length} done
        </span>
      </div>

      {items.length === 0 ? (
        <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted py-2">
          No confirmed deliverables were explicitly stated yet. Clarify open questions or add a
          deliverable below.
        </p>
      ) : (
        <div className="flex flex-col gap-1 mb-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-start sm:items-center justify-between gap-3 p-2 sm:p-3 rounded-md hover:bg-light-surface-muted/70 dark:hover:bg-dark-surface-muted/70 transition-colors"
            >
              <label className="flex items-start sm:items-center gap-3 flex-1 min-w-0 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={Boolean(item.done)}
                  onChange={() => onToggle(item.id)}
                  className="w-4 h-4 mt-1 sm:mt-0 rounded accent-light-primary dark:accent-dark-primary shrink-0 cursor-pointer disabled:opacity-50"
                />
                <span
                  className={`text-body-md text-light-on-surface dark:text-dark-on-surface break-words leading-snug ${
                    item.done ? 'line-through opacity-60' : ''
                  }`}
                >
                  {item.text}
                </span>
              </label>

              {item.item_id ? (
                <button
                  type="button"
                  onClick={() => onInspectItem?.(item.item_id)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight text-label-sm shrink-0 cursor-pointer hover:opacity-90"
                  title="Jump to confirmed quote in client message"
                >
                  <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                  <span>Confirmed</span>
                </button>
              ) : (
                <span className="px-2 py-1 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint text-label-sm shrink-0">
                  Custom
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {onAddItem && (
        <form
          onSubmit={handleAdd}
          className="pt-3 border-t border-light-outline dark:border-dark-outline flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            maxLength={300}
            disabled={disabled || adding}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Add an agreed deliverable after client confirms..."
            aria-label="Add deliverable item"
            className="flex-1 min-h-[40px] px-3 py-1 rounded-full bg-light-paper dark:bg-dark-paper border border-light-outline dark:border-dark-outline text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!draft.trim() || adding || disabled}
            className="liquid-glass min-h-[40px] px-4 py-1 rounded-full text-label-sm text-light-primary dark:text-dark-primary font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add item
          </button>
        </form>
      )}
    </section>
  );
}
