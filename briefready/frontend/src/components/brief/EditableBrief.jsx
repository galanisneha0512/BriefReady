import { useLayoutEffect, useMemo, useRef } from 'react'
import Icon from '../common/Icon'
import { STATUS_META, TO_BE_CONFIRMED } from '../../utils/constants'
import { groupBrief } from '../../utils/exportBrief'

function FieldRow({ field, onChange, onReset }) {
  const ref = useRef(null)
  const tbc = field.value === TO_BE_CONFIRMED
  const meta = STATUS_META[field.status]

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [field.value])

  return (
    <div className="grid gap-1.5 py-3 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-4">
      <label htmlFor={`f-${field.key}`} className="flex items-start gap-2 pt-2 text-[13px] font-semibold">
        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${meta.dot}`} title={meta.label} />
        {field.label}
      </label>
      <div className="min-w-0">
        <div className="flex items-start gap-2">
          <textarea
            id={`f-${field.key}`} ref={ref} rows={1} value={field.value}
            onChange={(e) => onChange(field.key, e.target.value)}
            onFocus={(e) => tbc && e.target.select()}
            className={`block w-full resize-none rounded-xl border bg-transparent px-3 py-2 text-[14px] leading-6 transition-colors focus:border-primary/60 focus:outline-none ${tbc ? 'border-dashed border-line italic text-muted' : 'border-line text-ink'}`}
          />
          {field.edited && field.status !== 'confirmed' && (
            <button type="button" onClick={() => onReset(field.key)} title="Back to To be confirmed" aria-label={`Reset ${field.label}`} className="mt-1.5 grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted transition hover:bg-ink/5 hover:text-ink active:scale-90">
              <Icon name="reset" size={15} />
            </button>
          )}
        </div>
        {field.edited && <p className="mt-1 pl-1 text-[11px] font-semibold text-primary">Edited by you</p>}
      </div>
    </div>
  )
}

export default function EditableBrief({ brief, onChange }) {
  const groups = useMemo(() => groupBrief(brief), [brief])
  const all = Object.values(brief)
  const filled = all.filter((f) => f.value !== TO_BE_CONFIRMED).length

  const setValue = (key, value) => {
    const f = brief[key]
    const empty = value.trim() === ''
    // Un-edited, non-confirmed fields may only say "To be confirmed" (schema rule).
    const next = empty ? { ...f, value: TO_BE_CONFIRMED, edited: false } : { ...f, value, edited: true }
    onChange({ ...brief, [key]: next })
  }
  const reset = (key) => onChange({ ...brief, [key]: { ...brief[key], value: TO_BE_CONFIRMED, edited: false } })

  return (
    <div>
      <div className="mb-4 flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/10">
          <div className="h-full rounded-full bg-primary transition-[width] duration-[420ms] ease-out" style={{ width: `${all.length ? (filled / all.length) * 100 : 0}%` }} />
        </div>
        <p className="font-mono text-[12px] text-muted">{filled}/{all.length} filled</p>
      </div>
      <p className="mb-4 text-[13px] text-muted">Only what the client said is filled in. Everything else stays “To be confirmed” until you type it.</p>

      <div className="space-y-4">
        {groups.map((g) => (
          <section key={g.category} className="paper rounded-card px-5 py-4" aria-label={g.title}>
            <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">{g.title}</h3>
            <div className="divide-y divide-line">
              {g.fields.map((f) => <FieldRow key={f.key} field={f} onChange={setValue} onReset={reset} />)}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}