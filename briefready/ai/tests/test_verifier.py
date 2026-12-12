"""
Tests for ai/verifier.py  -  the anti-hallucination guardrail.
Run from the repo root:  pytest ai/tests/test_verifier.py -v

If a test here fails, a fabricated quote could reach the user as "evidence".
Treat these as the most important tests in the AI module.
"""

import pytest

from ai.normalizer import normalize_text
from ai.schemas import AnalysisResult, Category, ExtractedItem, ItemStatus, Polarity, ProjectType, Readiness, RiskLevel
from ai.verifier import (
    MIN_QUOTE_CHARS, REASON_NO_QUOTE, REASON_QUOTE_NOT_FOUND, find_quote, verify_items,
)

# The Sweet Crumbs message from the Round 1 PDF (already in normalised form).
SWEET = ("Hey! Need a clean, mobile-friendly website for my bakery 'Sweet Crumbs' before Diwali. "
         "Customers should be able to see our menu and order cakes easily. Keep it simple and "
         "budget-friendly. Let me know how fast we can launch!")


# ---------- find_quote: accepting real quotes -----------------------------------

def test_exact_quote_gets_correct_offsets():
    m = find_quote(SWEET, "before Diwali")
    assert m is not None and m.exact
    assert SWEET[m.start:m.end] == "before Diwali" == m.text


def test_offsets_are_end_exclusive():
    m = find_quote("abc def ghi", "def")
    assert (m.start, m.end) == (4, 7)


def test_quote_with_different_case_matches_but_returns_the_real_text():
    m = find_quote(SWEET, "BEFORE DIWALI")
    assert m is not None and not m.exact
    assert m.text == "before Diwali"                 # the CLIENT's words, not the AI's casing


def test_quote_spanning_a_line_break_matches_when_ai_used_a_space():
    text = "Need a shop.\nBudget is tight."
    m = find_quote(text, "a shop. Budget")
    assert m is not None and text[m.start:m.end] == "a shop.\nBudget"


def test_curly_quotes_in_the_ai_quote_still_match_straight_quotes_in_text():
    m = find_quote(SWEET, "my bakery \u2018Sweet Crumbs\u2019")
    assert m is not None and m.text == "my bakery 'Sweet Crumbs'"


def test_quote_with_extra_spaces_matches():
    assert find_quote(SWEET, "  order   cakes  easily ") is not None


def test_hindi_and_emoji_quotes_work():
    text = "मुझे एक वेबसाइट चाहिए \U0001F64F jaldi"
    m = find_quote(text, "एक वेबसाइट चाहिए")
    assert m is not None and text[m.start:m.end] == "एक वेबसाइट चाहिए"


# ---------- find_quote: rejecting fakes ------------------------------------------

def test_invented_quote_is_rejected():
    assert find_quote(SWEET, "wants an online payment gateway") is None


def test_paraphrase_is_rejected():
    assert find_quote(SWEET, "launch quickly") is None        # client wrote "how fast we can launch"


def test_reordered_words_are_rejected():
    assert find_quote(SWEET, "Diwali before") is None


def test_two_fragments_joined_with_ellipsis_are_rejected():
    assert find_quote(SWEET, "clean ... budget-friendly") is None


def test_quote_inside_a_longer_word_is_rejected():
    assert find_quote("We want to reorder stock", "order") is None


def test_quote_that_ends_mid_word_is_rejected():
    assert find_quote("Customers love it", "Customer") is None


def test_very_short_quotes_are_rejected():
    assert find_quote(SWEET, "a") is None
    assert MIN_QUOTE_CHARS == 2


@pytest.mark.parametrize("bad", [None, "", "   "])
def test_empty_quotes_are_rejected(bad):
    assert find_quote(SWEET, bad) is None


def test_regex_special_characters_in_a_quote_are_treated_as_plain_text():
    text = "Budget is 5k (approx.) + GST?"
    assert find_quote(text, "5k (approx.) + GST?") is not None
    assert find_quote(text, ".*") is None                     # must NOT act as a wildcard


# ---------- verify_items: sorting into buckets -----------------------------------

def _ex(status, label, quote=None, reason=None, cat=Category.DELIVERABLES):
    return ExtractedItem(category=cat, label=label, status=status, exact_quote=quote, reason=reason)


def test_items_are_sorted_into_buckets_with_ids_and_reading_order():
    items = [
        _ex(ItemStatus.UNCLEAR, "Launch date", "before Diwali", "No real date"),
        _ex(ItemStatus.CONFIRMED, "Order cakes", "order cakes"),
        _ex(ItemStatus.CONFIRMED, "Website", "website"),                 # appears EARLIER in the text
        _ex(ItemStatus.MISSING, "Domain and hosting", reason="Someone must pay for it"),
    ]
    r = verify_items(SWEET, items)

    assert [i.label for i in r.confirmed] == ["Website", "Order cakes"]   # text order, not AI order
    assert [i.id for i in r.confirmed] == ["c1", "c2"]
    assert [i.id for i in r.unclear] == ["u1"]
    assert [i.id for i in r.missing] == ["m1"]
    assert r.unverified == []


def test_every_verified_item_points_at_its_real_words():
    items = [_ex(ItemStatus.CONFIRMED, "Menu", "see our menu"),
             _ex(ItemStatus.UNCLEAR, "Design", "CLEAN")]                 # AI shouted; client did not
    r = verify_items(SWEET, items)
    for it in r.confirmed + r.unclear:
        assert it.verified and SWEET[it.start:it.end] == it.exact_quote
    assert r.unclear[0].exact_quote == "clean"                           # replaced by the real text


def test_fabricated_claim_goes_to_unverified_and_keeps_its_claimed_status():
    r = verify_items(SWEET, [_ex(ItemStatus.CONFIRMED, "Payments", "accept UPI payments")])
    assert r.confirmed == [] and len(r.unverified) == 1
    bad = r.unverified[0]
    assert bad.id == "x1" and bad.status == ItemStatus.CONFIRMED and not bad.verified
    assert bad.start is None and bad.end is None
    assert bad.reason == REASON_QUOTE_NOT_FOUND


def test_confirmed_item_with_no_quote_is_unverified_not_trusted():
    r = verify_items(SWEET, [_ex(ItemStatus.CONFIRMED, "Payments", None)])
    assert r.confirmed == [] and r.unverified[0].reason == REASON_NO_QUOTE


def test_quote_attached_to_a_missing_item_is_discarded():
    r = verify_items(SWEET, [_ex(ItemStatus.MISSING, "Budget", "budget-friendly")])
    assert r.missing[0].exact_quote is None and not r.missing[0].verified


def test_blank_label_gets_a_placeholder():
    r = verify_items(SWEET, [_ex(ItemStatus.CONFIRMED, "   ", "website")])
    assert r.confirmed[0].label == "Untitled item"


def test_empty_input_gives_empty_result():
    r = verify_items(SWEET, [])
    assert (r.confirmed, r.unclear, r.missing, r.unverified) == ([], [], [], [])


def test_verification_output_fits_the_api_contract():
    # Building an AnalysisResult re-runs the strict contract validators from schemas.py.
    items = [_ex(ItemStatus.CONFIRMED, "Website", "website"),
             _ex(ItemStatus.UNCLEAR, "Budget", "budget-friendly"),
             _ex(ItemStatus.MISSING, "Pages"),
             _ex(ItemStatus.CONFIRMED, "Fake", "this was never said")]
    r = verify_items(SWEET, items)
    AnalysisResult(
        raw_text=SWEET, project_type=ProjectType.WEBSITE,
        readiness=Readiness(score=50, risk_level=RiskLevel.MEDIUM, open_decisions=2),
        confirmed_items=r.confirmed, unclear_items=r.unclear,
        missing_items=r.missing, unverified_items=r.unverified,
    )


# ---------- normaliser + verifier working together --------------------------------

def test_quote_from_the_original_curly_paste_verifies_against_normalised_text():
    pasted = "Need a site for \u2018PureLeaf\u2019\u00a0in   Mumbai"       # what WhatsApp really gives you
    raw_text = normalize_text(pasted)
    m = find_quote(raw_text, "\u2018PureLeaf\u2019 in Mumbai")             # what Gemini might echo back
    assert m is not None and raw_text[m.start:m.end] == "'PureLeaf' in Mumbai"

# ---------- Round 3: word boundaries must understand Devanagari vowel signs ---------------------

MARATHI = "\u092e\u093e\u091d\u094d\u092f\u093e \u0926\u0941\u0915\u093e\u0928\u093e\u0938\u093e\u0920\u0940 \u090f\u0915 app \u0939\u0935\u0902 \u0906\u0939\u0947"   # "for my shop, I want an app"
SHOP_STEM = "\u0926\u0941\u0915\u093e\u0928"               # dukan   (ends BEFORE the vowel sign)
SHOP_MID = "\u0926\u0941\u0915\u093e\u0928\u093e"          # dukana  (ends before a letter)
SHOP_FULL = "\u0926\u0941\u0915\u093e\u0928\u093e\u0938\u093e\u0920\u0940"


def test_quote_cut_before_a_vowel_sign_is_rejected():
    # The bug: the stem used to match because the vowel sign after it was not counted as part of the word.
    assert find_quote(MARATHI, SHOP_STEM) is None


def test_quote_cut_mid_word_between_letters_is_rejected():
    assert find_quote(MARATHI, SHOP_MID) is None


def test_whole_devanagari_word_still_matches():
    m = find_quote(MARATHI, SHOP_FULL)
    assert m is not None and MARATHI[m.start:m.end] == SHOP_FULL


def test_quote_starting_mid_word_in_devanagari_is_rejected():
    assert find_quote("\u0905" + SHOP_FULL, SHOP_FULL) is None


def test_rejected_match_does_not_hide_a_later_valid_one():
    # "aab" first appears inside "aaab" (rejected: starts mid-word); the valid one comes later.
    m = find_quote("aaab aab", "aab")
    assert m is not None and (m.start, m.end) == (5, 8)


def test_overlapping_candidate_is_found_after_a_rejected_one():
    m = find_quote("xaa aa", "aa")
    assert m is not None and m.start == 4


def test_polarity_is_carried_through_verification():
    items = [ExtractedItem(category=Category.FUNCTIONAL_SCOPE, label="Payments", status=ItemStatus.CONFIRMED,
                           exact_quote="no online payment", polarity=Polarity.EXCLUDED)]
    r = verify_items("We want a site with no online payment.", items)
    assert r.confirmed[0].polarity == Polarity.EXCLUDED


def test_a_missing_item_is_forced_back_to_included():
    items = [ExtractedItem(category=Category.BUDGET, label="Budget range", status=ItemStatus.MISSING,
                           polarity=Polarity.EXCLUDED)]          # a confused model reply
    assert verify_items("anything", items).missing[0].polarity == Polarity.INCLUDED