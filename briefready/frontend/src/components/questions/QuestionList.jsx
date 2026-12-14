import { useMemo, useState } from 'react';
import { Copy, Mail, MessageCircle, MessageSquarePlus } from 'lucide-react';
import {
  buildClientFollowUpMessage,
  buildMailtoUrl,
  buildWhatsAppUrl,
  copyToClipboard,
} from '../../utils/shareLinks';

/**
 * Prioritised list of clarifying client questions (P1-P5) with include toggles,
 * sticky live message preview, and Copy / WhatsApp / Email actions.
 * Props: brief (Brief), onSelectRelatedItem ((itemId: string) => void), onNotify ((msg: string) => void).
 */
export function QuestionList({ brief, onSelectRelatedItem, onGoToReplyMerger, onNotify }) {
  const questions = useMemo(
    () =>
      (brief?.client_questions || [])
        .slice()
        .sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99)),
    [brief?.client_questions]
  );

  const [excludedIds, setExcludedIds] = useState(() => new Set());

  const includedIds = useMemo(() => {
    const set = new Set();
    for (const q of questions) {
      if (!excludedIds.has(q.id)) set.add(q.id);
    }
    return set;
  }, [questions, excludedIds]);

  const toggleQuestion = (qId) => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(qId)) next.delete(qId);
      else next.add(qId);
      return next;
    });
  };

  const previewText = useMemo(
    () => buildClientFollowUpMessage(brief, includedIds),
    [brief, includedIds]
  );

  const selectionKey = useMemo(
    () => Array.from(includedIds).sort().join(','),
    [includedIds]
  );
  const [customDraft, setCustomDraft] = useState({ key: null, text: '' });
  const isCustomDraft = customDraft.key === selectionKey;
  const activePreviewText = isCustomDraft ? customDraft.text : previewText;

  const handleCopy = async () => {
    await copyToClipboard(activePreviewText);
    onNotify?.('Copied client questions');
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
      <div className="md:col-span-7 flex flex-col gap-3">
        <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
          Ordered by quote impact (P1 changes the estimate most). Uncheck any question you want to
          skip.
        </p>

        {questions.length === 0 ? (
          <div className="liquid-glass rounded-xl p-6 text-center">
            <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              No clarifying questions needed for this message.
            </p>
          </div>
        ) : (
          questions.map((q) => {
            const included = !excludedIds.has(q.id);
            return (
              <div
                key={q.id}
                className={`interactive-card bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-4 flex flex-col gap-2 ${
                  included ? '' : 'opacity-55'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-1 rounded-full text-label-sm ${
                        q.priority === 1
                          ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                          : 'bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint'
                      }`}
                    >
                      P{q.priority}
                    </span>
                    {q.item_id && onSelectRelatedItem && (
                      <button
                        type="button"
                        onClick={() => onSelectRelatedItem(q.item_id)}
                        className="text-label-sm text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                      >
                        View gap &#8599;
                      </button>
                    )}
                  </div>

                  <label className="inline-flex items-center gap-1 text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted cursor-pointer">
                    <input
                      type="checkbox"
                      checked={included}
                      onChange={() => toggleQuestion(q.id)}
                      className="w-4 h-4 rounded accent-light-primary dark:accent-dark-primary cursor-pointer"
                    />
                    Include
                  </label>
                </div>

                <p className="text-body-md text-light-on-surface dark:text-dark-on-surface">
                  {q.text}
                </p>
              </div>
            );
          })
        )}
      </div>

      {/* Sticky Glass Export Panel */}
      <aside className="md:col-span-5 liquid-glass rounded-xl p-4 flex flex-col gap-3 self-start md:sticky md:top-36">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            Follow-up preview
          </h3>
          <div className="flex items-center gap-2">
            {isCustomDraft && (
              <button
                type="button"
                onClick={() => setCustomDraft({ key: null, text: '' })}
                className="text-label-sm font-semibold text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
              >
                Reset draft
              </button>
            )}
            {questions.length > 0 && (
              <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
                {includedIds.size} of {questions.length} selected
              </span>
            )}
          </div>
        </div>
        <textarea
          rows={8}
          value={activePreviewText}
          onChange={(e) => setCustomDraft({ key: selectionKey, text: e.target.value })}
          aria-label="Editable follow-up message preview"
          className="w-full bg-light-paper dark:bg-dark-paper border border-light-outline dark:border-dark-outline rounded-lg p-3 text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary resize-y"
        />
        <button
          type="button"
          onClick={handleCopy}
          className="liquid-glass-primary min-h-[44px] px-4 py-2 rounded-full text-light-on-primary dark:text-dark-on-primary text-label-lg inline-flex items-center justify-center gap-2 cursor-pointer hover:scale-[1.02] active:scale-95 transition-transform"
        >
          <Copy className="w-4 h-4" aria-hidden="true" />
          Copy questions
        </button>
        <a
          href={buildWhatsAppUrl(activePreviewText)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => onNotify?.('Opening WhatsApp draft')}
          className="liquid-glass-whatsapp min-h-[44px] px-4 py-2 rounded-full text-white text-label-lg inline-flex items-center justify-center gap-2 hover:scale-[1.02] active:scale-95 transition-transform"
        >
          <MessageCircle className="w-4 h-4" aria-hidden="true" />
          Send on WhatsApp
        </a>
        <a
          href={buildMailtoUrl(brief, activePreviewText)}
          onClick={() => onNotify?.('Opening email draft')}
          className="liquid-glass min-h-[44px] px-4 py-2 rounded-full text-light-on-surface dark:text-dark-on-surface text-label-lg inline-flex items-center justify-center gap-2 hover:scale-[1.02] active:scale-95 transition-transform"
        >
          <Mail className="w-4 h-4" aria-hidden="true" />
          Send by email
        </a>
        {onGoToReplyMerger && (
          <div className="pt-2.5 mt-0.5 border-t border-light-outline dark:border-dark-outline flex flex-col gap-2">
            <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Already received an answer?
            </span>
            <button
              type="button"
              onClick={onGoToReplyMerger}
              className="w-full min-h-[40px] px-4 py-2 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint text-label-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:brightness-95 transition-all"
            >
              <MessageSquarePlus className="w-4 h-4 shrink-0" aria-hidden="true" />
              Go to Replies &amp; paste answer &rarr;
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
