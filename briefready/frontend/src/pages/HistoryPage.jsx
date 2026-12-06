import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import Button from '../components/common/Button'
import ErrorMessage from '../components/common/ErrorMessage'
import Icon from '../components/common/Icon'
import { PROJECT_TYPE_LABEL } from '../utils/constants'

function MiniRing({ score }) {
  const color = score < 40 ? '#e11d48' : score < 70 ? '#b45309' : '#059669'
  const R = 17, C = 2 * Math.PI * R
  return (
    <div className="relative h-11 w-11 shrink-0" aria-label={`Readiness ${score}`}>
      <svg viewBox="0 0 40 40" className="h-full w-full -rotate-90">
        <circle cx="20" cy="20" r={R} fill="none" stroke="currentColor" strokeOpacity=".14" strokeWidth="4" />
        <circle cx="20" cy="20" r={R} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - score / 100)} />
      </svg>
      <span className="absolute inset-0 grid place-items-center font-mono text-[12px] font-medium">{score}</span>
    </div>
  )
}

export default function HistoryPage() {
  const [state, setState] = useState({ status: 'loading', briefs: [], error: null })
  const [query, setQuery] = useState('')
  const [confirming, setConfirming] = useState(null)
  const [actionError, setActionError] = useState(null)

  const load = useCallback(() => {
    setState((s) => ({ ...s, status: 'loading', error: null }))
    api.listBriefs()
      .then((d) => setState({ status: 'ready', briefs: d.briefs, error: null }))
      .catch((e) => setState({ status: 'error', briefs: [], error: { code: e.code, message: e.message } }))
  }, [])
  useEffect(load, [load])

  const remove = async (id) => {
    setActionError(null)
    try {
      await api.deleteBrief(id)
      setState((s) => ({ ...s, briefs: s.briefs.filter((b) => b.id !== id) }))
      setConfirming(null)
    } catch (e) {
      setActionError({ code: e.code, message: e.message })
    }
  }

  const shown = useMemo(() => state.briefs.filter((b) => b.preview.toLowerCase().includes(query.trim().toLowerCase())), [state.briefs, query])

  return (
    <div className="mx-auto max-w-5xl px-4 pb-16 pt-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold leading-tight tracking-tight">Saved briefs</h1>
          <p className="mt-1 text-[14px] text-muted">Reopen a brief when the client replies. Briefs live in this browser’s guest session.</p>
        </div>
        <div className="glass-panel flex h-11 w-full items-center gap-2 rounded-full px-4 sm:w-72">
          <Icon name="search" size={16} className="text-muted" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search saved messages" aria-label="Search saved briefs" className="min-w-0 flex-1 bg-transparent text-[14px] placeholder:text-muted/70 focus:outline-none" />
        </div>
      </div>

      <div className="mt-6 space-y-3">
        <ErrorMessage error={actionError} />
        {state.status === 'error' && <ErrorMessage error={state.error} onRetry={load} />}
        {state.status === 'loading' && [0, 1, 2].map((i) => <div key={i} className="skeleton-shimmer h-24 rounded-card" />)}

        {state.status === 'ready' && !state.briefs.length && (
          <div className="paper rounded-card p-10 text-center">
            <p className="text-[17px] font-bold">Nothing saved yet</p>
            <p className="mx-auto mt-1 max-w-sm text-[14px] text-muted">Every message you analyse is saved here automatically.</p>
            <Button as={Link} to="/" className="mt-5" icon="arrow-right">Analyse a message</Button>
          </div>
        )}
        {state.status === 'ready' && !!state.briefs.length && !shown.length && <p className="py-8 text-center text-[14px] text-muted">No saved brief matches “{query}”.</p>}

        {shown.map((b) => (
          <article key={b.id} className="paper lift relative flex items-center gap-4 rounded-card border border-line p-4 sm:p-5">
            <MiniRing score={b.readiness_score} />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-[12px] text-muted">
                <span className="rounded-full bg-primary-tint px-2.5 py-0.5 font-semibold text-on-primary-tint">{PROJECT_TYPE_LABEL[b.project_type] || 'General'}</span>
                <span className="inline-flex items-center gap-1"><Icon name="clock" size={13} />{new Date(b.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>
              </p>
              <Link to={`/workspace/${b.id}`} className="mt-1 block truncate text-[15px] font-semibold after:absolute after:inset-0 after:rounded-card">{b.preview}</Link>
            </div>
            <div className="relative z-10 flex shrink-0 items-center gap-1">
              {confirming === b.id ? (
                <>
                  <Button variant="danger" size="sm" onClick={() => remove(b.id)}>Delete</Button>
                  <Button variant="ghost" size="sm" onClick={() => setConfirming(null)}>Cancel</Button>
                </>
              ) : (
                <button type="button" onClick={() => setConfirming(b.id)} aria-label="Delete brief" className="grid h-10 w-10 place-items-center rounded-full text-muted transition hover:bg-missing/10 hover:text-missing-ink active:scale-90">
                  <Icon name="trash" size={17} />
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}