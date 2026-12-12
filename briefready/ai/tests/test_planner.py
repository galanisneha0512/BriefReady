"""
Tests for ai/planner.py  -  Round 3, Improvement 2: Milestone and blocker planner
Run from repo root:  pytest ai/tests/test_planner.py -v
"""

import asyncio
from pathlib import Path

import pytest

from ai.errors import InvalidInputError
from ai.pipeline import analyze_request
from ai.planner import build_client_prerequisites, generate_plan, validate_plan
from ai.schemas import (
    AnalysisResult,
    BriefField,
    Category,
    ExtractedItem,
    ExtractedPlanTask,
    ExtractionResult,
    Item,
    ItemStatus,
    MilestonePhase,
    PlanExtractionResult,
    Polarity,
    ProjectType,
    Readiness,
    RiskLevel,
    TaskOwner,
)

FIXTURE = Path(__file__).parent / "fixtures" / "sweet_crumbs_gemini.json"
SWEET = (
    "Hey! Need a clean, mobile-friendly website for my bakery 'Sweet Crumbs' before Diwali. "
    "Customers should be able to see our menu and order cakes easily. Keep it simple and "
    "budget-friendly. Let me know how fast we can launch!"
)


def _sweet_brief() -> AnalysisResult:
    ext = ExtractionResult.model_validate_json(FIXTURE.read_text(encoding="utf-8"))

    async def fake(_s: str, _u: str) -> ExtractionResult:
        return ext

    return asyncio.run(analyze_request(SWEET, ProjectType.WEBSITE, extractor=fake))


def _fake_plan(tasks: list[ExtractedPlanTask], calls: list | None = None):
    async def extractor(system: str, user: str) -> PlanExtractionResult:
        if calls is not None:
            calls.append((system, user))
        return PlanExtractionResult(tasks=tasks)

    return extractor


# ---------- Rule-based client prerequisites -----------------------------------------------

def test_website_client_prerequisites_are_generated_by_rules_and_blocked_by_open_items():
    brief = _sweet_brief()
    prereqs = build_client_prerequisites(brief)
    by_id = {t.id: t for t in prereqs}

    # Website rules cover budget/terms, brand/design, content/photos, payments, domain/hosting.
    assert {"cp_scope_budget", "cp_brand_assets", "cp_content", "cp_payments", "cp_domain_hosting"} <= set(by_id)
    assert all(t.owner == TaskOwner.CLIENT for t in prereqs)
    # In Sweet Crumbs, all of those decisions are unclear or missing, so every prerequisite is blocked.
    assert all(t.blocked and t.blocked_by_item_ids and t.blocker_reason for t in prereqs)


def test_excluded_payments_skips_payment_prerequisite_and_mobile_app_uses_store_rule():
    text = "Need an Android app for 'FitTrack'. No online payment needed."
    ext = ExtractionResult(
        items=[
            ExtractedItem(category=Category.IDENTITY, label="Client / brand name",
                          status=ItemStatus.CONFIRMED, exact_quote="'FitTrack'"),
            ExtractedItem(category=Category.DELIVERABLES, label="Type of deliverable",
                          status=ItemStatus.CONFIRMED, exact_quote="an Android app"),
            ExtractedItem(category=Category.FUNCTIONAL_SCOPE, label="Platforms",
                          status=ItemStatus.CONFIRMED, exact_quote="Android"),
            ExtractedItem(category=Category.FUNCTIONAL_SCOPE, label="Payments and enquiries",
                          status=ItemStatus.CONFIRMED, exact_quote="No online payment",
                          polarity=Polarity.EXCLUDED),
        ],
        questions=[],
    )

    async def fake(_s: str, _u: str) -> ExtractionResult:
        return ext

    brief = asyncio.run(analyze_request(text, ProjectType.MOBILE_APP, extractor=fake))
    prereqs = build_client_prerequisites(brief)
    ids = {t.id for t in prereqs}

    assert "cp_payments" not in ids
    assert "cp_store_accounts" in ids
    assert "cp_domain_hosting" not in ids


def test_confirmed_prerequisite_and_manual_edit_unblock_client_task():
    brief = _sweet_brief()
    # Mark Domain and hosting confirmed via a simulated confirmed brief item, and Content supplier edited by human.
    domain_item = next(i for i in brief.missing_items if i.label == "Domain and hosting")
    brief.missing_items = [i for i in brief.missing_items if i.id != domain_item.id]
    brief.confirmed_items.append(Item(
        id=domain_item.id, category=Category.ASSETS_HOSTING, label="Domain and hosting",
        status=ItemStatus.CONFIRMED, exact_quote="website", start=35, end=42, verified=True,
    ))
    brief.editable_brief["content_supplier"] = BriefField(
        label="Content supplier",
        category=Category.ASSETS_HOSTING,
        value="Client will send Google Drive folder on Monday",
        status=ItemStatus.MISSING,
        item_id=brief.editable_brief["content_supplier"].item_id,
        edited=True,
    )

    prereqs = {t.id: t for t in build_client_prerequisites(brief)}
    assert prereqs["cp_domain_hosting"].blocked is False
    assert prereqs["cp_content"].blocked is False
    assert prereqs["cp_scope_budget"].blocked is True


# ---------- Graph validation, traceability, cycles, and transitive blockers ---------------

def test_generate_plan_separates_owners_traces_builder_tasks_and_propagates_blockers():
    brief = _sweet_brief()
    c_site = next(i.id for i in brief.confirmed_items if i.label == "Type of deliverable")
    c_mobile = next(i.id for i in brief.confirmed_items if i.label == "Mobile-friendly")
    c_core = next(i.id for i in brief.confirmed_items if i.label == "Core features")
    u_order = next(i.id for i in brief.unclear_items if i.label == "How the main action works")

    proposed = [
        # Valid ready task (only cites confirmed items, no blocked dependencies)
        ExtractedPlanTask(
            id="t1",
            title="Set up responsive website skeleton",
            description="Create base mobile-friendly layout.",
            phase=MilestonePhase.BUILD,
            source_item_ids=[c_site, c_mobile],
            depends_on=[],
            blocked_by_item_ids=[],
        ),
        # Blocked directly by open decision AND indirectly by cp_content
        ExtractedPlanTask(
            id="t2",
            title="Build cake menu and ordering flow",
            phase=MilestonePhase.BUILD,
            source_item_ids=[c_core],
            depends_on=["t1", "cp_content"],
            blocked_by_item_ids=[u_order],
        ),
        # Transitively blocked through t2 and cp_domain_hosting
        ExtractedPlanTask(
            id="t3",
            title="Deploy live website",
            phase=MilestonePhase.LAUNCH,
            source_item_ids=[c_site],
            depends_on=["t2", "cp_domain_hosting"],
            blocked_by_item_ids=[],
        ),
    ]

    plan = asyncio.run(generate_plan(brief, extractor=_fake_plan(proposed)))
    validate_plan(plan, brief)

    by_id = {t.id: t for t in plan.tasks}
    assert by_id["bt_1"].owner == TaskOwner.BUILDER and by_id["bt_1"].blocked is False
    assert by_id["bt_2"].owner == TaskOwner.BUILDER and by_id["bt_2"].blocked is True
    assert by_id["bt_3"].owner == TaskOwner.BUILDER and by_id["bt_3"].blocked is True
    assert "Blocked by prerequisite" in (by_id["bt_3"].blocker_reason or "")

    # Topological order: every dependency appears earlier in plan.tasks than its dependent.
    pos = {t.id: idx for idx, t in enumerate(plan.tasks)}
    for t in plan.tasks:
        for dep in t.depends_on:
            assert pos[dep] < pos[t.id]

    assert plan.summary.builder_tasks == 3
    assert plan.summary.client_prerequisites >= 5
    assert plan.summary.dropped_untraced_tasks == 0
    assert [m.order for m in plan.milestones] == list(range(1, len(plan.milestones) + 1))


def test_untraced_excluded_broken_refs_and_cycles_are_sanitized():
    brief = _sweet_brief()
    c_site = next(i.id for i in brief.confirmed_items if i.label == "Type of deliverable")
    m_budget = next(i.id for i in brief.missing_items if i.label == "Payment terms")

    # Add an excluded confirmed item to verify Gemini cannot build a task from it.
    excluded_item = Item(
        id="c_excl", category=Category.FUNCTIONAL_SCOPE, label="Blog",
        status=ItemStatus.CONFIRMED, exact_quote="website", start=35, end=42,
        verified=True, polarity=Polarity.EXCLUDED,
    )
    brief.confirmed_items.append(excluded_item)

    proposed = [
        # Untraced (cites only missing + excluded + unknown) -> MUST BE DROPPED
        ExtractedPlanTask(
            id="bad1",
            title="Build excluded blog & payment plan",
            phase=MilestonePhase.BUILD,
            source_item_ids=[m_budget, "c_excl", "does_not_exist"],
        ),
        # Valid tasks forming a cycle (t1 <-> t2) plus a broken depends_on ("bad1")
        ExtractedPlanTask(
            id="t1",
            title="Scaffold site",
            phase=MilestonePhase.BUILD,
            source_item_ids=[c_site],
            depends_on=["t2", "bad1", "ghost_task"],
        ),
        ExtractedPlanTask(
            id="t2",
            title="Configure pages",
            phase=MilestonePhase.BUILD,
            source_item_ids=[c_site],
            depends_on=["t1"],
        ),
    ]

    plan = asyncio.run(generate_plan(brief, extractor=_fake_plan(proposed)))
    validate_plan(plan, brief)

    assert plan.summary.dropped_untraced_tasks == 1
    assert plan.summary.builder_tasks == 2
    builder_titles = {t.title for t in plan.tasks if t.owner == TaskOwner.BUILDER}
    assert "Build excluded blog & payment plan" not in builder_titles
    # Broken refs removed, cycle broken, ProjectPlan validator passed.
    for t in plan.tasks:
        assert "bad1" not in t.depends_on and "ghost_task" not in t.depends_on


def test_zero_confirmed_items_skips_gemini_and_returns_blocked_client_prerequisites():
    brief = asyncio.run(analyze_request(
        "Need something nice soon.",
        ProjectType.WEBSITE,
        extractor=lambda _s, _u: asyncio.sleep(0, result=ExtractionResult(items=[], questions=[])),
    ))
    calls = []
    plan = asyncio.run(generate_plan(brief, extractor=_fake_plan([], calls=calls)))

    assert calls == []
    assert plan.summary.builder_tasks == 0
    assert plan.summary.client_prerequisites >= 5
    assert plan.summary.ready_tasks == 0
    assert plan.summary.blocked_tasks == plan.summary.total_tasks


def test_validate_plan_catches_tampered_source_or_blocker_ids():
    brief = _sweet_brief()
    c_site = next(i.id for i in brief.confirmed_items if i.label == "Type of deliverable")
    m_terms = next(i.id for i in brief.missing_items if i.label == "Payment terms")

    plan = asyncio.run(generate_plan(brief, extractor=_fake_plan([
        ExtractedPlanTask(id="t1", title="Build site", phase=MilestonePhase.BUILD, source_item_ids=[c_site]),
    ])))

    # Tamper builder task to cite a missing item id instead of confirmed.
    tampered = plan.model_copy(deep=True)
    builder_task = next(t for t in tampered.tasks if t.owner == TaskOwner.BUILDER)
    builder_task.source_item_ids = [m_terms]

    with pytest.raises(InvalidInputError):
        validate_plan(tampered, brief)
