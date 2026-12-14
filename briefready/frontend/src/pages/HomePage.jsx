import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  ClipboardCheck,
  FileEdit,
  GitFork,
  Lock,
  MessageSquareMore,
  MessageSquarePlus,
  Scale,
  SearchCheck,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { checkHealth, getLocalDemoBrief, saveLocalDemoBrief } from '../api/client';
import { ErrorMessage } from '../components/common/ErrorMessage';
import { RequestInput } from '../components/input/RequestInput';
import { useBriefWorkspace } from '../context/briefWorkspaceStore';
import { useAnalysis } from '../hooks/useAnalysis';
import { generateUuid } from '../hooks/useSession';
import { SAMPLE_MESSAGES, buildDemoBriefForText } from '../mocks/samples';
import { computeLiveReadiness, getBriefTitle } from '../utils/highlight';

const ANALYZE_STEPS = [
  'Normalising client wording',
  'Extracting confirmed, unclear & missing items',
  'Verifying every quote against original text',
  'Scoring readiness & generating questions',
];

const DELIVERED_OUTPUTS = [
  {
    Icon: SearchCheck,
    title: 'Quote-verified audit',
    desc: 'Confirmed, unclear, and missing points \u2014 each backed by exact [start, end) offsets.',
  },
  {
    Icon: FileEdit,
    title: 'Zero-assumption brief',
    desc: '6-pillar structured brief where unstated details strictly say "To be confirmed".',
  },
  {
    Icon: ClipboardCheck,
    title: 'Confirmed checklist',
    desc: 'Deliverables extracted only from what the client actually confirmed, never guessed.',
  },
  {
    Icon: MessageSquareMore,
    title: 'Client questions (P1\u2013P5)',
    desc: 'Prioritised plain-English questions ready for 1-click WhatsApp, email, or copy.',
  },
];

const ROUND_THREE_WORKFLOW = [
  {
    Icon: MessageSquarePlus,
    step: 'Step 2 \u00b7 Client Reply Merger',
    title: 'Merge follow-up replies (v1 \u2192 v2)',
    desc: 'Paste the client\u2019s WhatsApp or email reply later. BriefReady extracts verified answers, resolves gaps, and logs every version diff.',
  },
  {
    Icon: Scale,
    step: 'Step 3 \u00b7 Project Insights',
    title: 'Detect conflicts & build blockers',
    desc: 'Catch opposing scope/budget/timeline promises side by side and separate Start Now work from [Blocked] tasks waiting on client assets.',
  },
  {
    Icon: GitFork,
    step: 'Step 4 \u00b7 Sign-Off & Handoff',
    title: 'Freeze SHA-256 baseline & share',
    desc: 'Lock confirmed requirements into an immutable snapshot with a verifiable SHA-256 hash and revocable read-only client share link.',
  },
];

const CHATBOT_VS_BRIEFREADY = [
  {
    dimension: 'Missing scope & page count',
    chatbot: 'Silently invents "5 pages, Stripe checkout, CMS" so the brief sounds finished.',
    briefready: 'Marks every unstated decision as "To be confirmed" and asks before you quote.',
  },
  {
    dimension: 'Vague words & timelines',
    chatbot: 'Turns "clean" and "before Diwali" into confident assumptions and fake dates.',
    briefready: 'Flags subjective wording as Unclear with a specific scope-creep risk reason.',
  },
  {
    dimension: 'Proof & hallucination control',
    chatbot: 'Outputs free-form prose with no link back to what the client actually wrote.',
    briefready: 'Two-stage guardrail: Gemini JSON + deterministic Python substring verifier.',
  },
  {
    dimension: 'Repeatability & workflow',
    chatbot: 'Output drifts every run; leaves you copying prose out of a chat window.',
    briefready: 'Fixed 6-pillar rubric, split-pane quote highlighting, checklist & WhatsApp questions.',
  },
];

/**
 * Landing & Request Composer page (/): explains BriefReady's problem statement,
 * outputs, chatbot comparison, and target users, with direct message analysis.
 * Props: onNotify ((msg: string) => void).
 */
export function HomePage({ onNotify }) {
  const navigate = useNavigate();
  const { analyze } = useAnalysis();
  const { activeBriefId, briefsById } = useBriefWorkspace();
  const activeBrief = activeBriefId ? briefsById[activeBriefId] : null;
  const activeReadiness = activeBrief
    ? computeLiveReadiness(activeBrief) || activeBrief.readiness
    : null;
  const demoPreviewBrief = briefsById.demo || getLocalDemoBrief('demo');
  const demoPreviewReadiness =
    computeLiveReadiness(demoPreviewBrief) ||
    demoPreviewBrief?.readiness || { score: 35, risk_level: 'high', open_decisions: 9 };
  const previewScore = demoPreviewReadiness.score ?? 35;
  const previewRiskLevel =
    demoPreviewReadiness.risk_level ??
    (previewScore < 50 ? 'high' : previewScore < 75 ? 'medium' : 'low');
  const previewOpenDecisions = demoPreviewReadiness.open_decisions ?? 0;
  const previewVerifiedCount = (demoPreviewBrief?.confirmed_items || []).filter(
    (i) => i.verified
  ).length;
  const previewVersion = demoPreviewBrief?.version || 1;
  const previewReplyCount = (demoPreviewBrief?.messages || []).length;
  const previewStroke =
    previewRiskLevel === 'low'
      ? '#059669'
      : previewRiskLevel === 'medium'
      ? '#B45309'
      : '#E11D48';
  const previewDashOffset = +(113.1 * (1 - previewScore / 100)).toFixed(1);
  const previewRiskMeta = {
    high: {
      label: 'High scope risk',
      dot: 'bg-missing',
      text: 'text-missing-text dark:text-missing-highlight',
    },
    medium: {
      label: 'Medium scope risk',
      dot: 'bg-unclear',
      text: 'text-unclear dark:text-unclear-highlight',
    },
    low: {
      label: 'Low scope risk',
      dot: 'bg-confirmed-text',
      text: 'text-confirmed dark:text-confirmed-highlight',
    },
  }[previewRiskLevel] || {
    label: 'High scope risk',
    dot: 'bg-missing',
    text: 'text-missing-text dark:text-missing-highlight',
  };

  const activeRiskLevel =
    activeReadiness?.risk_level ??
    ((activeReadiness?.score ?? 0) < 50
      ? 'high'
      : (activeReadiness?.score ?? 0) < 75
      ? 'medium'
      : 'low');
  const activeRiskMeta = {
    high: {
      label: 'High scope risk',
      dot: 'bg-missing',
      pill: 'bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight border-missing/30',
    },
    medium: {
      label: 'Medium scope risk',
      dot: 'bg-unclear',
      pill: 'bg-unclear-tint dark:bg-dark-surface-muted text-unclear dark:text-unclear-highlight border-unclear/30',
    },
    low: {
      label: 'Low scope risk',
      dot: 'bg-confirmed-text',
      pill: 'bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight border-confirmed-text/30',
    },
  }[activeRiskLevel] || {
    label: 'High scope risk',
    dot: 'bg-missing',
    pill: 'bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight border-missing/30',
  };

  const [message, setMessage] = useState(SAMPLE_MESSAGES[0].text);
  const [projectType, setProjectType] = useState(SAMPLE_MESSAGES[0].projectType);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [analyzeError, setAnalyzeError] = useState(null);
  const [apiHealthy, setApiHealthy] = useState(null);
  const abortRef = useRef(null);
  const errorBannerRef = useRef(null);
  const idempotencyRef = useRef({ signature: null, key: null });

  useEffect(() => {
    let active = true;
    checkHealth().then((ok) => {
      if (active) setApiHealthy(ok);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (analyzeError && errorBannerRef.current) {
      errorBannerRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [analyzeError]);

  const handleRunAnalysis = async (trimmedText, selectedType) => {
    // Prevent concurrent submissions, including keyboard shortcuts.
    if (abortRef.current) return;

    setAnalyzeError(null);
    setIsAnalyzing(true);
    setActiveStep(0);

    const controller = new AbortController();
    abortRef.current = controller;

    const signature = `${selectedType}::${trimmedText}`;
    if (idempotencyRef.current.signature !== signature || !idempotencyRef.current.key) {
      idempotencyRef.current = { signature, key: generateUuid() };
    }
    const requestKey = idempotencyRef.current.key;

    const t1 = setTimeout(() => setActiveStep(1), 400);
    const t2 = setTimeout(() => setActiveStep(2), 950);

    try {
      const brief = await analyze(trimmedText, selectedType, controller.signal, requestKey);
      if (brief && brief.id) {
        idempotencyRef.current = { signature: null, key: null };
        setActiveStep(3);
        onNotify?.('Brief verified & saved');
        navigate(`/workspace/${encodeURIComponent(brief.id)}`, { state: { brief } });
      }
    } catch (err) {
      if (
        err?.status >= 400 &&
        err?.status < 500 &&
        err?.code !== 'REQUEST_IN_PROGRESS'
      ) {
        // Retain the request key when the outcome is uncertain.
        idempotencyRef.current = { signature: null, key: null };
      }
      if (err?.name !== 'AbortError') {
        setAnalyzeError(err);
      }
    } finally {
      clearTimeout(t1);
      clearTimeout(t2);
      setIsAnalyzing(false);
      abortRef.current = null;
    }
  };

  const handleUseDemoFallback = () => {
    const demoBrief = buildDemoBriefForText(message, projectType);
    saveLocalDemoBrief(demoBrief);
    setAnalyzeError(null);
    onNotify?.('Opened simulated demo workspace — no live AI analysis');
    navigate(`/workspace/${encodeURIComponent(demoBrief.id)}`, { state: { brief: demoBrief } });
  };

  return (
    <main className="relative z-10 max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 md:pt-8 pb-32 md:pb-12">
      {/* Two-Column Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center mb-10">
        <div className="lg:col-span-6 xl:col-span-7 flex flex-col gap-4">
          <div className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-full liquid-glass text-light-on-surface-muted dark:text-dark-on-surface-muted">
            <ShieldCheck className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
            <span className="text-label-sm">Evidence-grounded scope auditor</span>
          </div>

          <h1 className="font-display text-display-lg-mobile md:text-display-lg text-light-on-background dark:text-dark-on-background text-balance">
            Know <span className="hero-sweep">exactly what your client asked</span> for, before you
            quote.
          </h1>

          <p className="text-body-lg text-light-on-surface-muted dark:text-dark-on-surface-muted max-w-prose text-pretty">
            Paste a messy WhatsApp, email, or Slack request. BriefReady separates{' '}
            <strong className="text-confirmed dark:text-confirmed-highlight font-semibold">
              confirmed quotes
            </strong>{' '}
            from{' '}
            <strong className="text-unclear dark:text-unclear-highlight font-semibold">
              vague wording
            </strong>{' '}
            and{' '}
            <strong className="text-missing-text dark:text-missing-highlight font-semibold">
              missing decisions
            </strong>{' '}
            &mdash; without ever inventing page counts, timelines, or budgets.
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <a
              href="#composer"
              className="liquid-glass-primary min-h-[44px] px-6 py-2 rounded-full text-light-on-primary dark:text-dark-on-primary text-label-lg inline-flex items-center gap-2 hover:scale-[1.02] active:scale-95 transition-transform"
            >
              Start scoping a message
            </a>
            <Link
              to="/workspace/demo"
              className="liquid-glass min-h-[44px] px-6 py-2 rounded-full text-light-on-surface dark:text-dark-on-surface text-label-lg inline-flex items-center gap-2 hover:scale-[1.02] active:scale-95 transition-transform"
            >
              Inspect live workspace demo &rarr;
            </Link>
          </div>
        </div>

        {/* Non-overlapping Interactive Preview Card (synced with workspace demo score, responsive on all screens) */}
        <div className="lg:col-span-6 xl:col-span-5">
          <div
            onClick={() => navigate('/workspace/demo')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                navigate('/workspace/demo');
              }
            }}
            className="float-preview paper-card bg-light-paper dark:bg-dark-paper border border-light-outline dark:border-dark-outline rounded-xl p-4 sm:p-6 flex flex-col gap-3 sm:gap-4 cursor-pointer hover:ring-2 hover:ring-light-primary/40 transition-all"
            title="Open interactive Sweet Crumbs workspace"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 sm:pb-3 border-b border-light-outline dark:border-dark-outline">
              <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Sweet Crumbs &middot; Sample{previewVersion > 1 ? ` (v${previewVersion})` : ' audit'}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight text-label-sm">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                {previewVerifiedCount} quotes verified
              </span>
            </div>

            <p className="font-mono text-xs sm:text-mono-md text-light-on-surface dark:text-dark-on-surface leading-relaxed">
              &ldquo;Hey! Need a <span className="mark-amber">clean</span>,{' '}
              <span className="mark-green">mobile-friendly</span> website for{' '}
              <span className="mark-green">my bakery &apos;Sweet Crumbs&apos;</span>{' '}
              <span className="mark-amber">before Diwali</span>. Customers should be able to{' '}
              <span className="mark-green">see our menu</span> and{' '}
              <span className="mark-amber">order cakes easily</span>.&rdquo;
            </p>
            {previewReplyCount > 0 && (
              <p className="text-label-sm text-light-primary dark:text-dark-primary">
                + {previewReplyCount} follow-up repl{previewReplyCount === 1 ? 'y' : 'ies'} merged
              </p>
            )}

            <div className="pt-2.5 sm:pt-3 border-t border-light-outline dark:border-dark-outline flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="relative w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center shrink-0">
                  <svg className="w-11 h-11 sm:w-12 sm:h-12 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
                    <circle
                      cx="22"
                      cy="22"
                      r="18"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="4"
                      className="text-light-outline dark:text-dark-outline"
                    />
                    <circle
                      cx="22"
                      cy="22"
                      r="18"
                      fill="none"
                      stroke={previewStroke}
                      strokeWidth="4"
                      strokeDasharray="113.1"
                      strokeDashoffset={previewDashOffset}
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="absolute font-headline text-label-sm text-light-on-surface dark:text-dark-on-surface tabular-nums">
                    {previewScore}
                  </span>
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-full ${previewRiskMeta.dot}`} />
                    <span className={`text-label-lg ${previewRiskMeta.text}`}>
                      {previewRiskMeta.label}
                    </span>
                  </div>
                  <p className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                    {previewOpenDecisions} open decision{previewOpenDecisions === 1 ? '' : 's'}
                  </p>
                </div>
              </div>

              <span className="text-label-sm font-semibold text-light-primary dark:text-dark-primary">
                Open workspace &rarr;
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Main Composer OR Analyzing Scan View */}
      <section id="composer" className="mb-12 scroll-mt-24">
        {isAnalyzing ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start fade-slide-up">
            <div className="lg:col-span-7 bg-light-paper dark:bg-dark-paper border border-light-outline dark:border-dark-outline rounded-lg p-4 sm:p-6 relative overflow-hidden shadow-md">
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-light-outline dark:border-dark-outline">
                <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  Original message &middot; Verifying quotes
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
                  {Array.from(message.trim()).length} chars
                </span>
              </div>
              <div aria-hidden="true" className="scan-line absolute left-0 right-0 h-1 z-20 pointer-events-none" />
              <div className="font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface leading-loose relative z-10 whitespace-pre-wrap">
                {message}
              </div>
            </div>

            <aside className="lg:col-span-5 liquid-glass rounded-xl p-6 flex flex-col gap-4">
              <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                Auditing client scope
              </h2>
              <ol className="flex flex-col gap-3">
                {ANALYZE_STEPS.map((label, idx) => {
                  const done = idx < activeStep;
                  const current = idx === activeStep;
                  return (
                    <li key={label} className="flex items-center gap-3">
                      {done ? (
                        <span className="w-7 h-7 rounded-full bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed-text flex items-center justify-center shrink-0">
                          &#10003;
                        </span>
                      ) : current ? (
                        <span className="w-7 h-7 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint flex items-center justify-center shrink-0">
                          <span className="w-2.5 h-2.5 rounded-full bg-light-primary dark:bg-dark-primary animate-pulse" />
                        </span>
                      ) : (
                        <span className="w-7 h-7 rounded-full border border-light-outline dark:border-dark-outline flex items-center justify-center shrink-0">
                          <span className="w-2 h-2 rounded-full bg-light-on-surface-muted dark:bg-dark-on-surface-muted" />
                        </span>
                      )}
                      <span
                        className={
                          current
                            ? 'text-label-lg text-light-on-surface dark:text-dark-on-surface'
                            : 'text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted'
                        }
                      >
                        {label}
                      </span>
                    </li>
                  );
                })}
              </ol>
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="liquid-glass min-h-[44px] px-4 py-2 rounded-full text-label-lg self-start cursor-pointer"
              >
                Cancel
              </button>
              <p className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Usually takes 3&ndash;15 seconds (up to 30s if the server is waking up).
              </p>
            </aside>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {analyzeError && (
              <div ref={errorBannerRef} className="scroll-mt-24">
                <ErrorMessage
                  error={analyzeError}
                  onRetry={() => handleRunAnalysis(message.trim(), projectType)}
                  onBack={() => setAnalyzeError(null)}
                  onUseDemo={handleUseDemoFallback}
                />
              </div>
            )}

            {activeBrief && activeBrief.id !== 'demo' && activeReadiness && (
              <div className="liquid-glass rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-label-sm font-semibold shrink-0 ${activeRiskMeta.pill}`}
                  >
                    <span className={`w-2 h-2 rounded-full ${activeRiskMeta.dot}`} />
                    <span>{activeRiskMeta.label}</span>
                  </span>
                  <div className="min-w-0">
                    <p className="text-label-lg text-light-on-surface dark:text-dark-on-surface truncate">
                      {getBriefTitle(activeBrief)}
                    </p>
                    <p className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
                      Readiness {activeReadiness.score}/100 &middot;{' '}
                      {activeReadiness.open_decisions} open decision
                      {activeReadiness.open_decisions === 1 ? '' : 's'}
                    </p>
                  </div>
                </div>
                <Link
                  to={`/workspace/${encodeURIComponent(activeBrief.id)}`}
                  className="liquid-glass min-h-[38px] px-4 py-1.5 rounded-full text-label-sm font-semibold text-light-primary dark:text-dark-primary inline-flex items-center justify-center whitespace-nowrap hover:underline self-start sm:self-auto"
                >
                  Open current workspace &rarr;
                </Link>
              </div>
            )}

            <RequestInput
              message={message}
              projectType={projectType}
              isSubmitting={isAnalyzing}
              apiHealthy={apiHealthy}
              onMessageChange={setMessage}
              onProjectTypeChange={setProjectType}
              onSubmit={handleRunAnalysis}
              onNotify={onNotify}
            />
          </div>
        )}
      </section>

      {/* What 1 analysis delivers */}
      <section className="mb-12">
        <div className="mb-4">
          <h2 className="font-headline text-headline-md text-light-on-background dark:text-dark-on-background mb-1">
            What every audit delivers
          </h2>
          <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted max-w-2xl">
            One pasted client message produces four structured outputs in a side-by-side workspace
            &mdash; so you never quote on assumptions.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {DELIVERED_OUTPUTS.map(({ Icon, title, desc }) => (
            <div key={title} className="liquid-glass interactive-card rounded-lg p-4 sm:p-6 flex flex-col gap-2">
              <span className="w-10 h-10 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-primary dark:text-dark-primary flex items-center justify-center">
                <Icon className="w-5 h-5" aria-hidden="true" />
              </span>
              <h3 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
                {title}
              </h3>
              <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                {desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Round 3 Full Lifecycle: Reply Merger -> Insights -> Freeze & Share */}
      <section className="mb-12">
        <div className="mb-4">
          <h2 className="font-headline text-headline-md text-light-on-background dark:text-dark-on-background mb-1">
            Stay protected from follow-up reply to final sign-off
          </h2>
          <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted max-w-2xl">
            After the first audit, BriefReady helps you clarify open gaps, spot risky scope
            clashes, and freeze a tamper-evident baseline before coding begins.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {ROUND_THREE_WORKFLOW.map(({ Icon, step, title, desc }) => (
            <div key={title} className="liquid-glass interactive-card rounded-lg p-5 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="w-9 h-9 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="text-label-sm font-semibold text-light-primary dark:text-dark-primary">
                  {step}
                </span>
              </div>
              <h3 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface mt-1">
                {title}
              </h3>
              <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                {desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Expanded Comparison: Why BriefReady instead of a general chatbot? */}
      <section className="mb-12">
        <div className="mb-4">
          <h2 className="font-headline text-headline-md text-light-on-background dark:text-dark-on-background mb-1">
            Why not just ask a general chatbot?
          </h2>
          <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted max-w-2xl">
            General chatbots are built to sound helpful &mdash; so when a client sends a 3-line
            message, they invent missing scope. BriefReady is built as a restraint-first scope
            auditor.
          </p>
        </div>

        <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-xl overflow-hidden shadow-sm">
          <div className="grid grid-cols-1 md:grid-cols-12 border-b border-light-outline dark:border-dark-outline bg-light-surface-muted/60 dark:bg-dark-surface-muted/60 px-4 py-3 text-label-sm font-semibold">
            <div className="md:col-span-3 text-light-on-surface-muted dark:text-dark-on-surface-muted">
              What matters before quoting
            </div>
            <div className="hidden md:flex md:col-span-4 items-center gap-1.5 text-missing-text dark:text-missing-highlight">
              <span className="w-2 h-2 rounded-full bg-missing" />
              Typical AI chatbot (e.g. ChatGPT)
            </div>
            <div className="hidden md:flex md:col-span-5 items-center gap-1.5 text-confirmed dark:text-confirmed-highlight">
              <span className="w-2 h-2 rounded-full bg-confirmed-text" />
              BriefReady
            </div>
          </div>

          <div className="divide-y divide-light-outline dark:divide-dark-outline">
            {CHATBOT_VS_BRIEFREADY.map((row) => (
              <div key={row.dimension} className="grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-4 px-4 py-4 items-start">
                <div className="md:col-span-3 font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                  {row.dimension}
                </div>
                <div className="md:col-span-4 text-body-md text-missing-text dark:text-missing-highlight bg-missing-tint/50 dark:bg-dark-surface-muted/70 rounded-md px-3 py-2 border border-dashed border-missing/40">
                  <span className="md:hidden block text-label-sm font-semibold mb-1">
                    Typical AI chatbot (e.g. ChatGPT):
                  </span>
                  {row.chatbot}
                </div>
                <div className="md:col-span-5 text-body-md text-light-on-surface dark:text-dark-on-surface bg-confirmed-tint/50 dark:bg-dark-surface-muted/70 rounded-md px-3 py-2 border border-confirmed-text/30">
                  <span className="md:hidden block text-label-sm font-semibold text-confirmed dark:text-confirmed-highlight mb-1">
                    BriefReady:
                  </span>
                  {row.briefready}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Target Users Strip */}
      <section className="liquid-glass rounded-xl p-6 sm:p-8 mb-8">
        <div className="flex items-center gap-2 mb-4">
          <Users className="w-5 h-5 text-ocean dark:text-ocean-light" aria-hidden="true" />
          <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            Built for the 10 minutes before you send a quote
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface mb-1">
              Solo freelancers
            </h3>
            <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Catch hidden scope behind words like &ldquo;simple&rdquo; or &ldquo;ASAP&rdquo; before
              quoting a fixed fee.
            </p>
          </div>
          <div>
            <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface mb-1">
              Small studios &amp; agencies
            </h3>
            <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Give developers the client&apos;s exact words pinned beside the brief so nothing gets
              lost in handoffs.
            </p>
          </div>
          <div>
            <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface mb-1">
              Early-career &amp; student builders
            </h3>
            <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              See standard decisions you didn&apos;t know to ask &mdash; like domain ownership,
              content supply, and revision caps.
            </p>
          </div>
        </div>
      </section>

      <footer className="border-t border-light-outline dark:border-dark-outline pt-6 pb-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
        <div className="flex flex-wrap items-center gap-2">
          <span>Team Brainy Fools &middot; BriefReady</span>
          {apiHealthy !== null && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted">
              <span
                className={`w-2 h-2 rounded-full ${
                  apiHealthy ? 'bg-confirmed-text' : 'bg-unclear'
                }`}
              />
              {apiHealthy ? 'API connected' : 'Demo mode ready'}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Link to="/workspace/demo" className="hover:text-light-on-surface dark:hover:text-dark-on-surface">
            Interactive Demo
          </Link>
          <Link to="/history" className="hover:text-light-on-surface dark:hover:text-dark-on-surface">
            Saved Briefs
          </Link>
          <Link to="/how-it-works" className="hover:text-light-on-surface dark:hover:text-dark-on-surface">
            Verification &amp; Privacy
          </Link>
          <span className="font-semibold text-light-on-surface dark:text-dark-on-surface">
            Never invents. Always quotes.
          </span>
        </div>
      </footer>
    </main>
  );
}
