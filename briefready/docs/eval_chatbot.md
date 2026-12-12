# BriefReady Round 3 AI Evaluation Report

## 1. Sample Pipeline Evaluation (Audit + Plan + Conflicts)

| # | Type | Model | Score | C/U/M | Unverified | Plan (B/C/Blocked/Dropped) | Conflicts (C/W) | ms | Status |
|---|---|---|---|---|---|---|---|---|---|
| 1 | website | `gemini-3.5-flash-lite` | 21 (high) | 3/4/10 | 0 | 3/5/8/0 | 0/0 | 17451 | OK |
| 3 | mobile_app | `gemini-3.5-flash-lite` | 17 (high) | 2/4/12 | 0 | 3/4/7/0 | 0/1 | 17748 | OK |
| 10 | general | `gemini-3.5-flash-lite` | 2 (high) | 0/1/13 | 0 | 0/3/3/0 | 0/0 | 14836 | OK |

## 2. Reply Merger Probes (Improvement 1)

| Sample # | Case | Proposed | Rejected | Score Before -> After | Delta | ms | Status |
|---|---|---|---|---|---|---|---|
| 1 | Clear date + budget + exclusion | 4 | 0 | 21 -> 45 | +24 | 4672 | OK |
| 3 | Ambiguous reply stays unclear | 2 | 0 | 17 -> 17 | +0 | 3613 | OK |

## 3. BriefReady vs Plain Chatbot Baseline

| Sample # | Type | BriefReady Score | Open Gaps / Checklist | BR Unverified | Chatbot Chars | Chatbot Flags Unknowns | Chatbot Invents Estimates |
|---|---|---|---|---|---|---|---|
| 1 | website | 21 | 14/17 | 0 | 2583 | False | True |
| 3 | mobile_app | 17 | 16/18 | 0 | 2957 | False | True |
| 10 | general | 2 | 14/14 | 0 | 799 | False | True |
