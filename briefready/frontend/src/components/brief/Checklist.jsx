import { useState } from 'react'
import Icon from '../common/Icon'
import Button from '../common/Button'

export default function Checklist({ items, onChange }) {
  const [draft, setDraft] = useState('')
  const done = items.filter((i) => i.done).length

  const toggle = (id) => onChange(items.map((i) => (i.id === id ? { ...i, done: !i.done } : i)))
  const remove = (id) => onChange(items.filter((i) => i.id !== id))
  const add = (e) => {
    e.preventDefault()
    const text = draft.trim()
    if (!text) return
    onChange([...items, { id: `k${Date.now()}`, text, item_id: null, done: false }])
    setDraft('')
  }

  return (
    <section className="paper mt-4 rounded-card px-5 py-4" aria-label="Deliverables checklist">
      <div className="flex items-baseline justify-between">
        <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Deliverables checklist</h3>
        <span className="font-mono text-[12px] text-muted">{done}/{items.length}</span>
      </div>
      <p className="mt-1 text-[13px] text-muted">Built from confirmed items only. Add more as the client replies.</p>

      <ul className="mt-3 divide-y divide-line">
        {items.map((it) => (
          <li key={it.id} className="group flex items-center gap-3 py-2.5">
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
              <input type="checkbox" checked={it.done} onChange={() => toggle(it.id)} className="peer sr-only" />
              <span className="check-box grid h-5 w-5 shrink-0 place-items-center rounded-md border border-line bg-surface transition peer-checked:border-primary peer-checked:bg-primary peer-focus-visible:outline-2 peer-focus-visible:outline-primary">
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="white" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path className="check-draw" d="M20 6 9 17l-5-5" /></svg>
              </span>
              <span className={`text-[14px] leading-6 transition-colors ${it.done ? 'text-muted line-through' : ''}`}>{it.text}</span>
            </label>
            <button type="button" onClick={() => remove(it.id)} aria-label={`Remove ${it.text}`} className="grid h-8 w-8 place-items-center rounded-full text-muted opacity-0 transition hover:bg-ink/5 hover:text-missing-ink focus-visible:opacity-100 group-hover:opacity-100">
              <Icon name="x" size={15} />
            </button>
          </li>
        ))}
        {!items.length && <li className="py-3 text-[13px] italic text-muted">No confirmed deliverables yet.</li>}
      </ul>

      <form onSubmit={add} className="mt-3 flex gap-2">
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a deliverable…" aria-label="New checklist item" className="h-10 min-w-0 flex-1 rounded-full border border-line bg-transparent px-4 text-[14px] focus:border-primary/60 focus:outline-none" />
        <Button type="submit" variant="glass" size="sm" icon="plus" className="h-10">Add</Button>
      </form>
    </section>
  )
}