# BriefReady Round 3 AI Evaluation Report

## 1. Sample Pipeline Evaluation (Audit + Plan + Conflicts)

| # | Type | Model | Score | C/U/M | Unverified | Plan (B/C/Blocked/Dropped) | Conflicts (C/W) | ms | Status |
|---|---|---|---|---|---|---|---|---|---|
| 1 | website | `gemini-3.5-flash-lite` | 21 (high) | 3/4/10 | 0 | 3/5/8/0 | 0/0 | 17287 | OK |
| 3 | mobile_app | `gemini-3.5-flash-lite` | 14 (high) | 2/2/14 | 1 | 4/4/8/0 | 0/1 | 20418 | OK |
| 4 | website | `gemini-3.5-flash-lite` | 22 (high) | 3/3/11 | 0 | 4/5/8/0 | 0/0 | 17777 | OK |

## 2. Reply Merger Probes (Improvement 1)

| Sample # | Case | Proposed | Rejected | Score Before -> After | Delta | ms | Status |
|---|---|---|---|---|---|---|---|
| 1 | Clear date + budget + exclusion | 3 | 0 | 21 -> 40 | +19 | 2375 | OK |
| 3 | Ambiguous reply stays unclear | 2 | 0 | 14 -> 14 | +0 | 2197 | OK |
| 4 | Hinglish follow-up | 2 | 0 | 22 -> 36 | +14 | 1748 | OK |
