import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import mock from "../mocks/analyzeResponse.json";
import { useAnalysis } from "../hooks/useAnalysis";
import Button from "../components/common/Button";
import ErrorMessage from "../components/common/ErrorMessage";
import Icon from "../components/common/Icon";
import Reveal from "../components/common/Reveal";
import Spinner from "../components/common/Spinner";
import ProjectTypeSelect from "../components/input/ProjectTypeSelect";
import RequestInput from "../components/input/RequestInput";
import ReadinessBadge from "../components/workspace/ReadinessBadge";
import { buildSegments } from "../utils/highlight";
import { MAX_RAW_TEXT_CHARS } from "../utils/constants";

/* ---------------- content ---------------- */
const STATS = [
  {
    value: "52%",
    text: "of organisational projects hit scope creep or uncontrolled change.",
    src: "PMI, Pulse of the Profession 2018",
  },
  {
    value: "47%",
    text: "of unsuccessful projects missed their goals mainly because of poor requirements.",
    src: "PMI requirements study",
  },
  {
    value: "5.1%",
    text: "of project spending is wasted through poor requirements management.",
    src: "PM Network, 2014",
  },
];

const LABELS = [
  {
    name: "Confirmed",
    tone: "confirmed",
    body: "The client said it specifically enough that two builders would read it the same way. Shown with the exact quote.",
    ex: "“mobile-friendly”",
  },
  {
    name: "Unclear",
    tone: "unclear",
    body: "Mentioned, but open to several readings. Shown with the quote and a short reason it is risky.",
    ex: "“before Diwali”",
  },
  {
    name: "Missing",
    tone: "missing",
    body: "An important decision the message never touches. Appears as “To be confirmed”, plus a question for the client.",
    ex: "Who owns the domain?",
  },
];
const TONE = {
  confirmed: "border-confirmed/40 text-confirmed-ink bg-confirmed/10",
  unclear: "border-unclear/40 text-unclear-ink bg-unclear/10",
  missing: "border-dashed border-missing/50 text-missing-ink bg-missing/10",
};

const STEPS = [
  [
    "Paste and pick a type",
    "Drop in the WhatsApp, email or Slack message. Choose Website, Mobile app, Design or General.",
  ],
  [
    "Normalise and add the checklist",
    "Smart quotes and spacing are cleaned. A fixed checklist of project decisions is attached, so the same gaps are found every time.",
  ],
  [
    "Extract as strict JSON",
    "Gemini 2.5 Flash classifies each point at temperature 0, and must supply an exact quote for anything it marks Confirmed or Unclear.",
  ],
  [
    "Verify every quote in code",
    "Python checks each quote exists word for word in the message. Any quote that does not is flagged, never shown as evidence.",
  ],
  [
    "Build the brief",
    "Confirmed details fill the editable brief and checklist. Everything else says “To be confirmed”, never a sensible-sounding default.",
  ],
  [
    "Ask and share",
    "Three to five prioritised questions, ready to copy, send on WhatsApp or email. Your edits are saved.",
  ],
];

const COMPARE = [
  [
    "Page structure",
    "Silently invents “5 pages: Home, About, Projects, Services, Contact”.",
    "Marks page count “To be confirmed” and asks how many projects will be featured.",
  ],
  [
    "Timeline",
    "Assumes a “2–3 week delivery schedule” nobody mentioned.",
    "Flags “quickly” as Unclear and asks for a target launch date.",
  ],
  [
    "Design",
    "Writes “modern minimalist UI with smooth scroll animations”.",
    "Flags “premium” as Unclear and asks for 2–3 reference sites.",
  ],
  [
    "Proof",
    "Prose with no trail back to the client’s words.",
    "Every item points to its exact character range in the message.",
  ],
];

const USERS = [
  {
    icon: "user",
    title: "Solo freelancers",
    body: "You scope, sell and build alone, often replying at 9:40 pm. Get a check on the gaps before the quote goes out, not two weeks into the job.",
  },
  {
    icon: "users",
    title: "Small agencies",
    body: "A vague chat gets forwarded and each hand-off adds assumptions. Share one brief that carries the client’s own words to the developers.",
  },
  {
    icon: "file",
    title: "Student builders",
    body: "First paid gig? See the hidden work behind “simple”: hosting, content, revisions. It is a list of what you did not know to ask.",
  },
  {
    icon: "chat",
    title: "The client",
    body: "Never opens BriefReady. Gets a short, polite list of questions answerable in one reply instead of a technical questionnaire.",
  },
];

const STAGES = [
  "Cleaning up the message",
  "Extracting requirements with Gemini",
  "Checking every quote against your text",
  "Building the brief and questions",
];

/* ---------------- pieces ---------------- */
function SectionHead({ eyebrow, title, children }) {
  return (
    <div className="mx-auto mb-10 max-w-2xl text-center">
      <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-primary">
        {eyebrow}
      </p>
      <h2 className="mt-2 text-[28px] font-bold leading-tight tracking-tight sm:text-[36px]">
        {title}
      </h2>
      {children && (
        <p className="mt-3 text-[15px] leading-7 text-muted">{children}</p>
      )}
    </div>
  );
}

// Real result of the Sweet Crumbs sample, rendered with the same highlight code the workspace uses.
function Specimen() {
  const segments = useMemo(
    () =>
      buildSegments(mock.raw_text, [
        ...mock.confirmed_items,
        ...mock.unclear_items,
      ]),
    [],
  );
  return (
    <div className="relative mx-auto w-full max-w-lg">
      <div
        aria-hidden="true"
        className="absolute -right-16 -top-16 h-72 w-72 rounded-full bg-primary/15"
      />
      <div
        aria-hidden="true"
        className="absolute -right-6 -top-6 h-48 w-48 rounded-full bg-primary/15"
      />
      <div
        aria-hidden="true"
        className="absolute -bottom-12 -left-12 h-56 w-56 rounded-full bg-confirmed/15"
      />

      <div className="paper relative rounded-shell border border-line p-6">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.12em] text-muted">
          Example: a bakery owner’s WhatsApp
        </p>
        <p className="whitespace-pre-wrap font-mono text-[13px] leading-8">
          {segments.map((s) =>
            s.ids.length ? (
              <mark
                key={s.key}
                className={
                  s.statuses.includes("unclear") ? "hl-unclear" : "hl-confirmed"
                }
                style={{ cursor: "default" }}
              >
                {s.text}
              </mark>
            ) : (
              <span key={s.key}>{s.text}</span>
            ),
          )}
        </p>
        <div className="mt-4 border-t border-line pt-4">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted">
            Never mentioned
          </p>
          <div className="flex flex-wrap gap-1.5">
            {mock.missing_items.slice(0, 5).map((m) => (
              <span
                key={m.id}
                className="rounded-full border border-dashed border-missing/50 bg-missing/10 px-2.5 py-1 text-[12px] font-medium text-missing-ink"
              >
                {m.label}
              </span>
            ))}
            <span className="px-1 py-1 text-[12px] text-muted">
              +{mock.missing_items.length - 5} more
            </span>
          </div>
        </div>
      </div>

      <div className="float-slow absolute -bottom-8 right-2 sm:-right-6">
        <ReadinessBadge readiness={mock.readiness} />
      </div>
    </div>
  );
}

// Stage text advances on a timer; it only reflects the order of the pipeline, not live progress.
function AnalyzingOverlay({ text }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(
      () => setI((v) => Math.min(v + 1, STAGES.length - 1)),
      2200,
    );
    return () => clearInterval(t);
  }, []);
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-50 grid place-items-center bg-page/60 p-4 backdrop-blur-md"
    >
      <div className="glass-panel w-full max-w-xl rounded-shell p-5 sm:p-6">
        <div className="paper relative overflow-hidden rounded-card p-5">
          <p className="line-clamp-6 font-mono text-[13px] leading-6 text-ink/80">
            {text}
          </p>
          <span className="scan-line" />
        </div>
        <ol className="mt-5 space-y-2.5">
          {STAGES.map((s, idx) => (
            <li
              key={s}
              className={`flex items-center gap-3 text-[14px] transition-opacity duration-300 ${idx > i ? "opacity-35" : ""}`}
            >
              <span className="grid h-6 w-6 place-items-center">
                {idx < i ? (
                  <span className="text-confirmed">
                    <Icon name="check" size={18} strokeWidth={2.5} />
                  </span>
                ) : idx === i ? (
                  <span className="text-primary">
                    <Spinner />
                  </span>
                ) : (
                  <span className="h-1.5 w-1.5 rounded-full bg-muted" />
                )}
              </span>
              <span className={idx === i ? "font-semibold" : ""}>{s}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

/* ---------------- page ---------------- */
export default function HomePage() {
  const navigate = useNavigate();
  const { hash } = useLocation();
  const { run, error, loading, reset } = useAnalysis();
  const [text, setText] = useState("");
  const [type, setType] = useState("website");
  const [shake, setShake] = useState(false);

  useEffect(() => {
    if (hash) document.querySelector(hash)?.scrollIntoView();
  }, [hash]);

  const submit = async () => {
    const t = text.trim();
    if (!t || t.length > MAX_RAW_TEXT_CHARS) {
      setShake(true);
      setTimeout(() => setShake(false), 340);
      return;
    }
    const brief = await run(t, type);
    if (brief) navigate(`/workspace/${brief.id}`, { state: { brief } });
  };

  return (
    <>
      {loading && <AnalyzingOverlay text={text} />}

      {/* Hero: what the product does, in one screen */}
      <section className="mx-auto grid max-w-6xl items-center gap-14 px-4 pb-20 pt-14 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
        <div>
          <p className="glass-panel inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12px] font-semibold text-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-confirmed" /> For
            freelancers, studios and student builders
          </p>
          <h1 className="mt-5 text-[34px] font-bold leading-[1.08] tracking-[-0.03em] sm:text-[52px] lg:text-[60px]">
            Know exactly what your client asked for,{" "}
            <span className="text-primary">before you quote.</span>
          </h1>
          <p className="mt-5 max-w-xl text-[16px] leading-7 text-muted sm:text-[17px]">
            Paste a WhatsApp, email or Slack message. BriefReady sorts it into
            what was clearly said, what is vague and what was never mentioned,
            and shows the client’s own words as proof. It never fills a gap with
            a guess.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button as="a" href="#analyse" size="lg" icon="arrow-right">
              Analyse a message
            </Button>
            <Button as="a" href="#how" variant="glass" size="lg">
              See how it works
            </Button>
          </div>
        </div>
        <Specimen />
      </section>

      {/* The tool itself */}
      <section
        id="analyse"
        className="mx-auto max-w-3xl scroll-mt-24 px-4 sm:px-6"
      >
        <Reveal className="glass-panel rounded-shell p-4 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 px-1">
            <div>
              <h2 className="text-[20px] font-bold tracking-tight">
                Paste the client’s message
              </h2>
              <p className="text-[13px] text-muted">
                Takes a few seconds. Nothing is sent to your client.
              </p>
            </div>
          </div>
          <ProjectTypeSelect value={type} onChange={setType} />
          <div className="mt-3">
            <RequestInput
              value={text}
              onChange={(v) => {
                setText(v);
                if (error) reset();
              }}
              invalid={shake}
              disabled={loading}
            />
          </div>
          <ErrorMessage error={error} onRetry={submit} className="mt-3" />
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-[12px] text-muted">
              <Icon name="shield" size={15} />
              Saved to a private guest session. You can delete any brief later.
            </p>
            <Button
              size="lg"
              onClick={submit}
              loading={loading}
              icon="arrow-right"
            >
              Analyse
            </Button>
          </div>
        </Reveal>
      </section>

      {/* Why */}
      <section className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
        <SectionHead
          eyebrow="The problem"
          title="To the client it’s a complete brief. To you it’s a riddle."
        >
          “Simple” feels precise to the person typing it. In a chat thread the
          clarifying call never happens, so the gaps get filled with reasonable
          guesses and the quote goes out. Both sides start with different
          pictures.
        </SectionHead>
        <div className="grid gap-4 md:grid-cols-3">
          {STATS.map((s, i) => (
            <Reveal
              key={s.value}
              delay={i * 80}
              className="paper lift rounded-card border border-line p-6"
            >
              <p className="font-mono text-[44px] font-medium leading-none tracking-tight text-primary">
                {s.value}
              </p>
              <p className="mt-4 text-[15px] leading-6">{s.text}</p>
              <p className="mt-2 text-[12px] text-muted">{s.src}</p>
            </Reveal>
          ))}
        </div>
        <p className="mx-auto mt-5 max-w-2xl text-center text-[12px] text-muted">
          These figures come from organisational projects, not freelancers.
          Freelance work has fewer safety nets, but that effect has not been
          measured. The cheapest moment to ask a question is before the quote
          goes out.
        </p>
      </section>

      {/* How */}
      <section
        id="how"
        className="mx-auto max-w-6xl scroll-mt-24 px-4 pb-24 sm:px-6"
      >
        <SectionHead
          eyebrow="How it works"
          title="The AI reads. Plain code checks."
        >
          A language model is good at reading messy text and bad at admitting
          what it does not know. So the model proposes, and ordinary code
          verifies every quote against what the client actually wrote.
        </SectionHead>

        <div className="grid gap-4 md:grid-cols-3">
          {LABELS.map((l, i) => (
            <Reveal
              key={l.name}
              delay={i * 80}
              className="paper lift rounded-card border border-line p-6"
            >
              <span
                className={`inline-block rounded-full border px-3 py-1 text-[12px] font-bold ${TONE[l.tone]}`}
              >
                {l.name}
              </span>
              <p className="mt-4 text-[15px] leading-6">{l.body}</p>
              <p className="mt-4 border-t border-line pt-3 font-mono text-[12px] text-muted">
                e.g. {l.ex}
              </p>
            </Reveal>
          ))}
        </div>

        <ol className="mt-10 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
          {STEPS.map(([title, body], i) => (
            <Reveal
              as="li"
              key={title}
              delay={(i % 3) * 80}
              className="flex gap-4"
            >
              <span className="glass-panel grid h-10 w-10 shrink-0 place-items-center rounded-full font-mono text-[13px] font-medium">
                {i + 1}
              </span>
              <div>
                <h3 className="text-[15px] font-bold">{title}</h3>
                <p className="mt-1 text-[14px] leading-6 text-muted">{body}</p>
              </div>
            </Reveal>
          ))}
        </ol>
      </section>

      {/* Versus a chatbot */}
      <section className="mx-auto max-w-5xl px-4 pb-24 sm:px-6">
        <SectionHead
          eyebrow="Why not just ask a chatbot?"
          title="A helpful chatbot fills gaps. That’s the problem."
        >
          Same message, two answers: “Build a portfolio website for my
          architecture studio quickly. Needs to look premium.”
        </SectionHead>
        <Reveal className="paper overflow-hidden rounded-card border border-line">
          <div className="hidden grid-cols-[140px_1fr_1fr] gap-4 border-b border-line bg-ink/[0.03] px-6 py-3 text-[12px] font-bold uppercase tracking-wider text-muted md:grid">
            <span /> <span>A general chatbot</span>{" "}
            <span className="text-primary">BriefReady</span>
          </div>
          {COMPARE.map(([k, a, b]) => (
            <div
              key={k}
              className="grid gap-2 border-b border-line px-6 py-5 last:border-0 md:grid-cols-[140px_1fr_1fr] md:gap-4"
            >
              <p className="text-[14px] font-bold">{k}</p>
              <p className="text-[14px] leading-6 text-muted">
                <span className="font-semibold text-missing-ink md:hidden">
                  Chatbot:{" "}
                </span>
                {a}
              </p>
              <p className="text-[14px] leading-6">
                <span className="font-semibold text-confirmed-ink md:hidden">
                  BriefReady:{" "}
                </span>
                {b}
              </p>
            </div>
          ))}
        </Reveal>
      </section>

      {/* Who */}
      <section className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
        <SectionHead
          eyebrow="Who it’s for"
          title="Built for the ten minutes before you send a quote."
        />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {USERS.map((u, i) => (
            <Reveal
              key={u.title}
              delay={i * 70}
              className="paper lift rounded-card border border-line p-6"
            >
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary-tint text-on-primary-tint">
                <Icon name={u.icon} />
              </span>
              <h3 className="mt-4 text-[16px] font-bold">{u.title}</h3>
              <p className="mt-2 text-[14px] leading-6 text-muted">{u.body}</p>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Close */}
      <section className="mx-auto max-w-4xl px-4 pb-16 sm:px-6">
        <Reveal className="glass-panel rounded-shell px-6 py-12 text-center sm:px-12">
          <h2 className="text-[26px] font-bold tracking-tight sm:text-[32px]">
            Ask before you quote. It’s the cheapest question you’ll ever ask.
          </h2>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button as="a" href="#analyse" size="lg" icon="arrow-right">
              Analyse a message
            </Button>
            <Button as={Link} to="/history" variant="glass" size="lg">
              Open saved briefs
            </Button>
          </div>
        </Reveal>
        <p className="mt-10 text-center text-[12px] text-muted">
          BriefReady · Team Brainy Fools · CodeAstra India 2026
          <br />
          Palak Peswani · Sneha Galani · Kajol Khatri · Nikita Gabra
        </p>
      </section>
    </>
  );
}
