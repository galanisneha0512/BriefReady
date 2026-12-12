"""
Tests for ai/merger.py  -  Round 3, Improvement 1: Client reply merger
Run from repo root:  pytest ai/tests/test_merger.py -v
"""

import asyncio
from pathlib import Path

import pytest

from ai.errors import InputTooLongError, InvalidInputError
from ai.merger import apply_merge, propose_merge
from ai.pipeline import analyze_request
from ai.schemas import (
    MAX_RAW_TEXT_CHARS,
    TO_BE_CONFIRMED,
    AnalysisResult,
    BriefField,
    Category,
    ChangeType,
    ExtractedMergeChange,
    ExtractedQuestion,
    ExtractionResult,
    ItemStatus,
    Polarity,
    ProjectType,
    ReplyExtractionResult,
)

FIXTURE = Path(__file__).parent / "fixtures" / "sweet_crumbs_gemini.json"
SWEET = (
    "Hey! Need a clean, mobile-friendly website for my bakery 'Sweet Crumbs' before Diwali. "
    "Customers should be able to see our menu and order cakes easily. Keep it simple and "
    "budget-friendly. Let me know how fast we can launch!"
)


def _initial_brief() -> AnalysisResult:
    ext = ExtractionResult.model_validate_json(FIXTURE.read_text(encoding="utf-8"))

    async def fake(_s: str, _u: str) -> ExtractionResult:
        return ext

    return asyncio.run(analyze_request(SWEET, ProjectType.WEBSITE, extractor=fake))


def _fake_merge(result: ReplyExtractionResult, calls: list | None = None):
    async def extractor(system: str, user: str) -> ReplyExtractionResult:
        if calls is not None:
            calls.append((system, user))
        return result

    return extractor


# ---------- Propose + Verify + Diff --------------------------------------------------------

def test_propose_merge_resolves_items_verifies_quotes_and_computes_score_diff():
    brief = _initial_brief()
    before_dump = brief.model_dump()
    launch_id = next(i.id for i in brief.unclear_items if i.label == "Launch / delivery date")
    size_id = next(i.id for i in brief.missing_items if i.label == "Size of the work")

    reply = "Let us launch by 20 November 2026. We need 5 pages total."
    ext = ReplyExtractionResult(
        changes=[
            ExtractedMergeChange(
                target_item_id=size_id,
                category=Category.DELIVERABLES,
                label="Size of the work",
                proposed_status=ItemStatus.CONFIRMED,
                exact_quote="5 pages",
            ),
            ExtractedMergeChange(
                target_item_id=launch_id,
                category=Category.TIMELINE,
                label="Launch / delivery date",
                proposed_status=ItemStatus.CONFIRMED,
                exact_quote="by 20 November 2026",
            ),
        ],
        questions=[],
    )

    proposal = asyncio.run(propose_merge(brief, reply, extractor=_fake_merge(ext)))

    # Brief must not be mutated during proposal.
    assert brief.model_dump() == before_dump
    assert proposal.message.id == "reply_1"
    assert proposal.message.raw_text == reply

    # Changes sorted in reading order in the reply (launch appears before size).
    assert [c.target_item_id for c in proposal.changes] == [launch_id, size_id]
    assert [c.id for c in proposal.changes] == ["chg_1", "chg_2"]
    assert all(c.change_type == ChangeType.RESOLVED for c in proposal.changes)

    for chg in proposal.changes:
        assert chg.after.verified is True
        assert chg.after.source_id == "reply_1"
        assert proposal.message.raw_text[chg.after.start:chg.after.end] == chg.after.exact_quote

    assert proposal.score_diff.score_before == brief.readiness.score
    assert proposal.score_diff.score_after > proposal.score_diff.score_before
    assert proposal.score_diff.score_delta == (
        proposal.score_diff.score_after - proposal.score_diff.score_before
    )
    assert proposal.score_diff.open_decisions_after == proposal.score_diff.open_decisions_before - 2


def test_unverified_and_old_message_quotes_are_rejected_from_proposal():
    brief = _initial_brief()
    budget_id = next(i.id for i in brief.unclear_items if i.label == "Budget range")
    launch_id = next(i.id for i in brief.unclear_items if i.label == "Launch / delivery date")

    reply = "Our budget is Rs 20,000."
    ext = ReplyExtractionResult(
        changes=[
            # Quote exists only in the ORIGINAL message, not in the reply -> must be rejected!
            ExtractedMergeChange(
                target_item_id=launch_id,
                category=Category.TIMELINE,
                label="Launch / delivery date",
                proposed_status=ItemStatus.CONFIRMED,
                exact_quote="before Diwali",
            ),
            # Hallucinated quote -> must be rejected!
            ExtractedMergeChange(
                target_item_id=None,
                category=Category.DELIVERABLES,
                label="Hosting",
                proposed_status=ItemStatus.CONFIRMED,
                exact_quote="AWS server included",
            ),
            # Real quote in the reply -> accepted!
            ExtractedMergeChange(
                target_item_id=budget_id,
                category=Category.BUDGET,
                label="Budget range",
                proposed_status=ItemStatus.CONFIRMED,
                exact_quote="Rs 20,000",
            ),
        ]
    )

    proposal = asyncio.run(propose_merge(brief, reply, extractor=_fake_merge(ext)))
    assert len(proposal.changes) == 1
    assert proposal.changes[0].target_item_id == budget_id
    assert len(proposal.unverified_claims) == 2
    assert all(not c.verified for c in proposal.unverified_claims)
    assert proposal.verification_proof.unverified_items == 2


def test_ambiguous_reply_stays_unclear_and_reopening_confirmed_lowers_score():
    brief = _initial_brief()
    brand_id = next(i.id for i in brief.confirmed_items if i.label == "Client / brand name")
    terms_id = next(i.id for i in brief.missing_items if i.label == "Payment terms")

    reply = "Actually not sure about the shop name yet. Payment terms maybe after launch."
    ext = ReplyExtractionResult(
        changes=[
            ExtractedMergeChange(
                target_item_id=brand_id,
                category=Category.IDENTITY,
                label="Client / brand name",
                proposed_status=ItemStatus.UNCLEAR,
                exact_quote="not sure about the shop name yet",
                reason="Client is reconsidering the business name.",
            ),
            ExtractedMergeChange(
                target_item_id=terms_id,
                category=Category.BUDGET,
                label="Payment terms",
                proposed_status=ItemStatus.UNCLEAR,
                exact_quote="maybe after launch",
                reason="No milestone split agreed.",
            ),
        ]
    )

    proposal = asyncio.run(propose_merge(brief, reply, extractor=_fake_merge(ext)))
    by_target = {c.target_item_id: c for c in proposal.changes}
    assert by_target[brand_id].change_type == ChangeType.REOPENED
    assert by_target[brand_id].after.status == ItemStatus.UNCLEAR
    assert by_target[terms_id].change_type == ChangeType.UPDATED
    assert by_target[terms_id].after.status == ItemStatus.UNCLEAR
    assert proposal.score_diff.score_delta <= 0


def test_confirmed_item_can_be_updated_to_excluded_polarity():
    brief = _initial_brief()
    brand_id = next(i.id for i in brief.confirmed_items if i.label == "Client / brand name")
    pay_id = next(i.id for i in brief.missing_items if i.label == "Payments and enquiries")

    # First confirm payments, then reverse it in a follow-up reply.
    reply1 = "Customers will pay online via UPI."
    p1 = asyncio.run(propose_merge(
        brief,
        reply1,
        extractor=_fake_merge(ReplyExtractionResult(changes=[
            ExtractedMergeChange(
                target_item_id=pay_id,
                category=Category.FUNCTIONAL_SCOPE,
                label="Payments and enquiries",
                proposed_status=ItemStatus.CONFIRMED,
                exact_quote="pay online via UPI",
            )
        ])),
    ))
    brief2 = apply_merge(brief, p1, ["chg_1"])
    assert any("pay online via UPI" in c.text for c in brief2.checklist)

    reply2 = "Actually no online payment, cash on delivery only. Also brand is 'Sweet Crumbs Pune'."
    p2 = asyncio.run(propose_merge(
        brief2,
        reply2,
        extractor=_fake_merge(ReplyExtractionResult(changes=[
            ExtractedMergeChange(
                target_item_id=pay_id,
                category=Category.FUNCTIONAL_SCOPE,
                label="Payments and enquiries",
                proposed_status=ItemStatus.CONFIRMED,
                exact_quote="no online payment",
                polarity=Polarity.EXCLUDED,
            ),
            ExtractedMergeChange(
                target_item_id=brand_id,
                category=Category.IDENTITY,
                label="Client / brand name",
                proposed_status=ItemStatus.CONFIRMED,
                exact_quote="'Sweet Crumbs Pune'",
            ),
        ])),
    ))

    assert p2.message.id == "reply_2"
    assert all(c.change_type == ChangeType.UPDATED for c in p2.changes)
    brief3 = apply_merge(brief2, p2, [c.id for c in p2.changes])

    # Excluded item stays in confirmed_items & editable_brief, but is removed from deliverables checklist.
    pay_item = next(i for i in brief3.confirmed_items if i.id == pay_id)
    assert pay_item.polarity == Polarity.EXCLUDED
    assert pay_item.source_id == "reply_2"
    assert brief3.editable_brief["payments_and_enquiries"].value == "no online payment"
    assert all(c.item_id != pay_id for c in brief3.checklist)

    # Items from raw_text (source_id=None) and reply_2 coexist and slice their respective texts.
    assert [m.id for m in brief3.messages] == ["reply_1", "reply_2"]
    msg_lookup = {m.id: m.raw_text for m in brief3.messages}
    for it in brief3.confirmed_items + brief3.unclear_items:
        src = brief3.raw_text if it.source_id is None else msg_lookup[it.source_id]
        assert src[it.start:it.end] == it.exact_quote


def test_added_item_fallback_label_matching_and_duplicate_target_dedup():
    brief = _initial_brief()
    budget_id = next(i.id for i in brief.unclear_items if i.label == "Budget range")

    reply = "Budget is 25k, or maybe flexible. Also need WhatsApp chat button."
    ext = ReplyExtractionResult(
        changes=[
            # Omitted target_item_id -> should resolve to existing Budget range missing item!
            ExtractedMergeChange(
                target_item_id=None,
                category=Category.BUDGET,
                label="budget range",
                proposed_status=ItemStatus.CONFIRMED,
                exact_quote="25k",
            ),
            # Duplicate target_item_id marked unclear -> unclear must win so ambiguity is preserved!
            ExtractedMergeChange(
                target_item_id=budget_id,
                category=Category.BUDGET,
                label="Budget range",
                proposed_status=ItemStatus.UNCLEAR,
                exact_quote="maybe flexible",
                reason="Unclear if 25k is firm.",
            ),
            # Genuinely new item -> ADDED with fresh non-colliding id!
            ExtractedMergeChange(
                target_item_id=None,
                category=Category.FUNCTIONAL_SCOPE,
                label="WhatsApp chat button",
                proposed_status=ItemStatus.CONFIRMED,
                exact_quote="WhatsApp chat button",
            ),
        ]
    )

    proposal = asyncio.run(propose_merge(brief, reply, extractor=_fake_merge(ext)))
    assert len(proposal.changes) == 2

    budget_chg = next(c for c in proposal.changes if c.target_item_id == budget_id)
    assert budget_chg.after.status == ItemStatus.UNCLEAR
    assert budget_chg.after.exact_quote == "maybe flexible"

    added_chg = next(c for c in proposal.changes if c.change_type == ChangeType.ADDED)
    assert added_chg.target_item_id is None and added_chg.before is None
    existing_ids = {i.id for i in brief.confirmed_items + brief.unclear_items + brief.missing_items}
    assert added_chg.after.id not in existing_ids


# ---------- Approval gate & selective apply ------------------------------------------------

def test_approval_gate_empty_and_partial_approval():
    brief = _initial_brief()
    launch_id = next(i.id for i in brief.unclear_items if i.label == "Launch / delivery date")
    terms_id = next(i.id for i in brief.missing_items if i.label == "Payment terms")

    reply = "Launch by 20 November 2026. Payment terms 50% advance."
    ext = ReplyExtractionResult(
        changes=[
            ExtractedMergeChange(
                target_item_id=launch_id,
                category=Category.TIMELINE,
                label="Launch / delivery date",
                proposed_status=ItemStatus.CONFIRMED,
                exact_quote="20 November 2026",
            ),
            ExtractedMergeChange(
                target_item_id=terms_id,
                category=Category.BUDGET,
                label="Payment terms",
                proposed_status=ItemStatus.CONFIRMED,
                exact_quote="50% advance",
            ),
        ],
        questions=[
            ExtractedQuestion(priority=1, about_label="Launch / delivery date", text="Should not appear if confirmed"),
            ExtractedQuestion(priority=2, about_label="Payment terms", text="When is the remaining 50% due?"),
        ],
    )

    proposal = asyncio.run(propose_merge(brief, reply, extractor=_fake_merge(ext)))

    # 1. Empty approval changes nothing at all.
    unchanged = apply_merge(brief, proposal, [])
    assert unchanged.model_dump() == brief.model_dump()

    # 2. Partial approval: approve only chg_1 (launch date), leave payment terms missing.
    partial = apply_merge(brief, proposal, ["chg_1"])
    assert any(i.id == launch_id and i.status == ItemStatus.CONFIRMED for i in partial.confirmed_items)
    assert any(i.id == terms_id and i.status == ItemStatus.MISSING for i in partial.missing_items)
    assert partial.editable_brief["launch_delivery_date"].value == "20 November 2026"
    assert partial.editable_brief["payment_terms"].value == TO_BE_CONFIRMED
    assert len(partial.messages) == 1
    # Question about confirmed launch date is filtered out; payment terms question stays!
    assert all(q.item_id != launch_id for q in partial.client_questions)
    assert any(q.item_id == terms_id for q in partial.client_questions)


def test_apply_merge_preserves_untouched_manual_edits_and_checklist_done_state():
    brief = _initial_brief()
    # Simulate user manually editing Budget range and checking off first checklist item.
    brief.editable_brief["budget_range"] = BriefField(
        label=brief.editable_brief["budget_range"].label,
        category=Category.BUDGET,
        value="Rs 30,000 (agreed on call)",
        status=ItemStatus.MISSING,
        item_id=brief.editable_brief["budget_range"].item_id,
        edited=True,
    )
    brief.checklist[0].done = True
    done_item_id = brief.checklist[0].item_id

    launch_id = next(i.id for i in brief.unclear_items if i.label == "Launch / delivery date")
    reply = "Launch by 20 November 2026."
    proposal = asyncio.run(propose_merge(
        brief,
        reply,
        extractor=_fake_merge(ReplyExtractionResult(changes=[
            ExtractedMergeChange(
                target_item_id=launch_id,
                category=Category.TIMELINE,
                label="Launch / delivery date",
                proposed_status=ItemStatus.CONFIRMED,
                exact_quote="20 November 2026",
            )
        ])),
    ))

    merged = apply_merge(brief, proposal, ["chg_1"])
    assert merged.editable_brief["budget_range"].edited is True
    assert merged.editable_brief["budget_range"].value == "Rs 30,000 (agreed on call)"
    assert merged.editable_brief["launch_delivery_date"].value == "20 November 2026"
    assert next(c for c in merged.checklist if c.item_id == done_item_id).done is True


# ---------- Normalisation, Devanagari & errors --------------------------------------------

def test_reply_normalisation_and_devanagari_boundary_check():
    brief = _initial_brief()
    budget_id = next(i.id for i in brief.unclear_items if i.label == "Budget range")

    pasted_reply = "माझ्या दुकानासाठी\u00a0बजेट \u201820k\u2019 आहे."
    ext = ReplyExtractionResult(changes=[
        # Mid-word Devanagari stem must be rejected, valid quote accepted.
        ExtractedMergeChange(
            target_item_id=None,
            category=Category.DELIVERABLES,
            label="Shop",
            proposed_status=ItemStatus.CONFIRMED,
            exact_quote="दुकान",
        ),
        ExtractedMergeChange(
            target_item_id=budget_id,
            category=Category.BUDGET,
            label="Budget range",
            proposed_status=ItemStatus.CONFIRMED,
            exact_quote="\u201820k\u2019",
        ),
    ])

    proposal = asyncio.run(propose_merge(brief, pasted_reply, extractor=_fake_merge(ext)))
    assert proposal.message.normalization is not None and proposal.message.normalization.changed is True
    assert len(proposal.changes) == 1
    assert proposal.changes[0].after.exact_quote == "'20k'"
    assert len(proposal.unverified_claims) == 1


def test_merger_error_handling():
    brief = _initial_brief()
    noop = _fake_merge(ReplyExtractionResult(changes=[]))

    with pytest.raises(InvalidInputError):
        asyncio.run(propose_merge(brief, "   \u200b ", extractor=noop))

    with pytest.raises(InputTooLongError):
        asyncio.run(propose_merge(brief, "a" * (MAX_RAW_TEXT_CHARS + 1), extractor=noop))

    # Duplicate source_id rejected cleanly.
    reply = "Budget is 20k."
    budget_id = next(i.id for i in brief.unclear_items if i.label == "Budget range")
    proposal = asyncio.run(propose_merge(
        brief,
        reply,
        source_id="msg_1",
        extractor=_fake_merge(ReplyExtractionResult(changes=[
            ExtractedMergeChange(
                target_item_id=budget_id,
                category=Category.BUDGET,
                label="Budget range",
                proposed_status=ItemStatus.CONFIRMED,
                exact_quote="20k",
            )
        ])),
    ))
    brief2 = apply_merge(brief, proposal, ["chg_1"])
    with pytest.raises(InvalidInputError):
        asyncio.run(propose_merge(brief2, "Another reply", source_id="msg_1", extractor=noop))

    with pytest.raises(InvalidInputError):
        apply_merge(brief, proposal, ["chg_999"])
