import { useCallback, useState } from 'react';
import { BriefWorkspaceContext } from './briefWorkspaceStore';

const ACTIVE_BRIEF_KEY = 'briefready_active_brief_id';
const SHARE_SESSION_PREFIX = 'briefready_shares_';
const FROZEN_STORAGE_KEY = 'briefready_frozen_snapshots';

function loadStoredFrozenSnapshots() {
  try {
    const raw = sessionStorage.getItem(FROZEN_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function readStoredActiveBriefId() {
  try {
    return sessionStorage.getItem(ACTIVE_BRIEF_KEY) || 'demo';
  } catch {
    return 'demo';
  }
}

function loadSessionShares(briefId) {
  if (!briefId) return [];
  try {
    const raw = sessionStorage.getItem(`${SHARE_SESSION_PREFIX}${briefId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveSessionShares(briefId, shares) {
  if (!briefId) return;
  try {
    sessionStorage.setItem(`${SHARE_SESSION_PREFIX}${briefId}`, JSON.stringify(shares));
  } catch {
    // ignore storage errors
  }
}

export function BriefWorkspaceProvider({ children }) {
  const [activeBriefId, setActiveBriefIdState] = useState(readStoredActiveBriefId);
  const [briefsById, setBriefsById] = useState({});
  const [plansByKey, setPlansByKey] = useState({});
  const [planMissingKeys, setPlanMissingKeys] = useState({});
  const [conflictsByKey, setConflictsByKey] = useState({});
  const [frozenByKey, setFrozenByKey] = useState(loadStoredFrozenSnapshots);
  const [sharesByBrief, setSharesByBrief] = useState({});

  const setActiveBriefId = useCallback((briefId) => {
    if (!briefId) return;
    setActiveBriefIdState(briefId);
    try {
      sessionStorage.setItem(ACTIVE_BRIEF_KEY, briefId);
    } catch {
      // ignore storage errors
    }
  }, []);

  const cacheBrief = useCallback(
    (brief) => {
      if (!brief?.id) return;
      setActiveBriefId(brief.id);
      setBriefsById((prev) => ({ ...prev, [brief.id]: brief }));
    },
    [setActiveBriefId]
  );

  const cachePlan = useCallback((briefId, version, plan) => {
    const key = `${briefId}:${version || 1}`;
    setPlansByKey((prev) => ({ ...prev, [key]: plan }));
    setPlanMissingKeys((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const markPlanMissing = useCallback((briefId, version) => {
    const key = `${briefId}:${version || 1}`;
    setPlanMissingKeys((prev) => ({ ...prev, [key]: true }));
  }, []);

  const cacheConflicts = useCallback((briefId, version, report) => {
    const key = `${briefId}:${version || 1}`;
    setConflictsByKey((prev) => ({ ...prev, [key]: report }));
  }, []);

  const invalidateVersionCaches = useCallback((briefId, version) => {
    const key = `${briefId}:${version || 1}`;
    setPlansByKey((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setPlanMissingKeys((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setConflictsByKey((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const cacheFrozenSnapshot = useCallback((briefId, version, frozen) => {
    const key = `${briefId}:${version || 1}`;
    setFrozenByKey((prev) => {
      const next = { ...prev, [key]: frozen };
      try {
        sessionStorage.setItem(FROZEN_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const getSharesForBrief = useCallback(
    (briefId) => {
      if (!briefId) return [];
      return sharesByBrief[briefId] ?? loadSessionShares(briefId);
    },
    [sharesByBrief]
  );

  const setSharesForBrief = useCallback((briefId, shares) => {
    if (!briefId) return;
    saveSessionShares(briefId, shares);
    setSharesByBrief((prev) => ({ ...prev, [briefId]: shares }));
  }, []);

  return (
    <BriefWorkspaceContext.Provider
      value={{
        activeBriefId,
        setActiveBriefId,
        briefsById,
        cacheBrief,
        plansByKey,
        planMissingKeys,
        cachePlan,
        markPlanMissing,
        conflictsByKey,
        cacheConflicts,
        invalidateVersionCaches,
        frozenByKey,
        cacheFrozenSnapshot,
        getSharesForBrief,
        setSharesForBrief,
      }}
    >
      {children}
    </BriefWorkspaceContext.Provider>
  );
}
