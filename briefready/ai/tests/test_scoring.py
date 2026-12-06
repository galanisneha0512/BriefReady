"""Tests for ai/scoring.py   (run from repo root: pytest ai/tests/test_scoring.py -v)"""

import pytest

from ai.schemas import Category, ExtractedItem, ItemStatus, RiskLevel
from ai.scoring import (
    CATEGORY_WEIGHTS, HIGH_RISK_BELOW, LOW_RISK_FROM, UNCLEAR_CREDIT, compute_readiness, risk_level_for,
)
from ai.verifier import verify_items

TEXT = "alpha beta gamma delta epsilon zeta"      # words used as ready-made quotes


def audit(*specs):
    """specs: (category, status, quote-or-None). Runs the REAL verifier so Items are genuine."""
    items = [ExtractedItem(category=c, label=f"item{n}", status=s, exact_quote=q)
             for n, (c, s, q) in enumerate(specs)]
    r = verify_items(TEXT, items)
    return compute_readiness(r.confirmed, r.unclear, r.missing)


C, U, M = ItemStatus.CONFIRMED, ItemStatus.UNCLEAR, ItemStatus.MISSING


def test_weights_add_up_to_100_and_cover_every_pillar():
    assert sum(CATEGORY_WEIGHTS.values()) == 100
    assert set(CATEGORY_WEIGHTS) == set(Category)


def test_nothing_found_is_zero_and_high_risk():
    r = compute_readiness([], [], [])
    assert (r.score, r.risk_level, r.open_decisions) == (0, RiskLevel.HIGH, 0)


def test_everything_confirmed_in_every_pillar_is_100_and_low_risk():
    r = audit(*[(cat, C, w) for cat, w in zip(Category, ["alpha", "beta", "gamma", "delta", "epsilon", "zeta"])])
    assert r.score == 100 and r.risk_level == RiskLevel.LOW and r.open_decisions == 0


def test_all_missing_is_zero():
    assert audit((Category.BUDGET, M, None), (Category.TIMELINE, M, None)).score == 0


def test_confirmed_beats_unclear_beats_missing():
    confirmed = audit((Category.BUDGET, C, "alpha")).score
    unclear = audit((Category.BUDGET, U, "alpha")).score
    missing = audit((Category.BUDGET, M, None)).score
    assert confirmed > unclear > missing == 0


def test_unclear_earns_a_quarter_of_a_confirmed_item():
    # Budget alone: weight 15 of 100 -> confirmed = 15 points, unclear = 15 * 0.25 = 3.75 -> 4
    assert audit((Category.BUDGET, C, "alpha")).score == 15
    assert audit((Category.BUDGET, U, "alpha")).score == round(15 * UNCLEAR_CREDIT)


def test_confirming_one_more_item_never_lowers_the_score():
    before = audit((Category.TIMELINE, U, "alpha"), (Category.BUDGET, M, None))
    after = audit((Category.TIMELINE, C, "alpha"), (Category.BUDGET, M, None))
    assert after.score >= before.score


def test_unverified_claims_are_ignored():
    # A fabricated "confirmed" quote must not raise the score.
    base = audit((Category.BUDGET, M, None))
    with_fake = audit((Category.BUDGET, M, None), (Category.TIMELINE, C, "this was never said"))
    assert with_fake.score == base.score == 0


def test_open_decisions_counts_unclear_plus_missing_only():
    r = audit((Category.BUDGET, C, "alpha"), (Category.TIMELINE, U, "beta"), (Category.TIMELINE, M, None))
    assert r.open_decisions == 2


@pytest.mark.parametrize("score,level", [
    (0, RiskLevel.HIGH), (HIGH_RISK_BELOW - 1, RiskLevel.HIGH),
    (HIGH_RISK_BELOW, RiskLevel.MEDIUM), (LOW_RISK_FROM - 1, RiskLevel.MEDIUM),
    (LOW_RISK_FROM, RiskLevel.LOW), (100, RiskLevel.LOW),
])
def test_risk_thresholds(score, level):
    assert risk_level_for(score) == level


def test_sweet_crumbs_demo_audit_is_high_risk():
    # Same shape as frontend/src/mocks/analyzeResponse.json: 5 confirmed, 4 unclear, 5 missing.
    cats = Category
    confirmed = [(cats.IDENTITY, C, "alpha"), (cats.DELIVERABLES, C, "beta"), (cats.FUNCTIONAL_SCOPE, C, "gamma"),
                 (cats.FUNCTIONAL_SCOPE, C, "delta"), (cats.FUNCTIONAL_SCOPE, C, "epsilon")]
    unclear = [(cats.DELIVERABLES, U, "zeta"), (cats.FUNCTIONAL_SCOPE, U, "alpha beta"),
               (cats.TIMELINE, U, "beta gamma"), (cats.BUDGET, U, "gamma delta")]
    missing = [(cats.DELIVERABLES, M, None), (cats.ASSETS_HOSTING, M, None), (cats.ASSETS_HOSTING, M, None),
               (cats.FUNCTIONAL_SCOPE, M, None), (cats.DELIVERABLES, M, None)]
    r = audit(*confirmed, *unclear, *missing)
    assert r.risk_level == RiskLevel.HIGH and r.open_decisions == 9