import { getSessionId } from "../hooks/useSession";
import mock from "../mocks/analyzeResponse.json";

const BASE = (import.meta.env.VITE_API_URL || "http://localhost:8000").replace(
  /\/$/,
  "",
);
const USE_MOCK = import.meta.env.VITE_USE_MOCK === "true";

export class ApiError extends Error {
  constructor(code, message, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function request(path, { method = "GET", body } = {}) {
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-Session-Id": getSessionId(),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(
      "NETWORK_ERROR",
      "Could not reach the server. Check your connection and try again.",
      0,
    );
  }
  if (res.status === 204) return null; // DELETE: no body, never parse
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok) {
    const e = data?.error;
    throw new ApiError(
      e?.code || "HTTP_ERROR",
      e?.message || `Request failed (${res.status}).`,
      res.status,
    );
  }
  return data;
}

/* ---------- Mock mode: lets the whole UI run before the backend is live ---------- */
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let store = null;
const seed = () => (store ||= [structuredClone(mock)]);
const summary = (b) => ({
  id: b.id,
  created_at: b.created_at,
  project_type: b.project_type,
  readiness_score: b.readiness.score,
  preview:
    b.raw_text.length > 100 ? b.raw_text.slice(0, 100) + "…" : b.raw_text,
});
const notFound = () => new ApiError("NOT_FOUND", "Brief not found.", 404);

const mockApi = {
  async analyze() {
    await wait(7500); // long enough to show the analysing stages
    const b = structuredClone(mock);
    b.id = String(Date.now());
    b.created_at = new Date().toISOString();
    seed().unshift(b);
    return b;
  },
  async list() {
    await wait(300);
    return { briefs: seed().map(summary) };
  },
  async get(id) {
    await wait(300);
    const b = seed().find((x) => x.id === id);
    if (!b) throw notFound();
    return structuredClone(b);
  },
  async update(id, patch) {
    const b = seed().find((x) => x.id === id);
    if (!b) throw notFound();
    if (patch.editable_brief) b.editable_brief = patch.editable_brief;
    if (patch.checklist) b.checklist = patch.checklist;
    return structuredClone(b);
  },
  async remove(id) {
    store = seed().filter((x) => x.id !== id);
    return null;
  },
};

export const api = {
  analyze: (raw_text, project_type) =>
    USE_MOCK
      ? mockApi.analyze()
      : request("/api/analyze", {
          method: "POST",
          body: { raw_text, project_type },
        }),
  listBriefs: () => (USE_MOCK ? mockApi.list() : request("/api/briefs")),
  getBrief: (id) => (USE_MOCK ? mockApi.get(id) : request(`/api/briefs/${id}`)),
  // PATCH replaces the whole collection: always send the complete editable_brief / checklist.
  updateBrief: (id, patch) =>
    USE_MOCK
      ? mockApi.update(id, patch)
      : request(`/api/briefs/${id}`, { method: "PATCH", body: patch }),
  deleteBrief: (id) =>
    USE_MOCK
      ? mockApi.remove(id)
      : request(`/api/briefs/${id}`, { method: "DELETE" }),
};
