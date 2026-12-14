# BriefReady — Project Brief Review

**Turn ambiguous client conversations into evidence-backed project scopes, exposing missing decisions before they become expensive misunderstandings.**

Team **Brainy Fools** · CodeAstra India 2026 · **Round 3 (The Finish)**

> **Live Web App:** https://brief-ready-eight.vercel.app  
> **Backend API:** https://briefready-1-s0c3.onrender.com (Render · Oregon, US)  
> **Interactive API Docs:** https://briefready-1-s0c3.onrender.com/docs · **Health:** https://briefready-1-s0c3.onrender.com/health  
> **Source Repository:** https://github.com/galanisneha0512/BriefReady

---

## What it does

A freelancer or small agency pastes a client's WhatsApp, email, or Slack message and selects a project type (`website`, `mobile_app`, `design`, or `general`). BriefReady returns:

| Output | Meaning |
|---|---|
| **Confirmed** | Stated specifically enough that two builders read it the same way, backed by an **exact verified quote** and `[start, end)` character offsets. |
| **Unclear** | Mentioned in vague or unbuffered terms (`"clean"`, `"ASAP"`, `"before Diwali"`). Shown with the exact quote and scope-risk reason. |
| **Missing** | An essential six-pillar rubric decision the client never touched. Locked as **`"To be confirmed"`** until a human edits it. |
| **Unverified guardrail** | Any AI claim whose supporting quote is missing or not found verbatim in the normalized message is quarantined in `unverified_items` instead of shown as evidence. |
| **Editable brief & checklist** | Structured 6-pillar brief (with `"To be confirmed"` lock enforced in Pydantic) plus a deliverables checklist built solely from confirmed items. |
| **Prioritised questions (P1–P5)** | 3 to 5 plain-language client questions ordered by quote impact, ready for one-click Copy, WhatsApp, or Email. |
| **Readiness score & export** | Deterministic 0–100 six-pillar readiness score (with live browser recalculation on human edits), Markdown `.md` download, browser Print / Save PDF, and session-scoped revision history. |
| **Client Reply Merger (Round 3)** | Paste follow-up client replies on `v1 -> v2 -> v3`: AI proposes item updates verified against the reply text, shows item-level diffs and score delta, leaves ambiguous answers unclear, and applies changes only after explicit human approval. |
| **Milestone & Blocker Planner (Round 3)** | Generates ordered build phases separating **Client prerequisites** from **Builder tasks**, validates a cycle-free dependency graph traceable to verified items, and propagates `ready` vs `waiting on client` status. |
| **Conflict Detection & Sign-Off (Round 3)** | Separates direct scope contradictions from budget/timeline feasibility warnings (side-by-side verified quotes + deterministic date/amount rules), freezes scope into a SHA-256 baseline, and issues revocable expiring read-only `/shared/:token` links with optimistic concurrency (`If-Match`) and `Idempotency-Key` protection. |

**The core idea:** general chatbots fill gaps with confident guesses. BriefReady refuses to invent missing scope: every quote displayed as evidence is verified in Python against the normalized client message (`ai/verifier.py`).

---

## Screenshots

### 1. Request Composer (Light & Dark Themes)
Paste any raw message, load curated test cases via **Quick try** or **Try a sample**, and pick the project type.

| Light Mode | Dark Mode |
|---|---|
| ![Home Request Composer (Light)](docs/screenshots/home-light.jpg) | ![Home Request Composer (Dark)](docs/screenshots/home-dark.jpg) |

### 2. Split-Pane Audit Workspace & Live Quote Highlighting
Original normalized text stays pinned on the left with `[start, end)` character offsets and the 6-pillar rubric breakdown, while confirmed/unclear/missing audit cards appear on the right.

![Split-Pane Audit Workspace](docs/screenshots/workspace-audit.jpg)

### 3. Zero-Assumption Editable Brief, Prioritised Client Questions & Evolution Timeline
| Editable Brief (`"To be confirmed"` lock) | Prioritised Questions & WhatsApp/Email Preview | Brief Evolution & Revision Tracking |
|---|---|---|
| ![Editable Brief and Checklist](docs/screenshots/workspace-brief.jpg) | ![Prioritised Client Questions](docs/screenshots/workspace-questions.jpg) | ![Brief Evolution Overview](docs/screenshots/workspace-evolution.jpg) |

---

## How it works

```text
Paste message (React + Vite)
   │
   ▼  POST /api/analyze  (X-Session-Id UUID, 5 req/60s rate limit)
1. Normalise text (NFC, curly quotes, odd spaces) & fence input   ai/normalizer.py
2. Build 6-pillar rubric prompts + worked example                  ai/rubric.py, ai/prompts.py
3. Gemini extracts structured JSON (response_schema)               ai/gemini_client.py
4. Python verifies every quote verbatim + fills missing gaps       ai/verifier.py
5. Compute readiness (25/20/20/15/15/5), build brief & questions   ai/scoring.py, brief_builder.py, questions.py
6. Persist document to MongoDB Atlas (Motor) & return Brief JSON   backend/app/services/brief_repo.py
7. Split-pane review: highlight, edit, re-score, export .md / PDF  frontend/src/
```

---

## Repository structure

| Folder | What lives here | Owner |
|---|---|---|
| `ai/` | Text normalizer, prompt fencing, Gemini client, deterministic quote verifier, 6-pillar scorer, brief/question builders, 15-sample dataset, CLI demo, 163 tests | Sneha Galani |
| `backend/` | FastAPI REST API (`/api/analyze`, `/api/briefs`, `/health`), session isolation, sliding-window rate limiter, error handlers, Motor/MongoDB Atlas persistence, 58 tests | Kajol Khatri |
| `frontend/` | React 19 + Vite 8 + Tailwind CSS 4 split-pane audit UI, interactive quote highlights, inline editable brief, checklist, P1–P5 questions, Markdown/Print-PDF export, history & evolution timeline | Palak Peswani & Nikita Gabra |
| `docs/` | `API_CONTRACT.md`, `CONTRIBUTING.md`, `sample_messages/samples.json` (15 edge cases), UI screenshots | Everyone |

---

## Tech stack

- **Frontend:** React (`^19.3.1`), React Router (`^7.18.7`), Vite (`^8.4.0`), Tailwind CSS (`^4.3.5`), Lucide React (`^1.88.0`) — hosted on **Vercel**
- **Backend:** Python `3.12+`, FastAPI, Uvicorn, Pydantic (`>=2`), HTTPX, Pytest — hosted on **Render (Oregon, US)**
- **AI Engine:** Google Gemini API via `google-genai` SDK (`GEMINI_MODEL` configurable; default `gemini-3.8-flash` / production `gemini-3.5-flash-lite`, `GEMINI_THINKING_LEVEL=none` in production) with strict `response_schema` JSON output
- **Database:** MongoDB Atlas via `motor` async driver (`briefready.briefs`, indexed on `(session_id, created_at)`)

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
# Run AI package unit tests (230 tests passing locally without live Gemini/MongoDB)
./venv/bin/pytest ai/tests -q

# Run backend API tests (requires backend dependencies & test env)
./venv/bin/pytest backend/tests -q

# Run frontend production build and lint
cd frontend && npm run build && npm run lint

# Run the AI pipeline locally without an API key (replays saved Sweet Crumbs fixture)
./venv/bin/python -m ai.demo --sample 1 --offline
```

---

## Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | `backend/.env` / Render | Gemini API access (**server only, never exposed to browser**) |
| `GEMINI_MODEL` | `backend/.env` / Render | Optional override (default `gemini-3.8-flash`; prod `gemini-3.5-flash-lite`) |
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
| **Palak Peswani** | Frontend Audit & Split-Pane UI Lead (`RequestInput`, `SplitPane`, `SourcePane`, `AuditPanel`, `ReadinessBadge`, `HowItWorksPage`) |
| **Sneha Galani** | AI Extraction & Verification Engineer (`ai/` normalizer, rubric, prompts, Gemini client, substring verifier, scorer, brief/question builders, 163 tests) |
| **Kajol Khatri** | FastAPI Backend, Database & Deployment Engineer (`backend/` REST API, session isolation, rate limiter, MongoDB Atlas persistence, 58 tests, Render deployment) |
| **Nikita Gabra** | Brief Editor, Export & QA Engineer (`EditableBrief`, `Checklist`, `QuestionList`, `ExportBar`, Markdown/Print-PDF/WhatsApp/Email exports, `HistoryPage`, QA) |

See [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md) and [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md) for engineering conventions and schema contracts.

---

## Roadmap Status

- [x] **Round 1: The Plan** — Problem framing, user research, 6-stage pipeline & architecture design
- [x] **Round 2: The Build** — Live deployed end-to-end MVP (`Vercel` + `Render Oregon` + `MongoDB Atlas` + `Gemini`), live readiness re-scoring, Print/Save PDF, verifier proof strip, and 10-case UI edge bench
- [x] **Round 3: The Finish** — Delivered the three committed improvements + UI/reliability finish:
  1. **Multi-Turn Client Reply Merger & Version Diff Engine** (`ai/reply_merger.py`, `POST /api/briefs/{id}/replies/propose` & `apply`)
  2. **Dependency-Aware Milestone & Blocker Planner** (`ai/planner.py` cycle-free DAG validation & client-prerequisite blocking)
  3. **Cross-Pillar Conflict Detection, SHA-256 Scope Baseline Freeze, Expiring Read-Only Sharing, `If-Match` Concurrency & Idempotency** (`ai/conflicts.py`, `backend/app/routers/{conflicts,freeze,shares}.py`, `frontend/` Project Insights, Freeze & Share modal, `/shared/:token`)
- [ ] **Post-Event Product Roadmap**
  1. **Real-Time Client Commenting & Approvals on `/shared/:token`** — Allow clients to confirm or answer open `To be confirmed` questions directly inside the shared view, feeding verified proposals straight into the Reply Merger.
  2. **Direct WhatsApp Cloud API & Gmail Thread Import** — Auto-ingest multi-message client threads into `messages[]` instead of manual copy-paste, while preserving strict prompt-injection delimiters.
  3. **Team Workspaces & Workspace Auth** — Optional agency accounts alongside guest `X-Session-Id` mode so PMs and developers share briefs, plans, and change-order logs across devices.
  4. **Scope-to-Quote Estimator Bridge** — Export approved milestones and confirmed deliverables into itemized time/cost ranges only after `readiness >= 75` and zero unresolved contradictions.
