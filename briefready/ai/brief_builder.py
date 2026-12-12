"""
ai/brief_builder.py  -  Stage 5: the editable brief and the deliverables checklist

Owner: Sneha

THE PROMISE: nothing in the brief is invented.
    - A row is filled ONLY when every item behind it is CONFIRMED, and then it holds the client's own
      verified words (the quote), never our rewording of them.
    - Every other row says exactly "To be confirmed" (schemas.TO_BE_CONFIRMED).
    (schemas.BriefField also enforces this, so a mistake in this file fails loudly instead of leaking out.)

SHAPE OF THE BRIEF
    One row per checklist decision for the project type (rubric.decisions_for), in pillar order, so the
    brief has the same rows every time. Extra facts the client stated that are not on the checklist
    (e.g. "mobile-friendly") get their own rows at the end of their pillar.
"""

import re

from ai.rubric import CATEGORY_ORDER, decisions_for
from ai.schemas import (
    TO_BE_CONFIRMED, BriefField, Category, ChecklistEntry, Item, ItemStatus, Polarity, ProjectType,
)
from ai.verifier import VerificationResult

# The checklist lists WHAT IS TO BE BUILT, so only these two pillars feed it.
# (Budget, dates and hosting are decisions, not deliverables.)
CHECKLIST_CATEGORIES = {Category.DELIVERABLES, Category.FUNCTIONAL_SCOPE}

# Matches backend/app/services/readiness_service.py so human-entered values keep credit.
_UNRESOLVED_VALUES = {
    "",
    "to be confirmed",
    "tbc",
    "tbd",
    "unknown",
    "not sure",
    "not decided",
    "pending",
    "to be decided",
    "yet to be decided",
    "yet to be confirmed",
    "unsure",
    "-",
    "?",
}


def norm_label(label: str) -> str:
    """Normalize an item or decision label for case/whitespace-insensitive matching."""
    return " ".join(label.lower().split())


def is_manually_resolved(field: BriefField) -> bool:
    """Return True if a human replaced a non-confirmed field's placeholder with a real answer."""
    value = " ".join(field.value.casefold().split()).rstrip(".!?").strip()
    return (
        field.edited
        and field.status != ItemStatus.CONFIRMED
        and value not in _UNRESOLVED_VALUES
    )


def _norm(label: str) -> str:
    return norm_label(label)


def _slug(label: str) -> str:
    """'Revisions and 'done' criteria' -> 'revisions_and_done_criteria' (the stable dict key the frontend sees)."""
    return re.sub(r"[^a-z0-9]+", "_", label.lower()).strip("_") or "item"


def _unique_key(key: str, taken: dict) -> str:
    candidate, n = key, 2
    while candidate in taken:
        candidate, n = f"{key}_{n}", n + 1
    return candidate


def _field(label: str, category: Category, items: list[Item]) -> BriefField:
    """Turn all items that share one label into a single brief row."""
    if not items:
        # The decision was never answered (should be rare: pipeline fills gaps first).
        return BriefField(label=label, category=category, value=TO_BE_CONFIRMED,
                          status=ItemStatus.MISSING, item_id=None)

    open_items = [i for i in items if i.status != ItemStatus.CONFIRMED]
    if open_items:
        # Anything still open wins: a row that is partly unclear is not a decision yet.
        # (The confirmed wording is not lost: it still shows in the Audit tab and the checklist.)
        status = ItemStatus.UNCLEAR if any(i.status == ItemStatus.UNCLEAR for i in open_items) else ItemStatus.MISSING
        return BriefField(label=label, category=category, value=TO_BE_CONFIRMED,
                          status=status, item_id=open_items[0].id)

    # All confirmed: show the client's own verified words, without duplicates, in reading order.
    quotes = list(dict.fromkeys(i.exact_quote for i in items if i.exact_quote))
    return BriefField(label=label, category=category, value="; ".join(quotes),
                      status=ItemStatus.CONFIRMED, item_id=items[0].id)


def build_brief(
    result: VerificationResult, project_type: ProjectType
) -> tuple[dict[str, BriefField], list[ChecklistEntry]]:
    """Return (editable_brief, checklist). Call AFTER fill_uncovered_decisions so every decision has an item."""
    all_items = result.confirmed + result.unclear + result.missing

    by_label: dict[str, list[Item]] = {}
    for item in all_items:
        by_label.setdefault(_norm(item.label), []).append(item)

    decisions = decisions_for(project_type)
    checklist_labels = {_norm(d.label) for d in decisions}

    brief: dict[str, BriefField] = {}
    for category in CATEGORY_ORDER:
        # 1) the fixed checklist rows for this pillar
        for d in (d for d in decisions if d.category == category):
            key = _unique_key(_slug(d.label), brief)
            brief[key] = _field(d.label, category, by_label.get(_norm(d.label), []))

        # 2) extra facts Gemini found in this pillar that are not on the checklist
        extras: dict[str, list[Item]] = {}
        for item in all_items:
            if item.category == category and _norm(item.label) not in checklist_labels:
                extras.setdefault(_norm(item.label), []).append(item)
        for group in extras.values():
            key = _unique_key(_slug(group[0].label), brief)
            brief[key] = _field(group[0].label, category, group)

    checklist = [
        ChecklistEntry(id=f"k{n}", text=f"{item.label}: {item.exact_quote}", item_id=item.id)
        for n, item in enumerate(
            (i for i in result.confirmed
             # "No online payment" is a confirmed DECISION (it shows in the brief and the audit)
             # but it is not something to build, so it never goes on the deliverables checklist.
             if i.category in CHECKLIST_CATEGORIES and i.polarity == Polarity.INCLUDED), start=1
        )
    ]
    return brief, checklist