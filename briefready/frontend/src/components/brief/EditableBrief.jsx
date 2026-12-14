import { useMemo, useState } from 'react';
import { Pencil } from 'lucide-react';
import { groupBriefFieldsByCategory } from '../../utils/exportBrief';

/**
 * Editable brief grouped by the 6 rubric pillars. Non-confirmed unedited fields strictly
 * display "To be confirmed" until a human edits them (setting edited: true).
 * Props: editableBrief, isSaving, onSaveField, onInspectItem.
 */
export function EditableBrief({ editableBrief, isSaving = false, onSaveField, onInspectItem }) {
  const [editingKey, setEditingKey] = useState(null);
  const [draftValue, setDraftValue] = useState('');
  const [fieldError, setFieldError] = useState(null);

  const groups = useMemo(() => groupBriefFieldsByCategory(editableBrief), [editableBrief]);

  const allFields = useMemo(() => groups.flatMap((g) => g.fields), [groups]);
  const resolvedCount = allFields.filter(
    (f) => f.status === 'confirmed' || (f.edited && f.value !== 'To be confirmed')
  ).length;

  const commitSave = async (field) => {
    const trimmed = draftValue.trim();
    if (!trimmed) {
      if (field.edited && field.status !== 'confirmed' && field.value !== 'To be confirmed') {
        setEditingKey(null);
        setFieldError(null);
        await onSaveField(field.key, 'To be confirmed');
        return;
      }
      setFieldError('Enter details or click Cancel.');
      return;
    }
    setEditingKey(null);
    setFieldError(null);
    if (trimmed === field.value) return;
    await onSaveField(field.key, trimmed);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="liquid-glass rounded-lg p-4 sm:p-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-body-md text-light-on-surface dark:text-dark-on-surface">
          Filling fields here immediately updates your Brief, Readiness Score, and Scope Risk. Open
          fields stay &ldquo;To be confirmed&rdquo; until edited (Audit always keeps original
          message quotes intact).
        </p>
        <span className="px-3 py-1 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint text-label-sm tabular-nums whitespace-nowrap">
          {resolvedCount} of {allFields.length} fields filled
        </span>
      </div>

      {groups.map((group) => (
        <section
          key={group.category}
          className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-4 sm:p-6 flex flex-col gap-3"
        >
          <h3 className="font-headline text-label-lg uppercase tracking-wider text-light-on-surface-muted dark:text-dark-on-surface-muted">
            {group.title}
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {group.fields.map((field) => {
              const isEditing = editingKey === field.key;
              const isTbc = !field.edited && field.value === 'To be confirmed';
              const dotColor = field.edited
                ? 'bg-light-primary dark:bg-dark-primary'
                : field.status === 'confirmed'
                ? 'bg-confirmed-text'
                : field.status === 'unclear'
                ? 'bg-unclear'
                : 'bg-missing';

              return (
                <div
                  key={field.key}
                  className={`p-3 sm:p-4 rounded-md border transition-colors ${
                    isTbc
                      ? 'border-dashed border-light-outline dark:border-dark-outline'
                      : 'border-light-outline dark:border-dark-outline'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted flex items-center gap-1.5 min-w-0">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
                      <span className="truncate">{field.label}</span>
                    </span>

                    <div className="flex items-center gap-2 shrink-0 whitespace-nowrap">
                      {field.edited ? (
                        <span className="px-2 py-0.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint text-label-sm">
                          Edited
                        </span>
                      ) : field.status === 'confirmed' ? (
                        <span className="text-label-sm text-confirmed dark:text-confirmed-highlight">
                          from quote
                        </span>
                      ) : field.status === 'unclear' ? (
                        <span className="text-label-sm text-unclear dark:text-unclear-highlight">
                          unclear
                        </span>
                      ) : null}

                      {field.item_id && onInspectItem && (
                        <button
                          type="button"
                          onClick={() => onInspectItem(field.item_id)}
                          className="text-label-sm text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                          title="Highlight linked item"
                        >
                          Source &#8599;
                        </button>
                      )}
                    </div>
                  </div>

                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        commitSave(field);
                      }}
                      className="flex flex-col sm:flex-row sm:items-center gap-2 mt-1"
                    >
                      <input
                        type="text"
                        maxLength={400}
                        value={draftValue}
                        onChange={(e) => {
                          setDraftValue(e.target.value);
                          if (fieldError) setFieldError(null);
                        }}
                        autoFocus
                        aria-label={`Edit ${field.label}`}
                        className="w-full sm:flex-1 min-w-0 min-h-[40px] px-3 py-1 rounded-md bg-light-paper dark:bg-dark-paper border border-light-primary dark:border-dark-primary text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none"
                      />
                      <div className="flex items-center justify-end gap-2 shrink-0">
                        <button
                          type="submit"
                          disabled={isSaving}
                          className="liquid-glass-primary min-h-[38px] px-4 py-1.5 rounded-full text-label-sm text-light-on-primary cursor-pointer"
                        >
                          Save
                        </button>
                        {field.edited && field.status !== 'confirmed' && (
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={async () => {
                              setEditingKey(null);
                              setFieldError(null);
                              await onSaveField(field.key, 'To be confirmed');
                            }}
                            className="min-h-[38px] px-3 py-1.5 text-label-sm text-missing-text dark:text-missing-highlight hover:underline cursor-pointer"
                            title="Reset back to To be confirmed"
                          >
                            Reset
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingKey(null);
                            setFieldError(null);
                          }}
                          className="min-h-[38px] px-3 py-1.5 text-label-sm text-light-on-surface-muted cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                      {fieldError && (
                        <p className="w-full text-label-sm text-missing-text dark:text-missing-highlight">
                          {fieldError}
                        </p>
                      )}
                    </form>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      {isTbc ? (
                        <span className="tbc-text text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                          To be confirmed
                        </span>
                      ) : (
                        <p className="text-body-md font-semibold text-light-on-surface dark:text-dark-on-surface">
                          {field.value}
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingKey(field.key);
                          setFieldError(null);
                          setDraftValue(isTbc ? '' : field.value);
                        }}
                        className="liquid-glass px-3 py-1 rounded-full text-label-sm text-light-primary dark:text-dark-primary shrink-0 inline-flex items-center gap-1 cursor-pointer hover:scale-[1.03] transition-transform"
                      >
                        <Pencil className="w-3 h-3" aria-hidden="true" />
                        {isTbc ? 'Add' : 'Edit'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
