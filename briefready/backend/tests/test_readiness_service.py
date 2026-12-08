import pytest

from ai.schemas import AnalysisResult, BriefField, Item
from ai.scoring import compute_readiness
from backend.app.services.readiness_service import (
    recalculate_readiness,
    get_resolved_item_ids,
)


@pytest.fixture
def analysis():
    confirmed = [
        Item(
            id="c1",
            category="deliverables",
            label="Website",
            status="confirmed",
            exact_quote="website",
            start=0,
            end=7,
            verified=True,
        )
    ]

    unclear = [
        Item(
            id="u1",
            category="timeline",
            label="Launch date",
            status="unclear",
            exact_quote="soon",
            start=8,
            end=12,
            verified=True,
        )
    ]

    missing = [
        Item(
            id="m1",
            category="budget",
            label="Budget",
            status="missing",
        )
    ]

    return AnalysisResult(
        raw_text="website soon",
        project_type="website",
        readiness=compute_readiness(
            confirmed, unclear, missing
        ),
        confirmed_items=confirmed,
        unclear_items=unclear,
        missing_items=missing,
        editable_brief={
            "budget": BriefField(
                label="Budget",
                category="budget",
                value="To be confirmed",
                status="missing",
                item_id="m1",
            ),
            "timeline": BriefField(
                label="Launch date",
                category="timeline",
                value="To be confirmed",
                status="unclear",
                item_id="u1",
            ),
        },
    )


def budget_field(value, edited=True, item_id="m1"):
    return BriefField(
        label="Budget",
        category="budget",
        value=value,
        status="missing",
        item_id=item_id,
        edited=edited,
    )


def test_original_readiness_unchanged(analysis):
    result = recalculate_readiness(analysis, {})
    assert result == analysis.readiness
    assert result.score == 25
    assert result.open_decisions == 2


def test_resolved_missing_decision(analysis):
    result = recalculate_readiness(
        analysis,
        {"budget": budget_field("INR 25000")},
    )

    assert result.score == 40
    assert result.open_decisions == 1
    assert result.risk_level == "high"


def test_resolved_unclear_decision(analysis):
    field = BriefField(
        label="Launch date",
        category="timeline",
        value="15 January 2027",
        status="unclear",
        item_id="u1",
        edited=True,
    )

    result = recalculate_readiness(
        analysis, {"timeline": field}
    )

    assert result.score == 40
    assert result.open_decisions == 1


def test_multiple_resolved_decisions(analysis):
    timeline = BriefField(
        label="Launch date",
        category="timeline",
        value="15 January 2027",
        status="unclear",
        item_id="u1",
        edited=True,
    )

    result = recalculate_readiness(
        analysis,
        {
            "budget": budget_field("INR 25000"),
            "timeline": timeline,
        },
    )

    assert result.score == 55
    assert result.open_decisions == 0
    assert result.risk_level == "medium"


@pytest.mark.parametrize(
    "value",
    [
        "",
        "   ",
        "To be confirmed",
        "TBC",
        "TBD",
        "unknown",
        "pending",
        "not sure",
        "?",
        "-",
        "Yet to be confirmed.",
    ],
)
def test_placeholder_does_not_increase_score(analysis, value):
    result = recalculate_readiness(
        analysis,
        {"budget": budget_field(value)},
    )

    assert result == analysis.readiness


def test_duplicate_resolution_not_counted_twice(analysis):
    field = budget_field("INR 25000")

    result = recalculate_readiness(
        analysis,
        {"budget": field, "budget_duplicate": field},
    )

    assert result.score == 40
    assert result.open_decisions == 1


def test_unlinked_field_does_not_increase_score(analysis):
    result = recalculate_readiness(
        analysis,
        {"budget": budget_field("INR 25000", item_id=None)},
    )

    assert result == analysis.readiness


def test_unknown_item_id_ignored(analysis):
    result = recalculate_readiness(
        analysis,
        {
            "budget": budget_field(
                "INR 25000", item_id="fake-id"
            )
        },
    )

    assert result == analysis.readiness


def test_wrong_category_ignored(analysis):
    field = budget_field("INR 25000").model_copy(
        update={"category": "timeline"}
    )

    assert get_resolved_item_ids(
        analysis, {"budget": field}
    ) == set()


def test_reopening_decision_restores_original_score(analysis):
    resolved = recalculate_readiness(
        analysis,
        {"budget": budget_field("INR 25000")},
    )

    reopened = recalculate_readiness(
        analysis,
        {"budget": budget_field("To be confirmed")},
    )

    assert resolved.score == 40
    assert reopened == analysis.readiness


def test_original_audit_remains_unchanged(analysis):
    before = analysis.model_dump(mode="json")

    recalculate_readiness(
        analysis,
        {"budget": budget_field("INR 25000")},
    )

    assert analysis.model_dump(mode="json") == before
    assert analysis.missing_items[0].verified is False
    assert analysis.missing_items[0].exact_quote is None


def test_unedited_field_does_not_resolve_decision(analysis):
    result = recalculate_readiness(
        analysis,
        {
            "budget": budget_field(
                "To be confirmed", edited=False
            )
        },
    )

    assert result == analysis.readiness


def test_unknown_field_key_ignored(analysis):
    result = recalculate_readiness(
        analysis,
        {"fake_budget": budget_field("INR 25000")},
    )

    assert result == analysis.readiness


def test_modified_label_ignored(analysis):
    field = budget_field("INR 25000").model_copy(
        update={"label": "Different decision"}
    )

    assert get_resolved_item_ids(
        analysis, {"budget": field}
    ) == set()


def test_modified_status_ignored(analysis):
    field = budget_field("INR 25000").model_copy(
        update={"status": "unclear"}
    )

    assert get_resolved_item_ids(
        analysis, {"budget": field}
    ) == set()


def test_valid_field_mapping_accepted(analysis):
    assert get_resolved_item_ids(
        analysis,
        {"budget": budget_field("INR 25000")},
    ) == {"m1"}


def test_valid_edit_preserves_metadata(analysis):
    from backend.app.services.readiness_service import (
        preserve_field_metadata,
    )

    result = preserve_field_metadata(
        analysis,
        {"budget": budget_field("INR 25000")},
    )

    assert result["budget"].value == "INR 25000"
    assert result["budget"].edited is True
    assert result["budget"].item_id == "m1"
    assert result["budget"].status == "missing"
    assert result["budget"].category == "budget"


@pytest.mark.parametrize(
    "changes",
    [
        {"item_id": "fake-id"},
        {"category": "timeline"},
        {"status": "confirmed"},
        {"label": "Fake decision"},
    ],
)
def test_modified_metadata_not_persisted(analysis, changes):
    from backend.app.services.readiness_service import (
        preserve_field_metadata,
    )

    incoming = budget_field("INR 25000").model_copy(
        update=changes
    )

    result = preserve_field_metadata(
        analysis,
        {"budget": incoming},
    )

    assert result["budget"] == analysis.editable_brief["budget"]


def test_unknown_field_not_persisted(analysis):
    from backend.app.services.readiness_service import (
        preserve_field_metadata,
    )

    result = preserve_field_metadata(
        analysis,
        {"fake_budget": budget_field("INR 25000")},
    )

    assert "fake_budget" not in result
    assert result == analysis.editable_brief


def test_omitted_fields_are_preserved(analysis):
    from backend.app.services.readiness_service import (
        preserve_field_metadata,
    )

    result = preserve_field_metadata(
        analysis,
        {"budget": budget_field("INR 25000")},
    )

    assert result["timeline"] == analysis.editable_brief["timeline"]


def test_original_fields_not_mutated(analysis):
    from backend.app.services.readiness_service import (
        preserve_field_metadata,
    )

    before = analysis.model_dump(mode="json")

    preserve_field_metadata(
        analysis,
        {"budget": budget_field("INR 25000")},
    )

    assert analysis.model_dump(mode="json") == before
