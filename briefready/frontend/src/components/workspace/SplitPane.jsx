import { useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { SourcePane } from './SourcePane';

/**
 * Responsive left/right two-sided split workspace:
 * - Desktop (lg+): sticky left SourcePane + scrollable right tabbed workspace
 *   (Audit / Brief & Checklist / Questions / Evolution)
 * - Tablet (md..<lg): collapsible top SourcePane peek + full-width right panel
 * - Mobile (<md): segmented tab switcher
 * Props: brief, rawText, highlightItems, activeItemId, activeItem, activeTab, onTabChange,
 *        onSelectQuoteFromMessage, quoteRefs, rightTabsMeta, children.
 */
export function SplitPane({
  brief,
  rawText,
  highlightItems,
  activeItemId,
  activeItem,
  activeTab,
  onTabChange,
  onSelectQuoteFromMessage,
  quoteRefs,
  rightTabsMeta,
  children,
}) {
  const [mobileTab, setMobileTab] = useState('audit');
  const [tabletPeekExpanded, setTabletPeekExpanded] = useState(false);
  const [mobileSheetDismissedId, setMobileSheetDismissedId] = useState(null);

  const showMobileSheet =
    Boolean(activeItem) && mobileTab === 'audit' && mobileSheetDismissedId !== activeItem?.id;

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
            onSelectQuote={onSelectQuoteFromMessage}
          />
        </div>
      </section>

      {/* Mobile Segmented Control (< md) */}
      <div className="md:hidden mb-4 sticky top-20 z-20">
        <div
          className="liquid-glass solid-navigation rounded-full p-1 flex items-center gap-1 overflow-x-auto"
          role="tablist"
          aria-label="Mobile workspace view"
        >
          {[
            ['message', 'Message'],
            ['audit', 'Audit'],
            ['brief', 'Brief'],
            ['questions', 'Questions'],
            ['evolution', 'Evolution'],
          ].map(([tabKey, label]) => {
            const active = mobileTab === tabKey;
            return (
              <button
                key={tabKey}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setMobileTab(tabKey);
                  if (tabKey !== 'message') onTabChange(tabKey);
                }}
                className={`shrink-0 sm:flex-1 px-3 py-2 rounded-full text-label-sm whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'liquid-glass text-light-on-surface dark:text-dark-on-surface font-semibold'
                    : 'text-light-on-surface-muted dark:text-dark-on-surface-muted'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Desktop 40/60 Two-Sided Panels */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT PANEL */}
        <aside
          className={`min-w-0 lg:col-span-5 lg:sticky lg:top-24 lg:self-start ${
            mobileTab === 'message' ? 'block' : 'hidden lg:block'
          }`}
        >
          <SourcePane
            brief={brief}
            rawText={rawText}
            items={highlightItems}
            activeItemId={activeItemId}
            activeItem={activeItem}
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
          {/* Desktop / Tablet Glass Tab Switcher */}
          <div className="hidden md:flex items-center justify-between gap-3">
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
                    onClick={() => onTabChange(tab.key)}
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

      {/* Mobile Glass Bottom Sheet for selected Audit item */}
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
                onClick={() => setMobileSheetDismissedId(activeItem.id)}
                className="text-light-on-surface-muted p-1 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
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
                  setMobileSheetDismissedId(activeItem.id);
                  setMobileTab('message');
                }}
                className="liquid-glass-primary min-h-[44px] rounded-full text-light-on-primary text-label-lg flex items-center justify-center cursor-pointer"
              >
                Jump to quote in message
              </button>
            )}
          </div>
        </section>
      )}
    </>
  );
}
