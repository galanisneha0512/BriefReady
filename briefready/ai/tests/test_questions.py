"""Tests for ai/questions.py   (pytest ai/tests/test_questions.py -v)"""

from ai.questions import MAX_QUESTIONS, MIN_QUESTIONS, build_questions
from ai.schemas import Category, ExtractedItem, ExtractedQuestion, ItemStatus, ProjectType
from ai.verifier import fill_uncovered_decisions, verify_items

TEXT = "Need a logo ASAP for my cafe 'Brew Bros'."
C, U, M = ItemStatus.CONFIRMED, ItemStatus.UNCLEAR, ItemStatus.MISSING


def audit(extra_items=()):
    items = [ExtractedItem(category=Category.DELIVERABLES, label="Type of deliverable", status=C, exact_quote="a logo"),
             ExtractedItem(category=Category.TIMELINE, label="Launch / delivery date", status=U, exact_quote="ASAP"),
             ExtractedItem(category=Category.BUDGET, label="Budget range", status=M),
             *extra_items]
    r = verify_items(TEXT, items)
    fill_uncovered_decisions(r, ProjectType.GENERAL)
    return r


def q(text, priority, label=None):
    return ExtractedQuestion(text=text, priority=priority, about_label=label)


def test_questions_are_sorted_numbered_and_linked():
    r = audit()
    out = build_questions([q("Budget?", 2, "Budget range"), q("Date?", 1, "Launch / delivery date")], r)
    assert [x.text for x in out][:2] == ["Date?", "Budget?"]
    assert [x.priority for x in out] == list(range(1, len(out) + 1))
    assert [x.id for x in out] == [f"q{n}" for n in range(1, len(out) + 1)]
    assert out[0].item_id == r.unclear[0].id
    assert out[1].item_id == next(i.id for i in r.missing if i.label == "Budget range")


def test_question_about_a_confirmed_item_is_dropped():
    out = build_questions([q("Do you want a logo?", 1, "Type of deliverable"), q("Budget?", 2, "Budget range")], audit())
    assert "Do you want a logo?" not in [x.text for x in out]


def test_duplicates_blank_and_overlong_questions_are_dropped():
    out = build_questions([q("Budget?", 1, "Budget range"), q("  budget?  ", 2, "Budget range"),
                           q("   ", 3), q("x" * 400, 4)], audit())
    texts = [x.text for x in out]
    assert texts.count("Budget?") == 1 and "" not in texts and not any(len(t) > 300 for t in texts)


def test_only_one_question_per_item():
    out = build_questions([q("Budget range?", 1, "Budget range"), q("What can you spend?", 2, "Budget range")], audit())
    assert sum(1 for x in out if x.item_id and "budget" in x.text.lower()) == 1


def test_never_more_than_five_questions():
    r = audit()
    many = [q(f"Question {n}?", 1 + n % 5, m.label) for n, m in enumerate(r.missing)]
    assert len(build_questions(many, r)) == MAX_QUESTIONS


def test_nonsense_priorities_are_clamped_not_rejected():
    out = build_questions([q("Late?", 99, "Budget range"), q("First?", -4, "Launch / delivery date")], audit())
    assert out[0].text == "First?"


def test_too_few_questions_are_topped_up_with_templated_ones():
    r = audit()
    out = build_questions([], r)                                    # Gemini returned nothing
    assert len(out) == MIN_QUESTIONS
    assert all(x.item_id for x in out)
    # templated text for an unclear item quotes the client's own words
    unclear_q = next((x for x in out if x.item_id == r.unclear[0].id), None)
    assert unclear_q is None or '"ASAP"' in unclear_q.text


def test_topped_up_questions_favour_the_most_important_pillars():
    r = audit()
    out = build_questions([], r)
    linked = {i.id: i for i in r.unclear + r.missing}
    first = linked[out[0].item_id]
    assert first.category == Category.FUNCTIONAL_SCOPE               # weight 25 = highest


def test_unmatched_label_is_kept_without_a_link():
    out = build_questions([q("Anything else?", 1, "Some label Gemini invented")], audit())
    assert out[0].text == "Anything else?" and out[0].item_id is None


def test_no_open_items_means_no_invented_questions():
    r = verify_items(TEXT, [ExtractedItem(category=Category.DELIVERABLES, label="Type of deliverable", status=C, exact_quote="a logo")])
    assert build_questions([], r) == []