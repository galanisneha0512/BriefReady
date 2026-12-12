"""
ai/schemas.py  -  THE API CONTRACT (Pydantic models)

Owner: Sneha

Everything in the project talks in these shapes:
    Gemini  ->  ai (verifier, builder)  ->  backend (FastAPI + MongoDB)  ->  frontend

The file has TWO LAYERS on purpose:

  Layer 1  "Extracted*"   What GEMINI is asked to return.
                          Deliberately LENIENT: the model's output is untrusted, so we
                          accept it as-is and let the verifier (verifier.py) judge it.
                          If we were strict here, one sloppy quote would crash the
                          whole request instead of simply being flagged as unverified.

  Layer 2  "Item", "Brief" ...   What the API returns to the frontend.
                          Deliberately STRICT: validators below enforce the guarantees
                          in docs/API_CONTRACT.md, so a broken result can never be
                          built (e.g. a "verified" item with no highlight offsets).

If you change a model here, update docs/API_CONTRACT.md and
frontend/src/mocks/analyzeResponse.json in the same pull request.
"""

from datetime import datetime
from enum import Enum
from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints, model_validator

# ----------------------------------------------------------------------------
# Constants shared by the whole project
# ----------------------------------------------------------------------------

# The ONLY value allowed for any brief field the client did not clearly state.
# Using one constant means the frontend can style it ("To be confirmed" in grey)
# by simple string comparison, and nobody types a slightly different variant.
TO_BE_CONFIRMED = "To be confirmed"

# Longest pasted message we accept (matches docs/API_CONTRACT.md).
MAX_RAW_TEXT_CHARS = 5000


# ----------------------------------------------------------------------------
# Enums  (str-based so they serialise to plain JSON strings like "confirmed")
# ----------------------------------------------------------------------------

class ProjectType(str, Enum):
    """What the user selects on the Home page (Stage 1)."""
    WEBSITE = "website"
    MOBILE_APP = "mobile_app"
    DESIGN = "design"
    GENERAL = "general"


class Category(str, Enum):
    """The six rubric pillars from the Round 1 plan (Stage 2)."""
    IDENTITY = "identity"
    DELIVERABLES = "deliverables"
    FUNCTIONAL_SCOPE = "functional_scope"
    TIMELINE = "timeline"
    BUDGET = "budget"
    ASSETS_HOSTING = "assets_hosting"


class ItemStatus(str, Enum):
    """The three buckets that are the backbone of the product."""
    CONFIRMED = "confirmed"   # stated specifically enough that two builders read it the same way
    UNCLEAR = "unclear"       # mentioned, but vague ("clean", "ASAP", "before Diwali")
    MISSING = "missing"       # an important decision the message never touches


class Polarity(str, Enum):
    """
    Did the client ask FOR this, or explicitly say they do NOT want it?

    Without this, "no online payment" and "online payment" would both be filed as a confirmed
    'Payments' item, and the checklist would list a feature the client refused. An excluded item
    is still a clear decision (it counts as confirmed) but it is NOT a deliverable.
    """
    INCLUDED = "included"
    EXCLUDED = "excluded"


class RiskLevel(str, Enum):
    """Scope-risk shown next to the readiness score. Thresholds live in scoring.py."""
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


# ============================================================================
# LAYER 1 - WHAT GEMINI RETURNS  (lenient; verified later by verifier.py)
# ============================================================================
# NOTE: these models are passed to Gemini as its responseSchema, so the
# `description=` texts below are instructions the model actually reads.
# Write them like prompt text.

class ExtractedItem(BaseModel):
    """One requirement or project decision found (or found absent) in the message."""

    category: Category = Field(
        description="Which rubric pillar this belongs to."
    )
    label: str = Field(
        description="Short title, at most 6 words, e.g. 'Online ordering' or 'Launch date'."
    )
    status: ItemStatus = Field(
        description=(
            "confirmed = stated specifically; unclear = mentioned but vague or open to "
            "several readings; missing = an important decision for this kind of project "
            "that the message never mentions."
        )
    )
    exact_quote: str | None = Field(
        default=None,
        description=(
            "For confirmed and unclear items: the client's words COPIED CHARACTER FOR "
            "CHARACTER from the message. Never paraphrase, never fix spelling, never "
            "join separate parts. For missing items this MUST be null."
        ),
    )
    polarity: Polarity = Field(
        default=Polarity.INCLUDED,
        description=(
            "excluded ONLY when the client explicitly says they do NOT want something "
            "(for example 'no online payment', 'don't need a logo', 'without login'); the quote must "
            "contain the negation. Use included for everything else, and always for missing items."
        ),
    )
    reason: str | None = Field(
        default=None,
        description=(
            "Unclear: one short sentence on why the wording is risky. "
            "Missing: one short sentence on why the builder needs this decision. "
            "Confirmed: may be null."
        ),
    )


class ExtractedQuestion(BaseModel):
    """One clarifying question for the client (Stage 6)."""

    text: str = Field(
        description="A short, polite, plain-language question a small business owner can answer in one line."
    )
    priority: int = Field(
        description="1 = the answer changes the quote the most. Use 1 to 5."
    )
    about_label: str | None = Field(
        default=None,
        description="The `label` of the unclear/missing item this question resolves.",
    )


class ExtractionResult(BaseModel):
    """The complete JSON object Gemini must return (used as responseSchema)."""

    items: list[ExtractedItem]
    questions: list[ExtractedQuestion]


# ============================================================================
# LAYER 2 - WHAT THE API RETURNS  (strict; enforces the contract guarantees)
# ============================================================================

class Item(BaseModel):
    """An audited item AFTER verification. Lives in confirmed/unclear/missing/unverified lists."""

    id: str = Field(description="Stable within one brief: c1, u2, m3 ...")
    category: Category
    label: str
    status: ItemStatus
    exact_quote: str | None = None
    # Highlight position in Brief.raw_text. `end` is exclusive, so
    # raw_text[start:end] is the highlighted phrase.
    start: int | None = Field(default=None, ge=0)
    end: int | None = Field(default=None, ge=0)
    # True ONLY when verifier.py found the quote in raw_text.
    verified: bool = False
    reason: str | None = None
    # "excluded" = the client explicitly said they do NOT want this (see Polarity).
    polarity: Polarity = Polarity.INCLUDED

    @model_validator(mode="after")
    def _enforce_contract(self) -> "Item":
        # Rule 1: a verified item must be fully highlightable.
        if self.verified:
            if not self.exact_quote:
                raise ValueError("verified item must have an exact_quote")
            if self.start is None or self.end is None or self.end <= self.start:
                raise ValueError("verified item must have valid start/end offsets")
        # Rule 2: offsets without verification would highlight unproven text.
        elif self.start is not None or self.end is not None:
            raise ValueError("offsets are only allowed on verified items")
        # Rule 3: a missing item has, by definition, nothing to quote.
        if self.status == ItemStatus.MISSING and (self.exact_quote is not None or self.verified):
            raise ValueError("missing items must have no quote and cannot be verified")
        # Rule 4: "excluded" is something the client SAID, so a missing item (nothing said) cannot be excluded.
        if self.polarity == Polarity.EXCLUDED and self.status == ItemStatus.MISSING:
            raise ValueError("a missing item cannot be excluded")
        return self


class Readiness(BaseModel):
    """Numbers behind the ReadinessBadge in the UI. Computed in code (scoring.py), never by the LLM."""

    score: int = Field(ge=0, le=100, description="0 = very risky to quote, 100 = ready.")
    risk_level: RiskLevel
    open_decisions: int = Field(ge=0, description="Count of unclear + missing items.")


class BriefField(BaseModel):
    """One line of the editable brief. The dict key in `editable_brief` is a stable slug, e.g. 'launch_delivery_date'."""

    # Display text and grouping for the UI. Without these Palak would have to turn
    # 'launch_delivery_date' back into a heading, and could not group rows by pillar.
    label: str = Field(description="Row title shown to the user, e.g. 'Launch / delivery date'.")
    category: Category = Field(description="Rubric pillar; the UI groups rows under one heading per pillar.")
    value: str
    status: ItemStatus
    item_id: str | None = Field(default=None, description="The audit Item this field came from.")
    # Set to True by the frontend/PATCH once a human types their own value.
    # Without this flag we could not tell "AI invented a value" (forbidden)
    # from "the freelancer filled it in after the client replied" (the whole point).
    edited: bool = False

    @model_validator(mode="after")
    def _never_invent(self) -> "BriefField":
        # THE core promise of the product, enforced in the type itself:
        # an un-edited field that is not confirmed can only say "To be confirmed".
        if not self.edited and self.status != ItemStatus.CONFIRMED and self.value != TO_BE_CONFIRMED:
            raise ValueError(f"non-confirmed field must be '{TO_BE_CONFIRMED}' until a human edits it")
        return self


class ChecklistEntry(BaseModel):
    """One deliverable in the checklist. Built from CONFIRMED items only."""

    id: str
    text: str
    item_id: str | None = None
    done: bool = False


class ClientQuestion(BaseModel):
    """One prioritised question to send to the client."""

    id: str
    priority: int = Field(ge=1, le=5, description="1 = most important.")
    text: str
    item_id: str | None = None


class VerificationProof(BaseModel):
    """Deterministic evidence-verification statistics."""

    exact_matches: int = Field(ge=0)
    tolerant_matches: int = Field(ge=0)
    unverified_items: int = Field(ge=0)
    normalization_changed: bool


class NormalizationChange(BaseModel):
    """One kind of cleanup the normaliser applied, e.g. 4 curly quotes replaced."""
    kind: str = Field(description="Stable machine name, e.g. 'smart_quotes'.")
    label: str = Field(description="Sentence for the UI, e.g. 'Curly quotes replaced with straight quotes'.")
    count: int = Field(ge=1)


class NormalizationReport(BaseModel):
    """
    What changed between the pasted text and Brief.raw_text. This is why highlights can still be
    trusted: the user sees exactly which invisible differences were removed before analysis.
    """
    changed: bool
    changes: list[NormalizationChange] = Field(default_factory=list)


class AnalysisResult(BaseModel):
    """
    What ai.pipeline.analyze_request() returns.
    No database id yet; Kajol's backend wraps it into `Brief` when saving.
    """

    # The NORMALISED text. All start/end offsets point into THIS string, so the
    # frontend must render this, not the user's original paste.
    raw_text: str
    project_type: ProjectType
    readiness: Readiness
    verification_proof: VerificationProof | None = None
    normalization: NormalizationReport | None = None

    confirmed_items: list[Item] = Field(default_factory=list)
    unclear_items: list[Item] = Field(default_factory=list)
    missing_items: list[Item] = Field(default_factory=list)
    # Claims Gemini made whose quote was NOT found in the message. Kept (not
    # silently dropped) so the UI can show "AI claim could not be verified".
    unverified_items: list[Item] = Field(default_factory=list)

    editable_brief: dict[str, BriefField] = Field(default_factory=dict)
    checklist: list[ChecklistEntry] = Field(default_factory=list)
    client_questions: list[ClientQuestion] = Field(default_factory=list)

    @model_validator(mode="after")
    def _items_in_right_bucket(self) -> "AnalysisResult":
        # Guarantee for the frontend: the list an item sits in always matches
        # its status, and confirmed/unclear items are always highlightable.
        for it in self.confirmed_items:
            if it.status != ItemStatus.CONFIRMED or not it.verified:
                raise ValueError(f"{it.id}: confirmed_items must hold verified confirmed items")
        for it in self.unclear_items:
            if it.status != ItemStatus.UNCLEAR or not it.verified:
                raise ValueError(f"{it.id}: unclear_items must hold verified unclear items")
        for it in self.missing_items:
            if it.status != ItemStatus.MISSING:
                raise ValueError(f"{it.id}: missing_items must hold missing items")
        for it in self.unverified_items:
            if it.verified:
                raise ValueError(f"{it.id}: unverified_items cannot hold verified items")
        return self


# ----------------------------------------------------------------------------
# Backend-facing models (Kajol uses these; they live here so there is ONE
# source of truth for every shape that crosses a module boundary)
# ----------------------------------------------------------------------------

class Revision(BaseModel):
    """A snapshot saved each time the user edits (PATCH). Newest last."""
    saved_at: datetime
    editable_brief: dict[str, BriefField]
    checklist: list[ChecklistEntry]
    readiness: Readiness | None = None


class Brief(AnalysisResult):
    """A saved analysis = AnalysisResult + database fields."""
    id: str
    created_at: datetime
    revisions: list[Revision] = Field(default_factory=list)


class AnalyzeRequest(BaseModel):
    """Body of POST /api/analyze. Pydantic rejects bad input before any AI call (and any cost)."""
    raw_text: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_RAW_TEXT_CHARS),
    ]
    project_type: ProjectType = ProjectType.GENERAL


class BriefUpdate(BaseModel):
    """Body of PATCH /api/briefs/{id}. Only these two things are user-editable."""
    editable_brief: dict[str, BriefField] | None = None
    checklist: list[ChecklistEntry] | None = None