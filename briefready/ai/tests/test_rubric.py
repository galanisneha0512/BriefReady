"""Tests for ai/rubric.py   (run from repo root: pytest ai/tests/test_rubric.py -v)"""

import pytest

from ai.rubric import CATEGORY_ORDER, CATEGORY_TITLES, COMMON, decisions_for, format_rubric
from ai.schemas import Category, ProjectType


@pytest.mark.parametrize("ptype", list(ProjectType))
def test_every_project_type_has_all_six_pillars(ptype):
    covered = {d.category for d in decisions_for(ptype)}
    assert covered == set(Category)


@pytest.mark.parametrize("ptype", list(ProjectType))
def test_labels_are_unique_within_a_checklist(ptype):
    # Gemini reuses labels, and the verifier/questions map by label: duplicates would be ambiguous.
    labels = [d.label for d in decisions_for(ptype)]
    assert len(labels) == len(set(labels))


def test_general_is_just_the_common_decisions():
    assert decisions_for(ProjectType.GENERAL) == COMMON


def test_type_specific_decisions_appear_only_for_their_type():
    assert "Domain and hosting" in [d.label for d in decisions_for(ProjectType.WEBSITE)]
    assert "Domain and hosting" not in [d.label for d in decisions_for(ProjectType.DESIGN)]
    assert "File formats" in [d.label for d in decisions_for(ProjectType.DESIGN)]
    assert "Platforms" in [d.label for d in decisions_for(ProjectType.MOBILE_APP)]


def test_formatted_rubric_lists_every_decision_under_its_pillar():
    text = format_rubric(ProjectType.WEBSITE)
    for d in decisions_for(ProjectType.WEBSITE):
        assert f"- {d.label}:" in text
    assert "TIMELINE (category: timeline)" in text


def test_pillars_appear_in_the_documented_order():
    text = format_rubric(ProjectType.GENERAL)
    positions = [text.index(CATEGORY_TITLES[c]) for c in CATEGORY_ORDER]
    assert positions == sorted(positions)