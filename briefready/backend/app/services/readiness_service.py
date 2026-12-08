"""Deterministic readiness recalculation after human edits."""

from ai.schemas import (
    AnalysisResult,
    BriefField,
    ItemStatus,
    Readiness,
)
from ai.scoring import compute_readiness


UNRESOLVED_VALUES = {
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


def is_resolved_field(field: BriefField) -> bool:
    """Check whether a human entered a non-placeholder value."""

    value = " ".join(field.value.casefold().split())
    value = value.rstrip(".!?").strip()

    return (
        field.edited
        and field.status != ItemStatus.CONFIRMED
        and value not in UNRESOLVED_VALUES
    )


def get_resolved_item_ids(
    analysis: AnalysisResult,
    editable_brief: dict[str, BriefField],
) -> set[str]:
    """Match human-entered decisions to original open audit items."""

    open_items = {
        item.id: item
        for item in [
            *analysis.unclear_items,
            *analysis.missing_items,
        ]
    }

    resolved_ids: set[str] = set()

    for key, field in editable_brief.items():
        original = analysis.editable_brief.get(key)

        # Only existing fields with unchanged audit mappings
        # are eligible for readiness credit.
        if original is None:
            continue

        if (
            field.item_id != original.item_id
            or field.category != original.category
            or field.status != original.status
            or field.label != original.label
        ):
            continue

        if not is_resolved_field(field):
            continue

        item = open_items.get(field.item_id)

        if item is None:
            continue

        if field.category != item.category:
            continue

        if field.status != item.status:
            continue

        resolved_ids.add(item.id)

    return resolved_ids


def recalculate_readiness(
    analysis: AnalysisResult,
    editable_brief: dict[str, BriefField],
) -> Readiness:
    """Re-score the brief without modifying original audit evidence."""

    resolved_ids = get_resolved_item_ids(
        analysis,
        editable_brief,
    )

    confirmed = list(analysis.confirmed_items)
    unclear = []
    missing = []

    for item in analysis.unclear_items:
        if item.id in resolved_ids:
            confirmed.append(item)
        else:
            unclear.append(item)

    for item in analysis.missing_items:
        if item.id in resolved_ids:
            confirmed.append(item)
        else:
            missing.append(item)

    return compute_readiness(
        confirmed,
        unclear,
        missing,
    )


def preserve_field_metadata(
    analysis: AnalysisResult,
    editable_brief: dict[str, BriefField],
) -> dict[str, BriefField]:
    """Apply user edits without changing original audit mappings."""

    result = dict(analysis.editable_brief)

    for key, incoming in editable_brief.items():
        original = analysis.editable_brief.get(key)

        if original is None:
            continue

        if (
            incoming.item_id != original.item_id
            or incoming.category != original.category
            or incoming.status != original.status
            or incoming.label != original.label
        ):
            continue

        data = original.model_dump()
        data["value"] = incoming.value
        data["edited"] = incoming.edited

        result[key] = BriefField.model_validate(data)

    return result
