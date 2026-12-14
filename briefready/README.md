# BriefReady — Project Brief Review

**Turn ambiguous client conversations into evidence-backed project scopes, catch contradictions before quoting, merge follow-up replies cleanly, and freeze SHA-256 signed handoffs.**

Team **Brainy Fools** · CodeAstra India 2026 · **Round 3 (The Finish)**

> **Live Web App:** https://brief-ready-eight.vercel.app  
> **Backend API:** https://briefready-1-s0c3.onrender.com (Render · Oregon, US)  
> **Interactive API Docs:** https://briefready-1-s0c3.onrender.com/docs · **Health:** https://briefready-1-s0c3.onrender.com/health  
> **Source Repository:** https://github.com/galanisneha0512/BriefReady

---

## What it does

A freelancer or small agency pastes a client's messy WhatsApp, email, or Slack message (including English, Hinglish, and Devanagari inputs) and picks a project type (`website`, `mobile_app`, `design`, or `general`). BriefReady returns:

| Capability | Meaning |
|---|---|
| **Confirmed** | Stated specifically enough that two builders read it the same way, backed by an **exact verified quote** and `[start, end)` character offsets. |
| **Unclear** | Mentioned in vague, relative, or contradictory terms (`"diwali se pehle"`, `"like Zomato"`, conflicting payment instructions). Shown with exact spans and scope-risk reasoning. |
| **Missing** | An essential six-pillar rubric decision the client never touched. Locked as **`"To be confirmed"`** until confirmed by the client or edited by a human. |
| **Unverified & Injection Guardrail** | Prompt input is fenced (`ai/prompts.py`), and any AI claim whose quote is missing or absent verbatim from the normalized message is quarantined in `unverified_items`—blocking hallucinated or prompt-injected scope. |
| **Editable Brief & Checklist** | Structured 6-pillar brief (with `"To be confirmed"` lock enforced in Pydantic) plus a deliverables checklist built solely from verified confirmed items. |
| **Prioritised Questions (P1–P5)** | 3 to 5 plain-language follow-up questions ordered by quote impact, ready for one-click Copy, WhatsApp, or Email. |
| **Readiness Score & Export** | Deterministic 0–100 six-pillar readiness score (with live browser recalculation on edits), Markdown `.md` export, Print / Save PDF, and session revision history. |
| **Client Reply Merger (`v1 -> v2 -> v3`)** | Paste messy follow-up client replies (`ai/merger.py`): delta-extraction verifies every claimed update verbatim against the reply text, shows item-level diffs and projected score delta, and commits a versioned `Revision` only after human approval. |
| **Project Insights: Conflicts & Feasibility** | Separates **Contradictions** (mutually exclusive claims) from **Feasibility Risks** (scope vs. timeline/budget clashes) with side-by-side verified quote cards and actionable quote verdicts (`ai/conflicts.py`). |
| **Project Insights: Milestone & Blocker Plan** | Generates a 4-phase dependency graph (`Phase 1` → `Phase 4`) separating **Client prerequisites** from **Builder tasks** (`ai/planner.py`), tagging `start_now`, `ready`, and `waiting_on_client` / `blocked` blockers traceably. |
| **Tamper-Evident Freeze & Share** | Locks the working version into an append-only snapshot with a **SHA-256 baseline checksum** and issues revocable, expiring public read-only `/shared/:token` links—guarded by `If-Match` optimistic locking (`409 VERSION_CONFLICT`) and `Idempotency-Key` deduplication. |

**The core idea:** general chatbots fill missing details with confident guesses. BriefReady refuses to invent scope: every quote displayed as evidence is verified deterministically against the normalized client message (`ai/verifier.py`).

---

## Screenshots

### 1. Request Composer (Light & Dark) & Live Verification Scan
Paste any client message, pick a project type, or test edge cases with one click while the 4-stage pipeline normalizes input and verifies every extracted quote.

| Request Composer (Light) | Request Composer (Dark) | Live Verification Scan |
|---|---|---|
| ![Home Request Composer (Light)](docs/screenshots/home-light.jpg) | ![Home Request Composer (Dark)](docs/screenshots/home-dark.jpg) | ![Live Verification Scan](docs/screenshots/analyzing-scan.jpg) |

### 2. Multilingual Hinglish, Vague / Empty Inputs & Guardrail Resilience
Handles real-world Indian freelance chats (Hinglish + Devanagari), highlights vague or off-domain phrasing without inventing answers, scores empty greetings cleanly at `0/100` (`No quotes to verify yet`), and neutralizes prompt-injection attempts.

| Hinglish + Devanagari Audit (`Shree Sweets`) | Contradictory Payment Scope (`MasalaCraft`) |
|---|---|
| ![Hinglish Audit Workspace](docs/screenshots/workspace-hinglish.jpg) | ![Contradiction Highlight Audit](docs/screenshots/workspace-contradiction-audit.jpg) |

| Vague / Off-Domain Input (`6 Unclear · 11 Missing`) | Empty Greeting (`"Hello how are you?"` -> Score `0`) | Prompt-Injection Guardrail |
|---|---|---|
| ![Vague Off-Domain Input Audit](docs/screenshots/workspace-vague-input.jpg) | ![Empty Greeting Edge Case](docs/screenshots/workspace-empty-greeting.jpg) | ![Prompt Injection Rejected](docs/screenshots/guardrail-prompt-injection.jpg) |

### 3. Workspace: Audit, Editable Brief, Prioritised Questions & Reply Merger (`v1 -> v7`)
Everything needed to clarify scope sits inside one guided workspace flow (`1. Audit > 2. Brief > 3. Questions > 4. Replies > 5. Insights & Plan > 6. Lock & Share`).

| Split-Pane Audit Workspace | Editable Brief & Checklist | Prioritised Client Questions (P1–P5) |
|---|---|---|
| ![Split-Pane Audit Workspace](docs/screenshots/workspace-audit.jpg) | ![Editable Brief and Checklist](docs/screenshots/workspace-brief.jpg) | ![Prioritised Client Questions](docs/screenshots/workspace-questions.jpg) |

| Client Reply Merger Entry (`v1 -> ...`) | Live Diff Extraction & Quote Verification | Verified Proposal Preview (`+10` Score Delta) |
|---|---|---|
| ![Client Reply Merger Workspace](docs/screenshots/workspace-reply-merger.jpg) | ![Reply Merger Analyzing Process](docs/screenshots/reply-merger-analyzing.jpg) | ![Reply Merger Verified Diff Preview](docs/screenshots/reply-merger-diff-preview.jpg) |

| Brief Evolution Overview & Follow-Up Replies (`v7`) | Version Diff Timeline (`v1 -> v4`) with Rollback |
|---|---|
| ![Brief Evolution Overview and Replies](docs/screenshots/workspace-evolution-overview.jpg) | ![Version Diff Timeline with Score Transitions](docs/screenshots/workspace-version-timeline.jpg) |

### 4. Project Insights: Scope Conflicts, 4-Phase Dependency Plan & Blocker Traceability
Review quote-grounded contradictions and feasibility risks alongside an interactive 4-phase dependency graph separating **Client prerequisites** from **Builder tasks**, complete with blocker reasons and brief traceability.

| Scope Conflicts & Delivery Verdict | Blocker Reason & Traceability Inspector |
|---|---|
| ![Scope Conflicts and Feasibility Warnings](docs/screenshots/insights-conflicts.jpg) | ![Plan Blocker Reason and Traceability Card](docs/screenshots/insights-plan-blocker-detail.jpg) |

| 4-Phase Dependency Plan Graph (Light) | 4-Phase Dependency Plan Graph (Dark) |
|---|---|
| ![Four-Phase Dependency Graph Light](docs/screenshots/insights-plan-dag.jpg) | ![Four-Phase Dependency Graph Dark](docs/screenshots/insights-plan-dag-dark.jpg) |

### 5. SHA-256 Baseline Freeze, Expiring Share Links & Saved Briefs History
Lock an immutable baseline before quoting or starting delivery, issue revocable public `/shared/:token` URLs, inspect revision summaries, and manage saved session briefs with risk filtering and sorting.

| Requirements Freeze (SHA-256) & Share Modal | Saved Briefs History Table (`10` Briefs) | Revision Summary & Evolution Metrics |
|---|---|---|
| ![Freeze Baseline and Share Modal](docs/screenshots/freeze-share-modal.jpg) | ![Saved Briefs History Table](docs/screenshots/history-saved-briefs.jpg) | ![Brief Evolution Overview](docs/screenshots/workspace-evolution.jpg) |

### 6. Mobile Responsive Experience (Light & Dark Modes)
Purpose-built mobile navigation with compact segmented tabs (`Message / Audit / Brief / Ask / Replies`) and a sticky bottom bar across Workspace, History, Project Insights, and How It Works.

| Workspace (Light) | Workspace History (Dark) | Message Highlights (Dark) | How It Works (Light) |
|---|---|---|---|
| ![Mobile Workspace Light](docs/screenshots/mobile-workspace-light.jpg) | ![Mobile History Dark](docs/screenshots/mobile-history-dark.jpg) | ![Mobile Highlights Dark](docs/screenshots/mobile-workspace-dark.jpg) | ![Mobile Guide Light](docs/screenshots/mobile-how-it-works-light.jpg) |

---

## How it works

```text
Initial Client Message (React 19 + Vite)
   │
   ▼  POST /api/analyze  (X-Session-Id UUID, Idempotency-Key, 5 req/60s rate limit)
1. Normalise text (NFC, curly quotes, odd spaces) & fence input   ai/normalizer.py
2. Build 6-pillar rubric prompts + worked example                  ai/rubric.py, ai/prompts.py
3. Gemini extracts structured JSON (strict response_schema)        ai/gemini_client.py
4. Python verifies every quote verbatim + fills missing gaps       ai/verifier.py
5. Compute readiness (25/20/20/15/15/5), build brief & questions   ai/scoring.py, brief_builder.py, questions.py
6. Persist versioned Brief to MongoDB Atlas (Motor)                backend/app/services/brief_repo.py
   │
   ├──► Multi-Turn Reply Merger (Workspace -> Replies & Versions)
   │      POST /api/briefs/{id}/replies -> propose verified delta  ai/merger.py
   │      POST .../apply (If-Match: version) -> new Revision + score recalculation
   │
   ├──► Project Insights (Conflicts & 4-Phase Dependency Plan)
   │      GET  /api/briefs/{id}/conflicts -> contradictions & risks ai/conflicts.py
   │      POST /api/briefs/{id}/plan      -> cycle-free 4-phase DAG ai/planner.py
   │
   └──► Baseline Freeze & Read-Only Share
          POST /api/briefs/{id}/freeze -> SHA-256 snapshot          backend/app/services/freeze_service.py
          POST /api/briefs/{id}/shares -> expiring /shared/:token   backend/app/services/share_service.py
```

---

## Key API Endpoints

| Group | Endpoints | Purpose |
|---|---|---|
| **Analysis** | `POST /api/analyze` | Normalise, extract, verify quotes, score readiness, and persist `v1` brief (`Idempotency-Key` supported). |
| **Briefs & Revisions** | `GET /api/briefs`, `GET /api/briefs/{id}`, `PATCH /api/briefs/{id}`, `DELETE /api/briefs/{id}`, `POST /api/briefs/{id}/revisions/{target_version}/restore` | Session-scoped CRUD, live edits with `If-Match` version locking (`409` on stale writes), and revision rollback. |
| **Client Reply Merger** | `POST /api/briefs/{id}/replies`, `POST /api/briefs/{id}/replies/{proposal_id}/apply`, `POST /api/briefs/{id}/replies/{proposal_id}/reject` | Delta extraction against follow-up replies (`Idempotency-Key`), diff preview, selective human approval, or rejection. |
| **Project Insights** | `GET /api/briefs/{id}/conflicts`, `POST /api/briefs/{id}/plan`, `GET /api/briefs/{id}/plan` | Quote-grounded contradiction/feasibility report and 4-phase dependency plan cached per brief version. |
| **Freeze & Share** | `POST /api/briefs/{id}/freeze`, `POST /api/briefs/{id}/shares`, `GET /api/briefs/{id}/shares`, `DELETE /api/shares/{token}`, `DELETE /api/briefs/{id}/shares/{share_id}`, `GET /api/shared/{token}` | Immutable SHA-256 baseline snapshot and public capability-tokenized read-only brief access. |
| **Health** | `GET /health` | Liveness and database connectivity check. |

---

## Repository structure

| Folder | What lives here | Owner |
|---|---|---|
| `ai/` | Text normalizer (`normalizer.py`), prompt fencing (`prompts.py`), Gemini client (`gemini_client.py`), deterministic quote verifier (`verifier.py`), 6-pillar scorer (`scoring.py`), brief & question builders (`brief_builder.py`, `questions.py`), Round 3 engines (`merger.py`, `planner.py`, `conflicts.py`), 15-sample evaluator (`evaluate.py`), CLI demo (`demo.py`), **241 tests** | Sneha Galani |
| `backend/` | FastAPI REST API (`routers/`: `analyze.py`, `briefs.py`, `replies.py`, `plans.py`, `conflicts.py`, `freeze.py`, `shares.py`), services (`analysis_service.py`, `brief_repo.py`, `reply_service.py`, `plan_service.py`, `conflict_service.py`, `freeze_service.py`, `share_service.py`, `idempotency_service.py`, `readiness_service.py`), session isolation, `If-Match` concurrency, rate limiter, Motor/MongoDB Atlas persistence, **163 tests** | Kajol Khatri |
| `frontend/` | React 19 + Vite 8 + Tailwind CSS 4 split-pane Workspace (`/workspace/:id`), interactive multi-message quote highlights, inline `EditableBrief`, `Checklist`, P1–P5 `QuestionList`, `ReplyMergerPanel` & `BriefEvolution`, `ProjectInsightsPage` (`/insights/:id` with `ConflictsPanel` & interactive 4-phase `PlanPanel` graph), `FreezeShareModal` & `/shared/:token` (`SharedBriefPage`), `HistoryPage`, `HowItWorksPage`, Markdown & Print-PDF exports, responsive light/dark themes | Palak Peswani & Nikita Gabra |
| `docs/` | `API_CONTRACT.md`, `CONTRIBUTING.md`, `sample_messages/samples.json` (15 edge cases), desktop & mobile UI screenshots | Everyone |

---

## Tech stack

- **Frontend:** React (`^19.3.1`), React Router (`^7.18.7`), Vite (`^8.4.0`), Tailwind CSS (`^4.3.5`), Lucide React (`^1.88.0`) — hosted on **Vercel**
- **Backend:** Python `3.12+`, FastAPI, Uvicorn, Pydantic (`>=2`), HTTPX, Pytest — hosted on **Render (Oregon, US)**
- **AI Engine:** Google Gemini API via `google-genai` SDK (`GEMINI_MODEL` configurable; default `gemini-3.8-flash` in `ai/config.py` / `gemini-3.5-flash-lite` in production, `GEMINI_THINKING_LEVEL=none` in production) with strict `response_schema` JSON output
- **Database:** MongoDB Atlas via `motor` async driver (`briefs`, `frozen_briefs`, `brief_shares`, `project_plans`, `conflict_reports`, `idempotency_requests`)

---

## Run it locally

You need **Python 3.11+**, **Node 18+**, a **Gemini API key**, and a **MongoDB Atlas** connection string.

### 1. Backend (run from the `briefready/` root so `ai` and `backend` both import cleanly)

```bash
python -m venv .venv
source .venv/bin/activate            # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt

cp backend/.env.example backend/.env # fill in GEMINI_API_KEY and MONGODB_URI
uvicorn backend.app.main:app --reload
```

API runs at `http://localhost:8000` · interactive docs at `http://localhost:8000/docs`

### 2. Frontend

```bash
cd frontend
npm install
cp .env.example .env.local           # set VITE_API_URL=http://localhost:8000
npm run dev
```

App runs at `http://localhost:5173`

### 3. Automated Tests & Offline CLI Demo

```bash
# Run AI package tests (241 passed locally without live Gemini/MongoDB)
./.venv/bin/pytest ai/tests -q       # Windows: .\.venv\Scripts\pytest ai/tests -q

# Run backend API tests (163 passed locally using in-memory/mocked test fixtures)
./.venv/bin/pytest backend/tests -q  # Windows: .\.venv\Scripts\pytest backend/tests -q

# Run the combined AI + backend suite (404 passed)
./.venv/bin/pytest ai/tests backend/tests -q

# Run frontend lint and production build
cd frontend && npm run lint && npm run build

# Run the AI demo & evaluator locally without an API key
./.venv/bin/python -m ai.demo --sample 1 --offline
./.venv/bin/python -m ai.evaluate --all --offline
```

---

## Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | `backend/.env` / Render | Gemini API access (**server only, never exposed to browser**) |
| `GEMINI_MODEL` | `backend/.env` / Render | Optional override (default `gemini-3.8-flash` in `ai/config.py`; prod `gemini-3.5-flash-lite`) |
| `GEMINI_THINKING_LEVEL` | `backend/.env` / Render | Optional thinking budget (`low` \| `medium` \| `high` \| `none`; prod `none`) |
| `MONGODB_URI` | `backend/.env` / Render | MongoDB Atlas connection string |
| `MONGODB_DB_NAME` | `backend/.env` / Render | Database name (default `briefready`) |
| `FRONTEND_ORIGIN` | `backend/.env` / Render | Allowed CORS origin (Vercel URL in production) |
| `VITE_API_URL` | `frontend/.env.local` / Vercel | Backend API base URL |

Never commit real `.env` files or credentials. Only `.env.example` templates are tracked.

---

## Team — Brainy Fools

| Member | Role & Primary Module |
|---|---|
| **Palak Peswani** | Frontend Audit, Split-Pane & Insights UI Lead (`RequestInput`, `SplitPane`, `SourcePane`, `AuditPanel`, `ReplyMergerPanel`, `ConflictsPanel`, `ReadinessBadge`, `HowItWorksPage`) |
| **Sneha Galani** | AI Extraction, Verification & Round 3 Engines Engineer (`ai/` normalizer, rubric, prompts, Gemini client, substring verifier, scorer, brief/question builders, `merger.py`, `planner.py`, `conflicts.py`, `evaluate.py`, 241 tests) |
| **Kajol Khatri** | FastAPI Backend, Database & Deployment Engineer (`backend/` REST API routers & services, session isolation, `If-Match` concurrency, idempotency, SHA-256 freeze & share links, rate limiter, MongoDB Atlas persistence, 163 tests, Render deployment) |
| **Nikita Gabra** | Brief Editor, Plan Visualization, Freeze/Share & QA Engineer (`EditableBrief`, `Checklist`, `QuestionList`, `PlanPanel`, `BriefEvolution`, `ExportBar`, `FreezeShareModal`, `SharedBriefPage`, Markdown/Print-PDF/WhatsApp/Email exports, `HistoryPage`, responsive mobile & UI QA) |

See [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md) and [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md) for engineering conventions and schema contracts.

---

## Roadmap Status

- [x] **Round 1: The Plan** — Problem framing, user research, 6-stage pipeline & architecture design
- [x] **Round 2: The Build** — Live deployed end-to-end MVP (`Vercel` + `Render Oregon` + `MongoDB Atlas` + `Gemini`), live readiness re-scoring, Print/Save PDF, verifier proof strip, and 10-case UI edge bench
- [x] **Round 3: The Finish** — Delivered the three committed improvements + UI/reliability finish:
  1. **Multi-Turn Client Reply Merger & Version Diff Engine** (`ai/merger.py`, `POST /api/briefs/{id}/replies`, `POST /api/briefs/{id}/replies/{proposal_id}/apply` & `reject`, revision snapshots & restore)
  2. **Dependency-Aware Milestone & Blocker Planner** (`ai/planner.py` 4-phase cycle-free DAG validation & client-prerequisite blocking)
  3. **Cross-Pillar Conflict Detection, SHA-256 Scope Baseline Freeze, Expiring Read-Only Sharing, `If-Match` Concurrency & Idempotency** (`ai/conflicts.py`, `backend/app/routers/{conflicts,freeze,shares}.py`, `frontend/` Project Insights, Freeze & Share modal, `/shared/:token`)
- [ ] **Post-Event Product Roadmap**
  1. **Real-Time Client Commenting & Approvals on `/shared/:token`** — Allow clients to confirm or answer open `To be confirmed` questions directly inside the shared view, feeding verified proposals straight into the Reply Merger.
  2. **Direct WhatsApp Cloud API & Gmail Thread Import** — Auto-ingest multi-message client threads into `messages[]` instead of manual copy-paste, while preserving strict prompt-injection delimiters.
  3. **Team Workspaces & Workspace Auth** — Optional agency accounts alongside guest `X-Session-Id` mode so PMs and developers share briefs, plans, and change-order logs across devices.
  4. **Scope-to-Quote Estimator Bridge** — Export approved milestones and confirmed deliverables into itemized time/cost ranges only after `readiness >= 75` and zero unresolved contradictions.
