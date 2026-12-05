# BriefReady

**Turn a vague client message into a clear, honest project brief.**

Team **Brainy Fools** · CodeAstra India 2026 · Round 2 (The Build)

> 🔗 **Live app:** 
> 📦 **API docs:**

---

## What it does

A freelancer pastes a client's WhatsApp / email / Slack message. BriefReady returns:

| Output | Meaning |
|---|---|
| **Confirmed** | The client said it specifically. Shown with the **exact quote**. |
| **Unclear** | The client mentioned it, but the wording is vague ("clean", "ASAP"). Quote + reason. |
| **Missing** | An important decision the message never touches. Shown as **"To be confirmed"**. |
| **Editable brief + checklist** | Built from confirmed details only. Nothing is invented. |
| **Client questions** | A short, prioritised list, ready to copy or send by WhatsApp / email. |
| **Readiness score** | How risky it is to quote right now. |

**The key idea:** most AI tools fill gaps with confident guesses. BriefReady refuses to guess.
Every quote the AI returns is checked **in code** against the original message, and any
quote that is not really there is flagged instead of shown as evidence.

## How it works

```
Paste message
   │
   ▼
1. Normalise text (smart quotes, whitespace)            ai/normalizer.py
2. Gemini extracts items as strict JSON (temp 0.0)      ai/gemini_client.py
3. Python verifies every quote exists in the original   ai/verifier.py   ← anti-hallucination guardrail
4. Score readiness, build brief + checklist + questions ai/scoring.py, brief_builder.py, questions.py
5. Save to MongoDB, return to the UI                    backend/
6. Split-pane review: edit, copy, share                 frontend/
```

## Repository structure

| Folder | What lives here | Owner |
|---|---|---|
| `ai/` | Gemini extraction, quote verifier, scoring, brief builder (plain Python, no web framework) | Sneha |
| `backend/` | FastAPI REST API + MongoDB Atlas | Kajol |
| `frontend/` | React (Vite) + Tailwind: input, split-pane workspace, editor, export | Palak, Nikita |
| `docs/` | API contract, contributing rules, sample test messages | Everyone |

## Tech stack

React (Vite) · Tailwind CSS · Python · FastAPI · Pydantic · Google Gemini API (`gemini-2.5-flash`) · MongoDB Atlas · Vercel (frontend) · Render (backend)

## Run it locally

You need: **Python 3.11+**, **Node 18+**, a **Gemini API key**, and a **MongoDB Atlas** connection string.

### 1. Backend (run from the repo ROOT, so that `ai` and `backend` both import correctly)

```bash
python -m venv .venv
source .venv/bin/activate            # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt

cp backend/.env.example backend/.env # then open backend/.env and fill in the keys
uvicorn backend.app.main:app --reload
```

API runs at http://localhost:8000 · interactive docs at http://localhost:8000/docs

### 2. Frontend

```bash
cd frontend
npm install
cp .env.example .env.local           # VITE_API_URL=http://localhost:8000
npm run dev
```

App runs at http://localhost:5173

### 3. Tests

```bash
pytest ai/tests backend/tests        # from the repo root
```

## Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | `backend/.env` | Gemini access. **Server only, never exposed to the browser.** |
| `MONGODB_URI` | `backend/.env` | MongoDB Atlas connection string |
| `FRONTEND_ORIGIN` | `backend/.env` | Allowed CORS origin (the Vercel URL in production) |
| `VITE_API_URL` | `frontend/.env.local` | Where the frontend finds the API |

Never commit real keys. Only the `.env.example` templates are committed.

## Team

| Member | Module |
|---|---|
| Palak Peswani | Frontend audit and split-pane UI |
| Sneha Galani | AI extraction and verification |
| Kajol Khatri | FastAPI backend and MongoDB |
| Nikita Gabra | Brief editor, export and QA |

See [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md) for how we work together and
[`docs/API_CONTRACT.md`](docs/API_CONTRACT.md) for how the modules talk to each other.

## Status

- [x] Round 1: The Plan
- [ ] Round 2: The Build (core MVP, in progress)
- [ ] Round 3: The Finish