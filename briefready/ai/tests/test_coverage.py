"""Tests for verifier.fill_uncovered_decisions   (pytest ai/tests/test_coverage.py -v)"""

from ai.rubric import decisions_for
from ai.schemas import Category, ExtractedItem, ItemStatus, ProjectType
from ai.verifier import REASON_NOT_ADDRESSED, fill_uncovered_decisions, verify_items

TEXT = "Need a logo ASAP for my cafe 'Brew Bros'."
C, U, M = ItemStatus.CONFIRMED, ItemStatus.UNCLEAR, ItemStatus.MISSING


def test_empty_extraction_makes_every_decision_missing():
    r = verify_items(TEXT, [])
    added = fill_uncovered_decisions(r, ProjectType.DESIGN)
    assert len(added) == len(decisions_for(ProjectType.DESIGN)) == len(r.missing)
    assert all(i.status == M and i.exact_quote is None and not i.verified for i in r.missing)


def test_answered_decisions_are_not_duplicated():
    r = verify_items(TEXT, [
        ExtractedItem(category=Category.DELIVERABLES, label="Type of deliverable", status=C, exact_quote="a logo"),
        ExtractedItem(category=Category.TIMELINE, label="Launch / delivery date", status=U, exact_quote="ASAP"),
        ExtractedItem(category=Category.BUDGET, label="Budget range", status=M),
    ])
    added = fill_uncovered_decisions(r, ProjectType.GENERAL)
    labels = [i.label for i in r.confirmed + r.unclear + r.missing]
    assert len(labels) == len(set(labels)) == len(decisions_for(ProjectType.GENERAL))   # exactly one item per decision
    assert "Budget range" not in [i.label for i in added]


def test_label_matching_ignores_case_and_spacing():
    r = verify_items(TEXT, [ExtractedItem(category=Category.BUDGET, label="  budget   RANGE ", status=M)])
    added = fill_uncovered_decisions(r, ProjectType.GENERAL)
    assert "Budget range" not in [i.label for i in added]


def test_a_failed_quote_does_not_count_as_an_answer():
    # Gemini claimed it was confirmed, but the quote is not in the message -> still a gap.
    r = verify_items(TEXT, [ExtractedItem(category=Category.BUDGET, label="Budget range", status=C,
                                          exact_quote="budget is 50,000")])
    assert len(r.unverified) == 1
    added = fill_uncovered_decisions(r, ProjectType.GENERAL)
    assert "Budget range" in [i.label for i in added]


def test_new_ids_continue_after_existing_missing_ids():
    r = verify_items(TEXT, [ExtractedItem(category=Category.BUDGET, label="Budget range", status=M)])
    fill_uncovered_decisions(r, ProjectType.GENERAL)
    ids = [i.id for i in r.missing]
    assert ids[0] == "m1" and ids == [f"m{n}" for n in range(1, len(ids) + 1)]


def test_extra_items_outside_the_checklist_are_left_alone():
    r = verify_items(TEXT, [ExtractedItem(category=Category.IDENTITY, label="Shop type", status=C, exact_quote="my cafe")])
    fill_uncovered_decisions(r, ProjectType.GENERAL)
    assert [i.label for i in r.confirmed] == ["Shop type"]


def test_gap_reason_is_honest_and_tells_the_builder_what_is_needed():
    r = verify_items(TEXT, [])
    fill_uncovered_decisions(r, ProjectType.GENERAL)
    budget = next(i for i in r.missing if i.label == "Budget range")
    assert budget.reason == REASON_NOT_ADDRESSED.format(look_for="A number or range the work must fit within.")


def test_running_it_twice_adds_nothing_the_second_time():
    r = verify_items(TEXT, [])
    fill_uncovered_decisions(r, ProjectType.WEBSITE)
    assert fill_uncovered_decisions(r, ProjectType.WEBSITE) == []