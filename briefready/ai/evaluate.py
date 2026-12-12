"""
ai/evaluate.py  -  Standalone AI evaluation & comparison runner (no backend or MongoDB needed)

Owner: Sneha

Runs directly against `ai/` using `ai/.env` (`GEMINI_API_KEY`).

Examples (run from repo root `briefready/`):
    python -m ai.evaluate --all --offline
    python -m ai.evaluate --all --audit-only
    python -m ai.evaluate --samples 1 3 4 5 8 15 --delay 2.0 --out docs/eval_round3.md
    python -m ai.evaluate --compare-models gemini-3.8-flash gemini-3.5-flash-lite --samples 1 3 4 8 15
    python -m ai.evaluate --compare-chatbot --samples 1 3 4 6 10 15
"""

import argparse
import asyncio
import json
import sys
import time
from dataclasses import asdict, dataclass
from pathlib import Path

from ai import config, gemini_client
from ai.conflicts import detect_conflicts
from ai.errors import AIError
from ai.merger import apply_merge, propose_merge
from ai.pipeline import analyze_request
from ai.planner import generate_plan
from ai.rubric import decisions_for
from ai.schemas import (
    AnalysisResult,
    ConflictExtractionResult,
    ExtractionResult,
    PlanExtractionResult,
    ProjectType,
    ReplyExtractionResult,
)
from ai.verifier import find_quote

_ROOT = Path(__file__).resolve().parent.parent
SAMPLES_PATH = _ROOT / "docs" / "sample_messages" / "samples.json"
OFFLINE_FIXTURE = _ROOT / "ai" / "tests" / "fixtures" / "sweet_crumbs_gemini.json"

# Scripted follow-up replies to test Improvement 1 (Reply Merger) on representative samples.
MERGE_PROBES: dict[int, tuple[str, str]] = {
    1: (
        "Clear date + budget + exclusion",
        "Let us launch by 20 November 2026. Budget is Rs 25,000. No online payment needed, WhatsApp enquiry only.",
    ),
    3: (
        "Ambiguous reply stays unclear",
        "Maybe next month, still checking budget with my partner.",
    ),
    4: (
        "Hinglish follow-up",
        "Launch 1 December ko chahiye. Budget 20,000 INR fix hai.",
    ),
}

CHATBOT_SYSTEM_PROMPT = (
    "You are a helpful freelance assistant. Read the client message and write a plain summary "
    "with inferred scope, suggested timeline, estimated budget, deliverables, and risks."
)


@dataclass
class SampleEvalRow:
    sample_id: int
    project_type: str
    model: str
    score: int
    risk: str
    confirmed: int
    unclear: int
    missing: int
    unverified: int
    plan_builder_tasks: int
    plan_client_prereqs: int
    plan_blocked: int
    plan_dropped_untraced: int
    conflicts_total: int
    contradictions: int
    feasibility_warnings: int
    elapsed_ms: int
    error: str | None = None


@dataclass
class MergeEvalRow:
    sample_id: int
    label: str
    changes_proposed: int
    unverified_rejected: int
    score_before: int
    score_after: int
    score_delta: int
    elapsed_ms: int
    error: str | None = None


@dataclass
class ChatbotComparisonRow:
    sample_id: int
    project_type: str
    briefready_score: int
    briefready_unverified: int
    briefready_open_gaps: int
    checklist_total: int
    chatbot_chars: int
    chatbot_mentions_unknowns: bool
    chatbot_invented_budget_or_date: bool


def load_samples(sample_ids: list[int] | None = None) -> list[dict]:
    samples = json.loads(SAMPLES_PATH.read_text(encoding="utf-8"))
    if sample_ids:
        wanted = set(sample_ids)
        return [s for s in samples if s["id"] in wanted]
    return samples


def _offline_extractors():
    canned = ExtractionResult.model_validate_json(OFFLINE_FIXTURE.read_text(encoding="utf-8"))

    async def ext_audit(_s: str, _u: str) -> ExtractionResult:
        return canned

    async def ext_merge(_s: str, _u: str) -> ReplyExtractionResult:
        return ReplyExtractionResult(changes=[], questions=[])

    async def ext_plan(_s: str, _u: str) -> PlanExtractionResult:
        return PlanExtractionResult(tasks=[])

    async def ext_conflicts(_s: str, _u: str) -> ConflictExtractionResult:
        return ConflictExtractionResult(conflicts=[])

    return ext_audit, ext_merge, ext_plan, ext_conflicts


async def evaluate_sample(
    sample: dict,
    *,
    model: str,
    offline: bool = False,
    audit_only: bool = False,
    delay: float = 0.0,
) -> tuple[SampleEvalRow, AnalysisResult | None]:
    prev_model = config.MODEL_NAME
    config.MODEL_NAME = model
    t0 = time.perf_counter()
    try:
        if offline:
            ext_audit, _, ext_plan, ext_conflicts = _offline_extractors()
            brief = await analyze_request(sample["text"], ProjectType(sample["type"]), extractor=ext_audit)
            if audit_only:
                plan = None
                conflicts = None
            else:
                plan = await generate_plan(brief, extractor=ext_plan)
                conflicts = await detect_conflicts(brief, extractor=ext_conflicts)
        else:
            brief = await analyze_request(sample["text"], ProjectType(sample["type"]))
            if audit_only:
                plan = None
                conflicts = None
            else:
                if delay > 0:
                    await asyncio.sleep(delay)
                plan = await generate_plan(brief)
                if delay > 0:
                    await asyncio.sleep(delay)
                conflicts = await detect_conflicts(brief)

        elapsed_ms = round((time.perf_counter() - t0) * 1000)
        row = SampleEvalRow(
            sample_id=sample["id"],
            project_type=sample["type"],
            model=model,
            score=brief.readiness.score,
            risk=brief.readiness.risk_level.value,
            confirmed=len(brief.confirmed_items),
            unclear=len(brief.unclear_items),
            missing=len(brief.missing_items),
            unverified=len(brief.unverified_items),
            plan_builder_tasks=plan.summary.builder_tasks if plan else 0,
            plan_client_prereqs=plan.summary.client_prerequisites if plan else 0,
            plan_blocked=plan.summary.blocked_tasks if plan else 0,
            plan_dropped_untraced=plan.summary.dropped_untraced_tasks if plan else 0,
            conflicts_total=conflicts.summary.total if conflicts else 0,
            contradictions=conflicts.summary.contradictions if conflicts else 0,
            feasibility_warnings=conflicts.summary.feasibility_warnings if conflicts else 0,
            elapsed_ms=elapsed_ms,
        )
        return row, brief
    except AIError as exc:
        elapsed_ms = round((time.perf_counter() - t0) * 1000)
        return SampleEvalRow(
            sample_id=sample["id"],
            project_type=sample["type"],
            model=model,
            score=0,
            risk="error",
            confirmed=0,
            unclear=0,
            missing=0,
            unverified=0,
            plan_builder_tasks=0,
            plan_client_prereqs=0,
            plan_blocked=0,
            plan_dropped_untraced=0,
            conflicts_total=0,
            contradictions=0,
            feasibility_warnings=0,
            elapsed_ms=elapsed_ms,
            error=f"{exc.code}: {exc.message}",
        ), None
    finally:
        config.MODEL_NAME = prev_model


async def evaluate_merge_probe(
    sample_id: int,
    brief: AnalysisResult,
    *,
    offline: bool = False,
) -> MergeEvalRow | None:
    if sample_id not in MERGE_PROBES:
        return None
    label, reply_text = MERGE_PROBES[sample_id]
    t0 = time.perf_counter()
    try:
        if offline:
            _, ext_merge, _, _ = _offline_extractors()
            proposal = await propose_merge(brief, reply_text, extractor=ext_merge)
        else:
            proposal = await propose_merge(brief, reply_text)
        merged = apply_merge(brief, proposal, [c.id for c in proposal.changes])
        elapsed_ms = round((time.perf_counter() - t0) * 1000)
        return MergeEvalRow(
            sample_id=sample_id,
            label=label,
            changes_proposed=len(proposal.changes),
            unverified_rejected=len(proposal.unverified_claims),
            score_before=proposal.score_diff.score_before,
            score_after=merged.readiness.score,
            score_delta=merged.readiness.score - proposal.score_diff.score_before,
            elapsed_ms=elapsed_ms,
        )
    except AIError as exc:
        elapsed_ms = round((time.perf_counter() - t0) * 1000)
        return MergeEvalRow(
            sample_id=sample_id,
            label=label,
            changes_proposed=0,
            unverified_rejected=0,
            score_before=brief.readiness.score,
            score_after=brief.readiness.score,
            score_delta=0,
            elapsed_ms=elapsed_ms,
            error=f"{exc.code}: {exc.message}",
        )


async def _plain_chatbot_reply(text: str, *, offline: bool) -> str:
    if offline:
        return (
            "Estimated budget: $1,500-$2,500. Suggested timeline: 3-4 weeks. "
            "Includes design, backend, and deployment. Some details are still missing."
        )
    client = gemini_client._get_client()
    response = await asyncio.wait_for(
        client.aio.models.generate_content(
            model=config.MODEL_NAME,
            contents=f"{CHATBOT_SYSTEM_PROMPT}\n\nClient message:\n{text}",
        ),
        timeout=config.REQUEST_TIMEOUT_SECONDS + 5,
    )
    return (getattr(response, "text", None) or "").strip()


async def evaluate_chatbot_comparison(
    samples: list[dict],
    briefs: dict[int, AnalysisResult],
    *,
    offline: bool = False,
) -> list[ChatbotComparisonRow]:
    rows: list[ChatbotComparisonRow] = []
    for s in samples:
        sid = s["id"]
        brief = briefs.get(sid)
        if brief is None:
            continue
        reply = await _plain_chatbot_reply(s["text"], offline=offline)
        low = reply.lower()
        mentions_unknowns = any(w in low for w in ("missing", "unclear", "tbd", "confirm", "clarify"))
        # Heuristic check: did the plain chatbot suggest a budget/timeline number not present in the client text?
        invented_estimate = any(
            token in low for token in ("estimated", "suggested timeline", "weeks", "$", "inr", "rs")
        ) and find_quote(brief.raw_text, "weeks") is None and find_quote(brief.raw_text, "$") is None
        rows.append(ChatbotComparisonRow(
            sample_id=sid,
            project_type=s["type"],
            briefready_score=brief.readiness.score,
            briefready_unverified=len(brief.unverified_items),
            briefready_open_gaps=brief.readiness.open_decisions,
            checklist_total=len(decisions_for(brief.project_type)),
            chatbot_chars=len(reply),
            chatbot_mentions_unknowns=mentions_unknowns,
            chatbot_invented_budget_or_date=invented_estimate,
        ))
    return rows


def format_markdown_report(
    sample_rows: list[SampleEvalRow],
    merge_rows: list[MergeEvalRow],
    chatbot_rows: list[ChatbotComparisonRow],
) -> str:
    lines = ["# BriefReady Round 3 AI Evaluation Report", ""]

    if sample_rows:
        lines.append("## 1. Sample Pipeline Evaluation (Audit + Plan + Conflicts)")
        lines.append("")
        lines.append(
            "| # | Type | Model | Score | C/U/M | Unverified | Plan (B/C/Blocked/Dropped) | Conflicts (C/W) | ms | Status |"
        )
        lines.append("|---|---|---|---|---|---|---|---|---|---|")
        for r in sample_rows:
            status = r.error if r.error else "OK"
            lines.append(
                f"| {r.sample_id} | {r.project_type} | `{r.model}` | {r.score} ({r.risk}) "
                f"| {r.confirmed}/{r.unclear}/{r.missing} | {r.unverified} "
                f"| {r.plan_builder_tasks}/{r.plan_client_prereqs}/{r.plan_blocked}/{r.plan_dropped_untraced} "
                f"| {r.contradictions}/{r.feasibility_warnings} | {r.elapsed_ms} | {status} |"
            )
        lines.append("")

    if merge_rows:
        lines.append("## 2. Reply Merger Probes (Improvement 1)")
        lines.append("")
        lines.append("| Sample # | Case | Proposed | Rejected | Score Before -> After | Delta | ms | Status |")
        lines.append("|---|---|---|---|---|---|---|---|")
        for m in merge_rows:
            status = m.error if m.error else "OK"
            lines.append(
                f"| {m.sample_id} | {m.label} | {m.changes_proposed} | {m.unverified_rejected} "
                f"| {m.score_before} -> {m.score_after} | {m.score_delta:+d} | {m.elapsed_ms} | {status} |"
            )
        lines.append("")

    if chatbot_rows:
        lines.append("## 3. BriefReady vs Plain Chatbot Baseline")
        lines.append("")
        lines.append("| Sample # | Type | BriefReady Score | Open Gaps / Checklist | BR Unverified | Chatbot Chars | Chatbot Flags Unknowns | Chatbot Invents Estimates |")
        lines.append("|---|---|---|---|---|---|---|---|")
        for c in chatbot_rows:
            lines.append(
                f"| {c.sample_id} | {c.project_type} | {c.briefready_score} "
                f"| {c.briefready_open_gaps}/{c.checklist_total} | {c.briefready_unverified} "
                f"| {c.chatbot_chars} | {c.chatbot_mentions_unknowns} | {c.chatbot_invented_budget_or_date} |"
            )
        lines.append("")

    return "\n".join(lines)


async def run_evaluation(args: argparse.Namespace) -> tuple[str, dict]:
    samples = load_samples(args.samples if args.samples else None)
    models = args.compare_models if args.compare_models else [config.MODEL_NAME]
    delay = 0.0 if args.offline else getattr(args, "delay", 1.5)
    audit_only = getattr(args, "audit_only", False)

    all_rows: list[SampleEvalRow] = []
    merge_rows: list[MergeEvalRow] = []
    first_model_briefs: dict[int, AnalysisResult] = {}

    for m_idx, model in enumerate(models):
        for s_idx, s in enumerate(samples):
            if not args.offline:
                print(f"[{model}] evaluating sample #{s['id']} ({s_idx + 1}/{len(samples)})...", file=sys.stderr, flush=True)
            row, brief = await evaluate_sample(
                s, model=model, offline=args.offline, audit_only=audit_only, delay=delay,
            )
            all_rows.append(row)
            if m_idx == 0 and brief is not None:
                first_model_briefs[s["id"]] = brief
                if not audit_only and s["id"] in MERGE_PROBES:
                    if delay > 0:
                        await asyncio.sleep(delay)
                    m_row = await evaluate_merge_probe(s["id"], brief, offline=args.offline)
                    if m_row is not None:
                        merge_rows.append(m_row)
            if delay > 0 and s_idx + 1 < len(samples):
                await asyncio.sleep(delay)

    chatbot_rows: list[ChatbotComparisonRow] = []
    if args.compare_chatbot:
        if delay > 0:
            await asyncio.sleep(delay)
        chatbot_rows = await evaluate_chatbot_comparison(samples, first_model_briefs, offline=args.offline)

    report = format_markdown_report(all_rows, merge_rows, chatbot_rows)
    payload = {
        "samples": [asdict(r) for r in all_rows],
        "merge_probes": [asdict(m) for m in merge_rows],
        "chatbot_comparison": [asdict(c) for c in chatbot_rows],
    }
    return report, payload


def main() -> None:
    p = argparse.ArgumentParser(description="Run standalone Round 3 AI evaluation across the 15 samples.")
    p.add_argument("--all", action="store_true", help="evaluate all 15 samples")
    p.add_argument("--samples", type=int, nargs="+", help="specific sample IDs to evaluate (e.g. 1 3 4)")
    p.add_argument("--audit-only", action="store_true", help="run initial audit only (1 Gemini call per sample)")
    p.add_argument("--delay", type=float, default=1.5, help="seconds to pause between live API calls (default: 1.5)")
    p.add_argument("--compare-models", nargs="+", help="one or more Gemini model names to compare")
    p.add_argument("--compare-chatbot", action="store_true", help="compare against a plain chatbot baseline")
    p.add_argument("--offline", action="store_true", help="use offline fixtures (no GEMINI_API_KEY needed)")
    p.add_argument("--json", action="store_true", help="print JSON instead of Markdown")
    p.add_argument("--out", help="optional path to write the Markdown or JSON report")
    args = p.parse_args()

    if not args.all and not args.samples and not args.compare_models:
        args.all = True

    report, payload = asyncio.run(run_evaluation(args))
    output = json.dumps(payload, indent=2) if args.json else report
    if args.out:
        Path(args.out).write_text(output, encoding="utf-8")
    print(output)


if __name__ == "__main__":
    main()
