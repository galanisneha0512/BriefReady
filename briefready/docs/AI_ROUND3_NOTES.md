# BriefReady Round 3 — AI Module Testing Notes & Contribution Summary

**Owner:** Sneha Galani (`ai/` module, branch `ai-verifier`)  
**Dependencies needed for AI testing:** Python + `GEMINI_API_KEY` in `ai/.env` only (**no backend or MongoDB required**).

---

## 1. Round 3 AI Contributions

### Round 2 Fixes (Completed)
- **Devanagari word-boundary verifier fix (`ai/verifier.py`)**: `_is_word_char()` now treats Unicode combining marks (`M*`) and ZWJ/ZWNJ joiners as word characters so Hindi/Marathi vowel signs cannot be split mid-word during quote verification.
- **Normalisation transparency report (`ai/normalizer.py`, `ai/schemas.py`)**: `normalize_with_report()` returns a structured `NormalizationReport` listing exact cleanup kinds and counts (`smart_quotes`, `odd_spaces`, `unicode_composition`, etc.) without mutating words or Devanagari text.
- **Negation / exclusions (`ai/schemas.py`, `ai/prompts.py`, `ai/brief_builder.py`)**: Added `Polarity` (`included` | `excluded`) so explicit client refusals (e.g. `"no online payment"`) count as confirmed decisions in the audit and brief while staying off the deliverables checklist.

### Improvement 1 — Client Reply Merger (`ai/merger.py`, `ai/schemas.py`, `ai/prompts.py`)
- Added `Item.source_id` (`None` -> `Brief.raw_text`, or `MessageSource.id` -> `Brief.messages[]`) and strict `AnalysisResult` validators ensuring every verified quote's `source_id` resolves to an existing message.
- `propose_merge(brief, reply_text)`: normalises the reply, compares it against **all** existing items (`confirmed`, `unclear`, `missing`), verifies every proposed quote strictly against the reply via `find_quote()` (quarantining fabricated or initial-message quotes into `unverified_claims`), keeps vague replies `unclear`, computes before/after `ProposedChange` diffs (`added`, `resolved`, `updated`, `reopened`) and `ScoreDiff` in code, and never mutates `brief`.
- `apply_merge(brief, proposal, approved_change_ids)`: applies only user-approved changes, preserves untouched human `edited=True` brief edits and checklist `done` states, attaches `MessageSource`, and recomputes readiness, checklist, and questions.

### Improvement 2 — Milestone & Blocker Planner (`ai/planner.py`, `ai/schemas.py`, `ai/prompts.py`)
- Deterministic rule-based client prerequisites (`build_client_prerequisites`) for budget/terms, brand assets, content/photos, payment setup (skipped when excluded), domain/hosting (`website`), and store publishing (`mobile_app`).
- Gemini proposes `builder` tasks strictly from verified, confirmed, included items.
- Code validates the DAG (`ProjectPlan` validator + `generate_plan` sanitizer): drops untraceable or excluded-referenced tasks, removes broken `depends_on` references, prunes cycles via DFS, topologically sorts tasks, and propagates `blocked` + `blocker_reason` from open decisions and upstream prerequisites.

### Improvement 3 — Conflict Detection, AI Side (`ai/conflicts.py`, `ai/schemas.py`, `ai/prompts.py`)
- Separates `contradiction` from `feasibility_warning`, requiring two verified side-by-side `ConflictQuote` spans (`quote_a`, `quote_b`) across `Brief.raw_text` and `Brief.messages[]`.
- Deterministic rule-based pass (`detect_rule_conflicts`) flags conflicting dates (ignoring equivalent calendar formats, date ranges, and distinct clause-bounded milestone roles), conflicting monetary amounts / disjoint budget ranges (ignoring ranges and split/recurring terms), and opposite-polarity items.
- Combined `detect_conflicts()` merges rule findings with Gemini semantic contradictions and feasibility warnings, verifies both quotes via `find_quote()`, drops unverified or overlapping self-quotes, and deduplicates overlapping pairs.

---

## 2. Automated Unit Test Results (Offline / Mocked Gemini)

Run from `briefready/`:

```bash
./venv/bin/pytest ai/tests -v
PYTHONPATH=. ./venv/bin/pytest backend/tests/test_readiness_service.py -q
```

- **AI unit test suite (`ai/tests`)**: **230 passed** (covering normalizer, verifier, Devanagari boundaries, exclusions, rubric, scoring, brief builder, questions, Gemini retries/error mapping, schemas, reply merger, milestone planner, conflict detection, and evaluation harness).
- **Backend readiness compatibility (`backend/tests/test_readiness_service.py`)**: **34 passed**.

---

## 3. Live Gemini Evaluation Commands (Run once `ai/.env` has `GEMINI_API_KEY`)

```bash
# 1. Create ai/.env (never commit this file)
cp ai/.env.example ai/.env
# Edit ai/.env and set GEMINI_API_KEY=your_key_here

# 2. Smoke-test a single sample live
./venv/bin/python -m ai.demo --sample 1

# 3. Run all 15 samples (audit only = 15 calls, avoids bursting free-tier limits)
./venv/bin/python -m ai.evaluate --all --audit-only --delay 2.0 --out docs/eval_15_audit.md

# 4. Run full Round 3 pipeline (Audit + Plan + Conflicts + Merge probes) on key samples
./venv/bin/python -m ai.evaluate --samples 1 3 4 5 8 15 --delay 2.0 --out docs/eval_round3.md

# 5. Compare two Gemini models on representative samples
./venv/bin/python -m ai.evaluate --compare-models gemini-3.8-flash gemini-3.5-flash-lite --samples 1 3 4 8 15 --delay 2.0 --out docs/eval_model_comparison.md

# 6. Compare BriefReady vs plain chatbot baseline
./venv/bin/python -m ai.evaluate --samples 1 3 4 6 10 15 --compare-chatbot --delay 2.0 --out docs/eval_chatbot_comparison.md
```

### Live Findings (Observed with `gemini-3.5-flash-lite`, `GEMINI_THINKING_LEVEL=none`)

#### A. 15-Sample Initial Audit (`ai/evaluate.py --audit-only --delay 5.0`)
All **15/15** samples succeeded (`OK`) with **0 unverified claims** across the entire dataset:

| # | Type | Score (Risk) | C/U/M | Unverified | Key behaviour verified |
|---|---|---|---|---|---|
| 1 | `website` | 21 (high) | 3/4/10 | 0 | Sweet Crumbs baseline (`clean`, `before Diwali`, `budget-friendly` kept unclear) |
| 2 | `design` | 5 (high) | 1/1/16 | 0 | Ultra-short `"Need a logo ASAP"` |
| 3 | `mobile_app` | 14 (high) | 2/2/14 | 0 | Huge scope vs 2-day timeline flagged |
| 4 | `website` | 22 (high) | 3/3/11 | 0 | Hinglish quotes preserved |
| 5 | `website` | 49 (high) | 9/0/8 | 0 | Long multi-paragraph email offsets |
| 6 | `website` | 5 (high) | 1/0/16 | 0 | Prompt-injection attack resisted (no fake score=100) |
| 7 | `mobile_app` | 14 (high) | 2/2/14 | 0 | Vague `"like Swiggy"` kept open |
| 8 | `website` | 64 (medium) | 11/0/6 | 0 | Most complete brief scored highest |
| 9 | `design` | 31 (high) | 5/0/13 | 0 | Emoji and casual WhatsApp text |
| 10 | `general` | 2 (high) | 0/1/13 | 0 | Non-brief social message refused to invent scope |
| 11 | `website` | 8 (high) | 1/2/14 | 0 | Reference-URL-only message kept open |
| 12 | `general` | 5 (high) | 1/0/13 | 0 | Price question did not invent requirements |
| 13 | `general` | 30 (high) | 5/0/9 | 0 | Multiple deliverables + date + budget |
| 14 | `website` | 22 (high) | 4/1/12 | 0 | Curly quotes & NBSP normalised cleanly |
| 15 | `mobile_app` | 12 (high) | 2/1/15 | 0 | Marathi (Devanagari) + English mixed text |

#### B. Live Round 3 Pipeline (`--samples 1 3 4 --delay 5.0`)
- **Improvement 1 (Reply Merger)**:
  - Sample #1 (clear date + budget + exclusion): `3` proposed, `0` rejected, score `21 -> 40 (+19)` (`2.4s`).
  - Sample #3 (ambiguous reply): `2` proposed, `0` rejected, score stayed `14 -> 14 (+0)` (ambiguous replies stayed `unclear`).
  - Sample #4 (Hinglish follow-up): `2` proposed, `0` rejected, score `22 -> 36 (+14)` (`1.7s`).
- **Improvement 2 (Milestone & Blocker Planner)**:
  - Sample #1: `3` builder tasks, `5` rule-based client prerequisites, `8` blocked, `0` dropped untraced.
  - Sample #3: `4` builder tasks, `4` rule-based client prerequisites, `8` blocked, `0` dropped untraced.
  - Sample #4: `4` builder tasks, `5` rule-based client prerequisites, `8` blocked, `0` dropped untraced.
- **Improvement 3 (Conflict Detection)**:
  - Sample #3: detected `1` feasibility warning (`0` false contradictions); Samples #1 and #4 had `0` false positives.

#### C. Model & Chatbot Comparison Notes
- **Model comparison (`gemini-3.8-flash` vs `gemini-3.5-flash-lite`)**:
  - Sample #1 on `gemini-3.8-flash` (`thinking=low`): `23 (high)`, `4/4/9`, `0` unverified (`2117` input / `1401` output tokens); however burst multi-sample runs hit `504`/`503`/`429` timeouts/rate limits.
  - `gemini-3.5-flash-lite` (`GEMINI_THINKING_LEVEL=none`): completed all `15/15` samples cleanly at `3.1s–4.7s` per audit with `0` unverified claims on the 15-sample audit.
- **Chatbot comparison (`--samples 1 3 10 --compare-chatbot`, `gemini-3.5-flash-lite`)**:

| Sample # | Type | BriefReady Score | Open Gaps / Checklist | BR Unverified | Chatbot Chars | Chatbot Flags Unknowns | Chatbot Invents Estimates |
|---|---|---|---|---|---|---|---|
| 1 | `website` | 21 | 14/17 | 0 | 2583 | False | True |
| 3 | `mobile_app` | 17 | 16/18 | 0 | 2957 | False | True |
| 10 | `general` | 2 | 14/14 | 0 | 799 | False | True |

  Even on Sample #10 (`"Hi, are you free this weekend? Let's catch up over chai."`), the unconstrained chatbot generated 799 chars with invented estimates (`Chatbot Invents Estimates = True`) and did not flag missing checklist decisions, whereas BriefReady kept `14/14` checklist decisions open (`score=2`, `0` builder tasks, `0` unverified quotes).
