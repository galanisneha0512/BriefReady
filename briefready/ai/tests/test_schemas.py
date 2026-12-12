"""
Tests for ai/schemas.py.
Run from the repo root:  pytest ai/tests/test_schemas.py -v

These tests PROVE the contract guarantees: if someone later loosens a validator,
a test here fails before the frontend ever sees a broken response.
"""

import pytest
from pydantic import ValidationError

from ai.schemas import (
    TO_BE_CONFIRMED, AnalysisResult, AnalyzeRequest, BriefField, Category,
    ExtractionResult, Item, ItemStatus, NormalizationReport, Polarity, ProjectType, Readiness, RiskLevel,
)

RAW = "Need a logo ASAP"


def _readiness() -> Readiness:
    return Readiness(score=40, risk_level=RiskLevel.HIGH, open_decisions=3)


# ---------- Item rules -------------------------------------------------------

def test_verified_item_with_offsets_is_valid():
    it = Item(id="c1", category=Category.DELIVERABLES, label="Logo",
              status=ItemStatus.CONFIRMED, exact_quote="a logo", start=5, end=11, verified=True)
    assert it.verified


def test_verified_item_without_offsets_is_rejected():
    with pytest.raises(ValidationError):
        Item(id="c1", category=Category.DELIVERABLES, label="Logo",
             status=ItemStatus.CONFIRMED, exact_quote="a logo", verified=True)


def test_offsets_on_unverified_item_are_rejected():
    # Highlighting text we could not prove the client wrote = the bug we exist to prevent.
    with pytest.raises(ValidationError):
        Item(id="c1", category=Category.DELIVERABLES, label="Logo",
             status=ItemStatus.CONFIRMED, exact_quote="a logo", start=5, end=11, verified=False)


def test_missing_item_cannot_carry_a_quote():
    with pytest.raises(ValidationError):
        Item(id="m1", category=Category.BUDGET, label="Budget",
             status=ItemStatus.MISSING, exact_quote="cheap")


# ---------- BriefField: "never invent" ---------------------------------------

def test_unclear_field_must_say_to_be_confirmed():
    with pytest.raises(ValidationError):
        BriefField(label="Launch date", category=Category.TIMELINE, value="2 weeks", status=ItemStatus.UNCLEAR)   # an invented default


def test_unclear_field_ok_with_placeholder():
    assert BriefField(label="Launch date", category=Category.TIMELINE, value=TO_BE_CONFIRMED, status=ItemStatus.UNCLEAR)


def test_human_edit_may_fill_an_unclear_field():
    assert BriefField(label="Launch date", category=Category.TIMELINE, value="14 Nov 2026", status=ItemStatus.UNCLEAR, edited=True)


# ---------- AnalysisResult bucket rules --------------------------------------

def test_unverified_item_cannot_sit_in_confirmed_list():
    bad = Item(id="c1", category=Category.DELIVERABLES, label="Logo",
               status=ItemStatus.CONFIRMED, exact_quote="made up", verified=False)
    with pytest.raises(ValidationError):
        AnalysisResult(raw_text=RAW, project_type=ProjectType.DESIGN,
                       readiness=_readiness(), confirmed_items=[bad])


def test_unverified_item_is_allowed_in_unverified_list():
    ok = Item(id="x1", category=Category.DELIVERABLES, label="Logo",
              status=ItemStatus.CONFIRMED, exact_quote="made up", verified=False)
    res = AnalysisResult(raw_text=RAW, project_type=ProjectType.DESIGN,
                         readiness=_readiness(), unverified_items=[ok])
    assert len(res.unverified_items) == 1


# ---------- Request validation -----------------------------------------------

def test_request_is_trimmed_and_defaults_to_general():
    req = AnalyzeRequest(raw_text="   hello   ")
    assert req.raw_text == "hello" and req.project_type == ProjectType.GENERAL


def test_empty_request_rejected():
    with pytest.raises(ValidationError):
        AnalyzeRequest(raw_text="    ")


def test_too_long_request_rejected():
    with pytest.raises(ValidationError):
        AnalyzeRequest(raw_text="a" * 5001)


# ---------- Gemini layer is lenient ------------------------------------------

def test_gemini_layer_accepts_sloppy_output():
    # A confirmed item with NO quote must still parse; the verifier will flag it later.
    data = {"items": [{"category": "timeline", "label": "Launch", "status": "confirmed"}],
            "questions": []}
    assert ExtractionResult.model_validate(data).items[0].exact_quote is None


def test_gemini_schema_generates():
    # Gemini receives this JSON schema; make sure it builds without error.
    schema = ExtractionResult.model_json_schema()
    assert "items" in schema["properties"]

# ---------- Round 3: polarity (exclusions) and the normalisation report -------------------------

def test_items_default_to_included():
    it = Item(id="c1", category=Category.DELIVERABLES, label="Logo", status=ItemStatus.CONFIRMED,
              exact_quote="a logo", start=0, end=6, verified=True)
    assert it.polarity == Polarity.INCLUDED


def test_an_excluded_item_is_valid_when_the_client_said_it():
    it = Item(id="c1", category=Category.FUNCTIONAL_SCOPE, label="Payments", status=ItemStatus.CONFIRMED,
              exact_quote="no online payment", start=0, end=17, verified=True, polarity=Polarity.EXCLUDED)
    assert it.polarity == Polarity.EXCLUDED


def test_a_missing_item_cannot_be_excluded():
    with pytest.raises(ValidationError):
        Item(id="m1", category=Category.BUDGET, label="Budget", status=ItemStatus.MISSING, polarity=Polarity.EXCLUDED)


def test_gemini_layer_defaults_polarity_to_included_when_the_model_omits_it():
    data = {"items": [{"category": "timeline", "label": "Launch", "status": "confirmed", "exact_quote": "x"}],
            "questions": []}
    assert ExtractionResult.model_validate(data).items[0].polarity == Polarity.INCLUDED


def test_analysis_result_accepts_a_normalisation_report():
    res = AnalysisResult(raw_text="hi", project_type=ProjectType.GENERAL, readiness=_readiness(),
                         normalization=NormalizationReport(changed=False))
    assert res.normalization.changed is False