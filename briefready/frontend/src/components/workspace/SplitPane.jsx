import { useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { SourcePane } from './SourcePane';

const MOBILE_TAB_HELP = {
  message: 'Original client text · tap green or amber highlights',
  audit: 'Confirmed scope vs unclear & missing items · tap any card',
  brief: 'Fill missing details & track confirmed deliverables',
  questions: 'Send prioritized questions to client on WhatsApp or email',
  evolution: 'Paste a follow-up client reply to update scope (v1 → v2)',
};

/**
 * Responsive left/right two-sided split workspace (Round 2 layout restored):
 * - Desktop (lg+): sticky left SourcePane + scrollable right 4-tab workspace
 *   (Audit / Brief & Checklist / Questions / Evolution)
 * - Tablet (md..<lg): collapsible top SourcePane peek + full-width right panel
 * - Mobile (<md): visible 5-tab grid (Message / Audit / Brief / Ask / Reply) + plain-English guide
 */
export function SplitPane({
  brief,
  rawText,
  highlightItems,
  activeItemId,
  activeItem,
  activeQuoteSpan = null,
  activeTab,
  mobileMessageMode: controlledMobileMessageMode,
  onMobileMessageModeChange,
  mobileSheetOpen = false,
  onCloseMobileSheet,
  onTabChange,
  onGoToBriefTab,
  onGoToQuestionsTab,
  onSelectQuoteFromMessage,
  quoteRefs,
  rightTabsMeta,
  children,
}) {
  const [uncontrolledMobileMessageMode, setUncontrolledMobileMessageMode] = useState(
    () => Boolean(activeQuoteSpan)
  );
  const [tabletPeekExpanded, setTabletPeekExpanded] = useState(false);

  const mobileMessageMode =
    controlledMobileMessageMode !== undefined
      ? controlledMobileMessageMode
      : uncontrolledMobileMessageMode;

  const setMobileMessageMode = (val) => {
    if (onMobileMessageModeChange) {
      onMobileMessageModeChange(val);
    } else {
      setUncontrolledMobileMessageMode(val);
    }
  };

  const mobileTab = mobileMessageMode ? 'message' : activeTab;
  const showMobileSheet = Boolean(mobileSheetOpen && activeItem && mobileTab === 'audit');

  return (
    <>
      {/* Tablet Collapsible Source Peek (md .. <lg) */}
      <section className="hidden md:block lg:hidden liquid-glass rounded-xl p-4 mb-6">
        <div className="flex items-center justify-between mb-2">
          <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
            Client&apos;s message (tap to expand)
          </span>
          <button
            type="button"
            onClick={() => setTabletPeekExpanded((prev) => !prev)}
            className="text-label-sm text-light-primary dark:text-dark-primary font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            {tabletPeekExpanded ? (
              <>
                Collapse <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              </>
            ) : (
              <>
                Expand <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
        <div
          className={`transition-all overflow-y-auto ${
            tabletPeekExpanded ? 'max-h-[460px]' : 'max-h-[180px]'
          }`}
        >
          <SourcePane
            brief={brief}
            rawText={rawText}
            items={highlightItems}
            activeItemId={activeItemId}
            activeItem={activeItem}
            activeQuoteSpan={activeQuoteSpan}
            onSelectQuote={onSelectQuoteFromMessage}
          />
        </div>
      </section>

      {/* Mobile Segmented Control + Plain-English Step Hint (< md — non-sticky so scrolling content never overlaps) */}
      <div className="md:hidden mb-4 flex flex-col gap-2">
        <div
          className="liquid-glass solid-navigation rounded-full p-1 grid grid-cols-5 gap-0.5"
          role="tablist"
          aria-label="Mobile workspace view"
        >
          {[
            ['message', 'Message'],
            ['audit', 'Audit'],
            ['brief', 'Brief'],
            ['questions', 'Ask'],
            ['evolution', 'Replies'],
          ].map(([tabKey, label]) => {
            const active = mobileTab === tabKey;
            return (
              <button
                key={tabKey}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  if (tabKey === 'message') {
                    setMobileMessageMode(true);
                  } else {
                    setMobileMessageMode(false);
                    onTabChange(tabKey);
                  }
                }}
                className={`px-0.5 py-2 rounded-full text-[11px] sm:text-xs whitespace-nowrap text-center cursor-pointer transition-colors ${
                  active
                    ? 'liquid-glass text-light-primary dark:text-dark-primary font-bold'
                    : 'text-light-on-surface-muted dark:text-dark-on-surface-muted font-medium'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
        <p className="px-3 py-1 rounded-full bg-light-surface-muted/85 dark:bg-dark-surface-muted/85 text-xs text-center text-light-on-surface-muted dark:text-dark-on-surface-muted">
          {MOBILE_TAB_HELP[mobileTab] || ''}
        </p>
      </div>

      {/* Desktop 40/60 Two-Sided Panels */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT PANEL */}
        <aside
          className={`min-w-0 lg:col-span-5 lg:sticky lg:top-[88px] lg:self-start ${
            mobileTab === 'message' ? 'block' : 'hidden lg:block'
          }`}
        >
          <SourcePane
            brief={brief}
            rawText={rawText}
            items={highlightItems}
            activeItemId={activeItemId}
            activeItem={activeItem}
            activeQuoteSpan={activeQuoteSpan}
            onSelectQuote={onSelectQuoteFromMessage}
            quoteRefs={quoteRefs}
          />
        </aside>

        {/* RIGHT PANEL */}
        <section
          className={`min-w-0 lg:col-span-7 flex flex-col gap-4 ${
            mobileTab === 'message' ? 'hidden md:flex' : 'flex'
          }`}
        >
          {/* Desktop / Tablet Sticky Glass Tab Switcher (stays fixed while scrolling right panel) */}
          <div className="hidden md:flex md:sticky md:top-[84px] z-30 pt-1 pb-2 -mx-1 px-1 bg-gradient-to-b from-light-background/95 via-light-background/85 to-transparent dark:from-dark-background/95 dark:via-dark-background/85 dark:to-transparent backdrop-blur-sm items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Workspace tabs"
              className="liquid-glass solid-navigation rounded-full p-1 inline-flex flex-wrap items-center gap-1"
            >
              {rightTabsMeta.map((tab) => {
                const isActive = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    role="tab"
                    type="button"
                    aria-selected={isActive}
                    onClick={() => {
                      setMobileMessageMode(false);
                      onTabChange(tab.key);
                    }}
                    className={`px-3.5 py-2 rounded-full inline-flex items-center gap-1.5 cursor-pointer transition-all duration-micro ${
                      isActive
                        ? 'liquid-glass text-light-on-surface dark:text-dark-on-surface'
                        : 'text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-on-surface dark:hover:text-dark-on-surface'
                    }`}
                  >
                    <span className="text-label-lg whitespace-nowrap">{tab.label}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-label-sm tabular-nums ${
                        isActive
                          ? 'bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint'
                          : 'bg-light-surface-muted dark:bg-dark-surface-muted text-light-on-surface-muted dark:text-dark-on-surface-muted'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {children}
        </section>
      </div>

      {/* Mobile Glass Bottom Sheet for selected Audit item (opens only on user tap) */}
      {showMobileSheet && activeItem && (
        <section
          aria-label="Audit item detail sheet"
          className="md:hidden fixed bottom-20 left-0 right-0 z-30 px-2 fade-slide-up"
        >
          <div className="liquid-glass rounded-xl p-4 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <div className="w-10 h-1 rounded-full bg-light-outline dark:bg-dark-outline mx-auto" />
              <button
                type="button"
                aria-label="Close detail sheet"
                onClick={() => onCloseMobileSheet?.()}
                className="text-light-on-surface-muted p-1 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
                {activeItem.label}
              </h3>
              <span
                className={`px-2 py-1 rounded-full text-label-sm ${
                  activeItem.status === 'confirmed'
                    ? 'bg-confirmed-tint text-confirmed'
                    : activeItem.status === 'unclear'
                    ? 'bg-unclear-tint text-unclear'
                    : 'bg-missing-tint text-missing-text'
                }`}
              >
                {activeItem.status}
              </span>
            </div>
            <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              {activeItem.exact_quote ? `Quote: "${activeItem.exact_quote}". ` : ''}
              {activeItem.reason || 'Confirmed directly from client wording.'}
            </p>
            {activeItem.verified && activeItem.start !== null && (
              <button
                type="button"
                onClick={() => {
                  onCloseMobileSheet?.();
                  setMobileMessageMode(true);
                }}
                className="liquid-glass-primary min-h-[44px] rounded-full text-light-on-primary text-label-lg flex items-center justify-center cursor-pointer"
              >
                Jump to quote in message
              </button>
            )}
            {activeItem.status !== 'confirmed' && (onGoToBriefTab || onGoToQuestionsTab) && (
              <div className="grid grid-cols-2 gap-2">
                {onGoToBriefTab && (
                  <button
                    type="button"
                    onClick={() => {
                      onCloseMobileSheet?.();
                      onGoToBriefTab();
                    }}
                    className="liquid-glass min-h-[40px] rounded-full text-label-sm font-semibold text-light-primary dark:text-dark-primary cursor-pointer"
                  >
                    Fill in Brief &rarr;
                  </button>
                )}
                {onGoToQuestionsTab && (
                  <button
                    type="button"
                    onClick={() => {
                      onCloseMobileSheet?.();
                      onGoToQuestionsTab();
                    }}
                    className="liquid-glass min-h-[40px] rounded-full text-label-sm font-semibold text-light-on-surface dark:text-dark-on-surface cursor-pointer"
                  >
                    Ask Client &rarr;
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      )}
    </>
  );
}
