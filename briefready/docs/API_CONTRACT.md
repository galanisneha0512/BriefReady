# API Contract (v1.0, Round 3)

The single agreement between **frontend, backend and the AI module**.
Source of truth for shapes: `ai/schemas.py` (Pydantic). If this document and the code disagree, fix the document in the same PR.

**Rule:** a change to a shape needs approval from the owner of each side that touches it (AI: Sneha, backend: Kajol, frontend: Palak / Nikita).

---

## 1. Conventions

- Base URL: `http://localhost:8000` locally, the Render URL in production. JSON in, JSON out, UTF-8.
- **Guest sessions, no login.** The frontend creates a random UUID once, keeps it in the browser, and sends it on every `/api` request as `X-Session-Id: <uuid>`. A missing or malformed id gets `422 INVALID_SESSION`. A brief is only visible to the session that created it (anything else is `404 NOT_FOUND`). This separates users; it is not authentication.
- **Highlight offsets** (`start`, `end`) are character positions in `Brief.raw_text` (the _normalised_ text, not the original paste), counted in **Unicode code points**, `end` exclusive. In JavaScript use `Array.from(raw_text)` (not `.slice` on the string), otherwise emoji shift every later highlight.
- Rate limit: **5 analyses per 60 seconds per session** (`429 RATE_LIMITED`).
- CORS: one allowed origin (`FRONTEND_ORIGIN`); allowed headers `Content-Type`, `X-Session-Id`.

## 2. Endpoints

| Method   | Path               | Purpose                                               |
| -------- | ------------------ | ----------------------------------------------------- |
| `POST`   | `/api/analyze`     | Analyse a pasted message, save it, return the `Brief` |
| `GET`    | `/api/briefs`      | This session's briefs, newest first (summaries)       |
| `GET`    | `/api/briefs/{id}` | One full `Brief`                                      |
| `PATCH`  | `/api/briefs/{id}` | Save the user's edits; adds a revision                |
| `DELETE` | `/api/briefs/{id}` | Delete a brief (`204`)                                |
| `GET`    | `/health`          | Uptime check, no `/api` prefix, no session needed     |

### `POST /api/analyze`

```json
{
  "raw_text": "Hey! Need a clean, mobile-friendly website for my bakery...",
  "project_type": "website"
}
```

| Field          | Rules                                                              |
| -------------- | ------------------------------------------------------------------ |
| `raw_text`     | required; trimmed; 1 to 5,000 characters                           |
| `project_type` | `website`, `mobile_app`, `design` or `general` (default `general`) |

Returns `200` with a `Brief`. Failures use the error shape in section 6.

### `GET /api/briefs`

```json
{
  "briefs": [
    {
      "id": "...",
      "created_at": "...",
      "project_type": "website",
      "readiness_score": 24,
      "preview": "Hey! Need a clean, mobile-friendly..."
    }
  ]
}
```

### `PATCH /api/briefs/{id}`

```json
{
  "editable_brief": { "launch_delivery_date": { "...": "..." } },
  "checklist": []
}
```

Both keys are optional; an empty body changes nothing and creates no revision.

What the server does with `editable_brief`:

1. For every key that already exists, it accepts **only `value` and `edited`**. `label`, `category`, `status` and `item_id` always keep their saved values, and an incoming row whose metadata differs from the saved row is ignored. Unknown keys are ignored.
2. **It recalculates `readiness` itself.** A row counts as _resolved_ when `edited` is true, its status is not `confirmed`, and its value is a real answer (not blank, "TBC", "to be confirmed", "unknown", "pending", "?" and similar). A resolved open item counts as confirmed in the score; clearing it back to a placeholder removes the credit. The client can never send its own score.
3. It stores the **previous** state as a `Revision` (`saved_at`, `editable_brief`, `checklist`, `readiness`) in one atomic update.

## 3. The `Brief` object

| Field                               | Notes                                                                                                       |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `id`, `created_at`                  | set by the backend                                                                                          |
| `project_type`                      | as requested                                                                                                |
| `raw_text`                          | the **normalised** message; every highlight offset points into this                                         |
| `normalization`                     | what normalisation changed (see 3.5); may be `null` on old briefs                                           |
| `readiness`                         | `{ score 0-100, risk_level, open_decisions }`                                                               |
| `confirmed_items` / `unclear_items` | verified `Item`s, in the order of their quotes in the message                                               |
| `missing_items`                     | `Item`s with no quote                                                                                       |
| `unverified_items`                  | AI claims whose quote was **not** found in the message; shown as "could not be verified", never as evidence |
| `editable_brief`                    | `{ slug: BriefField }`, one row per checklist decision plus extra facts                                     |
| `checklist`                         | `ChecklistEntry[]`: confirmed, included deliverables and features only                                      |
| `client_questions`                  | 3 to 5 `ClientQuestion`s, `priority` 1..n, unique, in order                                                 |
| `verification_proof`                | `{ exact_matches, tolerant_matches, unverified_items, normalization_changed }`                              |
| `messages`                          | `MessageSource[]`: follow-up client replies attached via approved merges (empty list initially)             |
| `revisions`                         | `Revision[]`, oldest first                                                                                  |

### 3.1 `Item`

| Field          | Notes                                                                                                                                                                                                                            |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`           | `c1`, `u2`, `m3`, `x1`; stable within one brief                                                                                                                                                                                  |
| `category`     | `identity`, `deliverables`, `functional_scope`, `timeline`, `budget`, `assets_hosting`                                                                                                                                           |
| `label`        | short title (checklist labels are reused exactly)                                                                                                                                                                                |
| `status`       | `confirmed` / `unclear` / `missing`                                                                                                                                                                                              |
| `exact_quote`  | the client's real words, taken from the message; `null` for missing                                                                                                                                                              |
| `start`, `end` | highlight offsets; only on verified items                                                                                                                                                                                        |
| `source_id`    | **new.** `null` when the quote and offsets point into `Brief.raw_text`, or the `id` of a `MessageSource` in `Brief.messages` when they point into a follow-up reply. Always `null` for `missing` items.                          |
| `verified`     | true only if the quote was found in its source message (`raw_text` or `messages[source_id].raw_text`) by code                                                                                                                    |
| `reason`       | why it is unclear, or why the decision matters                                                                                                                                                                                   |
| `polarity`     | `included` (default) or `excluded`: the client explicitly said they do **not** want it ("no online payment"). An excluded item is a confirmed decision but is never a deliverable. A missing item is always `included`.          |

### 3.2 `BriefField`

`{ label, category, value, status, item_id, edited }`. The dict key is a slug of the checklist label (for example `launch_delivery_date`); **loop over the dict, never hard-code keys.** An unedited row that is not `confirmed` always has the value `"To be confirmed"`; a confirmed row holds the client's own quote.

### 3.3 Guarantees the frontend can rely on

1. Everything in `confirmed_items` and `unclear_items` is `verified: true` with a quote and offsets.
2. `missing_items` never carry a quote or offsets.
3. Nothing in `editable_brief` is invented: unconfirmed and unedited rows say "To be confirmed".
4. Every checklist decision for the project type appears exactly once across confirmed, unclear and missing.
5. `checklist` never contains an `excluded` item.

### 3.4 Readiness

```
area_credit = (confirmed + 0.25 x unclear) / (confirmed + unclear + missing)
score       = sum(weight x area_credit) / 100        weights: functional_scope 25, deliverables 20,
                                                              timeline 20, budget 15, assets_hosting 15, identity 5
risk_level  : score < 50 -> high,  50 to 74 -> medium,  75 and above -> low
```

An area with no items earns nothing. Unverified items are ignored. Computed only in Python (`ai/scoring.py`).

### 3.5 `normalization`

```json
{
  "changed": true,
  "changes": [
    {
      "kind": "smart_quotes",
      "label": "Curly quotes replaced with straight quotes",
      "count": 4
    }
  ]
}
```

Kinds: `unicode_composition`, `line_endings`, `smart_quotes`, `odd_spaces`, `invisible_characters`, `control_characters`, `extra_whitespace`. Words, emoji, Hindi/Marathi text and line breaks are never changed.

## 4. Pipeline (what `POST /api/analyze` runs)

`normalise` -> `build prompts (checklist + random fence)` -> `Gemini structured extraction` -> `verify every quote in code` -> `add any skipped checklist decision as Missing` -> `score` -> `brief + checklist` -> `questions`. Only the Gemini call is non-deterministic; everything after it is plain code.

## 5. Revisions

`revisions[]` holds the state **before** each PATCH. The current state is the top-level `editable_brief`, `checklist` and `readiness`.

## 6. Errors

```json
{
  "error": {
    "code": "EMPTY_INPUT",
    "message": "Please paste a client message."
  }
}
```

| HTTP | `code`                 | When                                                         |
| ---- | ---------------------- | ------------------------------------------------------------ |
| 422  | `EMPTY_INPUT`          | `raw_text` missing, empty, or only invisible characters      |
| 422  | `INPUT_TOO_LONG`       | over 5,000 characters                                        |
| 422  | `INVALID_PROJECT_TYPE` | not one of the four values                                   |
| 422  | `INVALID_SESSION`      | `X-Session-Id` missing or not a UUID                         |
| 422  | `VALIDATION_ERROR`     | any other invalid request body                               |
| 404  | `NOT_FOUND`            | brief does not exist, or belongs to another session          |
| 429  | `RATE_LIMITED`         | more than 5 analyses in 60 seconds                           |
| 502  | `AI_BAD_RESPONSE`      | Gemini returned unusable JSON after retries                  |
| 503  | `AI_UNAVAILABLE`       | Gemini unreachable, timed out, over quota, or not configured |
| 500  | `INTERNAL_ERROR`       | anything unexpected                                          |

---

# Round 3 additions

Shapes owned by the AI module are added to `ai/schemas.py` and documented here as each feature is built.

| Feature                | Endpoints                                                                                                                                                                                         | AI (Sneha)                                              | Backend (Kajol)                   | Frontend               |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | --------------------------------- | ---------------------- |
| **Reply merger**       | `POST /api/briefs/{id}/replies` returns a merge **proposal**, changes nothing<br>`POST /api/briefs/{id}/replies/{proposal_id}/apply` with `{ "approved_change_ids": [...] }`<br>`POST .../reject` | **Done:** extraction, verification against reply, diff, apply (`ai/merger.py`) | store proposals, versions         | diff view in Evolution |
| **Milestone planner**  | `POST /api/briefs/{id}/plan` (generate), `GET` (read)                                                                                                                                             | **Done:** task proposal, graph validation, rule-based prerequisites, blocked status (`ai/planner.py`) | persist per version               | plan view              |
| **Conflict detection** | `GET /api/briefs/{id}/conflicts`                                                                                                                                                                  | **Done:** contradictions vs feasibility warnings, two verified quotes each, rule pass for dates/amounts (`ai/conflicts.py`) | cache by version                  | side-by-side quotes    |
| **Freeze and share**   | `POST /api/briefs/{id}/freeze`, `POST /api/briefs/{id}/shares`, `DELETE /api/shares/{token}`, `GET /api/shared/{token}`                                                                           | none                                                    | SHA-256 baseline, expiring tokens | freeze and share UI    |

### Reply Merger Shapes (AI-implemented in `ai/schemas.py`)

- `ReplyRequest`: `{ "reply_text": "..." }` (trimmed, 1 to 5,000 chars).
- `MessageSource`: `{ "id": "reply_1", "raw_text": "...", "normalization": NormalizationReport | null, "received_at": datetime | null }`.
- `ProposedChange`: `{ "id": "chg_1", "change_type": "added" | "resolved" | "updated" | "reopened", "target_item_id": "u1" | null, "before": Item | null, "after": Item, "match_exact": true }`. `after.verified` is always `true` and `after.source_id` equals `message.id`.
- `ScoreDiff`: `{ "score_before", "score_after", "score_delta", "risk_before", "risk_after", "open_decisions_before", "open_decisions_after" }`.
- `MergeProposal`: `{ "message": MessageSource, "changes": ProposedChange[], "unverified_claims": Item[], "score_diff": ScoreDiff, "verification_proof": VerificationProof, "proposed_questions": ExtractedQuestion[] }`.
- `ApplyMergeRequest`: `{ "approved_change_ids": ["chg_1", ...] }`. Empty list leaves the brief unchanged.

### Milestone Planner Shapes (AI-implemented in `ai/schemas.py`)

- `PlanTask`: `{ "id", "title", "description", "owner": "builder" | "client", "phase": "kickoff" | "design_content" | "build" | "launch", "milestone_id", "source_item_ids": string[], "depends_on": string[], "blocked_by_item_ids": string[], "blocked": bool, "blocker_reason": string | null }`.
- `Milestone`: `{ "id", "title", "phase", "order", "task_ids": string[], "blocked": bool, "ready_count": int, "blocked_count": int }`.
- `PlanSummary`: `{ "total_tasks", "builder_tasks", "client_prerequisites", "ready_tasks", "blocked_tasks", "dropped_untraced_tasks" }`.
- `ProjectPlan`: `{ "milestones": Milestone[], "tasks": PlanTask[], "summary": PlanSummary }`. Guaranteed acyclic DAG with no broken references, every `builder` task traced to verified confirmed (included) items, and `blocked` propagated from open decisions and upstream tasks.

### Conflict Detection Shapes (AI-implemented in `ai/schemas.py`)

- `ConflictQuote`: `{ "exact_quote", "start", "end", "source_id": string | null, "item_id": string | null, "verified": true }`.
- `Conflict`: `{ "id", "kind": "contradiction" | "feasibility_warning", "severity": "high" | "medium" | "low", "title", "explanation", "quote_a": ConflictQuote, "quote_b": ConflictQuote, "source": "rule" | "ai" }`.
- `ConflictSummary`: `{ "total", "contradictions", "feasibility_warnings", "rule_detected", "ai_detected", "dropped_unverified" }`.
- `ConflictReport`: `{ "conflicts": Conflict[], "summary": ConflictSummary }`. Every conflict carries two distinct verified quotes pointing into `Brief.raw_text` (`source_id: null`) or `Brief.messages[]`.

Cross-cutting decisions to agree:

1. **Versioning.** `Brief.version: int`, bumped by every PATCH and every applied merge. Mutating calls send `If-Match: <version>`; a stale one gets `409 VERSION_CONFLICT` with the current brief.
2. **Idempotency.** `Idempotency-Key: <uuid>` on `POST /api/analyze` and the reply endpoint, so a retry never creates a second brief or a second Gemini call.
3. **CORS.** Add `If-Match` and `Idempotency-Key` to `allow_headers`, and expose the version header, or the browser will block these calls.
4. **Message sources.** `raw_text` stays the original message (nothing breaks). Replies are stored as `messages[]`; an `Item` carries `source_id` (`null` for `raw_text`, or `MessageSource.id` for a reply) so its quote and offsets point into the right text.
5. **Approval gate.** A merge proposal is never applied automatically. Statements that are still vague stay `unclear`, even in a reply.
6. **Read-only share pages** never expose `session_id`, and need no `X-Session-Id`.

## 7. Round 3 Backend Implementation Details

### Versioning and concurrency

- New briefs start at version 1.
- Non-empty PATCH updates and approved reply merges
  increment the version.
- Creating or rejecting a reply proposal does not
  increment the brief version.
- Send `If-Match` with the current brief version.
- The backend currently accepts requests without
  `If-Match` for backward compatibility.
- Stale versions return HTTP 409 VERSION_CONFLICT.
- Version conflict details contain `current_version`
  and `current_brief`.
- Successful PATCH and merge approval responses
  expose the updated version through ETag.

### Idempotency

Supported on:

- POST /api/analyze
- POST /api/briefs/{id}/replies

Send a UUID in the Idempotency-Key header.

Reuse the same key when retrying the same logical request.
Generate a new key for a different request.

Completed requests can be replayed without another AI call.

Error codes:

- IDEMPOTENCY_KEY_REUSED (409)
- REQUEST_IN_PROGRESS (409)
- REQUEST_FAILED (409)

Idempotency records are scoped by session and operation.
This is not an exactly-once guarantee across process crashes.

### Client Reply Merger

POST /api/briefs/{id}/replies

Headers: X-Session-Id, If-Match, Idempotency-Key.

Request:

    {
      "reply_text": "The client follow-up message."
    }

Returns MergeProposal fields plus:

- proposal_id
- brief_id
- base_version
- status
- created_at

Proposal statuses: pending, applied, rejected.

POST /api/briefs/{id}/replies/{proposal_id}/apply

Headers: X-Session-Id, If-Match.

Request:

    {
      "approved_change_ids": ["chg_1", "chg_2"]
    }

Returns the updated Brief.

An empty approval leaves the brief unchanged.

POST /api/briefs/{id}/replies/{proposal_id}/reject

Headers: X-Session-Id, If-Match.

No request body.

Returns the proposal with status rejected.
The working brief remains unchanged.

Additional errors:

- PROPOSAL_ALREADY_PROCESSED (409)
- INVALID_CHANGE_ID (422)

Approval uses a MongoDB transaction to update
the brief, revision history and proposal status.

### Milestone Planner

POST /api/briefs/{id}/plan

Headers: X-Session-Id, If-Match.

No request body.

Returns ProjectPlan.

Repeated requests for the same brief version
reuse the stored plan.

GET /api/briefs/{id}/plan

Header: X-Session-Id.

Returns the stored ProjectPlan for the current version.

Returns HTTP 404 PLAN_NOT_FOUND if no plan exists
for that version.

### Conflict Detection

GET /api/briefs/{id}/conflicts

Header: X-Session-Id.

Returns ConflictReport.

Generates and stores a report when no cached report
exists for the current brief version.

Planner and conflict caches are scoped by
session ID, brief ID and brief version.

### Freeze Scope

POST /api/briefs/{id}/freeze

Headers: X-Session-Id, If-Match.

No request body.

Response:

    {
      "freeze_id": "uuid",
      "brief_id": "brief-id",
      "brief_version": 2,
      "baseline_hash": "64-character SHA-256 hash",
      "frozen_at": "UTC ISO-8601 timestamp",
      "snapshot": {}
    }

The snapshot contains the AnalysisResult fields.

Freezing creates a separate scope snapshot.
It does not prevent future edits to the working brief.

Repeated freezing of the same version returns
the existing snapshot.

The baseline hash is calculated using canonical
JSON serialization and SHA-256.

It is an integrity checksum, not a digital signature
or evidence of legal client approval.

### Create Share Link

POST /api/briefs/{id}/shares

Headers: X-Session-Id, If-Match.

Request:

    {
      "freeze_id": "uuid",
      "expires_in_hours": 24
    }

Response:

    {
      "token": "secure-random-token",
      "freeze_id": "uuid",
      "brief_id": "brief-id",
      "brief_version": 2,
      "expires_at": "UTC ISO-8601 timestamp",
      "share_path": "/shared/secure-random-token"
    }

Default expiration: 168 hours (7 days).
Allowed range: 1 to 720 hours.

If-Match refers to the current working brief version.
The selected frozen snapshot can belong to an older version.

The frontend should construct the public link using
its own origin and the returned share_path.

Tokens are bearer credentials. Do not expose them
through analytics or unnecessary application logs.

Only token hashes are stored in the share collection.

### Public Read-Only Access

GET /api/shared/{token}

No X-Session-Id header is required.

Returns the same FrozenBrief response as the freeze endpoint.

The response excludes the owner's session ID.

Expired, revoked and unknown tokens return:

HTTP 404 SHARE_UNAVAILABLE.

Snapshot integrity failure returns:

HTTP 409 BASELINE_INTEGRITY_ERROR.

### Revoke Share Link

DELETE /api/shares/{token}

Header: X-Session-Id.

Returns HTTP 204 No Content.

Only the owning session can revoke its share token.

Public access is denied after revocation.

### Frontend Integration Notes

- Preserve the same session UUID for private API requests.
- Update the local brief version after successful mutations.
- Handle HTTP 409 version conflicts by refreshing the brief.
- Regenerate milestone plans after brief version changes.
- Refresh conflict reports after brief version changes.
- Public shared pages must remain read-only.
- Keep tokens private and retain them if revocation is needed.
- Share creation and public snapshot responses use
  Cache-Control: no-store.
