import { useCallback, useState } from 'react';
import {
  ApiClientError,
  DEMO_BRIEF_ID,
  analyzeRequest,
  deleteBrief as apiDeleteBrief,
  getBrief as apiGetBrief,
  listBriefs as apiListBriefs,
  updateBrief as apiUpdateBrief,
  deleteLocalDemoBrief,
  getLocalDemoBrief,
  loadLocalDemoBriefs,
  saveLocalDemoBrief,
} from '../api/client';
import { getBriefTitle } from '../utils/highlight';

/**
 * Hook encapsulating API calls + seamless Demo Mode persistence for BriefReady.
 */
export function useAnalysis() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const clearError = useCallback(() => setError(null), []);

  const analyze = useCallback(async (rawText, projectType, signal) => {
    setLoading(true);
    setError(null);
    try {
      const brief = await analyzeRequest(rawText, projectType, signal);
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
      if (briefId === DEMO_BRIEF_ID || String(briefId).startsWith('demo-')) {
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
    if (briefId === DEMO_BRIEF_ID || String(briefId).startsWith('demo-') || currentBrief?.is_demo) {
      const now = new Date().toISOString();
      const nextBrief = {
        ...currentBrief,
        ...(patch.editable_brief ? { editable_brief: patch.editable_brief } : {}),
        ...(patch.checklist ? { checklist: patch.checklist } : {}),
        revisions: [
          ...(currentBrief?.revisions || []),
          {
            saved_at: now,
            editable_brief: currentBrief?.editable_brief || {},
            checklist: currentBrief?.checklist || [],
          },
        ],
      };
      return saveLocalDemoBrief(nextBrief);
    }
    return apiUpdateBrief(briefId, patch);
  }, []);

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiListBriefs();
      return { briefs: res?.briefs || [], isDemoOnly: false };
    } catch {
      // Fall back to locally stored demo briefs if backend/MongoDB isn't running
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
    if (isDemo || briefId === DEMO_BRIEF_ID || String(briefId).startsWith('demo-')) {
      deleteLocalDemoBrief(briefId);
      return;
    }
    await apiDeleteBrief(briefId);
  }, []);

  return {
    loading,
    error,
    clearError,
    analyze,
    fetchBrief,
    patchBrief,
    fetchHistory,
    removeBrief,
  };
}
