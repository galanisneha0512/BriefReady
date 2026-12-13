import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  CircleDashed,
  GitFork,
  HelpCircle,
  Lock,
  MessageSquarePlus,
  Scale,
  ShieldCheck,
} from 'lucide-react';

const RUBRIC_WEIGHTS = [
  { pillar: 'Functional Scope', weight: '25%', note: 'Features & how key actions work' },
  { pillar: 'Deliverables', weight: '20%', note: 'Pages/screens, design style, revisions' },
  { pillar: 'Timeline', weight: '20%', note: 'Exact launch date & client review window' },
  { pillar: 'Budget', weight: '15%', note: 'Range & payment terms' },
  { pillar: 'Assets & Hosting', weight: '15%', note: 'Content supplier, domain, ownership' },
  { pillar: 'Identity', weight: '5%', note: 'Brand name & target audience' },
];

/**
 * Technical transparency & verification guide (/how-it-works).
 * Covers status definitions, two-stage anti-hallucination verification, scoring formula, and privacy.
 */
export function HowItWorksPage() {
  return (
    <main className="relative z-10 max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-32 md:pb-12 flex flex-col gap-12">
      <section>
        <h1 className="font-headline text-headline-md sm:text-headline-lg text-light-on-background dark:text-dark-on-background mb-2 text-balance">
          How BriefReady verifies every claim
        </h1>
        <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted max-w-prose">
          Most AI tools fill silence with guesses. BriefReady pairs structured extraction with
          deterministic Python substring verification so every highlight maps to real client words.
        </p>
      </section>

      {/* 3 Core Buckets */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <article className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline border-l-4 border-l-confirmed-text rounded-lg p-6 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-confirmed-text" aria-hidden="true" />
            <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
              Confirmed
            </h2>
          </div>
          <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
            Stated specifically enough that two builders read it the same way. Must carry a verbatim
            quote.
          </p>
          <div className="bg-confirmed-tint dark:bg-dark-surface-muted rounded-md p-3">
            <code className="font-mono text-mono-sm text-confirmed dark:text-confirmed-highlight">
              &ldquo;mobile-friendly&rdquo;
            </code>
          </div>
        </article>

        <article className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline border-l-4 border-l-unclear rounded-lg p-6 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-unclear" aria-hidden="true" />
            <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
              Unclear
            </h2>
          </div>
          <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
            Mentioned, but subjective or unbuffered (&ldquo;clean&rdquo;, &ldquo;ASAP&rdquo;,
            &ldquo;before Diwali&rdquo;). Shown with a risk reason.
          </p>
          <div className="bg-unclear-tint dark:bg-dark-surface-muted rounded-md p-3">
            <code className="font-mono text-mono-sm text-unclear dark:text-unclear-highlight">
              &ldquo;before Diwali&rdquo;
            </code>
          </div>
        </article>

        <article className="bg-light-surface dark:bg-dark-surface border border-dashed border-missing rounded-lg p-6 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <CircleDashed className="w-5 h-5 text-missing" aria-hidden="true" />
            <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
              Missing
            </h2>
          </div>
          <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
            An essential rubric decision the message never touches. Locked as &ldquo;To be
            confirmed&rdquo; until you edit it.
          </p>
          <div className="border border-dashed border-missing bg-missing-tint dark:bg-dark-surface-muted rounded-md p-3">
            <span className="text-body-md text-missing-text dark:text-missing-highlight">
              Domain &amp; hosting: To be confirmed
            </span>
          </div>
        </article>
      </section>

      {/* Two-Stage Anti-Hallucination Pipeline */}
      <section className="liquid-glass rounded-xl p-6">
        <div className="flex items-center gap-2 mb-4">
          <ShieldCheck className="w-5 h-5 text-light-primary dark:text-dark-primary" aria-hidden="true" />
          <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            Two-stage quote verification
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="liquid-glass rounded-lg p-4">
            <span className="text-label-sm text-light-primary dark:text-dark-primary">Stage 1</span>
            <h3 className="font-headline text-headline-sm mt-1 mb-1">Constrained extraction</h3>
            <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Gemini runs at temperature 0.0 against a strict JSON schema and six-pillar rubric.
            </p>
          </div>
          <div className="liquid-glass rounded-lg p-4">
            <span className="text-label-sm text-light-primary dark:text-dark-primary">Stage 2</span>
            <h3 className="font-headline text-headline-sm mt-1 mb-1">Python substring check</h3>
            <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Code verifies every quote inside the normalised message and computes exact{' '}
              <code className="font-mono text-mono-sm">[start, end)</code> offsets.
            </p>
          </div>
          <div className="liquid-glass rounded-lg p-4">
            <span className="text-label-sm text-unverified">Guardrail</span>
            <h3 className="font-headline text-headline-sm mt-1 mb-1">Unverified flag</h3>
            <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Any quote not found verbatim is blocked from evidence and surfaced in{' '}
              <span className="text-unverified font-semibold">unverified items</span>.
            </p>
          </div>
        </div>
      </section>

      {/* Deterministic Readiness Rubric */}
      <section className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-xl p-6">
        <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface mb-2">
          Readiness score formula (0&ndash;100)
        </h2>
        <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted mb-4">
          Computed deterministically in code &mdash; never guessed by an LLM. Confirmed items earn
          full credit, unclear hints earn 0.25 credit, and missing or unverified items earn zero.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {RUBRIC_WEIGHTS.map((row) => (
            <div
              key={row.pillar}
              className="p-3.5 rounded-lg border border-light-outline dark:border-dark-outline flex flex-col gap-1.5"
            >
              <div className="flex items-center justify-between">
                <span className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                  {row.pillar}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint font-mono text-mono-sm">
                  {row.weight}
                </span>
              </div>
              <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                {row.note}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Round 3 Capabilities: Reply Merger, Insights & Freeze */}
      <section className="liquid-glass rounded-xl p-6">
        <div className="flex items-center gap-2 mb-4">
          <GitFork className="w-5 h-5 text-light-primary dark:text-dark-primary" aria-hidden="true" />
          <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            Multi-turn clarification, planning &amp; sign-off
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="liquid-glass rounded-lg p-4 flex flex-col gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-label-sm text-light-primary dark:text-dark-primary">
              <MessageSquarePlus className="w-4 h-4" aria-hidden="true" />
              Reply Merger
            </span>
            <h3 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
              Versioned client follow-ups
            </h3>
            <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Paste follow-up WhatsApp or email replies in Evolution. Only verified answers promote
              gaps across <code className="font-mono text-mono-sm">v1 &rarr; v2 &rarr; v3</code>{' '}
              snapshots.
            </p>
          </div>
          <div className="liquid-glass rounded-lg p-4 flex flex-col gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-label-sm text-light-primary dark:text-dark-primary">
              <Scale className="w-4 h-4" aria-hidden="true" />
              Project Insights
            </span>
            <h3 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
              Conflicts &amp; blocker DAG
            </h3>
            <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Detects opposing scope, budget, or timeline claims side by side, then sequences
              verified build phases separating ready vs. client-blocked work.
            </p>
          </div>
          <div className="liquid-glass rounded-lg p-4 flex flex-col gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-label-sm text-confirmed dark:text-confirmed-highlight">
              <Lock className="w-4 h-4" aria-hidden="true" />
              Sign-Off &amp; Share
            </span>
            <h3 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
              SHA-256 frozen baseline
            </h3>
            <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Lock approved scope with a SHA-256 digest and share an expiring read-only URL, guarded
              by <code className="font-mono text-mono-sm">If-Match</code> concurrency checks.
            </p>
          </div>
        </div>
      </section>

      {/* Privacy */}
      <section className="liquid-glass rounded-xl p-6 flex items-start gap-4">
        <div className="w-11 h-11 rounded-full bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed-text flex items-center justify-center shrink-0">
          <Lock className="w-5 h-5" aria-hidden="true" />
        </div>
        <div>
          <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface mb-1">
            Guest-first privacy &amp; control
          </h2>
          <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
            No sign-up or inbox access required. Briefs are scoped to your browser&apos;s random{' '}
            <code className="font-mono text-mono-sm">X-Session-Id</code> UUID, client messages are
            wrapped in anti-prompt-injection delimiters, and nothing is ever sent to clients unless
            you explicitly copy or share it.
          </p>
        </div>
      </section>

      <div className="flex justify-end">
        <Link
          to="/"
          className="liquid-glass-primary min-h-[44px] px-6 py-2 rounded-full text-light-on-primary dark:text-dark-on-primary text-label-lg inline-flex items-center"
        >
          Analyze a client message
        </Link>
      </div>
    </main>
  );
}
