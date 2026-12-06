import mockAnalyzeResponse from '../mocks/analyzeResponse.json';
import { getOrCreateSessionId } from '../hooks/useSession';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '');
const DEMO_STORAGE_KEY = 'briefready_demo_briefs_v1';

export const DEMO_BRIEF_ID = 'demo';

export class ApiClientError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code || 'INTERNAL_ERROR';
  }
}

async function request(path, options = {}) {
  const sessionId = getOrCreateSessionId();
  const headers = {
    'X-Session-Id': sessionId,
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
    const code = data?.error?.code || (response.status === 429 ? 'RATE_LIMITED' : 'INTERNAL_ERROR');
    const message =
      data?.error?.message ||
      (response.status === 404
        ? 'Brief not found.'
        : 'Something went wrong while talking to the server.');
    throw new ApiClientError(response.status, code, message);
  }

  return data;
}

export async function analyzeRequest(rawText, projectType = 'general', signal) {
  return request('/api/analyze', {
    method: 'POST',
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

export async function updateBrief(briefId, patch) {
  return request(`/api/briefs/${encodeURIComponent(briefId)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export async function deleteBrief(briefId) {
  return request(`/api/briefs/${encodeURIComponent(briefId)}`, { method: 'DELETE' });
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
