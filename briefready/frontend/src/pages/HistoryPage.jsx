import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../components/common/Button';
import { Spinner } from '../components/common/Spinner';
import { useAnalysis } from '../hooks/useAnalysis';
import { formatRelativeTime } from '../utils/exportBrief';
import { PROJECT_TYPE_LABELS } from '../utils/highlight';

const PAGE_SIZE = 10;

function riskFromScore(score) {
  if (score < 50) return 'high';
  if (score < 75) return 'medium';
  return 'low';
}

/**
 * Saved session briefs page (/history): lists briefs belonging to X-Session-Id,
 * supports search, risk filter, sort, table/cards layout, pagination, and delete.
 * Props: onNotify ((msg: string) => void).
 */
export function HistoryPage({ onNotify }) {
  const navigate = useNavigate();
  const { fetchHistory, removeBrief } = useAnalysis();

  const [briefs, setBriefs] = useState([]);
  const [isDemoOnly, setIsDemoOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retryingServer, setRetryingServer] = useState(false);
  const [viewMode, setViewMode] = useState('table');
  const [isMobile, setIsMobile] = useState(
    () => window.matchMedia('(max-width: 767px)').matches
  );

  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobile(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const [riskFilter, setRiskFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [currentPage, setCurrentPage] = useState(1);
  const [pendingDelete, setPendingDelete] = useState(null);

  useEffect(() => {
    let active = true;
    fetchHistory().then((result) => {
      if (!active) return;
      setBriefs(result.briefs || []);
      setIsDemoOnly(Boolean(result.isDemoOnly));
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [fetchHistory]);

  const handleRetryServer = async () => {
    setRetryingServer(true);
    try {
      const result = await fetchHistory();
      setBriefs(result.briefs || []);
      setIsDemoOnly(Boolean(result.isDemoOnly));
      if (!result.isDemoOnly) {
        onNotify?.('Connected to saved session briefs');
      } else {
        onNotify?.('Server still unreachable — showing local demo briefs');
      }
    } finally {
      setRetryingServer(false);
    }
  };

  const filteredBriefs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = briefs.filter((b) => {
      const risk = b.risk_level || riskFromScore(b.readiness_score ?? 0);
      if (riskFilter !== 'all' && risk !== riskFilter) return false;
      if (q) {
        const hay = `${b.title || ''} ${b.preview || ''} ${b.project_type || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'newest') {
      sorted.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    } else if (sortBy === 'oldest') {
      sorted.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    } else if (sortBy === 'highest-risk') {
      sorted.sort((a, b) => (a.readiness_score ?? 0) - (b.readiness_score ?? 0));
    } else if (sortBy === 'highest-score') {
      sorted.sort((a, b) => (b.readiness_score ?? 0) - (a.readiness_score ?? 0));
    }
    return sorted;
  }, [briefs, riskFilter, searchQuery, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredBriefs.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pagedBriefs = filteredBriefs.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);
    try {
      await removeBrief(target.id, Boolean(target.is_demo || isDemoOnly));
      setBriefs((prev) => prev.filter((item) => item.id !== target.id));
      onNotify?.('Brief deleted');
    } catch (err) {
      onNotify?.(err?.message || 'Could not delete brief');
    }
  };

  const renderRiskBadge = (score, explicitRisk) => {
    const risk = explicitRisk || riskFromScore(score ?? 0);
    if (risk === 'low') {
      return (
        <span className="px-2 py-1 rounded-full bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight text-label-sm">
          Low risk
        </span>
      );
    }
    if (risk === 'medium') {
      return (
        <span className="px-2 py-1 rounded-full bg-unclear-tint dark:bg-dark-surface-muted text-unclear dark:text-unclear-highlight text-label-sm">
          Medium risk
        </span>
      );
    }
    return (
      <span className="px-2 py-1 rounded-full bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight text-label-sm">
        High risk
      </span>
    );
  };

  return (
    <>
      <main className="relative z-10 max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-32 md:pb-12">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-headline text-headline-md sm:text-headline-lg text-light-on-background dark:text-dark-on-background">
                Saved briefs
              </h1>
              <span className="px-3 py-1 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint text-label-sm tabular-nums">
                {briefs.length}
              </span>
              {isDemoOnly && (
                <span className="inline-flex flex-wrap items-center gap-2 text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  <span>&middot; Server unavailable — showing local demo briefs only</span>
                  <button
                    type="button"
                    disabled={retryingServer}
                    onClick={handleRetryServer}
                    className="liquid-glass px-3 py-0.5 rounded-full text-label-sm font-semibold text-light-primary dark:text-dark-primary cursor-pointer disabled:opacity-50"
                  >
                    {retryingServer ? 'Connecting...' : 'Retry server'}
                  </button>
                </span>
              )}
            </div>
            <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Review saved client audits, readiness scores, and risk levels from your session.
            </p>
          </div>

          <div className="liquid-glass rounded-full p-1 hidden md:inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-3.5 py-1.5 rounded-full text-label-sm font-semibold cursor-pointer ${
                viewMode === 'table'
                  ? 'liquid-glass text-light-on-surface dark:text-dark-on-surface'
                  : 'text-light-on-surface-muted dark:text-dark-on-surface-muted'
              }`}
            >
              Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`px-3.5 py-1.5 rounded-full text-label-sm font-semibold cursor-pointer ${
                viewMode === 'cards'
                  ? 'liquid-glass text-light-on-surface dark:text-dark-on-surface'
                  : 'text-light-on-surface-muted dark:text-dark-on-surface-muted'
              }`}
            >
              Cards
            </button>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <section className="liquid-glass rounded-xl p-3 mb-6 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1">
            {[
              ['all', 'All'],
              ['high', 'High risk'],
              ['medium', 'Medium risk'],
              ['low', 'Low risk'],
            ].map(([riskKey, label]) => {
              const active = riskFilter === riskKey;
              const styleMap = {
                all: active
                  ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                  : 'bg-light-surface-muted dark:bg-dark-surface-muted text-light-on-surface dark:text-dark-on-surface',
                high: active
                  ? 'bg-missing text-white'
                  : 'bg-missing-tint dark:bg-dark-surface-muted text-missing-text dark:text-missing-highlight',
                medium: active
                  ? 'bg-unclear text-white'
                  : 'bg-unclear-tint dark:bg-dark-surface-muted text-unclear dark:text-unclear-highlight',
                low: active
                  ? 'bg-confirmed text-white'
                  : 'bg-confirmed-tint dark:bg-dark-surface-muted text-confirmed dark:text-confirmed-highlight',
              };
              return (
                <button
                  key={riskKey}
                  type="button"
                  onClick={() => {
                    setRiskFilter(riskKey);
                    setCurrentPage(1);
                  }}
                  className={`px-3.5 py-1.5 rounded-full text-label-sm whitespace-nowrap cursor-pointer ${
                    styleMap[riskKey]
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full md:w-auto">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search briefs..."
              aria-label="Search saved briefs"
              className="w-full sm:w-auto min-w-0 min-h-[40px] px-3 py-1 rounded-full bg-light-surface/80 dark:bg-dark-surface/80 border border-light-outline dark:border-dark-outline text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary"
            />
            <select
              aria-label="Sort briefs"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="w-full sm:w-auto min-h-[40px] px-3.5 py-1 rounded-full bg-light-surface/80 dark:bg-dark-surface/80 border border-light-outline dark:border-dark-outline text-label-sm text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary"
            >
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="highest-risk">Lowest score first</option>
              <option value="highest-score">Highest score first</option>
            </select>
          </div>
        </section>

        {loading ? (
          <div className="liquid-glass rounded-xl p-8 flex justify-center">
            <Spinner size="lg" label="Loading saved briefs" />
          </div>
        ) : pagedBriefs.length === 0 ? (
          <section className="liquid-glass rounded-xl p-8 text-center mb-6 flex flex-col items-center gap-3">
            <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
              {briefs.length === 0 ? 'No saved briefs in this session yet' : 'No briefs match your filter'}
            </h2>
            <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted max-w-md">
              Paste a client message on the home page to create a verified brief, or open the
              interactive demo workspace.
            </p>
            <div className="flex flex-wrap gap-2 justify-center">
              {briefs.length > 0 && (
                <Button
                  variant="glass"
                  onClick={() => {
                    setRiskFilter('all');
                    setSearchQuery('');
                  }}
                >
                  Reset filters
                </Button>
              )}
              <Link
                to="/workspace/demo"
                className="liquid-glass min-h-[44px] px-4 py-2 rounded-full text-light-on-surface dark:text-dark-on-surface text-label-lg inline-flex items-center"
              >
                Open Demo Brief
              </Link>
              <Link
                to="/"
                className="liquid-glass-primary min-h-[44px] px-4 py-2 rounded-full text-light-on-primary dark:text-dark-on-primary text-label-lg inline-flex items-center"
              >
                Analyze a message
              </Link>
            </div>
          </section>
        ) : !isMobile && viewMode === 'table' ? (
          <section className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg overflow-hidden shadow-sm mb-6">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="liquid-glass border-b border-light-outline dark:border-dark-outline text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  <tr>
                    <th className="py-3.5 px-4">Request preview</th>
                    <th className="py-3.5 px-4">Project type</th>
                    <th className="py-3.5 px-4">Readiness</th>
                    <th className="py-3.5 px-4 hidden md:table-cell">Saved</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline dark:divide-dark-outline text-body-md">
                  {pagedBriefs.map((b) => (
                    <tr
                      key={b.id}
                      className="group hover:bg-unclear-tint/35 dark:hover:bg-dark-surface-muted/60 transition-colors"
                    >
                      <td className="py-4 px-4 max-w-md">
                        <button
                          type="button"
                          onClick={() => navigate(`/workspace/${encodeURIComponent(b.id)}`)}
                          className="font-headline text-headline-sm text-left text-light-on-surface dark:text-dark-on-surface hover:text-light-primary dark:hover:text-dark-primary block cursor-pointer"
                        >
                          {b.title || b.preview}
                        </button>
                        {b.title && b.preview && (
                          <span className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted line-clamp-1 mt-0.5">
                            {b.preview}
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-4">
                        <span className="px-2.5 py-1 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted text-label-sm">
                          {PROJECT_TYPE_LABELS[b.project_type] || b.project_type}
                        </span>
                      </td>
                      <td className="py-4 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-headline text-headline-sm tabular-nums">
                            {b.readiness_score}
                          </span>
                          {renderRiskBadge(b.readiness_score, b.risk_level)}
                        </div>
                      </td>
                      <td className="py-4 px-4 hidden md:table-cell text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                        {formatRelativeTime(b.created_at)}
                      </td>
                      <td className="py-4 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => navigate(`/workspace/${encodeURIComponent(b.id)}`)}
                            className="liquid-glass px-3.5 py-1.5 rounded-full text-label-sm cursor-pointer"
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDelete(b)}
                            className="px-3 py-1.5 rounded-full hover:bg-missing-tint text-missing-text dark:text-missing-highlight text-label-sm cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : (
          <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
            {pagedBriefs.map((b) => (
              <div
                key={b.id}
                className="interactive-card bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-4 flex flex-col justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() => navigate(`/workspace/${encodeURIComponent(b.id)}`)}
                  className="text-left cursor-pointer"
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                      {PROJECT_TYPE_LABELS[b.project_type] || b.project_type}
                    </span>
                    {renderRiskBadge(b.readiness_score, b.risk_level)}
                  </div>
                  <h3 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface mb-1 line-clamp-2">
                    {b.title || b.preview}
                  </h3>
                  <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
                    Readiness score {b.readiness_score}/100
                  </p>
                </button>
                <div className="flex items-center justify-between pt-2 border-t border-light-outline dark:border-dark-outline">
                  <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                    {formatRelativeTime(b.created_at)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPendingDelete(b)}
                    className="px-2 py-1 rounded-full hover:bg-missing-tint text-missing-text dark:text-missing-highlight text-label-sm cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}

        {/* Pagination Capsule */}
        {filteredBriefs.length > PAGE_SIZE && (
          <nav
            aria-label="Pagination"
            className="liquid-glass rounded-full px-4 py-2 flex flex-wrap items-center justify-between gap-3"
          >
            <span className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
              Page {safePage} of {totalPages}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-full text-label-sm disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1 rounded-full text-label-sm font-semibold disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </nav>
        )}
      </main>

      {/* Delete Confirmation Glass Modal */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-light-on-background/40 backdrop-blur-md"
          onClick={() => setPendingDelete(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Confirm delete brief"
        >
          <div
            className="w-full max-w-[400px] bg-light-surface/95 dark:bg-dark-surface/95 backdrop-blur-2xl border border-light-outline dark:border-dark-outline shadow-2xl rounded-xl p-6 fade-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface mb-2">
              Delete this brief?
            </h2>
            <p className="text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted mb-6">
              &ldquo;{pendingDelete.title || pendingDelete.preview}&rdquo; will be permanently
              removed from this session. Its public share links will stop working.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="glass" onClick={() => setPendingDelete(null)}>
                Cancel
              </Button>
              <Button variant="danger" onClick={handleConfirmDelete}>
                Delete
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
