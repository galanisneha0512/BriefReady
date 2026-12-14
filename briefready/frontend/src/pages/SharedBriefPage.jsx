import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Lock,
  Printer,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { PrintableBrief } from '../components/export/PrintableBrief';
import { WorkspaceSkeleton } from '../components/common/Spinner';
import { AuditPanel } from '../components/workspace/AuditPanel';
import { ReadinessBadge } from '../components/workspace/ReadinessBadge';
import { SourcePane } from '../components/workspace/SourcePane';
import { useAnalysis } from '../hooks/useAnalysis';
import {
  downloadBriefMarkdown,
  formatTimestamp,
  groupBriefFieldsByCategory,
} from '../utils/exportBrief';
import {
  PROJECT_TYPE_LABELS,
  getAllAuditItems,
  getBriefTitle,
} from '../utils/highlight';
import { copyToClipboard } from '../utils/shareLinks';

/**
 * Capability-Tokenized Public Read-Only Share View (/shared/:token).
 * Fetches GET /api/shared/{token} without X-Session-Id and strictly blocks all mutations.
 */
export function SharedBriefPage({ onNotify }) {
  const { token } = useParams();
  const { fetchSharedBrief } = useAnalysis();

  const [frozen, setFrozen] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('brief');
  const [mobileMessageMode, setMobileMessageMode] = useState(false);
  const [activeItemId, setActiveItemId] = useState(null);
  const [copiedHash, setCopiedHash] = useState(false);

  const quoteRefs = useRef({});
  const cardRefs = useRef({});

  useEffect(() => {
    let active = true;
    fetchSharedBrief(token)
      .then((data) => {
        if (!active) return;
        setFrozen(data);
        const firstItem =
          data?.snapshot?.unclear_items?.find((i) => i.verified) ||
          data?.snapshot?.confirmed_items?.[0] ||
          null;
        setActiveItemId(firstItem?.id ?? null);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, fetchSharedBrief]);

  const brief = useMemo(() => {
    if (!frozen?.snapshot) return null;
    return {
      ...frozen.snapshot,
      id: frozen.brief_id,
      version: frozen.brief_version,
      created_at: frozen.frozen_at,
    };
  }, [frozen]);

  const allItems = useMemo(() => getAllAuditItems(brief), [brief]);
  const highlightItems = useMemo(
    () => [...(brief?.confirmed_items || []), ...(brief?.unclear_items || [])],
    [brief]
  );
  const activeItem = useMemo(
    () => allItems.find((i) => i.id === activeItemId) || null,
    [allItems, activeItemId]
  );

  const selectItem = useCallback((item, alsoScrollCard = false) => {
    if (!item) return;
    setActiveItemId(item.id);
    if (item.verified && item.start !== null) {
      const span = quoteRefs.current[item.id];
      if (span) span.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (alsoScrollCard) {
      setActiveTab('audit');
      setTimeout(() => {
        const card = cardRefs.current[item.id];
        if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    }
  }, []);

  const handleSelectQuote = useCallback(
    (itemId) => {
      const target = allItems.find((i) => i.id === itemId);
      if (target) selectItem(target, true);
    },
    [allItems, selectItem]
  );

  const handleCopyHash = async () => {
    if (!frozen?.baseline_hash) return;
    await copyToClipboard(frozen.baseline_hash);
    setCopiedHash(true);
    onNotify?.('Copied SHA-256 verification hash');
    setTimeout(() => setCopiedHash(false), 1800);
  };

  const groups = useMemo(
    () => groupBriefFieldsByCategory(brief?.editable_brief),
    [brief?.editable_brief]
  );

  if (loading) {
    return (
      <main className="relative z-10 max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-16">
        <WorkspaceSkeleton />
      </main>
    );
  }

  if (error || !frozen || !brief) {
    const isIntegrityFailure = error?.code === 'BASELINE_INTEGRITY_ERROR';
    return (
      <main className="relative z-10 max-w-xl mx-auto px-4 sm:px-6 pt-12 pb-20">
        <div
          role="alert"
          className="liquid-glass rounded-xl p-6 sm:p-8 border-l-4 border-l-missing flex flex-col gap-4"
        >
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-full bg-missing-tint dark:bg-dark-surface-muted text-missing flex items-center justify-center shrink-0">
              {isIntegrityFailure ? (
                <ShieldAlert className="w-5 h-5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              )}
            </span>
            <div>
              <h1 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                {isIntegrityFailure
                  ? 'Snapshot integrity check failed'
                  : 'Shared brief unavailable'}
              </h1>
              <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                {error?.message ||
                  'This share link is invalid, expired, or has been revoked by the owner.'}
              </p>
            </div>
          </div>
          <div>
            <Link
              to="/"
              className="liquid-glass-primary inline-flex items-center px-5 py-2.5 rounded-full text-label-lg text-light-on-primary dark:text-dark-on-primary"
            >
              Open BriefReady
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const title = getBriefTitle(brief);
  const projectLabel = PROJECT_TYPE_LABELS[brief.project_type] || 'Project';

  return (
    <>
      <main className="no-print relative z-10 max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-28 md:pb-12">
        {/* Read-Only Frozen Banner */}
        <section className="liquid-glass rounded-xl p-4 sm:p-6 mb-6 flex flex-col gap-4 border border-confirmed-text/30">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-col gap-1.5 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-label-sm">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight font-semibold">
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  Read-only frozen baseline &middot; v{frozen.brief_version}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  {projectLabel}
                </span>
                <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Frozen {formatTimestamp(frozen.frozen_at)}
                </span>
              </div>
              <h1 className="font-headline text-headline-md sm:text-headline-lg text-light-on-surface dark:text-dark-on-surface break-words">
                {title}
              </h1>
              <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Agreed requirements snapshot. Every scope detail below is verified against your original messages.
              </p>
            </div>

            <ReadinessBadge readiness={brief.readiness} />
          </div>

          <div className="pt-3 border-t border-light-outline dark:border-dark-outline flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1 text-label-sm font-semibold text-confirmed dark:text-confirmed-highlight">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                SHA-256:
              </span>
              <code className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted truncate max-w-[320px] sm:max-w-[460px]">
                {frozen.baseline_hash}
              </code>
              <button
                type="button"
                onClick={handleCopyHash}
                className="liquid-glass px-2.5 py-1 rounded-full text-label-sm text-light-primary dark:text-dark-primary inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedHash ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedHash ? 'Copied' : 'Copy hash'}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  downloadBriefMarkdown(brief);
                  onNotify?.('Downloaded .md brief');
                }}
                className="liquid-glass px-3 py-1.5 rounded-full text-label-sm text-light-on-surface dark:text-dark-on-surface inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Export .md
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="liquid-glass px-3 py-1.5 rounded-full text-label-sm text-light-on-surface dark:text-dark-on-surface inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                Save PDF
              </button>
            </div>
          </div>
        </section>

        {/* Mobile 4-Tab Bar (Message | Brief | Audit | Questions) */}
        <div className="lg:hidden mb-4">
          <div className="liquid-glass solid-navigation rounded-full p-1 grid grid-cols-4 items-center gap-1 w-full">
            <button
              type="button"
              onClick={() => setMobileMessageMode(true)}
              className={`min-h-[40px] px-2 py-2 rounded-full text-label-sm text-center cursor-pointer transition-colors ${
                mobileMessageMode
                  ? 'liquid-glass text-light-on-surface dark:text-dark-on-surface font-semibold'
                  : 'text-light-on-surface-muted dark:text-dark-on-surface-muted'
              }`}
            >
              Message
            </button>
            {[
              ['brief', 'Brief'],
              ['audit', 'Audit'],
              ['questions', 'Questions'],
            ].map(([key, shortLabel]) => (
              <button
                key={`mobile-${key}`}
                type="button"
                onClick={() => {
                  setMobileMessageMode(false);
                  setActiveTab(key);
                }}
                className={`min-h-[40px] px-2 py-2 rounded-full text-label-sm text-center cursor-pointer transition-colors ${
                  !mobileMessageMode && activeTab === key
                    ? 'liquid-glass text-light-on-surface dark:text-dark-on-surface font-semibold'
                    : 'text-light-on-surface-muted dark:text-dark-on-surface-muted'
                }`}
              >
                {shortLabel}
              </button>
            ))}
          </div>
        </div>

        {/* Split Read-Only Content */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <aside className={`${mobileMessageMode ? 'block' : 'hidden'} lg:block min-w-0 lg:col-span-5 lg:sticky lg:top-24`}>
            <SourcePane
              brief={brief}
              rawText={brief.raw_text}
              items={highlightItems}
              activeItemId={activeItemId}
              activeItem={activeItem}
              onSelectQuote={(itemId) => {
                handleSelectQuote(itemId);
                setMobileMessageMode(false);
              }}
              quoteRefs={quoteRefs}
            />
          </aside>

          <section className={`${mobileMessageMode ? 'hidden' : 'flex'} lg:flex min-w-0 lg:col-span-7 flex-col gap-4`}>
            <div className="hidden lg:inline-flex liquid-glass solid-navigation rounded-full p-1 items-center gap-1 self-start">
              {[
                ['brief', 'Brief', 'Locked Brief & Checklist'],
                ['audit', 'Audit', 'Verified Audit'],
                ['questions', 'Questions', 'Open Questions'],
              ].map(([key, shortLabel, fullLabel]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  className={`min-h-[38px] sm:min-h-0 px-2 sm:px-4 py-2 rounded-full text-label-sm text-center cursor-pointer transition-colors ${
                    activeTab === key
                      ? 'liquid-glass text-light-on-surface dark:text-dark-on-surface font-semibold'
                      : 'text-light-on-surface-muted dark:text-dark-on-surface-muted'
                  }`}
                >
                  <span className="sm:hidden">{shortLabel}</span>
                  <span className="hidden sm:inline">{fullLabel}</span>
                </button>
              ))}
            </div>

            {activeTab === 'brief' && (
              <div className="flex flex-col gap-4">
                {groups.map((group) => (
                  <section
                    key={group.category}
                    className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-4 sm:p-5 flex flex-col gap-3"
                  >
                    <h2 className="font-headline text-label-lg uppercase tracking-wider text-light-on-surface-muted dark:text-dark-on-surface-muted">
                      {group.title}
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {group.fields.map((field) => (
                        <div
                          key={field.key}
                          className="p-3 rounded-md border border-light-outline dark:border-dark-outline"
                        >
                          <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted block mb-1">
                            {field.label}
                          </span>
                          <p
                            className={`text-body-md ${
                              field.value === 'To be confirmed'
                                ? 'italic text-light-on-surface-muted dark:text-dark-on-surface-muted'
                                : 'font-semibold text-light-on-surface dark:text-dark-on-surface'
                            }`}
                          >
                            {field.value}
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>
                ))}

                <section className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-4 sm:p-5">
                  <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface mb-3">
                    Confirmed Deliverables Checklist
                  </h2>
                  {brief.checklist?.length ? (
                    <ul className="flex flex-col gap-2">
                      {brief.checklist.map((entry) => (
                        <li
                          key={entry.id}
                          className="flex items-center gap-2.5 text-body-md text-light-on-surface dark:text-dark-on-surface"
                        >
                          <CheckCircle2
                            className={`w-4 h-4 shrink-0 ${
                              entry.done
                                ? 'text-confirmed-text'
                                : 'text-light-on-surface-muted dark:text-dark-on-surface-muted'
                            }`}
                            aria-hidden="true"
                          />
                          <span className={entry.done ? 'line-through opacity-70' : ''}>
                            {entry.text}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                      No confirmed deliverables in this snapshot.
                    </p>
                  )}
                </section>
              </div>
            )}

            {activeTab === 'audit' && (
              <AuditPanel
                confirmedItems={brief.confirmed_items}
                unclearItems={brief.unclear_items}
                missingItems={brief.missing_items}
                unverifiedItems={brief.unverified_items}
                activeItemId={activeItemId}
                onSelectItem={(item) => selectItem(item, false)}
                cardRefs={cardRefs}
              />
            )}

            {activeTab === 'questions' && (
              <section className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-4 sm:p-5 flex flex-col gap-3">
                <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                  Open Clarifying Questions
                </h2>
                {brief.client_questions?.length ? (
                  <ol className="flex flex-col gap-2.5">
                    {brief.client_questions.map((q) => (
                      <li
                        key={q.id}
                        className="p-3 rounded-md border border-light-outline dark:border-dark-outline flex items-start gap-2.5"
                      >
                        <span className="px-2 py-0.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint text-label-sm">
                          P{q.priority}
                        </span>
                        <span className="text-body-md text-light-on-surface dark:text-dark-on-surface">
                          {q.text}
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                    No open questions in this snapshot.
                  </p>
                )}
              </section>
            )}
          </section>
        </div>
      </main>

      <PrintableBrief brief={brief} liveReadiness={brief.readiness} />
    </>
  );
}
