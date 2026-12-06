import { useState } from 'react'
import Button from '../common/Button'
import { copyToClipboard } from '../../utils/exportBrief'

export default function QuestionList({ questions, onChange, labelFor }) {
  const [copied, setCopied] = useState(null)
  const sorted = [...questions].sort((a, b) => a.priority - b.priority)

  const setText = (id, text) => onChange(questions.map((q) => (q.id === id ? { ...q, text } : q)))
  const copyOne = async (q) => {
    if (await copyToClipboard(q.text)) {
      setCopied(q.id)
      setTimeout(() => setCopied(null), 1600)
    }
  }

  if (!sorted.length) return <p className="paper rounded-card p-5 text-[14px] text-muted">No questions were generated for this message.</p>

  return (
    <div>
      <p className="mb-4 text-[13px] text-muted">Ordered by how much each answer changes your quote. Edit the wording before you send. Edits to questions are kept on this page only.</p>
      <ol className="space-y-3">
        {sorted.map((q) => (
          <li key={q.id} className="paper rounded-card p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="grid h-6 min-w-6 place-items-center rounded-full bg-primary-tint px-1.5 font-mono text-[11px] font-medium text-on-primary-tint">P{q.priority}</span>
                {labelFor?.(q.item_id) && <span className="text-[12px] text-muted">About: <span className="font-semibold text-ink">{labelFor(q.item_id)}</span></span>}
              </div>
              <Button variant="ghost" size="sm" icon={copied === q.id ? 'check' : 'copy'} onClick={() => copyOne(q)}>{copied === q.id ? 'Copied' : 'Copy'}</Button>
            </div>
            <label htmlFor={`q-${q.id}`} className="sr-only">Question {q.priority}</label>
            <textarea id={`q-${q.id}`} value={q.text} rows={2} onChange={(e) => setText(q.id, e.target.value)}
              className="mt-2 block w-full resize-y rounded-xl border border-line bg-transparent px-3 py-2 text-[14px] leading-6 focus:border-primary/60 focus:outline-none" />
          </li>
        ))}
      </ol>
    </div>
  )
}