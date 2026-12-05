# API Contract (v0.1 DRAFT)

The single agreement between **frontend ↔ backend ↔ AI module**.
Source of truth for shapes = `ai/schemas.py` (Pydantic). If this doc and the code disagree, fix the doc in the same PR.

**Rule:** changing anything here needs approval from Sneha (AI), Kajol (backend) and Palak (frontend).

---

## Conventions

- Base URL: `http://localhost:8000` locally, the Render URL in production. All endpoints are under `/api`.
- Format: JSON in, JSON out, UTF-8.
- **Guest sessions (no login):** the frontend generates a random UUID once, stores it in the browser,
  and sends it on every request as the header `X-Session-Id: <uuid>`. The backend only returns briefs
  that belong to that session id. (This separates users; it is not authentication.)
- Highlight offsets (`start`, `end`) are character positions in the **`raw_text` returned by the API**,
  end exclusive. The frontend must render that exact string, never the original unmodified paste,
  so offsets always line up.

---

## Endpoints

| Method | Path | Purpose | Owner |
|---|---|---|---|
| `POST` | `/api/analyze` | Analyse a pasted request; saves and returns a brief | Kajol (calls Sneha's pipeline) |
| `GET` | `/api/briefs` | List this session's saved briefs (newest first) | Kajol |
| `GET` | `/api/briefs/{id}` | Fetch one saved brief | Kajol |
| `PATCH` | `/api/briefs/{id}` | Save the user's edits (adds a revision) | Kajol |
| `DELETE` | `/api/briefs/{id}` | Delete a brief permanently | Kajol |
| `GET` | `/health` | Uptime check (no `/api` prefix) | Kajol |

---

### `POST /api/analyze`

**Request**

```json
{
  "raw_text": "Hey! Need a clean, mobile-friendly website for my bakery...",
  "project_type": "website"
}
```

| Field | Type | Rules |
|---|---|---|
| `raw_text` | string | required, 1 to 5,000 characters after trimming |
| `project_type` | string | one of `website`, `mobile_app`, `design`, `general` (default `general`) |

**Response `200`: the `Brief` object** (shape below).

---

### `GET /api/briefs`

**Response `200`**

```json
{ "briefs": [ { "id": "...", "created_at": "...", "project_type": "website",
                "readiness_score": 38, "preview": "Hey! Need a clean, mobile-friendly..." } ] }
```

### `GET /api/briefs/{id}`: returns the full `Brief` object.

### `PATCH /api/briefs/{id}`

Saves what the user edited. Only these fields can be changed:

```json
{
  "editable_brief": { },
  "checklist": [ ]
}
```

Backend stores the previous version in `revisions[]` and returns the updated `Brief`.

### `DELETE /api/briefs/{id}`: returns `204 No Content`.

---

## The `Brief` object

```json
{
  "id": "665f...",
  "created_at": "2026-12-05T10:42:00Z",
  "project_type": "website",
  "raw_text": "…normalised client message…",

  "readiness": {
    "score": 38,
    "risk_level": "high",
    "open_decisions": 6
  },

  "confirmed_items": [ { "...Item..." } ],
  "unclear_items":   [ { "...Item..." } ],
  "missing_items":   [ { "...Item..." } ],

  "editable_brief": {
    "client_name":   { "value": "Sweet Crumbs", "status": "confirmed", "item_id": "c1" },
    "launch_date":   { "value": "To be confirmed", "status": "unclear", "item_id": "u1" },
    "budget":        { "value": "To be confirmed", "status": "missing", "item_id": "m3" }
  },

  "checklist": [
    { "id": "k1", "text": "Menu page with cake catalogue", "item_id": "c2", "done": false }
  ],

  "client_questions": [
    { "id": "q1", "priority": 1, "text": "What payment methods do you want?", "item_id": "m1" }
  ],

  "revisions": []
}
```

### `Item` (used in `confirmed_items`, `unclear_items`, `missing_items`)

| Field | Type | Notes |
|---|---|---|
| `id` | string | e.g. `c1`, `u2`, `m3`. Stable within one brief. |
| `category` | string | rubric pillar: `identity`, `deliverables`, `functional_scope`, `timeline`, `budget`, `assets_hosting` |
| `label` | string | short title, e.g. "Online ordering" |
| `status` | string | `confirmed` \| `unclear` \| `missing` |
| `exact_quote` | string \| null | the client's exact words. **`null` for missing items.** |
| `start`, `end` | int \| null | highlight offsets. Only set when `verified` is true. |
| `verified` | boolean | true only if the quote was found verbatim in `raw_text` by the Python verifier |
| `reason` | string \| null | why it is unclear or why the decision matters |

**Guarantees the frontend can rely on**

1. Every item in `confirmed_items` / `unclear_items` has `verified: true`, a quote and offsets. Items whose quote failed verification are dropped from these lists (or moved to `unverified_items`, a decision to confirm; see below).
2. `missing_items` never have a quote or offsets.
3. Every field in `editable_brief` whose `status` is not `confirmed` has the value `"To be confirmed"`. Nothing is ever invented.
4. `client_questions` are sorted by `priority` (1 = most important), 3 to 5 entries.

### Readiness `risk_level`: `low` | `medium` | `high`

(Score thresholds to be decided by Sneha in `ai/scoring.py`, then recorded here.)

---

## Errors

Every error uses the same shape so the frontend needs only one handler:

```json
{ "error": { "code": "EMPTY_INPUT", "message": "Please paste a client message." } }
```

| HTTP | `code` | When |
|---|---|---|
| 422 | `EMPTY_INPUT` | `raw_text` empty or whitespace only |
| 422 | `INPUT_TOO_LONG` | over 5,000 characters |
| 422 | `INVALID_PROJECT_TYPE` | not one of the four allowed values |
| 404 | `NOT_FOUND` | brief id does not exist **or belongs to another session** |
| 429 | `RATE_LIMITED` | too many requests (protects the Gemini quota) |
| 502 | `AI_BAD_RESPONSE` | Gemini returned invalid JSON after retries |
| 503 | `AI_UNAVAILABLE` | Gemini unreachable or timed out |
| 500 | `INTERNAL_ERROR` | anything unexpected |

---

## Open decisions (resolve in the first PR review)

- [ ] **Unverified items:** drop silently, or return them in a separate `unverified_items` list so the UI can show "AI claim could not be verified"? (Sneha's recommendation: return them separately, since this is a selling point for the judges.)
- [ ] **Max input length:** 5,000 characters OK?
- [ ] **Session header:** `X-Session-Id` as above, or cookie-based? (Header is simpler across Vercel and Render domains.)
- [ ] **Score thresholds** for `low` / `medium` / `high`.