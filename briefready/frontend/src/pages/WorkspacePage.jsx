import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  GitBranch,
  LineChart,
  MessageSquarePlus,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { Checklist } from '../components/brief/Checklist';
import { EditableBrief } from '../components/brief/EditableBrief';
import { ErrorMessage } from '../components/common/ErrorMessage';
import { WorkspaceSkeleton } from '../components/common/Spinner';
import { ExportBar } from '../components/export/ExportBar';
import { FreezeShareModal } from '../components/export/FreezeShareModal';
import { PrintableBrief } from '../components/export/PrintableBrief';
import { QuestionList } from '../components/questions/QuestionList';
import { AuditPanel } from '../components/workspace/AuditPanel';
import { BriefEvolution } from '../components/workspace/BriefEvolution';
import { ReadinessBadge } from '../components/workspace/ReadinessBadge';
import { SplitPane } from '../components/workspace/SplitPane';
import { useBriefWorkspace } from '../context/briefWorkspaceStore';
import { useAnalysis } from '../hooks/useAnalysis';
import { generateUuid } from '../hooks/useSession';
import { buildEvolutionEvents, formatTimestamp } from '../utils/exportBrief';
import {
  PROJECT_TYPE_LABELS,
  computeLiveReadiness,
  getAllAuditItems,
  getBriefTitle,
} from '../utils/highlight';

function pickInitialItemId(data) {
  const defaultUnclear = data?.unclear_items?.find((i) => i.verified);
  return defaultUnclear?.id ?? data?.confirmed_items?.[0]?.id ?? null;
}

/**
 * Page 1 — Main Workspace (/workspace/:id):
 * Restores the Round 2 split-pane experience with all 5 core sections together:
 * Audit, Brief & Checklist, Questions, and Brief Evolution (including Reply Merger).
 */
export function WorkspacePage({ onNotify }) {
  const { id } = useParams();
  const { activeBriefId } = useBriefWorkspace();
  const targetId = id || activeBriefId || 'demo';
  return <WorkspaceContent key={targetId} id={targetId} onNotify={onNotify} />;
}

function WorkspaceContent({ id, onNotify }) {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    briefsById,
    cacheBrief,
    setActiveBriefId,
    invalidateVersionCaches,
    frozenByKey,
    cacheFrozenSnapshot,
    getSharesForBrief,
    setSharesForBrief,
  } = useBriefWorkspace();

  const {
    fetchBrief,
    patchBrief,
    restoreRevision,
    submitReplyProposal,
    approveReplyProposal,
    dismissReplyProposal,
    freezeScope,
    createShare,
    fetchActiveShares,
    revokeManagedShare,
  } = useAnalysis();

  const navBrief = location.state?.brief?.id === id ? location.state.brief : null;
  const cachedBrief = briefsById[id] || navBrief || null;

  const [brief, setBrief] = useState(cachedBrief);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [versionConflictMsg, setVersionConflictMsg] = useState(null);

  const initialFocusQuote = location.state?.focusQuote || null;
  const initialFocusItemId = location.state?.focusItemId || null;
  const initialTab = location.state?.initialTab || 'audit';

  const [activeTab, setActiveTab] = useState(initialTab);
  const [mobileMessageMode, setMobileMessageMode] = useState(
    () => Boolean(initialFocusQuote)
  );
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [activeItemId, setActiveItemId] = useState(
    () => initialFocusItemId || initialFocusQuote?.item_id || pickInitialItemId(cachedBrief)
  );
  const [activeQuoteSpan, setActiveQuoteSpan] = useState(() => initialFocusQuote);
  const [revisionsOpen, setRevisionsOpen] = useState(false);

  // Reply Merger state (inside Evolution tab)
  const [pendingProposal, setPendingProposal] = useState(null);
  const [lastMergedVersion, setLastMergedVersion] = useState(null);
  const [submittingReply, setSubmittingReply] = useState(false);
  const [applyingProposal, setApplyingProposal] = useState(false);
  const [replyError, setReplyError] = useState(null);
  const replyIdempotencyRef = useRef({ signature: null, key: null });

  // Freeze & Share modal state
  const [freezeModalOpen, setFreezeModalOpen] = useState(false);
  const [justFrozen, setJustFrozen] = useState(false);
  const [freezing, setFreezing] = useState(false);
  const [creatingShare, setCreatingShare] = useState(false);
  const [loadingShares, setLoadingShares] = useState(false);
  const [revokingToken, setRevokingToken] = useState(null);
  const [freezeShareError, setFreezeShareError] = useState(null);

  const quoteRefs = useRef({});
  const cardRefs = useRef({});

  useEffect(() => {
    setActiveBriefId(id);
  }, [id, setActiveBriefId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchBrief(id)
      .then((data) => {
        if (!active) return;
        setBrief(data);
        cacheBrief(data);
        setActiveItemId(
          initialFocusItemId || initialFocusQuote?.item_id || pickInitialItemId(data)
        );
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
  }, [id, fetchBrief, cacheBrief, initialFocusItemId, initialFocusQuote]);

  // Scroll to deep-linked quote or item when arriving from Project Insights
  useEffect(() => {
    if (!brief || (!initialFocusQuote && !initialFocusItemId)) return;
    const timer = setTimeout(() => {
      const targetEl =
        (initialFocusQuote ? quoteRefs.current.__conflict_quote__ : null) ||
        (initialFocusItemId ? quoteRefs.current[initialFocusItemId] : null);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [brief, initialFocusQuote, initialFocusItemId]);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchBrief(id);
      setBrief(data);
      cacheBrief(data);
      setActiveItemId(pickInitialItemId(data));
      setActiveQuoteSpan(null);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [fetchBrief, id, cacheBrief]);

  const handleVersionConflict = useCallback(
    async (err) => {
      if (err?.code !== 'VERSION_CONFLICT') return false;
      const latest = err?.details?.current_brief;
      if (latest) {
        invalidateVersionCaches(latest.id, brief?.version || 1);
        setBrief(latest);
        cacheBrief(latest);
        setVersionConflictMsg(
          `This brief was updated elsewhere (now v${latest.version}). Workspace refreshed — please review and retry.`
        );
      } else {
        try {
          const fresh = await fetchBrief(id);
          invalidateVersionCaches(id, brief?.version || 1);
          setBrief(fresh);
          cacheBrief(fresh);
          setVersionConflictMsg(
            `Version conflict detected (now v${fresh?.version || 1}). Workspace refreshed.`
          );
        } catch {
          setVersionConflictMsg('This brief changed in another session. Please reload.');
        }
      }
      setPendingProposal(null);
      setLastMergedVersion(null);
      onNotify?.('Brief refreshed to latest version');
      return true;
    },
    [id, brief, fetchBrief, cacheBrief, invalidateVersionCaches, onNotify]
  );

  const allItems = useMemo(() => getAllAuditItems(brief), [brief]);
  const highlightItems = useMemo(
    () => [...(brief?.confirmed_items || []), ...(brief?.unclear_items || [])],
    [brief]
  );
  const activeItem = useMemo(
    () => allItems.find((i) => i.id === activeItemId) || null,
    [allItems, activeItemId]
  );
  const liveReadiness = useMemo(() => computeLiveReadiness(brief), [brief]);

  const selectAuditItem = useCallback((item, alsoScrollCard = false) => {
    if (!item) return;
    setActiveQuoteSpan(null);
    setActiveItemId(item.id);
    if (alsoScrollCard) {
      setMobileMessageMode(false);
      setActiveTab('audit');
      setTimeout(() => {
        const card = cardRefs.current[item.id];
        if (card) {
          card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 60);
    } else {
      setMobileSheetOpen(true);
    }
    if (item.verified && item.start !== null) {
      const span = quoteRefs.current[item.id];
      if (span) {
        span.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }, []);

  const handleSelectQuoteFromMessage = useCallback(
    (itemId) => {
      const target = allItems.find((i) => i.id === itemId);
      if (target) {
        selectAuditItem(target, true);
      } else {
        setActiveQuoteSpan(null);
        setActiveItemId(itemId);
        setActiveTab('audit');
      }
    },
    [allItems, selectAuditItem]
  );

  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
      if (e.key === 'Escape') {
        setActiveItemId(null);
        setActiveQuoteSpan(null);
        setRevisionsOpen(false);
        setFreezeModalOpen(false);
      } else if ((e.key === 'j' || e.key === 'J') && allItems.length > 0) {
        e.preventDefault();
        const idx = allItems.findIndex((i) => i.id === activeItemId);
        selectAuditItem(allItems[(idx + 1) % allItems.length], true);
      } else if ((e.key === 'k' || e.key === 'K') && allItems.length > 0) {
        e.preventDefault();
        const idx = allItems.findIndex((i) => i.id === activeItemId);
        selectAuditItem(allItems[(idx - 1 + allItems.length) % allItems.length], true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [allItems, activeItemId, selectAuditItem]);

  const applyUpdatedBrief = useCallback(
    (updated) => {
      if (!updated) return;
      if ((updated.version || 1) !== (brief?.version || 1)) {
        invalidateVersionCaches(updated.id, brief?.version || 1);
      }
      setBrief(updated);
      cacheBrief(updated);
    },
    [brief, cacheBrief, invalidateVersionCaches]
  );

  const handleSaveField = async (fieldKey, newValue) => {
    if (!brief) return;
    setIsSaving(true);
    try {
      const nextEditable = {
        ...brief.editable_brief,
        [fieldKey]: {
          ...brief.editable_brief[fieldKey],
          value: newValue,
          edited: true,
        },
      };
      const updated = await patchBrief(brief.id, { editable_brief: nextEditable }, brief);
      applyUpdatedBrief(updated);
      onNotify?.('Brief saved \u00b7 readiness updated');
    } catch (err) {
      if (!(await handleVersionConflict(err))) {
        onNotify?.(err?.message || 'Could not save edit');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleChecklist = async (entryId) => {
    if (!brief) return;
    const nextChecklist = (brief.checklist || []).map((entry) =>
      entry.id === entryId ? { ...entry, done: !entry.done } : entry
    );
    setBrief((prev) => ({ ...prev, checklist: nextChecklist }));
    try {
      const updated = await patchBrief(brief.id, { checklist: nextChecklist }, brief);
      applyUpdatedBrief(updated);
      onNotify?.('Checklist updated');
    } catch (err) {
      if (!(await handleVersionConflict(err))) {
        setBrief(brief);
        onNotify?.('Failed to update checklist');
      }
    }
  };

  const handleAddChecklistItem = async (text) => {
    if (!brief) return;
    const newEntry = {
      id: `k-${Date.now()}`,
      text,
      item_id: null,
      done: false,
    };
    const nextChecklist = [...(brief.checklist || []), newEntry];
    try {
      const updated = await patchBrief(brief.id, { checklist: nextChecklist }, brief);
      applyUpdatedBrief(updated);
      onNotify?.('Added deliverable');
    } catch (err) {
      if (!(await handleVersionConflict(err))) {
        onNotify?.('Failed to add deliverable');
      }
    }
  };

  const handleRestoreRevision = async (rev) => {
    if (!brief || !rev) return;
    setIsSaving(true);
    try {
      const updated = await restoreRevision(
        brief.id,
        rev,
        brief
      );
      applyUpdatedBrief(updated);
      setPendingProposal(null);
      setLastMergedVersion(null);
      setReplyError(null);
      setRevisionsOpen(false);
      onNotify?.(`Scope restored as version ${updated.version}`);
    } catch (err) {
      if (!(await handleVersionConflict(err))) {
        onNotify?.(err?.message || 'Could not restore revision');
      }
    } finally {
      setIsSaving(false);
    }
  };

  // Reply Merger handlers
  const handleSubmitReply = async (replyText) => {
    if (!brief) return false;
    setSubmittingReply(true);
    setReplyError(null);
    setLastMergedVersion(null);

    const signature = `${brief.id}:${brief.version || 1}:${replyText}`;
    if (replyIdempotencyRef.current.signature !== signature || !replyIdempotencyRef.current.key) {
      replyIdempotencyRef.current = { signature, key: generateUuid() };
    }

    try {
      const proposal = await submitReplyProposal(
        brief.id,
        replyText,
        brief,
        replyIdempotencyRef.current.key
      );
      replyIdempotencyRef.current = { signature: null, key: null };
      setPendingProposal(proposal);
      onNotify?.('Reply analyzed \u00b7 review diff before applying');
      return true;
    } catch (err) {
      if (
        err?.status >= 400 &&
        err?.status < 500 &&
        err?.code !== 'REQUEST_IN_PROGRESS'
      ) {
        replyIdempotencyRef.current = { signature: null, key: null };
      }
      if (!(await handleVersionConflict(err))) {
        setReplyError(err);
      }
      return false;
    } finally {
      setSubmittingReply(false);
    }
  };

  const handleApplyProposal = async (proposal, approvedChangeIds) => {
    if (!brief || !proposal) return;
    setApplyingProposal(true);
    setReplyError(null);
    try {
      const updated = await approveReplyProposal(
        brief.id,
        proposal,
        approvedChangeIds,
        brief
      );
      applyUpdatedBrief(updated);
      setPendingProposal(null);
      setLastMergedVersion(updated.version || null);
      onNotify?.(`Merged ${approvedChangeIds.length} changes \u00b7 now v${updated.version || 1}`);
    } catch (err) {
      if (!(await handleVersionConflict(err))) {
        setReplyError(err);
      }
    } finally {
      setApplyingProposal(false);
    }
  };

  const handleRejectProposal = async (proposal) => {
    if (!brief || !proposal) return;
    setApplyingProposal(true);
    setReplyError(null);
    try {
      await dismissReplyProposal(brief.id, proposal.proposal_id, brief);
      setPendingProposal(null);
      onNotify?.('Reply proposal rejected');
    } catch (err) {
      if (!(await handleVersionConflict(err))) {
        setReplyError(err);
      }
    } finally {
      setApplyingProposal(false);
    }
  };

  // Freeze & Share handlers
  const versionCount = brief?.version || (brief?.revisions?.length || 0) + 1;
  const frozenSnapshot = brief ? frozenByKey[`${brief.id}:${versionCount}`] || null : null;
  const shareLinks = brief ? getSharesForBrief(brief.id) : [];
  const shareLinksRef = useRef(shareLinks);
  shareLinksRef.current = shareLinks;

  const shareBriefRef = useRef(brief);
  shareBriefRef.current = brief;

  useEffect(() => {
    if (!freezeModalOpen || !shareBriefRef.current) return;

    let active = true;
    setLoadingShares(true);
    setFreezeShareError(null);

    fetchActiveShares(id, shareBriefRef.current)
      .then(async (remoteShares) => {
        if (!active || remoteShares === null) return;

        const localShares = await Promise.all(
          shareLinksRef.current.map(async (share) => {
            if (share.share_id || !share.token) return share;

            try {
              const digest = await crypto.subtle.digest(
                'SHA-256',
                new TextEncoder().encode(share.token)
              );

              const shareId = Array.from(new Uint8Array(digest))
                .map((byte) => byte.toString(16).padStart(2, '0'))
                .join('');

              return { ...share, share_id: shareId };
            } catch {
              return share;
            }
          })
        );

        if (!active) return;

        const merged = remoteShares.map((remote) => {
          const local = localShares.find(
            (share) => share.share_id === remote.share_id
          );

          return { ...local, ...remote };
        });

        setSharesForBrief(id, merged);
      })
      .catch((err) => {
        if (active) setFreezeShareError(err);
      })
      .finally(() => {
        if (active) setLoadingShares(false);
      });

    return () => {
      active = false;
    };
  }, [freezeModalOpen, id, fetchActiveShares, setSharesForBrief]);

  const handleFreeze = async () => {
    if (!brief) return;
    setFreezing(true);
    setFreezeShareError(null);
    setJustFrozen(false);
    try {
      const frozen = await freezeScope(brief.id, brief);
      cacheFrozenSnapshot(brief.id, frozen.brief_version, frozen);
      setJustFrozen(true);
      onNotify?.(`Requirements frozen for v${frozen.brief_version}`);
    } catch (err) {
      if (!(await handleVersionConflict(err))) {
        setFreezeShareError(err);
      }
    } finally {
      setFreezing(false);
    }
  };

  const handleCreateShare = async (freezeId, expiresInHours) => {
    if (!brief) return;
    setCreatingShare(true);
    setFreezeShareError(null);
    try {
      const share = await createShare(brief.id, freezeId, expiresInHours, brief);
      const next = [share, ...shareLinks.filter((s) => s.token !== share.token)];
      setSharesForBrief(brief.id, next);
      onNotify?.('Created read-only share link');
    } catch (err) {
      if (!(await handleVersionConflict(err))) {
        setFreezeShareError(err);
      }
    } finally {
      setCreatingShare(false);
    }
  };

  const handleRevokeShare = async (share) => {
    const token = share.share_id || share.token;
    if (!brief) return;
    setRevokingToken(token);
    setFreezeShareError(null);
    try {
      await revokeManagedShare(brief.id, share, brief);
      const next = shareLinks.filter(
        (s) => (s.share_id || s.token) !== token
      );
      setSharesForBrief(brief.id, next);
      onNotify?.('Share link revoked');
    } catch (err) {
      setFreezeShareError(err);
    } finally {
      setRevokingToken(null);
    }
  };

  const revisionTimeline = useMemo(() => {
    const list = brief?.revisions || [];
    return list
      .map((rev, idx) => {
        const nextState = idx + 1 < list.length ? list[idx + 1] : brief;
        const events = buildEvolutionEvents(rev, nextState);
        return {
          rev,
          versionNumber: rev.version ?? idx + 1,
          nextVersion: nextState?.version ?? (rev.version ?? idx + 1) + 1,
          events,
        };
      })
      .reverse();
  }, [brief]);

  const title = getBriefTitle(brief);
  const projectLabel = PROJECT_TYPE_LABELS[brief?.project_type] || 'Project';
  const auditCount =
    (brief?.confirmed_items?.length || 0) +
    (brief?.unclear_items?.length || 0) +
    (brief?.missing_items?.length || 0);
  const briefFieldCount = Object.keys(brief?.editable_brief || {}).length;
  const questionCount = brief?.client_questions?.length || 0;

  return (
    <>
      <main className="no-print relative z-10 max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-32 md:pb-12">
        {loading ? (
          <WorkspaceSkeleton />
        ) : error ? (
          <div className="max-w-xl mx-auto pt-6">
            <ErrorMessage
              error={error}
              onRetry={loadWorkspace}
              onBack={() => navigate('/')}
              onUseDemo={() => navigate('/workspace/demo')}
            />
          </div>
        ) : brief ? (
          <>
            {versionConflictMsg && (
              <div
                role="alert"
                className="mb-4 liquid-glass rounded-xl p-3.5 border-l-4 border-l-unclear flex items-center justify-between gap-3 fade-slide-up"
              >
                <div className="flex items-center gap-2 text-label-sm text-unclear dark:text-unclear-highlight">
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{versionConflictMsg}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setVersionConflictMsg(null)}
                  aria-label="Dismiss version conflict banner"
                  className="p-1 text-light-on-surface-muted cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Top Workspace Glass Capsule (Round 2 layout restored) */}
            <section className="relative z-30 liquid-glass rounded-xl p-4 sm:p-6 mb-6 flex flex-col gap-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                  <nav
                    aria-label="Breadcrumb"
                    className="flex flex-wrap items-center gap-1.5 text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted"
                  >
                    <Link
                      to="/history"
                      className="hover:text-light-on-surface dark:hover:text-dark-on-surface"
                    >
                      History
                    </Link>
                    <span>/</span>
                    <span className="px-2 py-0.5 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted text-label-sm">
                      {projectLabel}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted font-mono text-mono-sm">
                      v{versionCount}
                    </span>
                    {brief.is_demo && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint">
                        <Sparkles className="w-3 h-3" aria-hidden="true" />
                        Demo preview — simulated results
                      </span>
                    )}
                  </nav>

                  <h1 className="font-headline text-headline-md sm:text-headline-lg text-light-on-surface dark:text-dark-on-surface break-words">
                    {title}
                  </h1>
                </div>

                <ReadinessBadge readiness={liveReadiness} />
              </div>

              <div className="pt-3 border-t border-light-outline dark:border-dark-outline flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                <div className="flex flex-col gap-1.5 min-w-0">
                  <p className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                    Review the audit, clarify open decisions in Questions, then merge client replies. Open Project Insights before freezing your scope.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMessageMode(false);
                        setActiveTab('evolution');
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-label-sm font-semibold cursor-pointer transition-colors ${
                        activeTab === 'evolution'
                          ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                          : 'bg-light-primary-tint dark:bg-dark-primary-tint text-light-on-primary-tint dark:text-dark-on-primary-tint hover:brightness-95'
                      }`}
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      {pendingProposal ? 'Review pending reply merge' : 'Merge client reply'}
                    </button>
                    <Link
                      to={`/insights/${encodeURIComponent(brief.id)}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full liquid-glass text-label-sm font-semibold text-light-primary dark:text-dark-primary hover:underline whitespace-nowrap"
                    >
                      <LineChart className="w-3.5 h-3.5" aria-hidden="true" />
                      Project Insights &rarr;
                    </Link>
                  </div>
                </div>

                <ExportBar
                  brief={brief}
                  isFrozen={Boolean(frozenSnapshot)}
                  onOpenRevisions={() => setRevisionsOpen(true)}
                  onOpenFreezeShare={() => {
                    setFreezeShareError(null);
                    setJustFrozen(false);
                    setFreezeModalOpen(true);
                  }}
                  onNotify={onNotify}
                />
              </div>
            </section>

            {/* Left / Right Split Workspace (Original 4-tab Round 2 layout) */}
            <SplitPane
              brief={brief}
              rawText={brief.raw_text}
              highlightItems={highlightItems}
              activeItemId={activeItemId}
              activeItem={activeItem}
              activeQuoteSpan={activeQuoteSpan}
              activeTab={activeTab}
              mobileMessageMode={mobileMessageMode}
              onMobileMessageModeChange={setMobileMessageMode}
              mobileSheetOpen={mobileSheetOpen}
              onCloseMobileSheet={() => setMobileSheetOpen(false)}
              onTabChange={(next) => {
                setMobileMessageMode(false);
                setActiveTab(next);
              }}
              onSelectQuoteFromMessage={handleSelectQuoteFromMessage}
              quoteRefs={quoteRefs}
              rightTabsMeta={[
                { key: 'audit', label: 'Audit', count: auditCount },
                { key: 'brief', label: 'Brief & Checklist', count: briefFieldCount },
                { key: 'questions', label: 'Questions', count: questionCount },
                { key: 'evolution', label: 'Evolution', count: versionCount },
              ]}
            >
              {activeTab === 'audit' && (
                <AuditPanel
                  confirmedItems={brief.confirmed_items}
                  unclearItems={brief.unclear_items}
                  missingItems={brief.missing_items}
                  unverifiedItems={brief.unverified_items}
                  activeItemId={activeItemId}
                  onSelectItem={(item) => selectAuditItem(item, false)}
                  cardRefs={cardRefs}
                />
              )}

              {activeTab === 'brief' && (
                <div className="flex flex-col gap-6">
                  <EditableBrief
                    editableBrief={brief.editable_brief}
                    isSaving={isSaving}
                    onSaveField={handleSaveField}
                    onInspectItem={handleSelectQuoteFromMessage}
                  />
                  <Checklist
                    items={brief.checklist}
                    onToggle={handleToggleChecklist}
                    onAddItem={handleAddChecklistItem}
                    onInspectItem={handleSelectQuoteFromMessage}
                  />
                </div>
              )}

              {activeTab === 'questions' && (
                <QuestionList
                  brief={brief}
                  onSelectRelatedItem={handleSelectQuoteFromMessage}
                  onGoToReplyMerger={() => {
                    setMobileMessageMode(false);
                    setActiveTab('evolution');
                  }}
                  onNotify={onNotify}
                />
              )}

              {activeTab === 'evolution' && (
                <BriefEvolution
                  brief={brief}
                  isSaving={isSaving}
                  onRestoreRevision={handleRestoreRevision}
                  onGoToBriefTab={() => {
                    setMobileMessageMode(false);
                    setActiveTab('brief');
                  }}
                  onOpenInsightsPlan={() =>
                    navigate(`/insights/${encodeURIComponent(brief.id)}`, {
                      state: { initialSection: 'plan', fromMerge: true },
                    })
                  }
                  pendingProposal={pendingProposal}
                  lastMergedVersion={lastMergedVersion}
                  submittingReply={submittingReply}
                  applyingProposal={applyingProposal}
                  replyError={replyError}
                  onSubmitReply={handleSubmitReply}
                  onApplyProposal={handleApplyProposal}
                  onRejectProposal={handleRejectProposal}
                  onDismissReplyError={() => setReplyError(null)}
                />
              )}
            </SplitPane>
          </>
        ) : null}
      </main>

      {/* Print / Save-as-PDF layout (only visible when printing) */}
      <PrintableBrief brief={brief} liveReadiness={liveReadiness} />

      {/* Freeze Scope & Capability-Tokenized Read-Only Share Modal */}
      <FreezeShareModal
        open={freezeModalOpen}
        brief={brief}
        frozenSnapshot={frozenSnapshot}
        justFrozen={justFrozen}
        shareLinks={shareLinks}
        loadingShares={loadingShares}
        freezing={freezing}
        creatingShare={creatingShare}
        revokingToken={revokingToken}
        error={freezeShareError}
        onClose={() => setFreezeModalOpen(false)}
        onFreeze={handleFreeze}
        onCreateShare={handleCreateShare}
        onRevokeShare={handleRevokeShare}
        onNotify={onNotify}
      />

      {/* Revisions Slide-Over Glass Drawer */}
      {revisionsOpen && brief && (
        <div
          className="no-print fixed inset-0 z-[100] bg-light-on-background/40 backdrop-blur-sm flex justify-end"
          onClick={() => setRevisionsOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Brief revisions"
        >
          <div
            className="w-full max-w-[440px] h-full bg-light-surface/95 dark:bg-dark-surface/95 backdrop-blur-2xl border-l border-light-outline dark:border-dark-outline shadow-2xl p-4 sm:p-6 flex flex-col gap-4 overflow-y-auto fade-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-light-outline dark:border-dark-outline">
              <div>
                <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                  Revision history
                </h2>
                <p className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Snapshots saved automatically on every edit and merged reply.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close revisions"
                onClick={() => setRevisionsOpen(false)}
                className="liquid-glass w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-4 rounded-lg border border-light-primary/35 dark:border-dark-primary/35 bg-light-primary-tint/45 dark:bg-dark-primary-tint/45">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-label-sm font-semibold text-light-primary dark:text-dark-primary">
                  Current active brief (v{versionCount})
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  {(brief.revisions || []).length} snapshot
                  {(brief.revisions || []).length === 1 ? '' : 's'}
                </span>
              </div>
              <p className="text-body-md text-light-on-surface dark:text-dark-on-surface mb-2">
                {Object.values(brief.editable_brief || {}).filter((f) => f.edited).length} human
                edits &middot; {(brief.checklist || []).filter((c) => c.done).length}/
                {(brief.checklist || []).length} checklist done
              </p>
              <button
                type="button"
                onClick={() => {
                  setRevisionsOpen(false);
                  setActiveTab('evolution');
                }}
                className="text-label-sm font-semibold text-light-primary dark:text-dark-primary inline-flex items-center gap-1 hover:underline cursor-pointer"
              >
                <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
                Open full Evolution Timeline &rarr;
              </button>
            </div>

            {revisionTimeline.length === 0 ? (
              <div className="p-4 rounded-lg border border-dashed border-light-outline dark:border-dark-outline text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                No prior snapshots yet. Edit any field in <strong>Brief &amp; Checklist</strong> or
                merge a reply in <strong>Evolution</strong> &mdash; your previous state will appear
                here so you can compare and restore anytime.
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {revisionTimeline.map(({ rev, versionNumber, nextVersion, events }) => (
                  <div
                    key={`${rev.saved_at}-${versionNumber}`}
                    className="p-4 rounded-lg border border-light-outline dark:border-dark-outline bg-light-paper dark:bg-dark-paper flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-label-sm font-semibold text-light-primary dark:text-dark-primary">
                        v{versionNumber} &rarr; v{nextVersion} &middot;{' '}
                        {formatTimestamp(rev.saved_at)}
                      </span>
                      <button
                        type="button"
                        disabled={isSaving || !rev.analysis_snapshot || !rev.version}
                        title={
                          rev.analysis_snapshot && rev.version
                            ? 'Restore this scope as a new version'
                            : 'Full snapshot unavailable for this older revision'
                        }
                        onClick={() => handleRestoreRevision(rev)}
                        className="liquid-glass px-3 py-1 rounded-full text-label-sm text-light-on-surface dark:text-dark-on-surface inline-flex items-center gap-1 cursor-pointer hover:scale-[1.03] transition-transform"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        {rev.analysis_snapshot && rev.version
                          ? 'Restore'
                          : 'Snapshot unavailable'}
                      </button>
                    </div>

                    {events.length > 0 ? (
                      <ul className="flex flex-col gap-1 text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                        {events.map((ev, i) => (
                          <li key={i} className="font-mono text-mono-sm">
                            &bull; {ev.title}
                            {ev.detail ? ` (${ev.detail})` : ''}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-label-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
                        Saved prior brief &amp; checklist state.
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
