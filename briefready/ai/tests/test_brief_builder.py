"""Tests for ai/brief_builder.py   (pytest ai/tests/test_brief_builder.py -v)"""

from ai.brief_builder import CHECKLIST_CATEGORIES, build_brief
from ai.rubric import CATEGORY_ORDER, decisions_for
from ai.schemas import TO_BE_CONFIRMED, Category, ExtractedItem, ItemStatus, Polarity, ProjectType
from ai.verifier import fill_uncovered_decisions, verify_items

TEXT = "Need a logo ASAP for my cafe 'Brew Bros'. Also a poster."
C, U, M = ItemStatus.CONFIRMED, ItemStatus.UNCLEAR, ItemStatus.MISSING


def ex(cat, label, status, quote=None, reason=None):
    return ExtractedItem(category=cat, label=label, status=status, exact_quote=quote, reason=reason)


def build(items, ptype=ProjectType.DESIGN):
    r = verify_items(TEXT, items)
    fill_uncovered_decisions(r, ptype)
    brief, checklist = build_brief(r, ptype)
    return r, brief, checklist


BASIC = [
    ex(Category.DELIVERABLES, "Type of deliverable", C, "a logo"),
    ex(Category.IDENTITY, "Client / brand name", C, "my cafe 'Brew Bros'"),
    ex(Category.TIMELINE, "Launch / delivery date", U, "ASAP", "No date."),
]


def test_one_row_per_checklist_decision():
    _, brief, _ = build(BASIC)
    assert [f.label for f in brief.values()][:len(decisions_for(ProjectType.DESIGN))] == [d.label for d in
        sorted(decisions_for(ProjectType.DESIGN), key=lambda d: CATEGORY_ORDER.index(d.category))]


def test_confirmed_row_shows_the_clients_own_words():
    _, brief, _ = build(BASIC)
    assert brief["client_brand_name"].value == "my cafe 'Brew Bros'"
    assert brief["client_brand_name"].status == C


def test_every_non_confirmed_row_says_to_be_confirmed():
    _, brief, _ = build(BASIC)
    for field in brief.values():
        if field.status != C:
            assert field.value == TO_BE_CONFIRMED


def test_every_confirmed_value_really_appears_in_the_message():
    _, brief, _ = build(BASIC)
    for field in brief.values():
        if field.status == C:
            for part in field.value.split("; "):
                assert part in TEXT


def test_unclear_row_links_to_its_audit_item():
    r, brief, _ = build(BASIC)
    row = brief["launch_delivery_date"]
    assert row.status == U and row.item_id == r.unclear[0].id


def test_gap_rows_are_missing_and_linked():
    _, brief, _ = build(BASIC)
    row = brief["file_formats"]
    assert row.status == M and row.item_id is not None


def test_keys_are_unique_stable_slugs():
    _, brief, _ = build(BASIC)
    assert "revisions_and_done_criteria" in brief
    assert all(k == k.lower() and " " not in k for k in brief)


def test_rows_are_grouped_by_pillar_in_order():
    _, brief, _ = build(BASIC)
    positions = [CATEGORY_ORDER.index(f.category) for f in brief.values()]
    assert positions == sorted(positions)


def test_extra_confirmed_fact_gets_its_own_row_in_its_pillar():
    items = BASIC + [ex(Category.DELIVERABLES, "Second item", C, "a poster")]
    _, brief, _ = build(items)
    assert brief["second_item"].value == "a poster" and brief["second_item"].category == Category.DELIVERABLES
    keys = list(brief)
    # inserted after the last DELIVERABLES checklist row, before the next pillar starts
    assert keys.index("second_item") < keys.index("core_features") if "core_features" in brief else True


def test_two_confirmed_items_with_one_label_are_joined_without_duplicates():
    items = [ex(Category.DELIVERABLES, "Type of deliverable", C, "a logo"),
             ex(Category.DELIVERABLES, "Type of deliverable", C, "a poster"),
             ex(Category.DELIVERABLES, "Type of deliverable", C, "a logo")]
    _, brief, _ = build(items)
    assert brief["type_of_deliverable"].value == "a logo; a poster"


def test_mixed_confirmed_and_unclear_row_stays_open():
    items = [ex(Category.DELIVERABLES, "Type of deliverable", C, "a logo"),
             ex(Category.DELIVERABLES, "Type of deliverable", U, "poster", "Which size?")]
    _, brief, _ = build(items)
    assert brief["type_of_deliverable"].status == U and brief["type_of_deliverable"].value == TO_BE_CONFIRMED


def test_checklist_contains_only_confirmed_deliverables_and_features():
    items = BASIC + [ex(Category.FUNCTIONAL_SCOPE, "Core features", C, "a poster")]
    r, _, checklist = build(items)
    assert [c.text for c in checklist] == ["Type of deliverable: a logo", "Core features: a poster"]
    assert [c.id for c in checklist] == ["k1", "k2"]
    confirmed_ids = {i.id for i in r.confirmed if i.category in CHECKLIST_CATEGORIES}
    assert {c.item_id for c in checklist} == confirmed_ids        # the identity item is NOT a deliverable
    assert all(not c.done for c in checklist)


def test_empty_extraction_gives_an_all_to_be_confirmed_brief_and_empty_checklist():
    _, brief, checklist = build([])
    assert all(f.value == TO_BE_CONFIRMED and f.status == M for f in brief.values())
    assert checklist == []

def test_an_excluded_item_shows_in_the_brief_but_never_on_the_checklist():
    text = "Need a logo. No need for a business card."
    from ai.verifier import fill_uncovered_decisions, verify_items
    items = [ex(Category.DELIVERABLES, "Type of deliverable", C, "a logo"),
             ExtractedItem(category=Category.DELIVERABLES, label="Business card", status=C,
                           exact_quote="No need for a business card", polarity=Polarity.EXCLUDED)]
    r = verify_items(text, items)
    fill_uncovered_decisions(r, ProjectType.DESIGN)
    brief, checklist = build_brief(r, ProjectType.DESIGN)
    assert brief["business_card"].value == "No need for a business card"      # the decision is on record
    assert [c.text for c in checklist] == ["Type of deliverable: a logo"]      # ...but it is not something to build