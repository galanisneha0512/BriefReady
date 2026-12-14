import { useMemo, useState } from 'react';
import { CATEGORY_TITLES } from '../../utils/highlight';
import { ItemCard } from './ItemCard';

/**
 * Right-hand Audit tab panel: stacked proportion bar, sticky filter + search bar,
 * and confirmed / unclear / missing / unverified item cards.
 * Props: confirmedItems, unclearItems, missingItems, unverifiedItems,
 *        activeItemId, onSelectItem, cardRefs.
 */
export function AuditPanel({
  brief = null,
  confirmedItems = [],
  unclearItems = [],
  missingItems = [],
  unverifiedItems = [],
  activeItemId,
  onSelectItem,
  onGoToBriefTab,
  onGoToQuestionsTab,
  cardRefs,
}) {
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');

  const counts = {
    all: confirmedItems.length + unclearItems.length + missingItems.length,
    confirmed: confirmedItems.length,
    unclear: unclearItems.length,
    missing: missingItems.length,
    unverified: unverifiedItems.length,
  };

  const barTotal = Math.max(1, counts.all);
  const confirmedPct = (counts.confirmed / barTotal) * 100;
  const unclearPct = (counts.unclear / barTotal) * 100;
  const missingPct = (counts.missing / barTotal) * 100;

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const pool =
      filter === 'confirmed'
        ? confirmedItems
        : filter === 'unclear'
        ? unclearItems
        : filter === 'missing'
        ? missingItems
        : filter === 'unverified'
        ? unverifiedItems
        : [...confirmedItems, ...unclearItems, ...missingItems];

    if (!q) return pool;
    return pool.filter((item) => {
      const catTitle = (CATEGORY_TITLES[item.category] || item.category || '').toLowerCase();
      return (
        (item.label || '').toLowerCase().includes(q) ||
        catTitle.includes(q) ||
        (item.exact_quote || '').toLowerCase().includes(q) ||
        (item.reason || '').toLowerCase().includes(q)
      );
    });
  }, [confirmedItems, unclearItems, missingItems, unverifiedItems, filter, search]);

  const filterButtons = [
    ['all', `All ${counts.all}`],
    ['confirmed', `Confirmed ${counts.confirmed}`],
    ['unclear', `Unclear ${counts.unclear}`],
    ['missing', `Missing ${counts.missing}`],
  ];
  if (counts.unverified > 0) {
    filterButtons.push(['unverified', `Unverified ${counts.unverified}`]);
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Stacked Proportion Bar (Rounded pill card UI) */}
      <div className="bg-light-surface/95 dark:bg-dark-surface/95 border border-light-outline dark:border-dark-outline rounded-2xl p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted mb-2">
          <span>Scope evidence breakdown ({counts.all} points)</span>
          <span className="tabular-nums">
            {counts.confirmed} Confirmed &middot; {counts.unclear} Unclear &middot;{' '}
            {counts.missing} Missing
          </span>
        </div>
        <div className="h-3 rounded-full overflow-hidden flex gap-1 bg-light-surface-muted dark:bg-dark-surface-muted">
          {confirmedPct > 0 && (
            <div
              style={{ width: `${confirmedPct}%` }}
              className="bg-confirmed-text rounded-l-full transition-all duration-standard"
              title={`Confirmed: ${counts.confirmed}`}
            />
          )}
          {unclearPct > 0 && (
            <div
              style={{ width: `${unclearPct}%` }}
              className="bg-unclear transition-all duration-standard"
              title={`Unclear: ${counts.unclear}`}
            />
          )}
          {missingPct > 0 && (
            <div
              style={{ width: `${missingPct}%` }}
              className="bg-missing rounded-r-full transition-all duration-standard"
              title={`Missing: ${counts.missing}`}
            />
          )}
        </div>
      </div>

      {/* Glass Filter + Search Bar (Rounded pill capsule) */}
      <div className="liquid-glass solid-navigation rounded-2xl sm:rounded-full p-2.5 sm:px-3.5 sm:py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 relative z-20">
        <div className="flex flex-wrap items-center gap-1">
          {filterButtons.map(([key, label]) => {
            const active = filter === key;
            const styleMap = {
              all: active
                ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                : 'bg-light-surface-muted dark:bg-dark-surface-muted text-light-on-surface dark:text-dark-on-surface',
              confirmed: active
                ? 'bg-confirmed text-white'
                : 'bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight',
              unclear: active
                ? 'bg-unclear text-white'
                : 'bg-unclear-tint dark:bg-dark-surface-muted text-unclear dark:text-unclear-highlight',
              missing: active
                ? 'bg-missing text-white'
                : 'bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight',
              unverified: active
                ? 'bg-unverified text-white'
                : 'bg-unverified-tint dark:bg-dark-surface-muted text-unverified',
            };
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3 py-1 rounded-full text-label-sm whitespace-nowrap cursor-pointer transition-colors ${
                  styleMap[key]
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter audit..."
          aria-label="Filter audit items"
          className="w-full sm:w-44 min-h-[36px] px-3 py-1 rounded-full bg-light-surface/80 dark:bg-dark-surface/80 border border-light-outline dark:border-dark-outline text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
        />
      </div>

      {/* Audit Cards */}
      <div className="flex flex-col gap-3">
        {visibleItems.length === 0 ? (
          <div className="liquid-glass rounded-xl p-6 text-center">
            <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              No audit items match the current filter.
            </p>
          </div>
        ) : (
          visibleItems.map((item) => (
            <ItemCard
              key={item.id}
              brief={brief}
              item={item}
              isUnverified={filter === 'unverified'}
              isSelected={activeItemId === item.id}
              onSelect={onSelectItem}
              onResolveInBrief={onGoToBriefTab ? () => onGoToBriefTab() : undefined}
              onAskClient={onGoToQuestionsTab ? () => onGoToQuestionsTab() : undefined}
              cardRef={(el) => {
                if (cardRefs) cardRefs.current[item.id] = el;
              }}
            />
          ))
        )}
      </div>

      {/* Anti-hallucination guardrail block */}
      {filter === 'all' && unverifiedItems.length > 0 && (
        <div className="flex flex-col gap-2 pt-2 border-t border-light-outline dark:border-dark-outline">
          <p className="text-label-sm text-unverified font-semibold">
            Flagged by anti-hallucination guardrail ({unverifiedItems.length})
          </p>
          {unverifiedItems.map((item) => (
            <ItemCard key={item.id} item={item} isUnverified />
          ))}
        </div>
      )}
    </div>
  );
}
