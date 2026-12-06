"""
ai/scoring.py  -  the Brief Readiness Score (0-100) and risk level

Owner: Sneha

Computed in PLAIN CODE from the verified items, never by the LLM, so the same audit always
gives the same number and we can explain every point of it to a judge.

THE FORMULA (one sentence for the PDF):
    Each of the six areas is scored by how many of its decisions the client confirmed
    (an unclear mention earns a quarter point, a missing decision earns none); the areas
    are then combined using weights that reflect how much each one changes a quote.

    area_credit = (confirmed + 0.25 x unclear) / (confirmed + unclear + missing)
    score       = sum(weight x area_credit) / sum(weights) x 100

    - An area with no items at all gets zero credit: nothing was confirmed there.
    - Unverified items (AI claims whose quote was not found) are IGNORED: they prove nothing.

RISK LEVELS (these are the thresholds the frontend badge needs):
    score <  50  -> high    ("high scope-creep risk": several key decisions still open)
    50 to 74     -> medium
    score >= 75  -> low
"""

from ai.schemas import Category, Item, Readiness, RiskLevel

# How much each area changes a quote. They add up to 100 so a weight reads as "points of the score".
CATEGORY_WEIGHTS: dict[Category, int] = {
    Category.IDENTITY: 5,           # knowing who the client is rarely changes the price
    Category.DELIVERABLES: 20,
    Category.FUNCTIONAL_SCOPE: 25,  # features and how they work: the biggest driver of effort
    Category.TIMELINE: 20,
    Category.BUDGET: 15,
    Category.ASSETS_HOSTING: 15,    # content and hosting: the classic cause of late projects
}

# An unclear mention ("clean", "before Diwali") is a hint, not a decision.
UNCLEAR_CREDIT = 0.25

HIGH_RISK_BELOW = 50
LOW_RISK_FROM = 75


def risk_level_for(score: int) -> RiskLevel:
    if score < HIGH_RISK_BELOW:
        return RiskLevel.HIGH
    if score < LOW_RISK_FROM:
        return RiskLevel.MEDIUM
    return RiskLevel.LOW


def compute_readiness(confirmed: list[Item], unclear: list[Item], missing: list[Item]) -> Readiness:
    """Score the audit. Pass VerificationResult.confirmed / .unclear / .missing (unverified are deliberately not an input)."""
    total_weight = sum(CATEGORY_WEIGHTS.values())
    earned = 0.0

    for category, weight in CATEGORY_WEIGHTS.items():
        c = sum(1 for i in confirmed if i.category == category)
        u = sum(1 for i in unclear if i.category == category)
        m = sum(1 for i in missing if i.category == category)
        decisions = c + u + m
        if decisions:
            earned += weight * (c + UNCLEAR_CREDIT * u) / decisions

    score = round(earned / total_weight * 100)
    return Readiness(
        score=score,
        risk_level=risk_level_for(score),
        open_decisions=len(unclear) + len(missing),
    )