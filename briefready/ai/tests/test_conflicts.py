"""
Tests for ai/conflicts.py  -  Round 3, Improvement 3: Conflict detection (AI side)
Run from repo root:  pytest ai/tests/test_conflicts.py -v
"""

import asyncio

import pytest

from ai.conflicts import detect_conflicts, detect_rule_conflicts, validate_conflict_report
from ai.errors import InvalidInputError
from ai.schemas import (
    AnalysisResult,
    Category,
    ConflictExtractionResult,
    ConflictKind,
    ConflictSeverity,
    ConflictSource,
    ExtractedConflict,
    Item,
    ItemStatus,
    MessageSource,
    Polarity,
    ProjectType,
    Readiness,
    RiskLevel,
)


def _brief(
    raw_text: str,
    *,
    confirmed: list[Item] | None = None,
    unclear: list[Item] | None = None,
    messages: list[MessageSource] | None = None,
) -> AnalysisResult:
    return AnalysisResult(
        raw_text=raw_text,
        project_type=ProjectType.WEBSITE,
        readiness=Readiness(score=50, risk_level=RiskLevel.MEDIUM, open_decisions=1),
        confirmed_items=confirmed or [],
        unclear_items=unclear or [],
        messages=messages or [],
    )


def _fake_conflicts(conflicts: list[ExtractedConflict]):
    async def extractor(_system: str, _user: str) -> ConflictExtractionResult:
        return ConflictExtractionResult(conflicts=conflicts)

    return extractor


# ---------- Rule-based pass: dates & amounts ----------------------------------------------

def test_rule_pass_detects_conflicting_dates_across_messages_and_ignores_same_date_formats():
    b_conflict = _brief(
        "Need website launch by 20 November.",
        messages=[MessageSource(id="reply_1", raw_text="Actually launch deadline is 5 December.")],
    )
    found = detect_rule_conflicts(b_conflict)
    assert len(found) == 1
    cf = found[0]
    assert cf.kind == ConflictKind.CONTRADICTION
    assert cf.source == ConflictSource.RULE
    assert cf.quote_a.exact_quote == "20 November" and cf.quote_a.source_id is None
    assert cf.quote_b.exact_quote == "5 December" and cf.quote_b.source_id == "reply_1"

    # Same calendar date written two ways ("20 Nov" vs "20 November") must NOT conflict.
    b_same = _brief("Need site by 20 Nov. Confirming 20 November launch.")
    assert detect_rule_conflicts(b_same) == []


def test_rule_pass_skips_date_ranges_and_distinct_milestone_roles():
    b_range = _brief("I am available from 10 Nov to 20 Nov for calls.")
    assert detect_rule_conflicts(b_range) == []

    b_roles = _brief("First draft review on 10 Nov, final launch by 25 Nov.")
    assert detect_rule_conflicts(b_roles) == []

    b_handoff = _brief("I will send all photos and menu text by 10 December. Launch on 20 December.")
    assert detect_rule_conflicts(b_handoff) == []


def test_rule_pass_detects_conflicting_budget_amounts_and_disjoint_ranges():
    b_amounts = _brief("Total budget is Rs 15,000. Wait, max budget is Rs 35,000.")
    found = detect_rule_conflicts(b_amounts)
    assert len(found) == 1
    assert found[0].quote_a.exact_quote == "Rs 15,000"
    assert found[0].quote_b.exact_quote == "Rs 35,000"

    b_disjoint_ranges = _brief(
        "Budget is Rs 10,000 to Rs 15,000.",
        messages=[MessageSource(id="reply_1", raw_text="Can stretch to 30k - 40k.")],
    )
    found_ranges = detect_rule_conflicts(b_disjoint_ranges)
    assert len(found_ranges) == 1
    assert found_ranges[0].quote_a.source_id is None
    assert found_ranges[0].quote_b.source_id == "reply_1"


def test_rule_pass_skips_budget_ranges_overlapping_ranges_and_split_payments():
    b_single_range = _brief("Budget is Rs 15,000 to Rs 25,000.")
    assert detect_rule_conflicts(b_single_range) == []

    b_overlap = _brief(
        "Budget is 15k to 25k.",
        messages=[MessageSource(id="reply_1", raw_text="Around 20k works.")],
    )
    assert detect_rule_conflicts(b_overlap) == []

    b_splits = _brief("Total budget Rs 20,000 with Rs 5,000 advance and Rs 15,000 on delivery.")
    assert detect_rule_conflicts(b_splits) == []


def test_rule_pass_detects_opposite_polarity_items():
    raw = "Customers can pay online. Also no online payment needed."
    c_inc = Item(
        id="c1", category=Category.FUNCTIONAL_SCOPE, label="Payments and enquiries",
        status=ItemStatus.CONFIRMED, exact_quote="pay online", start=14, end=24,
        verified=True, polarity=Polarity.INCLUDED,
    )
    c_exc = Item(
        id="c2", category=Category.FUNCTIONAL_SCOPE, label="Payments and enquiries",
        status=ItemStatus.CONFIRMED, exact_quote="no online payment", start=31, end=48,
        verified=True, polarity=Polarity.EXCLUDED,
    )
    found = detect_rule_conflicts(_brief(raw, confirmed=[c_inc, c_exc]))
    assert len(found) == 1
    assert found[0].quote_a.item_id == "c1" and found[0].quote_b.item_id == "c2"


# ---------- AI + Rule integration & verification ------------------------------------------

def test_detect_conflicts_separates_contradictions_from_feasibility_warnings():
    raw = (
        "Need a full custom app with live GPS tracking, simple 2-day job. "
        "Users will pay online. Also no online payment please."
    )
    brief = _brief(raw)
    proposed = [
        ExtractedConflict(
            kind=ConflictKind.CONTRADICTION,
            severity=ConflictSeverity.HIGH,
            title="Online payment contradiction",
            explanation="Client asks to pay online and also forbids online payment.",
            quote_a="pay online",
            quote_b="no online payment",
        ),
        ExtractedConflict(
            kind=ConflictKind.FEASIBILITY_WARNING,
            severity=ConflictSeverity.HIGH,
            title="Custom live-GPS app in 2 days",
            explanation="Building a custom app with live GPS tracking cannot realistically finish in 2 days.",
            quote_a="full custom app with live GPS tracking",
            quote_b="simple 2-day job",
        ),
    ]

    report = asyncio.run(detect_conflicts(brief, extractor=_fake_conflicts(proposed)))
    validate_conflict_report(report, brief)

    assert report.summary.total == 2
    assert report.summary.contradictions == 1
    assert report.summary.feasibility_warnings == 1
    assert report.conflicts[0].kind == ConflictKind.CONTRADICTION
    assert report.conflicts[1].kind == ConflictKind.FEASIBILITY_WARNING
    for cf in report.conflicts:
        assert raw[cf.quote_a.start:cf.quote_a.end] == cf.quote_a.exact_quote
        assert raw[cf.quote_b.start:cf.quote_b.end] == cf.quote_b.exact_quote


def test_ai_conflict_with_fabricated_or_same_span_quote_is_dropped():
    raw = "Need an e-commerce website launched in 2 days."
    brief = _brief(raw)
    proposed = [
        # quote_b does not exist in raw -> dropped
        ExtractedConflict(
            kind=ConflictKind.CONTRADICTION,
            severity=ConflictSeverity.HIGH,
            title="Fake contradiction",
            explanation="Invented second quote.",
            quote_a="e-commerce website",
            quote_b="no e-commerce needed",
        ),
        # Overlapping same/nested span -> dropped
        ExtractedConflict(
            kind=ConflictKind.FEASIBILITY_WARNING,
            severity=ConflictSeverity.MEDIUM,
            title="Self overlap",
            explanation="Nested span.",
            quote_a="e-commerce website",
            quote_b="website",
        ),
        # Valid feasibility warning -> kept
        ExtractedConflict(
            kind=ConflictKind.FEASIBILITY_WARNING,
            severity=ConflictSeverity.HIGH,
            title="E-commerce site in 2 days",
            explanation="A full e-commerce site cannot be built and tested in 2 days.",
            quote_a="e-commerce website",
            quote_b="2 days",
        ),
    ]

    report = asyncio.run(detect_conflicts(brief, extractor=_fake_conflicts(proposed)))
    validate_conflict_report(report, brief)

    assert report.summary.total == 1
    assert report.summary.dropped_unverified == 2
    assert report.conflicts[0].title == "E-commerce site in 2 days"


def test_rule_and_ai_duplicate_same_quotes_are_deduplicated_and_cross_message_verified():
    raw = "Launch by 20 November. Budget is Rs 15,000."
    reply = "New deadline is 5 December. Keep the full custom portal."
    brief = _brief(raw, messages=[MessageSource(id="reply_1", raw_text=reply)])

    proposed = [
        # Duplicate of the rule-detected date conflict -> deduplicated!
        ExtractedConflict(
            kind=ConflictKind.CONTRADICTION,
            severity=ConflictSeverity.HIGH,
            title="Date changed",
            explanation="Dates conflict.",
            quote_a="20 November",
            quote_a_source_id=None,
            quote_b="5 December",
            quote_b_source_id="reply_1",
        ),
        # Cross-message feasibility warning -> kept with accurate source_ids!
        ExtractedConflict(
            kind=ConflictKind.FEASIBILITY_WARNING,
            severity=ConflictSeverity.MEDIUM,
            title="Custom portal on tight budget",
            explanation="A full custom portal is tight for Rs 15,000.",
            quote_a="Rs 15,000",
            quote_a_source_id=None,
            quote_b="full custom portal",
            quote_b_source_id="reply_1",
        ),
    ]

    report = asyncio.run(detect_conflicts(brief, extractor=_fake_conflicts(proposed)))
    validate_conflict_report(report, brief)

    assert report.summary.total == 2
    assert report.summary.rule_detected == 1
    assert report.summary.ai_detected == 1
    ai_cf = next(c for c in report.conflicts if c.source == ConflictSource.AI)
    assert ai_cf.quote_a.source_id is None and ai_cf.quote_b.source_id == "reply_1"


def test_validate_conflict_report_catches_tampered_offsets():
    raw = "Budget is Rs 10,000. Wait, budget is Rs 30,000."
    brief = _brief(raw)
    report = asyncio.run(detect_conflicts(brief, extractor=_fake_conflicts([])))

    tampered = report.model_copy(deep=True)
    tampered.conflicts[0].quote_a.start = 0  # breaks slice alignment with "Rs 10,000"
    with pytest.raises(InvalidInputError):
        validate_conflict_report(tampered, brief)


# Round 3 final audit regression tests

@pytest.mark.parametrize("asset_reply", [
    "Deliver the photos by 10 January 2027.",
    "Send the website content by 10 January 2027.",
    "Provide the menu text by 10 January 2027.",
    "Deliver the brand assets by 10 January 2027.",
])
def test_asset_delivery_is_not_project_launch(asset_reply):
    brief = _brief(
        "Website launch by 25 January 2027.",
        messages=[
            MessageSource(
                id="reply_1",
                raw_text=asset_reply,
            )
        ],
    )

    assert detect_rule_conflicts(brief) == []


def test_unresolved_launch_dates_still_conflict():
    brief = _brief(
        "Website launch by 15 January 2027.",
        messages=[
            MessageSource(
                id="reply_1",
                raw_text="Website launch by 25 January 2027.",
            )
        ],
    )

    conflicts = detect_rule_conflicts(brief)

    assert len(conflicts) == 1
    assert conflicts[0].kind == ConflictKind.CONTRADICTION


def test_unresolved_budget_amounts_still_conflict():
    brief = _brief(
        "Total budget is Rs 25,000.",
        messages=[
            MessageSource(
                id="reply_1",
                raw_text="Total budget is Rs 40,000.",
            )
        ],
    )

    conflicts = detect_rule_conflicts(brief)

    assert len(conflicts) == 1
    assert conflicts[0].kind == ConflictKind.CONTRADICTION


@pytest.mark.parametrize("label,category,old_text,new_text", [
    (
        "Launch date",
        Category.TIMELINE,
        "Launch by 15 January 2027.",
        "Launch by 25 January 2027.",
    ),
    (
        "Budget range",
        Category.BUDGET,
        "Budget is Rs 25,000.",
        "Budget is Rs 40,000.",
    ),
])
def test_approved_replacement_resolves_historical_conflict(
    label, category, old_text, new_text
):
    old_item = Item(
        id="c1",
        category=category,
        label=label,
        status=ItemStatus.CONFIRMED,
        exact_quote=old_text,
        start=0,
        end=len(old_text),
        verified=True,
    )

    new_item = old_item.model_copy(update={
        "exact_quote": new_text,
        "start": 0,
        "end": len(new_text),
        "source_id": "reply_1",
    })

    brief = _brief(
        old_text,
        confirmed=[new_item],
        messages=[
            MessageSource(
                id="reply_1",
                raw_text=new_text,
            )
        ],
    )

    # Without explicit supersession, the conflict remains.
    assert len(detect_rule_conflicts(brief)) == 1

    brief.superseded_items = [old_item]

    assert detect_rule_conflicts(brief) == []


def test_superseded_budget_does_not_hide_timeline_conflict():
    raw = "Budget is Rs 25,000. Launch by 15 January 2027."
    reply = "Budget is Rs 40,000. Launch by 25 January 2027."

    old_quote = "Budget is Rs 25,000"

    old_item = Item(
        id="c1",
        category=Category.BUDGET,
        label="Budget range",
        status=ItemStatus.CONFIRMED,
        exact_quote=old_quote,
        start=0,
        end=len(old_quote),
        verified=True,
    )

    brief = _brief(
        raw,
        messages=[
            MessageSource(
                id="reply_1",
                raw_text=reply,
            )
        ],
    )

    brief.superseded_items = [old_item]

    conflicts = detect_rule_conflicts(brief)

    assert len(conflicts) == 1
    assert conflicts[0].title == "Conflicting timeline dates"


def test_superseded_ai_conflict_is_filtered():
    raw = "Budget is Rs 25,000."
    reply = "Budget is Rs 40,000."

    old_item = Item(
        id="c1",
        category=Category.BUDGET,
        label="Budget range",
        status=ItemStatus.CONFIRMED,
        exact_quote=raw,
        start=0,
        end=len(raw),
        verified=True,
    )

    brief = _brief(
        raw,
        messages=[
            MessageSource(id="reply_1", raw_text=reply)
        ],
    )

    brief.superseded_items = [old_item]

    proposed = [
        ExtractedConflict(
            kind=ConflictKind.CONTRADICTION,
            severity=ConflictSeverity.HIGH,
            title="Historical budget conflict",
            explanation="The amounts differ.",
            quote_a="Rs 25,000",
            quote_b="Rs 40,000",
            quote_b_source_id="reply_1",
        )
    ]

    report = asyncio.run(
        detect_conflicts(
            brief,
            extractor=_fake_conflicts(proposed),
        )
    )

    assert report.summary.total == 0
