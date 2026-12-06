"""
ai/demo.py  -  run the whole AI pipeline from the terminal and print a readable audit

Owner: Sneha

Use it to look at what Gemini ACTUALLY returns, and to run the 15 sample messages for the Round 2 test.
Run from the repo root:

    python -m ai.demo --sample 1                      # one of docs/sample_messages/samples.json
    python -m ai.demo --all                           # all 15, one summary line each
    python -m ai.demo "Need a logo ASAP" --type design
    python -m ai.demo --file message.txt --type website
    python -m ai.demo --sample 1 --offline            # NO API key: replays a canned Gemini reply (tests the plumbing only)
    python -m ai.demo --sample 1 --json               # the raw AnalysisResult JSON
"""

import argparse
import asyncio
import json
import logging
from pathlib import Path

from ai.errors import AIError
from ai.pipeline import analyze_request
from ai.schemas import AnalysisResult, ExtractionResult, ProjectType

_ROOT = Path(__file__).resolve().parent.parent
SAMPLES_PATH = _ROOT / "docs" / "sample_messages" / "samples.json"
OFFLINE_FIXTURE = _ROOT / "ai" / "tests" / "fixtures" / "sweet_crumbs_gemini.json"


def format_result(result: AnalysisResult) -> str:
    """A human-readable audit. Quotes are shown WITH their offsets so you can eyeball the verification."""
    r = result.readiness
    lines = [f"Readiness {r.score}/100 ({r.risk_level.value} risk), {r.open_decisions} open decisions", ""]

    def block(title, items):
        lines.append(f"{title} ({len(items)})")
        for it in items:
            where = f"[{it.start}:{it.end}]" if it.verified else ""
            quote = f' "{it.exact_quote}" {where}' if it.exact_quote else ""
            lines.append(f"  {it.id:<3} {it.label}{quote}")
            if it.reason and it.status.value != "confirmed":
                lines.append(f"       -> {it.reason}")
        lines.append("")

    block("CONFIRMED", result.confirmed_items)
    block("UNCLEAR", result.unclear_items)
    block("MISSING", result.missing_items)
    if result.unverified_items:
        block("COULD NOT BE VERIFIED (AI claims not found in the message)", result.unverified_items)

    lines.append("EDITABLE BRIEF")
    for f in result.editable_brief.values():
        lines.append(f"  {f.label:<32} {f.value}")
    lines.append("")
    lines.append("QUESTIONS")
    for q in result.client_questions:
        lines.append(f"  {q.priority}. {q.text}")
    return "\n".join(lines)


async def _offline_extractor(_system: str, _user: str) -> ExtractionResult:
    """Replays a saved Gemini reply. Only meaningful for sample 1 (the Sweet Crumbs message)."""
    return ExtractionResult.model_validate_json(OFFLINE_FIXTURE.read_text(encoding="utf-8"))


async def _run_one(text: str, ptype: ProjectType, offline: bool) -> AnalysisResult:
    if offline:
        return await analyze_request(text, ptype, extractor=_offline_extractor)
    return await analyze_request(text, ptype)


async def _main(args: argparse.Namespace) -> None:
    samples = json.loads(SAMPLES_PATH.read_text(encoding="utf-8")) if SAMPLES_PATH.exists() else []

    if args.all:
        for s in samples:
            try:
                r = await _run_one(s["text"], ProjectType(s["type"]), args.offline)
                print(f"#{s['id']:>2} {s['type']:<10} score={r.readiness.score:>3} {r.readiness.risk_level.value:<6} "
                      f"C={len(r.confirmed_items)} U={len(r.unclear_items)} M={len(r.missing_items)} "
                      f"unverified={len(r.unverified_items)} questions={len(r.client_questions)}")
            except AIError as exc:
                print(f"#{s['id']:>2} {s['type']:<10} FAILED {exc.code}: {exc.message}")
        return

    if args.sample:
        s = next(x for x in samples if x["id"] == args.sample)
        text, ptype = s["text"], ProjectType(s["type"])
        print(f"Sample {s['id']} ({s['type']}): {s['note']}\n---\n{text}\n---\n")
    elif args.file:
        text, ptype = Path(args.file).read_text(encoding="utf-8"), ProjectType(args.type)
    elif args.text:
        text, ptype = args.text, ProjectType(args.type)
    else:
        raise SystemExit("Give a message, --file, --sample N or --all (see the docstring at the top of this file).")

    result = await _run_one(text, ptype, args.offline)
    print(result.model_dump_json(indent=2) if args.json else format_result(result))


def main() -> None:
    p = argparse.ArgumentParser(description="Run the BriefReady AI pipeline from the terminal.")
    p.add_argument("text", nargs="?", help="the client message")
    p.add_argument("--type", default="general", choices=[t.value for t in ProjectType])
    p.add_argument("--file", help="read the message from a text file")
    p.add_argument("--sample", type=int, help="use sample N from docs/sample_messages/samples.json")
    p.add_argument("--all", action="store_true", help="run all samples and print one summary line each")
    p.add_argument("--offline", action="store_true", help="no API key: replay a canned Gemini reply")
    p.add_argument("--json", action="store_true", help="print the raw AnalysisResult JSON")
    args = p.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    try:
        asyncio.run(_main(args))
    except AIError as exc:
        raise SystemExit(f"{exc.code}: {exc.message}")


if __name__ == "__main__":
    main()