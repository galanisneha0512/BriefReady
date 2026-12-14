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


class ChangeType(str, Enum):
    """How a client reply changes a brief item."""
    ADDED = "added"       # a brand-new requirement not previously in the brief
    RESOLVED = "resolved" # an open (unclear/missing) decision is now confirmed
    UPDATED = "updated"   # details, quote, or polarity changed (or missing -> unclear)
    REOPENED = "reopened" # a previously confirmed decision became unclear again


class TaskOwner(str, Enum):
    """Who owns a task in the project plan."""
    BUILDER = "builder"   # work executed by the freelancer / team
    CLIENT = "client"     # prerequisite the client must supply or sign off on


class MilestonePhase(str, Enum):
    """Ordered delivery phases used to group plan tasks into milestones."""
    KICKOFF = "kickoff"
    DESIGN_CONTENT = "design_content"
    BUILD = "build"
    LAUNCH = "launch"


class ConflictKind(str, Enum):
    """Two distinct kinds of issues surfaced by conflict detection."""
    CONTRADICTION = "contradiction"               # direct opposition ("no online payment" vs "pay online")
    FEASIBILITY_WARNING = "feasibility_warning"   # unrealistic scope vs timeline/budget ("custom app" vs "2 days")


class ConflictSeverity(str, Enum):
    """How strongly a conflict affects quoting and delivery."""
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"


class ConflictSource(str, Enum):
    """Whether a conflict was caught by deterministic rules or Gemini semantic analysis."""
    RULE = "rule"
    AI = "ai"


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


class ExtractedMergeChange(BaseModel):
    """One proposed change Gemini spotted when comparing a client reply against the brief."""

    target_item_id: str | None = Field(
        default=None,
        description=(
            "The id of the existing item this reply updates, resolves, or contradicts "
            "(e.g. 'u1', 'm3', 'c2'). Use null ONLY when the reply introduces a genuinely "
            "new requirement that is not in the existing items."
        ),
    )
    category: Category = Field(
        description="Which rubric pillar this belongs to (reuse the target item's category when updating one)."
    )
    label: str = Field(
        description="Short title; reuse the target item's exact label when target_item_id is set."
    )
    proposed_status: ItemStatus = Field(
        description=(
            "confirmed = the reply states the decision specifically; "
            "unclear = the reply mentions it vaguely or ambiguously. "
            "Do not output missing here."
        )
    )
    exact_quote: str | None = Field(
        default=None,
        description=(
            "The client's words COPIED CHARACTER FOR CHARACTER from the REPLY message only "
            "(never from the earlier message). Never paraphrase or join separate parts."
        ),
    )
    polarity: Polarity = Field(
        default=Polarity.INCLUDED,
        description=(
            "excluded ONLY when the reply explicitly says they do NOT want something; "
            "the quote must contain the negation. Use included for everything else."
        ),
    )
    reason: str | None = Field(
        default=None,
        description=(
            "Unclear: one short sentence on why the reply wording is still risky or ambiguous. "
            "Confirmed: null (or a brief note if it reverses a previous confirmed decision)."
        ),
    )


class ReplyExtractionResult(BaseModel):
    """The complete JSON object Gemini must return when analysing a follow-up reply."""

    changes: list[ExtractedMergeChange]
    questions: list[ExtractedQuestion] = Field(default_factory=list)


class ExtractedPlanTask(BaseModel):
    """One builder task proposed by Gemini from confirmed brief items."""

    id: str = Field(description="Short temporary task id such as 't1', 't2'.")
    title: str = Field(description="Short imperative task title, at most 10 words.")
    description: str | None = Field(
        default=None,
        description="One concise sentence explaining what the builder will deliver.",
    )
    phase: MilestonePhase = Field(
        default=MilestonePhase.BUILD,
        description="Which milestone phase this task belongs to: kickoff, design_content, build, or launch.",
    )
    source_item_ids: list[str] = Field(
        default_factory=list,
        description=(
            "IDs of the CONFIRMED (included) brief items that justify this task (e.g. ['c1', 'c3']). "
            "Never reference missing, unclear, excluded, or invented IDs."
        ),
    )
    depends_on: list[str] = Field(
        default_factory=list,
        description=(
            "IDs of prerequisite tasks (other Gemini task ids like 't1', or client prerequisite ids "
            "listed in the prompt like 'cp_content') that must finish before this task starts."
        ),
    )
    blocked_by_item_ids: list[str] = Field(
        default_factory=list,
        description=(
            "IDs of open (unclear or missing) brief items whose decision is required before this "
            "task can start (e.g. ['u2', 'm4']). Empty list if none."
        ),
    )


class PlanExtractionResult(BaseModel):
    """The complete JSON object Gemini must return when proposing builder tasks."""

    tasks: list[ExtractedPlanTask]


class ExtractedConflict(BaseModel):
    """One contradiction or feasibility warning proposed by Gemini with two supporting quotes."""

    kind: ConflictKind = Field(
        description=(
            "contradiction = two statements directly oppose each other; "
            "feasibility_warning = scope/complexity clashes with timeline or budget."
        )
    )
    severity: ConflictSeverity = Field(default=ConflictSeverity.MEDIUM)
    title: str = Field(description="Short title, 3 to 10 words.")
    explanation: str = Field(
        description="One or two neutral sentences explaining the contradiction or delivery risk."
    )
    quote_a: str = Field(
        description="First supporting phrase COPIED CHARACTER FOR CHARACTER from the client messages."
    )
    quote_a_source_id: str | None = Field(
        default=None,
        description="null if quote_a is from the initial message, or the reply source_id (e.g. 'reply_1').",
    )
    quote_b: str = Field(
        description="Second supporting phrase COPIED CHARACTER FOR CHARACTER from the client messages."
    )
    quote_b_source_id: str | None = Field(
        default=None,
        description="null if quote_b is from the initial message, or the reply source_id (e.g. 'reply_1').",
    )


class ConflictExtractionResult(BaseModel):
    """The complete JSON object Gemini must return for conflict detection."""

    conflicts: list[ExtractedConflict]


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
    # Highlight position in the source message (`Brief.raw_text` when `source_id` is None,
    # or `MessageSource.raw_text` for the matching `source_id`). `end` is exclusive.
    start: int | None = Field(default=None, ge=0)
    end: int | None = Field(default=None, ge=0)
    # Which message the quote and offsets came from: None = initial Brief.raw_text,
    # otherwise the id of a reply in Brief.messages.
    source_id: str | None = None
    # True ONLY when verifier.py found the quote in the source message.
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
        # Rule 3: a missing item has, by definition, nothing to quote or point to.
        if self.status == ItemStatus.MISSING and (
            self.exact_quote is not None or self.verified or self.source_id is not None
        ):
            raise ValueError("missing items must have no quote, no source_id, and cannot be verified")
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


class MessageSource(BaseModel):
    """A follow-up client reply attached to a brief. Offsets on items with source_id == id point into raw_text."""
    id: str
    raw_text: str
    normalization: NormalizationReport | None = None
    received_at: datetime | None = None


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
    # Follow-up client messages whose verified quotes are referenced via Item.source_id.
    messages: list[MessageSource] = Field(default_factory=list)

    # Historical evidence replaced by explicitly approved confirmed changes.
    # Retained for auditability, but no longer treated as active scope.
    superseded_items: list[Item] = Field(default_factory=list)

    @model_validator(mode="after")
    def _items_in_right_bucket(self) -> "AnalysisResult":
        # Guarantee for the frontend: the list an item sits in always matches
        # its status, and confirmed/unclear items are always highlightable.
        message_ids = [m.id for m in self.messages]
        if len(message_ids) != len(set(message_ids)):
            raise ValueError("messages must have unique ids")
        known_sources = set(message_ids)

        for it in self.confirmed_items:
            if it.status != ItemStatus.CONFIRMED or not it.verified:
                raise ValueError(f"{it.id}: confirmed_items must hold verified confirmed items")
            if it.source_id is not None and it.source_id not in known_sources:
                raise ValueError(f"{it.id}: unknown source_id '{it.source_id}'")
        for it in self.unclear_items:
            if it.status != ItemStatus.UNCLEAR or not it.verified:
                raise ValueError(f"{it.id}: unclear_items must hold verified unclear items")
            if it.source_id is not None and it.source_id not in known_sources:
                raise ValueError(f"{it.id}: unknown source_id '{it.source_id}'")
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
    version: int | None = Field(default=None, ge=1)
    analysis_snapshot: AnalysisResult | None = None


class Brief(AnalysisResult):
    """A saved analysis = AnalysisResult + database fields."""
    id: str
    created_at: datetime
    version: int = Field(default=1, ge=1)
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


# ----------------------------------------------------------------------------
# Round 3, Improvement 1: Client reply merger models
# ----------------------------------------------------------------------------

class ProposedChange(BaseModel):
    """One verified diff row in a merge proposal, before and after."""
    id: str = Field(description="Stable within one proposal: chg_1, chg_2 ...")
    change_type: ChangeType
    target_item_id: str | None = None
    before: Item | None = None
    after: Item
    match_exact: bool = True

    @model_validator(mode="after")
    def _enforce_diff_contract(self) -> "ProposedChange":
        if not self.after.verified or self.after.status == ItemStatus.MISSING:
            raise ValueError(f"{self.id}: proposed after-item must be verified and non-missing")
        if self.after.source_id is None:
            raise ValueError(f"{self.id}: proposed after-item must carry the reply's source_id")
        if self.change_type == ChangeType.ADDED:
            if self.target_item_id is not None or self.before is not None:
                raise ValueError(f"{self.id}: added change cannot have target_item_id or before item")
        else:
            if self.target_item_id is None or self.before is None:
                raise ValueError(f"{self.id}: {self.change_type.value} change requires target_item_id and before item")
            if self.before.id != self.target_item_id:
                raise ValueError(f"{self.id}: before.id must match target_item_id")
        return self


class ScoreDiff(BaseModel):
    """Projected readiness change computed in code if all proposed changes are approved."""
    score_before: int = Field(ge=0, le=100)
    score_after: int = Field(ge=0, le=100)
    score_delta: int = Field(ge=-100, le=100)
    risk_before: RiskLevel
    risk_after: RiskLevel
    open_decisions_before: int = Field(ge=0)
    open_decisions_after: int = Field(ge=0)

    @model_validator(mode="after")
    def _check_delta(self) -> "ScoreDiff":
        if self.score_delta != self.score_after - self.score_before:
            raise ValueError("score_delta must equal score_after - score_before")
        return self


class MergeProposal(BaseModel):
    """
    Output of ai.merger.propose_merge(). Never mutates the brief until apply_merge() runs.
    Every change in `changes` has been verified against `message.raw_text`.
    """
    message: MessageSource
    changes: list[ProposedChange] = Field(default_factory=list)
    unverified_claims: list[Item] = Field(default_factory=list)
    score_diff: ScoreDiff
    verification_proof: VerificationProof
    proposed_questions: list[ExtractedQuestion] = Field(default_factory=list)

    @model_validator(mode="after")
    def _enforce_proposal_contract(self) -> "MergeProposal":
        seen_ids: set[str] = set()
        for chg in self.changes:
            if chg.id in seen_ids:
                raise ValueError(f"duplicate change id '{chg.id}'")
            seen_ids.add(chg.id)
            if chg.after.source_id != self.message.id:
                raise ValueError(f"{chg.id}: after.source_id must match message.id")
        for claim in self.unverified_claims:
            if claim.verified:
                raise ValueError(f"{claim.id}: unverified_claims cannot hold verified items")
        return self


class ReplyRequest(BaseModel):
    """Body of POST /api/briefs/{id}/replies."""
    reply_text: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_RAW_TEXT_CHARS),
    ]


class ApplyMergeRequest(BaseModel):
    """Body of POST /api/briefs/{id}/replies/{proposal_id}/apply."""
    approved_change_ids: list[str] = Field(default_factory=list)


# ----------------------------------------------------------------------------
# Round 3, Improvement 2: Milestone and blocker planner models
# ----------------------------------------------------------------------------

class PlanTask(BaseModel):
    """One validated task in the milestone and blocker plan."""
    id: str
    title: str
    description: str | None = None
    owner: TaskOwner
    phase: MilestonePhase
    milestone_id: str
    source_item_ids: list[str] = Field(default_factory=list)
    depends_on: list[str] = Field(default_factory=list)
    blocked_by_item_ids: list[str] = Field(default_factory=list)
    blocked: bool = False
    blocker_reason: str | None = None


class Milestone(BaseModel):
    """One ordered milestone phase grouping builder tasks and client prerequisites."""
    id: str
    title: str
    phase: MilestonePhase
    order: int = Field(ge=1)
    task_ids: list[str] = Field(default_factory=list)
    blocked: bool = False
    ready_count: int = Field(ge=0)
    blocked_count: int = Field(ge=0)


class PlanSummary(BaseModel):
    """High-level counts for the generated project plan."""
    total_tasks: int = Field(ge=0)
    builder_tasks: int = Field(ge=0)
    client_prerequisites: int = Field(ge=0)
    ready_tasks: int = Field(ge=0)
    blocked_tasks: int = Field(ge=0)
    dropped_untraced_tasks: int = Field(default=0, ge=0)


class ProjectPlan(BaseModel):
    """
    Validated DAG of builder tasks and rule-based client prerequisites.
    Validators below guarantee: no cycles, no broken references, every builder task traced
    to confirmed items, and `blocked` accurately reflects open decisions and dependencies.
    """
    milestones: list[Milestone] = Field(default_factory=list)
    tasks: list[PlanTask] = Field(default_factory=list)
    summary: PlanSummary

    @model_validator(mode="after")
    def _enforce_plan_graph(self) -> "ProjectPlan":
        task_by_id: dict[str, PlanTask] = {}
        for t in self.tasks:
            if t.id in task_by_id:
                raise ValueError(f"duplicate task id '{t.id}'")
            if t.owner == TaskOwner.BUILDER and not t.source_item_ids:
                raise ValueError(f"{t.id}: builder task must trace to at least one confirmed item")
            task_by_id[t.id] = t

        milestone_ids = {m.id for m in self.milestones}
        if len(milestone_ids) != len(self.milestones):
            raise ValueError("milestones must have unique ids")

        # Validate references (no broken depends_on or milestone_id).
        dependents: dict[str, list[str]] = {tid: [] for tid in task_by_id}
        in_degree: dict[str, int] = {tid: 0 for tid in task_by_id}
        for t in self.tasks:
            if t.milestone_id not in milestone_ids:
                raise ValueError(f"{t.id}: unknown milestone_id '{t.milestone_id}'")
            for dep in t.depends_on:
                if dep == t.id:
                    raise ValueError(f"{t.id}: task cannot depend on itself")
                if dep not in task_by_id:
                    raise ValueError(f"{t.id}: broken depends_on reference '{dep}'")
                dependents[dep].append(t.id)
                in_degree[t.id] += 1

        # Cycle check via Kahn's topological sort.
        queue = [tid for tid, deg in in_degree.items() if deg == 0]
        visited = 0
        while queue:
            cur = queue.pop(0)
            visited += 1
            for nxt in dependents[cur]:
                in_degree[nxt] -= 1
                if in_degree[nxt] == 0:
                    queue.append(nxt)
        if visited != len(task_by_id):
            raise ValueError("task dependency graph contains a cycle")

        # Validate `blocked` flag matches open decisions + upstream dependencies.
        for t in self.tasks:
            expected_blocked = bool(t.blocked_by_item_ids) or any(
                task_by_id[dep].blocked for dep in t.depends_on
            )
            if t.blocked != expected_blocked:
                raise ValueError(f"{t.id}: blocked={t.blocked} does not match blockers/dependencies")

        # Validate milestone task lists and counts.
        for m in self.milestones:
            for tid in m.task_ids:
                if tid not in task_by_id:
                    raise ValueError(f"{m.id}: unknown task_id '{tid}'")
            m_tasks = [task_by_id[tid] for tid in m.task_ids]
            exp_blocked_count = sum(1 for t in m_tasks if t.blocked)
            exp_ready_count = len(m_tasks) - exp_blocked_count
            if m.blocked_count != exp_blocked_count or m.ready_count != exp_ready_count:
                raise ValueError(f"{m.id}: milestone counts do not match its tasks")
            if m.blocked != (exp_blocked_count > 0):
                raise ValueError(f"{m.id}: milestone blocked flag does not match its tasks")

        # Validate summary counts.
        exp_builder = sum(1 for t in self.tasks if t.owner == TaskOwner.BUILDER)
        exp_client = sum(1 for t in self.tasks if t.owner == TaskOwner.CLIENT)
        exp_blocked = sum(1 for t in self.tasks if t.blocked)
        exp_ready = len(self.tasks) - exp_blocked
        if (
            self.summary.total_tasks != len(self.tasks)
            or self.summary.builder_tasks != exp_builder
            or self.summary.client_prerequisites != exp_client
            or self.summary.blocked_tasks != exp_blocked
            or self.summary.ready_tasks != exp_ready
        ):
            raise ValueError("summary counts do not match tasks")
        return self


# ----------------------------------------------------------------------------
# Round 3, Improvement 3: Conflict detection models (AI side)
# ----------------------------------------------------------------------------

class ConflictQuote(BaseModel):
    """One verified side-by-side quote belonging to a detected conflict."""
    exact_quote: str
    start: int = Field(ge=0)
    end: int = Field(ge=0)
    source_id: str | None = None
    item_id: str | None = None
    verified: bool = True

    @model_validator(mode="after")
    def _enforce_verified_quote(self) -> "ConflictQuote":
        if not self.verified:
            raise ValueError("conflict quote must be verified")
        if not self.exact_quote:
            raise ValueError("conflict quote must be non-empty")
        if self.end <= self.start:
            raise ValueError("conflict quote must have valid start/end offsets")
        return self


class Conflict(BaseModel):
    """One verified contradiction or feasibility warning with two side-by-side quotes."""
    id: str
    kind: ConflictKind
    severity: ConflictSeverity
    title: str
    explanation: str
    quote_a: ConflictQuote
    quote_b: ConflictQuote
    source: ConflictSource

    @model_validator(mode="after")
    def _distinct_quotes(self) -> "Conflict":
        if (
            self.quote_a.source_id == self.quote_b.source_id
            and self.quote_a.start == self.quote_b.start
            and self.quote_a.end == self.quote_b.end
        ):
            raise ValueError(f"{self.id}: quote_a and quote_b cannot point to the exact same span")
        return self


class ConflictSummary(BaseModel):
    """Counts across contradictions, feasibility warnings, and detection sources."""
    total: int = Field(ge=0)
    contradictions: int = Field(ge=0)
    feasibility_warnings: int = Field(ge=0)
    rule_detected: int = Field(ge=0)
    ai_detected: int = Field(ge=0)
    dropped_unverified: int = Field(default=0, ge=0)


class ConflictReport(BaseModel):
    """
    Output of ai.conflicts.detect_conflicts().
    Every entry carries two verified quotes (from Brief.raw_text or Brief.messages[]).
    """
    conflicts: list[Conflict] = Field(default_factory=list)
    summary: ConflictSummary

    @model_validator(mode="after")
    def _enforce_summary(self) -> "ConflictReport":
        seen: set[str] = set()
        for cf in self.conflicts:
            if cf.id in seen:
                raise ValueError(f"duplicate conflict id '{cf.id}'")
            seen.add(cf.id)

        exp_contra = sum(1 for c in self.conflicts if c.kind == ConflictKind.CONTRADICTION)
        exp_feas = sum(1 for c in self.conflicts if c.kind == ConflictKind.FEASIBILITY_WARNING)
        exp_rule = sum(1 for c in self.conflicts if c.source == ConflictSource.RULE)
        exp_ai = sum(1 for c in self.conflicts if c.source == ConflictSource.AI)
        if (
            self.summary.total != len(self.conflicts)
            or self.summary.contradictions != exp_contra
            or self.summary.feasibility_warnings != exp_feas
            or self.summary.rule_detected != exp_rule
            or self.summary.ai_detected != exp_ai
        ):
            raise ValueError("conflict summary counts do not match conflicts")
        return self