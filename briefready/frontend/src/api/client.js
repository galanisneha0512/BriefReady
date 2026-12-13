import mockAnalyzeResponse from '../mocks/analyzeResponse.json';
import { generateUuid, getOrCreateSessionId } from '../hooks/useSession';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '');
const DEMO_STORAGE_KEY = 'briefready_demo_briefs_v1';

export const DEMO_BRIEF_ID = 'demo';

export class ApiClientError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code || 'INTERNAL_ERROR';
    this.details = details;
  }
}

export function isDemoId(briefId, brief = null) {
  return Boolean(
    brief?.is_demo ||
      briefId === DEMO_BRIEF_ID ||
      String(briefId || '').startsWith('demo-')
  );
}

async function request(path, options = {}, { includeSession = true } = {}) {
  const headers = {
    ...(includeSession ? { 'X-Session-Id': getOrCreateSessionId() } : {}),
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers || {}),
  };

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiClientError(
      0,
      'NETWORK_ERROR',
      'Unable to reach the BriefReady server. Your pasted message is safe.'
    );
  }

  if (response.status === 204) {
    return null;
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const code =
      data?.error?.code ||
      (response.status === 429
        ? 'RATE_LIMITED'
        : response.status === 409
        ? 'VERSION_CONFLICT'
        : 'INTERNAL_ERROR');
    const message =
      data?.error?.message ||
      (response.status === 404
        ? 'Brief not found.'
        : 'Something went wrong while talking to the server.');
    const details = data?.error?.details ?? null;
    throw new ApiClientError(response.status, code, message, details);
  }

  return data;
}

function versionHeaders(version) {
  if (version === null || version === undefined) return {};
  return { 'If-Match': String(version) };
}

export async function analyzeRequest(
  rawText,
  projectType = 'general',
  signal,
  idempotencyKey = generateUuid()
) {
  return request('/api/analyze', {
    method: 'POST',
    headers: {
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
    body: JSON.stringify({
      raw_text: rawText,
      project_type: projectType,
    }),
    signal,
  });
}

export async function listBriefs() {
  return request('/api/briefs', { method: 'GET' });
}

export async function getBrief(briefId) {
  return request(`/api/briefs/${encodeURIComponent(briefId)}`, { method: 'GET' });
}

export async function updateBrief(briefId, patch, version = null) {
  return request(`/api/briefs/${encodeURIComponent(briefId)}`, {
    method: 'PATCH',
    headers: versionHeaders(version),
    body: JSON.stringify(patch),
  });
}

export async function restoreBriefRevision(
  briefId,
  targetVersion,
  currentVersion
) {
  return request(
    `/api/briefs/${encodeURIComponent(briefId)}/revisions/${encodeURIComponent(targetVersion)}/restore`,
    {
      method: 'POST',
      headers: versionHeaders(currentVersion),
    }
  );
}

export async function deleteBrief(briefId) {
  return request(`/api/briefs/${encodeURIComponent(briefId)}`, { method: 'DELETE' });
}

/* -------------------------------------------------------------------------
 * Round 3: Client Reply Merger
 * ------------------------------------------------------------------------- */

export async function proposeReply(
  briefId,
  replyText,
  version = null,
  idempotencyKey = generateUuid()
) {
  return request(`/api/briefs/${encodeURIComponent(briefId)}/replies`, {
    method: 'POST',
    headers: {
      ...versionHeaders(version),
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
    body: JSON.stringify({ reply_text: replyText }),
  });
}

export async function applyReplyProposal(
  briefId,
  proposalId,
  approvedChangeIds,
  version = null
) {
  return request(
    `/api/briefs/${encodeURIComponent(briefId)}/replies/${encodeURIComponent(proposalId)}/apply`,
    {
      method: 'POST',
      headers: versionHeaders(version),
      body: JSON.stringify({ approved_change_ids: approvedChangeIds }),
    }
  );
}

export async function rejectReplyProposal(briefId, proposalId, version = null) {
  return request(
    `/api/briefs/${encodeURIComponent(briefId)}/replies/${encodeURIComponent(proposalId)}/reject`,
    {
      method: 'POST',
      headers: versionHeaders(version),
    }
  );
}

/* -------------------------------------------------------------------------
 * Round 3: Milestone & Blocker Planner
 * ------------------------------------------------------------------------- */

export async function getPlan(briefId) {
  return request(`/api/briefs/${encodeURIComponent(briefId)}/plan`, {
    method: 'GET',
  });
}

export async function generatePlan(briefId, version = null) {
  return request(`/api/briefs/${encodeURIComponent(briefId)}/plan`, {
    method: 'POST',
    headers: versionHeaders(version),
  });
}

/* -------------------------------------------------------------------------
 * Round 3: Conflict Detection
 * ------------------------------------------------------------------------- */

export async function getConflicts(briefId) {
  return request(`/api/briefs/${encodeURIComponent(briefId)}/conflicts`, {
    method: 'GET',
  });
}

/* -------------------------------------------------------------------------
 * Round 3: Freeze & Capability-Tokenized Read-Only Share
 * ------------------------------------------------------------------------- */

export async function freezeBrief(briefId, version = null) {
  return request(`/api/briefs/${encodeURIComponent(briefId)}/freeze`, {
    method: 'POST',
    headers: versionHeaders(version),
  });
}

export async function createShareLink(
  briefId,
  freezeId,
  expiresInHours = 168,
  version = null
) {
  return request(`/api/briefs/${encodeURIComponent(briefId)}/shares`, {
    method: 'POST',
    headers: versionHeaders(version),
    body: JSON.stringify({
      freeze_id: freezeId,
      expires_in_hours: expiresInHours,
    }),
  });
}

export async function listActiveShares(briefId) {
  return request(
    `/api/briefs/${encodeURIComponent(briefId)}/shares`,
    { method: 'GET' }
  );
}

export async function revokeShareById(briefId, shareId) {
  return request(
    `/api/briefs/${encodeURIComponent(briefId)}/shares/${encodeURIComponent(shareId)}`,
    { method: 'DELETE' }
  );
}

export async function revokeShareLink(token) {
  return request(`/api/shares/${encodeURIComponent(token)}`, {
    method: 'DELETE',
  });
}

export async function getSharedBrief(token) {
  return request(
    `/api/shared/${encodeURIComponent(token)}`,
    { method: 'GET' },
    { includeSession: false }
  );
}

export async function checkHealth() {
  try {
    const res = await fetch(`${API_BASE}/health`);
    return res.ok;
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------------------
 * Local Demo / Offline Preview Helpers (used for /workspace/demo or fallback)
 * ------------------------------------------------------------------------- */

export function getSeedDemoBrief() {
  return {
    ...structuredClone(mockAnalyzeResponse),
    id: DEMO_BRIEF_ID,
    version: 1,
    messages: [],
    is_demo: true,
  };
}

export function loadLocalDemoBriefs() {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) {
      const seed = [getSeedDemoBrief()];
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : [getSeedDemoBrief()];
  } catch {
    return [getSeedDemoBrief()];
  }
}

export function getLocalDemoBrief(briefId) {
  const list = loadLocalDemoBriefs();
  return list.find((b) => b.id === briefId) || getSeedDemoBrief();
}

export function saveLocalDemoBrief(brief) {
  const list = loadLocalDemoBriefs();
  const idx = list.findIndex((b) => b.id === brief.id);
  const next = idx >= 0 ? list.map((b, i) => (i === idx ? brief : b)) : [brief, ...list];
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return brief;
}

export function deleteLocalDemoBrief(briefId) {
  const list = loadLocalDemoBriefs().filter((b) => b.id !== briefId);
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
  return list;
}
