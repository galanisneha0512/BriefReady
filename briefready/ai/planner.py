"""
ai/planner.py  -  Round 3, Improvement 2: Milestone and blocker planner

Owner: Sneha

Design split (LLM proposes, code guarantees):
    - CLIENT PREREQUISITES (photos/content, brand assets, domain/hosting, payment setup,
      app store access, budget/terms) are generated deterministically by rules so they
      never vanish or depend on Gemini's mood.
    - BUILDER TASKS are proposed by Gemini strictly from confirmed (included) brief items.
    - CODE validates the graph:
        1. drops any builder task that does not trace to verified, confirmed, included items
        2. drops broken `depends_on` or `blocked_by_item_ids` references
        3. breaks any dependency cycles via DFS and topologically orders all tasks
        4. separates `owner == "builder"` vs `owner == "client"`
        5. computes `blocked` and `blocker_reason` from open decisions + upstream blockers
"""

import logging
from collections import deque
from collections.abc import Awaitable, Callable
from dataclasses import dataclass

from ai.brief_builder import is_manually_resolved, norm_label
from ai.errors import InvalidInputError
from ai.gemini_client import extract_plan_tasks
from ai.prompts import build_plan_prompts
from ai.schemas import (
    AnalysisResult,
    Item,
    ItemStatus,
    Milestone,
    MilestonePhase,
    PlanExtractionResult,
    PlanSummary,
    PlanTask,
    Polarity,
    ProjectPlan,
    ProjectType,
    TaskOwner,
)

logger = logging.getLogger(__name__)

PlanExtractor = Callable[[str, str], Awaitable[PlanExtractionResult]]

_PHASE_ORDER: list[MilestonePhase] = [
    MilestonePhase.KICKOFF,
    MilestonePhase.DESIGN_CONTENT,
    MilestonePhase.BUILD,
    MilestonePhase.LAUNCH,
]

_PHASE_TITLES: dict[MilestonePhase, str] = {
    MilestonePhase.KICKOFF: "Kickoff & Alignment",
    MilestonePhase.DESIGN_CONTENT: "Design & Content",
    MilestonePhase.BUILD: "Core Build",
    MilestonePhase.LAUNCH: "Launch & Handover",
}


@dataclass(frozen=True)
class _PrerequisiteRule:
    """Declarative rule for one dependable client prerequisite."""
    id: str
    title: str
    description: str
    phase: MilestonePhase
    labels: tuple[str, ...]
    project_types: tuple[ProjectType, ...] | None = None
    skip_if_all_excluded: bool = False


_PREREQUISITE_RULES: tuple[_PrerequisiteRule, ...] = (
    _PrerequisiteRule(
        id="cp_scope_budget",
        title="Confirm budget and payment terms",
        description="Agree on the project budget range and advance/milestone payment schedule.",
        phase=MilestonePhase.KICKOFF,
        labels=("Budget range", "Payment terms"),
    ),
    _PrerequisiteRule(
        id="cp_brand_assets",
        title="Share brand assets and design direction",
        description="Provide existing logo, brand colours, fonts, or design style references.",
        phase=MilestonePhase.KICKOFF,
        labels=("Brand assets", "Design style"),
    ),
    _PrerequisiteRule(
        id="cp_content",
        title="Provide text, photos, and media content",
        description="Supply the copy, product photos, and media needed before pages can be populated.",
        phase=MilestonePhase.DESIGN_CONTENT,
        labels=("Content supplier",),
    ),
    _PrerequisiteRule(
        id="cp_payments",
        title="Confirm customer enquiry or payment workflow",
        description=(
            "Confirm the requested customer contact, enquiry, or payment "
            "workflow and provide only the access required by the agreed scope. "
            "Do not assume online payments or a payment gateway is required."
        ),
        phase=MilestonePhase.BUILD,
        labels=("Payments and enquiries",),
        project_types=(ProjectType.WEBSITE,),
        skip_if_all_excluded=True,
    ),
    _PrerequisiteRule(
        id="cp_domain_hosting",
        title="Provide domain registrar and hosting access",
        description="Share domain and hosting ownership details or login access for launch.",
        phase=MilestonePhase.LAUNCH,
        labels=("Domain and hosting",),
        project_types=(ProjectType.WEBSITE,),
    ),
    _PrerequisiteRule(
        id="cp_store_accounts",
        title="Provide Play Store / App Store account access",
        description="Confirm developer account ownership and store publishing access for target platforms.",
        phase=MilestonePhase.LAUNCH,
        labels=("Store publishing", "Platforms"),
        project_types=(ProjectType.MOBILE_APP,),
    ),
)


def _milestone_id(phase: MilestonePhase) -> str:
    return f"ms_{phase.value}"


def _open_items_map(brief: AnalysisResult) -> dict[str, Item]:
    """Return open (unclear + missing) items, excluding items a human already resolved in editable_brief."""
    manually_resolved_ids = {
        field.item_id
        for field in brief.editable_brief.values()
        if field.item_id and is_manually_resolved(field)
    }
    return {
        it.id: it
        for it in brief.unclear_items + brief.missing_items
        if it.id not in manually_resolved_ids
    }


def _dedup_preserve(values: list[str]) -> list[str]:
    return list(dict.fromkeys(values))


def _format_blocker_reason(
    direct_ids: list[str],
    dep_blockers: list[PlanTask],
    open_by_id: dict[str, Item],
) -> str | None:
    parts: list[str] = []
    if direct_ids:
        labels = [open_by_id[iid].label for iid in direct_ids if iid in open_by_id]
        if labels:
            parts.append("Waiting on open decision(s): " + ", ".join(labels))
    if dep_blockers:
        titles = [t.title for t in dep_blockers]
        parts.append("Blocked by prerequisite(s): " + ", ".join(titles))
    return "; ".join(parts) if parts else None


def build_client_prerequisites(brief: AnalysisResult) -> list[PlanTask]:
    """
    Generate client prerequisite tasks deterministically from rubric items and project type.
    """
    all_items = brief.confirmed_items + brief.unclear_items + brief.missing_items
    by_label: dict[str, list[Item]] = {}
    for it in all_items:
        by_label.setdefault(norm_label(it.label), []).append(it)

    open_by_id = _open_items_map(brief)
    prereqs: list[PlanTask] = []

    for rule in _PREREQUISITE_RULES:
        matched: list[Item] = []
        for lbl in rule.labels:
            matched.extend(by_label.get(norm_label(lbl), []))

        if rule.project_types is not None and brief.project_type not in rule.project_types and not matched:
            continue
        if not matched and rule.project_types is None:
            continue

        if rule.skip_if_all_excluded and matched and all(
            it.status == ItemStatus.CONFIRMED and it.polarity == Polarity.EXCLUDED
            for it in matched
        ):
            continue

        source_ids = _dedup_preserve([
            it.id for it in matched
            if not (it.status == ItemStatus.CONFIRMED and it.polarity == Polarity.EXCLUDED)
        ])
        blocked_ids = _dedup_preserve([it.id for it in matched if it.id in open_by_id])
        blocked = bool(blocked_ids)

        prereqs.append(PlanTask(
            id=rule.id,
            title=rule.title,
            description=rule.description,
            owner=TaskOwner.CLIENT,
            phase=rule.phase,
            milestone_id=_milestone_id(rule.phase),
            source_item_ids=source_ids,
            depends_on=[],
            blocked_by_item_ids=blocked_ids,
            blocked=blocked,
            blocker_reason=_format_blocker_reason(blocked_ids, [], open_by_id),
        ))

    return prereqs


def _break_cycles_and_sort(tasks: list[PlanTask]) -> list[PlanTask]:
    """
    Remove any cycle-forming `depends_on` edges via DFS back-edge pruning, then
    return tasks in topological order (dependencies always precede dependents).
    """
    by_id = {t.id: t for t in tasks}
    state: dict[str, int] = {t.id: 0 for t in tasks}  # 0=unvisited, 1=visiting, 2=done

    def dfs(tid: str) -> None:
        state[tid] = 1
        task = by_id[tid]
        clean_deps: list[str] = []
        for dep in task.depends_on:
            if state[dep] == 1:
                logger.warning("planner broke dependency cycle: %s -> %s", tid, dep)
                continue
            clean_deps.append(dep)
            if state[dep] == 0:
                dfs(dep)
        task.depends_on = clean_deps
        state[tid] = 2

    for t in tasks:
        if state[t.id] == 0:
            dfs(t.id)

    # Kahn's topological sort preserving initial order on ties.
    dependents: dict[str, list[str]] = {t.id: [] for t in tasks}
    in_degree: dict[str, int] = {t.id: len(t.depends_on) for t in tasks}
    for t in tasks:
        for dep in t.depends_on:
            dependents[dep].append(t.id)

    queue = deque(t.id for t in tasks if in_degree[t.id] == 0)
    ordered: list[PlanTask] = []
    while queue:
        cur = queue.popleft()
        ordered.append(by_id[cur])
        for nxt in dependents[cur]:
            in_degree[nxt] -= 1
            if in_degree[nxt] == 0:
                queue.append(nxt)

    return ordered


async def generate_plan(
    brief: AnalysisResult,
    *,
    extractor: PlanExtractor = extract_plan_tasks,
) -> ProjectPlan:
    """
    Build a validated milestone & blocker plan from `brief`.

    - Client prerequisites come from deterministic rules.
    - Builder tasks come from Gemini and are strictly filtered so every task traces to
      verified, confirmed, included brief items.
    - Dependency references are validated, cycles are pruned, and `blocked` is computed
      from open decisions and upstream tasks.
    """
    client_prereqs = build_client_prerequisites(brief)
    open_by_id = _open_items_map(brief)
    confirmed_included_ids = {
        it.id for it in brief.confirmed_items
        if it.verified and it.polarity == Polarity.INCLUDED
    }

    extracted = PlanExtractionResult(tasks=[])
    if confirmed_included_ids:
        prompts = build_plan_prompts(brief, client_prereqs)
        extracted = await extractor(prompts.system, prompts.user)

    # Map Gemini's temporary task ids to clean unique `bt_n` ids, dropping untraceable tasks.
    raw_to_clean: dict[str, str] = {}
    accepted_raw: list[tuple[str, object]] = []
    dropped_untraced = 0

    for ex in extracted.tasks:
        valid_sources = _dedup_preserve([sid for sid in ex.source_item_ids if sid in confirmed_included_ids])
        title = " ".join(ex.title.split())
        if not valid_sources or not title:
            dropped_untraced += 1
            continue
        clean_id = f"bt_{len(accepted_raw) + 1}"
        raw_id = ex.id.strip()
        if raw_id and raw_id not in raw_to_clean:
            raw_to_clean[raw_id] = clean_id
        accepted_raw.append((clean_id, ex))

    known_task_ids = {t.id for t in client_prereqs} | {cid for cid, _ in accepted_raw}
    builder_tasks: list[PlanTask] = []

    for clean_id, ex in accepted_raw:
        valid_sources = _dedup_preserve([sid for sid in ex.source_item_ids if sid in confirmed_included_ids])
        valid_blockers = _dedup_preserve([bid for bid in ex.blocked_by_item_ids if bid in open_by_id])

        mapped_deps: list[str] = []
        for raw_dep in ex.depends_on:
            dep_id = raw_to_clean.get(raw_dep.strip(), raw_dep.strip())
            if dep_id in known_task_ids and dep_id != clean_id:
                mapped_deps.append(dep_id)

        builder_tasks.append(PlanTask(
            id=clean_id,
            title=" ".join(ex.title.split()),
            description=(" ".join(ex.description.split()) if ex.description else None) or None,
            owner=TaskOwner.BUILDER,
            phase=ex.phase,
            milestone_id=_milestone_id(ex.phase),
            source_item_ids=valid_sources,
            depends_on=_dedup_preserve(mapped_deps),
            blocked_by_item_ids=valid_blockers,
            blocked=False,
            blocker_reason=None,
        ))

    ordered_tasks = _break_cycles_and_sort(client_prereqs + builder_tasks)

    # Compute `blocked` and `blocker_reason` in topological order (direct + transitive).
    by_id = {t.id: t for t in ordered_tasks}
    for task in ordered_tasks:
        dep_blockers = [by_id[dep] for dep in task.depends_on if by_id[dep].blocked]
        task.blocked = bool(task.blocked_by_item_ids or dep_blockers)
        task.blocker_reason = _format_blocker_reason(task.blocked_by_item_ids, dep_blockers, open_by_id)

    milestones: list[Milestone] = []
    for phase in _PHASE_ORDER:
        phase_tasks = [t for t in ordered_tasks if t.phase == phase]
        if not phase_tasks:
            continue
        blocked_count = sum(1 for t in phase_tasks if t.blocked)
        milestones.append(Milestone(
            id=_milestone_id(phase),
            title=_PHASE_TITLES[phase],
            phase=phase,
            order=len(milestones) + 1,
            task_ids=[t.id for t in phase_tasks],
            blocked=blocked_count > 0,
            ready_count=len(phase_tasks) - blocked_count,
            blocked_count=blocked_count,
        ))

    builder_count = sum(1 for t in ordered_tasks if t.owner == TaskOwner.BUILDER)
    client_count = sum(1 for t in ordered_tasks if t.owner == TaskOwner.CLIENT)
    blocked_total = sum(1 for t in ordered_tasks if t.blocked)

    summary = PlanSummary(
        total_tasks=len(ordered_tasks),
        builder_tasks=builder_count,
        client_prerequisites=client_count,
        ready_tasks=len(ordered_tasks) - blocked_total,
        blocked_tasks=blocked_total,
        dropped_untraced_tasks=dropped_untraced,
    )

    logger.info(
        "plan generated builder=%d client=%d blocked=%d dropped=%d",
        builder_count, client_count, blocked_total, dropped_untraced,
    )

    return ProjectPlan(milestones=milestones, tasks=ordered_tasks, summary=summary)


def validate_plan(plan: ProjectPlan, brief: AnalysisResult) -> None:
    """
    Verify that a `ProjectPlan` matches `brief` (graph invariants + cross-brief item traceability).
    Raises InvalidInputError if any task traces to an unverified, excluded, or missing item.
    """
    # Re-run schema graph validators (DAG, unique IDs, no broken refs, blocked propagation).
    ProjectPlan.model_validate(plan.model_dump())

    confirmed_included = {
        it.id for it in brief.confirmed_items
        if it.verified and it.polarity == Polarity.INCLUDED
    }
    all_brief_ids = {
        it.id for it in brief.confirmed_items + brief.unclear_items + brief.missing_items
    }
    open_ids = set(_open_items_map(brief))

    for task in plan.tasks:
        if task.owner == TaskOwner.BUILDER:
            bad = [sid for sid in task.source_item_ids if sid not in confirmed_included]
            if bad:
                raise InvalidInputError(
                    f"Builder task '{task.id}' traces to non-confirmed/excluded item(s): {bad}"
                )
        else:
            bad_src = [sid for sid in task.source_item_ids if sid not in all_brief_ids]
            if bad_src:
                raise InvalidInputError(
                    f"Client prerequisite '{task.id}' references unknown item(s): {bad_src}"
                )
        bad_blockers = [bid for bid in task.blocked_by_item_ids if bid not in open_ids]
        if bad_blockers:
            raise InvalidInputError(
                f"Task '{task.id}' references non-open blocker item(s): {bad_blockers}"
            )
