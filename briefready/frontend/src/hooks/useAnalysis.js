import { useCallback, useState } from 'react';
import {
  ApiClientError,
  analyzeRequest,
  applyReplyProposal as apiApplyReply,
  createShareLink as apiCreateShareLink,
  deleteBrief as apiDeleteBrief,
  freezeBrief as apiFreezeBrief,
  generatePlan as apiGeneratePlan,
  getBrief as apiGetBrief,
  getConflicts as apiGetConflicts,
  getPlan as apiGetPlan,
  getSharedBrief as apiGetSharedBrief,
  listBriefs as apiListBriefs,
  proposeReply as apiProposeReply,
  rejectReplyProposal as apiRejectReply,
  revokeShareLink as apiRevokeShareLink,
  listActiveShares as apiListActiveShares,
  revokeShareById as apiRevokeShareById,
  updateBrief as apiUpdateBrief,
  restoreBriefRevision as apiRestoreRevision,
  deleteLocalDemoBrief,
  getLocalDemoBrief,
  isDemoId,
  loadLocalDemoBriefs,
  saveLocalDemoBrief,
} from '../api/client';
import {
  applyDemoMergeProposal,
  buildDemoConflicts,
  buildDemoMergeProposal,
  buildDemoPlan,
  createDemoShareLink,
  freezeDemoBrief,
  getDemoSharedBrief,
  revokeDemoShareLink,
} from '../utils/demoRound3';
import { computeLiveReadiness, getBriefTitle } from '../utils/highlight';

/**
 * Hook encapsulating API calls + seamless Demo Mode persistence for BriefReady.
 */
function createAnalysisSnapshot(brief) {
  const keys = [
    'raw_text',
    'project_type',
    'readiness',
    'normalization',
    'verification_proof',
    'confirmed_items',
    'unclear_items',
    'missing_items',
    'unverified_items',
    'editable_brief',
    'checklist',
    'client_questions',
    'messages',
  ];

  return structuredClone(
    Object.fromEntries(
      keys.map((key) => [key, brief[key]])
    )
  );
}

export function useAnalysis() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const clearError = useCallback(() => setError(null), []);

  const analyze = useCallback(async (rawText, projectType, signal, idempotencyKey) => {
    setLoading(true);
    setError(null);
    try {
      const brief = await analyzeRequest(rawText, projectType, signal, idempotencyKey);
      return brief;
    } catch (err) {
      if (err?.name === 'AbortError') return null;
      const normalized =
        err instanceof ApiClientError
          ? err
          : new ApiClientError(500, 'INTERNAL_ERROR', err?.message || 'Analysis failed.');
      setError(normalized);
      throw normalized;
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchBrief = useCallback(async (briefId) => {
    setLoading(true);
    setError(null);
    try {
      if (isDemoId(briefId)) {
        return getLocalDemoBrief(briefId);
      }
      return await apiGetBrief(briefId);
    } catch (err) {
      const normalized =
        err instanceof ApiClientError
          ? err
          : new ApiClientError(500, 'INTERNAL_ERROR', err?.message || 'Failed to load brief.');
      setError(normalized);
      throw normalized;
    } finally {
      setLoading(false);
    }
  }, []);

  const patchBrief = useCallback(async (briefId, patch, currentBrief) => {
    if (isDemoId(briefId, currentBrief)) {
      const now = new Date().toISOString();
      const nextBriefBase = {
        ...currentBrief,
        version: (currentBrief?.version || 1) + 1,
        ...(patch.editable_brief ? { editable_brief: patch.editable_brief } : {}),
        ...(patch.checklist ? { checklist: patch.checklist } : {}),
        revisions: [
          ...(currentBrief?.revisions || []),
          {
            saved_at: now,
            version: currentBrief?.version || 1,
            editable_brief: currentBrief?.editable_brief || {},
            checklist: currentBrief?.checklist || [],
            readiness: currentBrief?.readiness || null,
            analysis_snapshot: createAnalysisSnapshot(currentBrief),
          },
        ],
      };
      const nextBrief = {
        ...nextBriefBase,
        readiness: computeLiveReadiness({ ...nextBriefBase, is_demo: true }),
      };
      return saveLocalDemoBrief(nextBrief);
    }
    return apiUpdateBrief(briefId, patch, currentBrief?.version ?? null);
  }, []);

  const restoreRevision = useCallback(
    async (briefId, revision, currentBrief) => {
      if (!revision?.analysis_snapshot || !revision?.version) {
        throw new ApiClientError(
          409,
          'REVISION_SNAPSHOT_UNAVAILABLE',
          'This older revision does not contain a complete snapshot.'
        );
      }

      if (isDemoId(briefId, currentBrief)) {
        const snapshot = createAnalysisSnapshot(currentBrief);

        const restored = {
          ...currentBrief,
          ...structuredClone(revision.analysis_snapshot),
          version: (currentBrief.version || 1) + 1,
          revisions: [
            ...(currentBrief.revisions || []),
            {
              saved_at: new Date().toISOString(),
              version: currentBrief.version || 1,
              editable_brief: snapshot.editable_brief,
              checklist: snapshot.checklist,
              readiness: snapshot.readiness,
              analysis_snapshot: snapshot,
            },
          ],
        };

        return saveLocalDemoBrief(restored);
      }

      return apiRestoreRevision(
        briefId,
        revision.version,
        currentBrief.version || 1
      );
    },
    []
  );

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiListBriefs();
      return { briefs: res?.briefs || [], isDemoOnly: false };
    } catch {
      const demos = loadLocalDemoBriefs().map((b) => ({
        id: b.id,
        created_at: b.created_at,
        project_type: b.project_type,
        readiness_score: b.readiness?.score ?? 0,
        risk_level: b.readiness?.risk_level ?? 'high',
        open_decisions: b.readiness?.open_decisions ?? 0,
        title: getBriefTitle(b),
        preview:
          (b.raw_text || '').length > 100
            ? `${b.raw_text.slice(0, 100)}...`
            : b.raw_text || '',
        is_demo: true,
      }));
      return { briefs: demos, isDemoOnly: true };
    } finally {
      setLoading(false);
    }
  }, []);

  const removeBrief = useCallback(async (briefId, isDemo = false) => {
    if (isDemo || isDemoId(briefId)) {
      deleteLocalDemoBrief(briefId);
      return;
    }
    await apiDeleteBrief(briefId);
  }, []);

  const submitReplyProposal = useCallback(
    async (briefId, replyText, currentBrief, idempotencyKey) => {
      if (isDemoId(briefId, currentBrief)) {
        return buildDemoMergeProposal(currentBrief, replyText);
      }
      return apiProposeReply(
        briefId,
        replyText,
        currentBrief?.version ?? null,
        idempotencyKey
      );
    },
    []
  );

  const approveReplyProposal = useCallback(
    async (briefId, proposal, approvedChangeIds, currentBrief) => {
      if (isDemoId(briefId, currentBrief)) {
        const nextBrief = applyDemoMergeProposal(
          currentBrief,
          proposal,
          approvedChangeIds
        );
        return saveLocalDemoBrief(nextBrief);
      }
      return apiApplyReply(
        briefId,
        proposal.proposal_id,
        approvedChangeIds,
        currentBrief?.version ?? null
      );
    },
    []
  );

  const dismissReplyProposal = useCallback(
    async (briefId, proposalId, currentBrief) => {
      if (isDemoId(briefId, currentBrief)) {
        return { proposal_id: proposalId, status: 'rejected' };
      }
      return apiRejectReply(briefId, proposalId, currentBrief?.version ?? null);
    },
    []
  );

  const fetchPlan = useCallback(async (briefId, currentBrief) => {
    if (isDemoId(briefId, currentBrief)) {
      return buildDemoPlan(currentBrief);
    }
    return apiGetPlan(briefId);
  }, []);

  const createPlan = useCallback(async (briefId, currentBrief) => {
    if (isDemoId(briefId, currentBrief)) {
      return buildDemoPlan(currentBrief);
    }
    return apiGeneratePlan(briefId, currentBrief?.version ?? null);
  }, []);

  const fetchConflicts = useCallback(async (briefId, currentBrief) => {
    if (isDemoId(briefId, currentBrief)) {
      return buildDemoConflicts(currentBrief);
    }
    return apiGetConflicts(briefId);
  }, []);

  const freezeScope = useCallback(async (briefId, currentBrief) => {
    if (isDemoId(briefId, currentBrief)) {
      return freezeDemoBrief(currentBrief);
    }
    return apiFreezeBrief(briefId, currentBrief?.version ?? null);
  }, []);

  const createShare = useCallback(
    async (briefId, freezeId, expiresInHours, currentBrief) => {
      if (isDemoId(briefId, currentBrief)) {
        return createDemoShareLink(currentBrief, freezeId, expiresInHours);
      }
      return apiCreateShareLink(
        briefId,
        freezeId,
        expiresInHours,
        currentBrief?.version ?? null
      );
    },
    []
  );

  const revokeShare = useCallback(async (token, currentBrief) => {
    if (String(token || '').startsWith('demo-share-') || currentBrief?.is_demo) {
      revokeDemoShareLink(token);
      return;
    }
    await apiRevokeShareLink(token);
  }, []);

  const fetchActiveShares = useCallback(async (briefId, currentBrief) => {
    if (isDemoId(briefId, currentBrief)) return null;
    return apiListActiveShares(briefId);
  }, []);

  const revokeManagedShare = useCallback(async (briefId, share, currentBrief) => {
    if (isDemoId(briefId, currentBrief)) {
      revokeDemoShareLink(share.token);
      return;
    }

    if (share.share_id) {
      return apiRevokeShareById(briefId, share.share_id);
    }

    return apiRevokeShareLink(share.token);
  }, []);

  const fetchSharedBrief = useCallback(async (token) => {
    if (String(token || '').startsWith('demo-share-')) {
      const found = getDemoSharedBrief(token);
      if (!found) {
        throw new ApiClientError(
          404,
          'SHARE_UNAVAILABLE',
          'This share link is invalid, expired or revoked.'
        );
      }
      return found;
    }
    return apiGetSharedBrief(token);
  }, []);

  return {
    loading,
    error,
    clearError,
    analyze,
    fetchBrief,
    patchBrief,
    restoreRevision,
    fetchHistory,
    removeBrief,
    submitReplyProposal,
    approveReplyProposal,
    dismissReplyProposal,
    fetchPlan,
    createPlan,
    fetchConflicts,
    freezeScope,
    createShare,
    revokeShare,
    fetchActiveShares,
    revokeManagedShare,
    fetchSharedBrief,
  };
}
