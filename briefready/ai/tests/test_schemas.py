"""
Tests for ai/schemas.py.
Run from the repo root:  pytest ai/tests/test_schemas.py -v

These tests PROVE the contract guarantees: if someone later loosens a validator,
a test here fails before the frontend ever sees a broken response.
"""

import pytest
from pydantic import ValidationError

from ai.schemas import (
    TO_BE_CONFIRMED, AnalysisResult, AnalyzeRequest, ApplyMergeRequest, BriefField, Category,
    ChangeType, Conflict, ConflictExtractionResult, ConflictKind, ConflictQuote, ConflictReport,
    ConflictSeverity, ConflictSource, ConflictSummary, ExtractionResult, Item, ItemStatus,
    MergeProposal, MessageSource, Milestone, MilestonePhase, NormalizationReport,
    PlanExtractionResult, PlanSummary, PlanTask, Polarity, ProjectPlan, ProjectType,
    ProposedChange, Readiness, ReplyExtractionResult, ReplyRequest, RiskLevel, ScoreDiff,
    TaskOwner, VerificationProof,
)

RAW = "Need a logo ASAP"


def _readiness() -> Readiness:
    return Readiness(score=40, risk_level=RiskLevel.HIGH, open_decisions=3)


# ---------- Item rules -------------------------------------------------------

def test_verified_item_with_offsets_is_valid():
    it = Item(id="c1", category=Category.DELIVERABLES, label="Logo",
              status=ItemStatus.CONFIRMED, exact_quote="a logo", start=5, end=11, verified=True)
    assert it.verified


def test_verified_item_without_offsets_is_rejected():
    with pytest.raises(ValidationError):
        Item(id="c1", category=Category.DELIVERABLES, label="Logo",
             status=ItemStatus.CONFIRMED, exact_quote="a logo", verified=True)


def test_offsets_on_unverified_item_are_rejected():
    # Highlighting text we could not prove the client wrote = the bug we exist to prevent.
    with pytest.raises(ValidationError):
        Item(id="c1", category=Category.DELIVERABLES, label="Logo",
             status=ItemStatus.CONFIRMED, exact_quote="a logo", start=5, end=11, verified=False)


def test_missing_item_cannot_carry_a_quote():
    with pytest.raises(ValidationError):
        Item(id="m1", category=Category.BUDGET, label="Budget",
             status=ItemStatus.MISSING, exact_quote="cheap")


# ---------- BriefField: "never invent" ---------------------------------------

def test_unclear_field_must_say_to_be_confirmed():
    with pytest.raises(ValidationError):
        BriefField(label="Launch date", category=Category.TIMELINE, value="2 weeks", status=ItemStatus.UNCLEAR)   # an invented default


def test_unclear_field_ok_with_placeholder():
    assert BriefField(label="Launch date", category=Category.TIMELINE, value=TO_BE_CONFIRMED, status=ItemStatus.UNCLEAR)


def test_human_edit_may_fill_an_unclear_field():
    assert BriefField(label="Launch date", category=Category.TIMELINE, value="14 Nov 2026", status=ItemStatus.UNCLEAR, edited=True)


# ---------- AnalysisResult bucket rules --------------------------------------

def test_unverified_item_cannot_sit_in_confirmed_list():
    bad = Item(id="c1", category=Category.DELIVERABLES, label="Logo",
               status=ItemStatus.CONFIRMED, exact_quote="made up", verified=False)
    with pytest.raises(ValidationError):
        AnalysisResult(raw_text=RAW, project_type=ProjectType.DESIGN,
                       readiness=_readiness(), confirmed_items=[bad])


def test_unverified_item_is_allowed_in_unverified_list():
    ok = Item(id="x1", category=Category.DELIVERABLES, label="Logo",
              status=ItemStatus.CONFIRMED, exact_quote="made up", verified=False)
    res = AnalysisResult(raw_text=RAW, project_type=ProjectType.DESIGN,
                         readiness=_readiness(), unverified_items=[ok])
    assert len(res.unverified_items) == 1


# ---------- Request validation -----------------------------------------------

def test_request_is_trimmed_and_defaults_to_general():
    req = AnalyzeRequest(raw_text="   hello   ")
    assert req.raw_text == "hello" and req.project_type == ProjectType.GENERAL


def test_empty_request_rejected():
    with pytest.raises(ValidationError):
        AnalyzeRequest(raw_text="    ")


def test_too_long_request_rejected():
    with pytest.raises(ValidationError):
        AnalyzeRequest(raw_text="a" * 5001)


# ---------- Gemini layer is lenient ------------------------------------------

def test_gemini_layer_accepts_sloppy_output():
    # A confirmed item with NO quote must still parse; the verifier will flag it later.
    data = {"items": [{"category": "timeline", "label": "Launch", "status": "confirmed"}],
            "questions": []}
    assert ExtractionResult.model_validate(data).items[0].exact_quote is None


def test_gemini_schema_generates():
    # Gemini receives this JSON schema; make sure it builds without error.
    schema = ExtractionResult.model_json_schema()
    assert "items" in schema["properties"]

# ---------- Round 3: polarity (exclusions) and the normalisation report -------------------------

def test_items_default_to_included():
    it = Item(id="c1", category=Category.DELIVERABLES, label="Logo", status=ItemStatus.CONFIRMED,
              exact_quote="a logo", start=0, end=6, verified=True)
    assert it.polarity == Polarity.INCLUDED


def test_an_excluded_item_is_valid_when_the_client_said_it():
    it = Item(id="c1", category=Category.FUNCTIONAL_SCOPE, label="Payments", status=ItemStatus.CONFIRMED,
              exact_quote="no online payment", start=0, end=17, verified=True, polarity=Polarity.EXCLUDED)
    assert it.polarity == Polarity.EXCLUDED


def test_a_missing_item_cannot_be_excluded():
    with pytest.raises(ValidationError):
        Item(id="m1", category=Category.BUDGET, label="Budget", status=ItemStatus.MISSING, polarity=Polarity.EXCLUDED)


def test_gemini_layer_defaults_polarity_to_included_when_the_model_omits_it():
    data = {"items": [{"category": "timeline", "label": "Launch", "status": "confirmed", "exact_quote": "x"}],
            "questions": []}
    assert ExtractionResult.model_validate(data).items[0].polarity == Polarity.INCLUDED


def test_analysis_result_accepts_a_normalisation_report():
    res = AnalysisResult(raw_text="hi", project_type=ProjectType.GENERAL, readiness=_readiness(),
                         normalization=NormalizationReport(changed=False))
    assert res.normalization.changed is False


# ---------- Round 3, Improvement 1: message sources and merge proposal schemas ----------------

def test_missing_item_cannot_carry_source_id():
    with pytest.raises(ValidationError):
        Item(id="m1", category=Category.BUDGET, label="Budget", status=ItemStatus.MISSING, source_id="reply_1")


def test_analysis_result_rejects_unknown_source_id():
    bad = Item(id="c1", category=Category.TIMELINE, label="Launch / delivery date",
               status=ItemStatus.CONFIRMED, exact_quote="by 20 Nov", start=0, end=9,
               source_id="reply_99", verified=True)
    with pytest.raises(ValidationError):
        AnalysisResult(raw_text=RAW, project_type=ProjectType.GENERAL,
                       readiness=_readiness(), confirmed_items=[bad])


def test_analysis_result_accepts_item_pointing_to_known_message_source():
    msg = MessageSource(id="reply_1", raw_text="Launch by 20 Nov.")
    ok = Item(id="c1", category=Category.TIMELINE, label="Launch / delivery date",
              status=ItemStatus.CONFIRMED, exact_quote="by 20 Nov", start=7, end=16,
              source_id="reply_1", verified=True)
    res = AnalysisResult(raw_text=RAW, project_type=ProjectType.GENERAL,
                         readiness=_readiness(), confirmed_items=[ok], messages=[msg])
    assert res.messages[0].id == "reply_1" and res.confirmed_items[0].source_id == "reply_1"


def test_proposed_change_and_score_diff_enforce_invariants():
    after = Item(id="u1", category=Category.TIMELINE, label="Launch / delivery date",
                 status=ItemStatus.CONFIRMED, exact_quote="20 Nov", start=0, end=6,
                 source_id="reply_1", verified=True)
    before = Item(id="u1", category=Category.TIMELINE, label="Launch / delivery date",
                  status=ItemStatus.UNCLEAR, exact_quote="ASAP", start=12, end=16, verified=True)
    chg = ProposedChange(id="chg_1", change_type=ChangeType.RESOLVED, target_item_id="u1",
                         before=before, after=after)
    assert chg.change_type == ChangeType.RESOLVED

    with pytest.raises(ValidationError):
        ScoreDiff(score_before=30, score_after=50, score_delta=10,
                  risk_before=RiskLevel.HIGH, risk_after=RiskLevel.MEDIUM,
                  open_decisions_before=5, open_decisions_after=4)

    with pytest.raises(ValidationError):
        ReplyRequest(reply_text="   ")

    req = ApplyMergeRequest(approved_change_ids=["chg_1"])
    assert req.approved_change_ids == ["chg_1"]
    assert "changes" in ReplyExtractionResult.model_json_schema()["properties"]


# ---------- Round 3, Improvement 2: milestone and blocker planner schemas ----------------------

def _sample_milestone(task_ids, blocked_count=0):
    return Milestone(
        id="ms_build",
        title="Core Build",
        phase=MilestonePhase.BUILD,
        order=1,
        task_ids=task_ids,
        blocked=blocked_count > 0,
        ready_count=len(task_ids) - blocked_count,
        blocked_count=blocked_count,
    )


def test_project_plan_rejects_cycles_broken_refs_untraced_builders_and_blocked_mismatch():
    assert "tasks" in PlanExtractionResult.model_json_schema()["properties"]

    # 1. Builder task with no source_item_ids is rejected.
    t_untraced = PlanTask(
        id="bt_1", title="Build site", owner=TaskOwner.BUILDER, phase=MilestonePhase.BUILD,
        milestone_id="ms_build", source_item_ids=[],
    )
    with pytest.raises(ValidationError):
        ProjectPlan(
            milestones=[_sample_milestone(["bt_1"])],
            tasks=[t_untraced],
            summary=PlanSummary(total_tasks=1, builder_tasks=1, client_prerequisites=0, ready_tasks=1, blocked_tasks=0),
        )

    # 2. Broken depends_on reference is rejected.
    t_broken = PlanTask(
        id="bt_1", title="Build site", owner=TaskOwner.BUILDER, phase=MilestonePhase.BUILD,
        milestone_id="ms_build", source_item_ids=["c1"], depends_on=["missing_task"],
    )
    with pytest.raises(ValidationError):
        ProjectPlan(
            milestones=[_sample_milestone(["bt_1"])],
            tasks=[t_broken],
            summary=PlanSummary(total_tasks=1, builder_tasks=1, client_prerequisites=0, ready_tasks=1, blocked_tasks=0),
        )

    # 3. Cycle between bt_1 and bt_2 is rejected.
    t1 = PlanTask(id="bt_1", title="Step 1", owner=TaskOwner.BUILDER, phase=MilestonePhase.BUILD,
                  milestone_id="ms_build", source_item_ids=["c1"], depends_on=["bt_2"])
    t2 = PlanTask(id="bt_2", title="Step 2", owner=TaskOwner.BUILDER, phase=MilestonePhase.BUILD,
                  milestone_id="ms_build", source_item_ids=["c1"], depends_on=["bt_1"])
    with pytest.raises(ValidationError):
        ProjectPlan(
            milestones=[_sample_milestone(["bt_1", "bt_2"])],
            tasks=[t1, t2],
            summary=PlanSummary(total_tasks=2, builder_tasks=2, client_prerequisites=0, ready_tasks=2, blocked_tasks=0),
        )

    # 4. Inconsistent blocked flag (depends on a blocked task but blocked=False) is rejected.
    cp = PlanTask(id="cp_content", title="Content", owner=TaskOwner.CLIENT, phase=MilestonePhase.BUILD,
                  milestone_id="ms_build", blocked_by_item_ids=["m1"], blocked=True)
    bt = PlanTask(id="bt_1", title="Build", owner=TaskOwner.BUILDER, phase=MilestonePhase.BUILD,
                  milestone_id="ms_build", source_item_ids=["c1"], depends_on=["cp_content"], blocked=False)
    with pytest.raises(ValidationError):
        ProjectPlan(
            milestones=[_sample_milestone(["cp_content", "bt_1"], blocked_count=1)],
            tasks=[cp, bt],
            summary=PlanSummary(total_tasks=2, builder_tasks=1, client_prerequisites=1, ready_tasks=1, blocked_tasks=1),
        )


# ---------- Round 3, Improvement 3: conflict detection schemas ---------------------------------

def test_conflict_models_enforce_two_distinct_verified_quotes_and_summary():
    assert "conflicts" in ConflictExtractionResult.model_json_schema()["properties"]

    qa = ConflictQuote(exact_quote="pay online", start=0, end=10, verified=True)
    qb = ConflictQuote(exact_quote="no online payment", start=20, end=37, verified=True)

    # Unverified quote rejected
    with pytest.raises(ValidationError):
        ConflictQuote(exact_quote="pay online", start=0, end=10, verified=False)

    # Identical span on both sides rejected
    with pytest.raises(ValidationError):
        Conflict(
            id="cf_1", kind=ConflictKind.CONTRADICTION, severity=ConflictSeverity.HIGH,
            title="Bad self-conflict", explanation="Same span",
            quote_a=qa, quote_b=qa.model_copy(), source=ConflictSource.AI,
        )

    cf = Conflict(
        id="cf_1", kind=ConflictKind.CONTRADICTION, severity=ConflictSeverity.HIGH,
        title="Payment contradiction", explanation="Contradictory payment terms.",
        quote_a=qa, quote_b=qb, source=ConflictSource.AI,
    )
    report = ConflictReport(
        conflicts=[cf],
        summary=ConflictSummary(total=1, contradictions=1, feasibility_warnings=0, rule_detected=0, ai_detected=1),
    )
    assert report.summary.contradictions == 1

    # Mismatched summary rejected
    with pytest.raises(ValidationError):
        ConflictReport(
            conflicts=[cf],
            summary=ConflictSummary(total=1, contradictions=0, feasibility_warnings=1, rule_detected=0, ai_detected=1),
        )