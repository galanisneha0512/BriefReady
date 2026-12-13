import { groupBriefFieldsByCategory } from '../../utils/exportBrief';
import { PROJECT_TYPE_LABELS, getBriefTitle } from '../../utils/highlight';

/**
 * Clean A4-friendly print view rendered only inside @media print when saving as PDF.
 * Props: brief (Brief), liveReadiness ({ score, risk_level, open_decisions }).
 */
export function PrintableBrief({ brief, liveReadiness }) {
  if (!brief) return null;

  const title = getBriefTitle(brief);
  const projectLabel = PROJECT_TYPE_LABELS[brief.project_type] || brief.project_type;
  const groups = groupBriefFieldsByCategory(brief.editable_brief);
  const readiness = liveReadiness || brief.readiness || { score: 0, risk_level: 'high', open_decisions: 0 };

  return (
    <article className="hidden print:block print-only text-[#14171F] bg-white p-2 space-y-6">
      <header className="border-b-2 border-[#14171F] pb-4 flex items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-widest text-[#5B6270] font-semibold">
            BriefReady &middot; Evidence-Grounded Project Brief
          </p>
          <h1 className="text-2xl font-bold mt-1">{title}</h1>
          <p className="text-sm text-[#5B6270] mt-1">Project type: {projectLabel}</p>
        </div>
        <div className="text-right">
          <p className="text-lg font-bold">
            Readiness: {readiness.score}/100 ({readiness.risk_level} risk)
          </p>
          <p className="text-xs text-[#5B6270]">
            {readiness.open_decisions} open decision{readiness.open_decisions === 1 ? '' : 's'}
          </p>
        </div>
      </header>

      <section className="border border-[#E8E4DC] rounded p-4 bg-[#FFFDF8]">
        <h2 className="text-xs uppercase tracking-wider text-[#5B6270] font-bold mb-2">
          Original Client Message (Normalised)
        </h2>
        <p className="font-mono text-xs whitespace-pre-wrap leading-relaxed">&ldquo;{brief.raw_text}&rdquo;</p>
        {brief.messages?.length > 0 && (
          <div className="mt-3 pt-3 border-t border-[#E8E4DC] space-y-2">
            {brief.messages.map((msg, idx) => (
              <div key={msg.id}>
                <p className="text-xs uppercase tracking-wider text-[#5B6270] font-bold mb-1">
                  Follow-up Reply #{idx + 1}
                </p>
                <p className="font-mono text-xs whitespace-pre-wrap leading-relaxed">
                  &ldquo;{msg.raw_text}&rdquo;
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-bold border-b border-[#E8E4DC] pb-1">
          Structured Scope Brief (Zero Assumptions)
        </h2>
        <div className="grid grid-cols-2 gap-4">
          {groups.map((group) => (
            <div key={group.category} className="border border-[#E8E4DC] rounded p-3">
              <h3 className="text-xs uppercase tracking-wider text-[#5B6270] font-bold mb-2">
                {group.title}
              </h3>
              <ul className="space-y-1.5 text-sm">
                {group.fields.map((f) => (
                  <li key={f.key}>
                    <span className="font-semibold">{f.label}:</span>{' '}
                    <span className={f.value === 'To be confirmed' ? 'italic text-[#5B6270]' : ''}>
                      {f.value}
                    </span>
                    {f.edited ? ' (edited)' : ''}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {brief.checklist?.length > 0 && (
        <section>
          <h2 className="text-lg font-bold border-b border-[#E8E4DC] pb-1 mb-2">
            Confirmed Deliverables Checklist
          </h2>
          <ul className="space-y-1 text-sm">
            {brief.checklist.map((entry) => (
              <li key={entry.id}>
                [{entry.done ? 'x' : ' '}] {entry.text}
              </li>
            ))}
          </ul>
        </section>
      )}

      {brief.client_questions?.length > 0 && (
        <section>
          <h2 className="text-lg font-bold border-b border-[#E8E4DC] pb-1 mb-2">
            Clarifying Questions for Client
          </h2>
          <ol className="list-decimal pl-5 space-y-1 text-sm">
            {brief.client_questions.map((q) => (
              <li key={q.id}>{q.text}</li>
            ))}
          </ol>
        </section>
      )}

      <footer className="border-t border-[#E8E4DC] pt-3 text-xs text-[#5B6270] flex justify-between">
        <span>Generated with BriefReady &mdash; Never invents. Always quotes.</span>
        <span>
          {(brief.confirmed_items || []).length} verified quotes &middot;{' '}
          {(brief.unverified_items || []).length} blocked
        </span>
      </footer>
    </article>
  );
}
