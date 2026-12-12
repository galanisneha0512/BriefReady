"""
ai/pipeline.py  -  THE ENTRY POINT of the AI module

Owner: Sneha

Kajol's backend calls exactly one thing:

    from ai.pipeline import analyze_request
    result = await analyze_request(raw_text, project_type)      # -> schemas.AnalysisResult

The six stages from the plan, in order:

    1  normalise the pasted text                   normalizer.py
    2  build the prompts (checklist + fence)       rubric.py, prompts.py
    3  ask Gemini for structured JSON              gemini_client.py      (the ONLY network call)
    4  verify every quote in code                  verifier.py           + fill skipped checklist decisions
    5  score, build brief + checklist              scoring.py, brief_builder.py
    6  order and link the client questions         questions.py

It raises only ai.errors.AIError subclasses, so the backend needs one `except AIError`.
"""

import logging
from collections.abc import Awaitable, Callable

from ai.errors import InputTooLongError, InvalidInputError
from ai.brief_builder import build_brief
from ai.conflicts import detect_conflicts, detect_rule_conflicts, validate_conflict_report
from ai.gemini_client import extract_items
from ai.merger import apply_merge, propose_merge
from ai.normalizer import normalize_with_report
from ai.planner import generate_plan, validate_plan
from ai.prompts import build_prompts
from ai.questions import build_questions
from ai.schemas import (
    MAX_RAW_TEXT_CHARS,
    AnalysisResult,
    ExtractionResult,
    ProjectType,
    VerificationProof,
)
from ai.scoring import compute_readiness
from ai.verifier import fill_uncovered_decisions, verify_items

logger = logging.getLogger(__name__)

# What "ask Gemini" looks like to the pipeline: (system_prompt, user_prompt) -> ExtractionResult.
# Real runs use gemini_client.extract_items. Tests and Kajol's local development pass a fake,
# so nobody needs an API key (or spends quota) just to run the app.
Extractor = Callable[[str, str], Awaitable[ExtractionResult]]


async def analyze_request(
    raw_text: str,
    project_type: ProjectType = ProjectType.GENERAL,
    *,
    extractor: Extractor = extract_items,
) -> AnalysisResult:
    # ---- 1. normalise + validate ------------------------------------------------------------
    text, normalization = normalize_with_report(raw_text)
    if not text:
        raise InvalidInputError()
    if len(text) > MAX_RAW_TEXT_CHARS:
        raise InputTooLongError()

    # ---- 2 + 3. prompts -> Gemini ------------------------------------------------------------
    prompts = build_prompts(text, project_type)
    extraction = await extractor(prompts.system, prompts.user)

    # ---- 4. trust nothing: verify quotes, then make sure no checklist decision was skipped ---
    verified = verify_items(text, extraction.items)
    added = fill_uncovered_decisions(verified, project_type)

    # ---- 5. numbers, brief, checklist ---------------------------------------------------------
    readiness = compute_readiness(verified.confirmed, verified.unclear, verified.missing)
    editable_brief, checklist = build_brief(verified, project_type)

    # ---- 6. questions -------------------------------------------------------------------------
    questions = build_questions(extraction.questions, verified)

    # Counts only: never log the message itself (it is the client's private text).
    logger.info(
        "analysed type=%s confirmed=%d unclear=%d missing=%d unverified=%d gaps_filled=%d score=%d",
        project_type.value, len(verified.confirmed), len(verified.unclear), len(verified.missing),
        len(verified.unverified), len(added), readiness.score,
    )

    # Building AnalysisResult re-runs every contract validator in schemas.py: a result that breaks
    # the guarantees cannot leave this function.
    return AnalysisResult(
        raw_text=text,                  # the NORMALISED text: all highlight offsets point into this string
        project_type=project_type,
        readiness=readiness,
        normalization=normalization,
        verification_proof=VerificationProof(
            exact_matches=verified.exact_matches,
            tolerant_matches=verified.tolerant_matches,
            unverified_items=len(verified.unverified),
            normalization_changed=(raw_text != text),
        ),
        confirmed_items=verified.confirmed,
        unclear_items=verified.unclear,
        missing_items=verified.missing,
        unverified_items=verified.unverified,
        editable_brief=editable_brief,
        checklist=checklist,
        client_questions=questions,
    )