"""
ai/merger.py  -  Round 3, Improvement 1: Client reply merger

Owner: Sneha

Workflow (two explicit phases so nothing changes without user approval):
    1. propose_merge(brief, reply_text) -> MergeProposal
       - normalises and validates the reply text (becomes MessageSource.raw_text)
       - sends all existing brief items (confirmed, unclear, missing) + reply to Gemini
       - verifies EVERY proposed quote against the normalised reply text via verifier.find_quote()
       - quarantines any unverified claims (including quotes copied from the original message)
       - computes before/after item diffs and the projected readiness ScoreDiff in code
       - NEVER mutates `brief`

    2. apply_merge(brief, proposal, approved_change_ids) -> AnalysisResult
       - applies ONLY the approved change ids (empty list = returns brief unchanged)
       - attaches proposal.message to messages[] so every Item.source_id resolves cleanly
       - rebuilds editable_brief (preserving untouched human edits), checklist, readiness, and questions
       - validates the final AnalysisResult against every contract rule in schemas.py
"""

import logging
from collections.abc import Awaitable, Callable

from ai.brief_builder import build_brief, is_manually_resolved, norm_label
from ai.errors import InputTooLongError, InvalidInputError
from ai.gemini_client import extract_merge_changes
from ai.normalizer import normalize_with_report
from ai.prompts import build_merge_prompts
from ai.questions import build_questions
from ai.schemas import (
    MAX_RAW_TEXT_CHARS,
    AnalysisResult,
    BriefField,
    ChangeType,
    ChecklistEntry,
    ExtractedMergeChange,
    Item,
    ItemStatus,
    MessageSource,
    MergeProposal,
    ProposedChange,
    Readiness,
    ReplyExtractionResult,
    ScoreDiff,
    VerificationProof,
)
from ai.scoring import compute_readiness
from ai.verifier import (
    REASON_NO_QUOTE,
    REASON_QUOTE_NOT_FOUND,
    VerificationResult,
    find_quote,
)

logger = logging.getLogger(__name__)

# Same pattern as pipeline.Extractor: tests pass a fake so no API key is required.
MergeExtractor = Callable[[str, str], Awaitable[ReplyExtractionResult]]


def _norm_label(label: str) -> str:
    return norm_label(label)


def _is_manually_resolved(field: BriefField) -> bool:
    return is_manually_resolved(field)


def _next_item_id(status: ItemStatus, used_ids: set[str]) -> str:
    prefix = "c" if status == ItemStatus.CONFIRMED else "u"
    n = 1
    while f"{prefix}{n}" in used_ids:
        n += 1
    new_id = f"{prefix}{n}"
    used_ids.add(new_id)
    return new_id


def _next_source_id(brief: AnalysisResult, requested: str | None) -> str:
    existing = {m.id for m in brief.messages}
    if requested is not None:
        cleaned = requested.strip()
        if not cleaned:
            raise InvalidInputError("Message source_id must not be blank.")
        if cleaned in existing:
            raise InvalidInputError(f"Duplicate message source_id '{cleaned}'.")
        return cleaned
    n = len(brief.messages) + 1
    while f"reply_{n}" in existing:
        n += 1
    return f"reply_{n}"


def _resolve_target(
    ex: ExtractedMergeChange,
    by_id: dict[str, Item],
    by_label: dict[str, Item],
) -> Item | None:
    if ex.target_item_id and ex.target_item_id in by_id:
        return by_id[ex.target_item_id]
    # Fallback if Gemini omitted target_item_id (or slipped on the id) for an existing label.
    return by_label.get(_norm_label(ex.label))


def _classify_change(before: Item | None, after: Item) -> ChangeType:
    if before is None:
        return ChangeType.ADDED
    if before.status != ItemStatus.CONFIRMED and after.status == ItemStatus.CONFIRMED:
        return ChangeType.RESOLVED
    if before.status == ItemStatus.CONFIRMED and after.status == ItemStatus.UNCLEAR:
        return ChangeType.REOPENED
    return ChangeType.UPDATED


def _is_noop(before: Item | None, after: Item) -> bool:
    if before is None:
        return False
    return (
        before.status == after.status
        and before.polarity == after.polarity
        and before.exact_quote == after.exact_quote
    )


def _apply_changes_to_items(
    brief: AnalysisResult,
    changes: list[ProposedChange],
) -> tuple[list[Item], list[Item], list[Item], set[str]]:
    """Return (confirmed, unclear, missing, touched_item_ids) after applying `changes`."""
    confirmed = [it.model_copy() for it in brief.confirmed_items]
    unclear = [it.model_copy() for it in brief.unclear_items]
    missing = [it.model_copy() for it in brief.missing_items]
    touched_ids: set[str] = set()

    for chg in changes:
        if chg.target_item_id is not None:
            touched_ids.add(chg.target_item_id)
            confirmed = [it for it in confirmed if it.id != chg.target_item_id]
            unclear = [it for it in unclear if it.id != chg.target_item_id]
            missing = [it for it in missing if it.id != chg.target_item_id]

        after = chg.after.model_copy()
        if after.status == ItemStatus.CONFIRMED:
            confirmed.append(after)
        else:
            unclear.append(after)

    return confirmed, unclear, missing, touched_ids


def _compute_merged_readiness(
    confirmed: list[Item],
    unclear: list[Item],
    missing: list[Item],
    editable_brief: dict[str, BriefField],
    touched_ids: set[str],
) -> Readiness:
    """Compute readiness while preserving credit for untouched human-resolved brief edits."""
    resolved_untouched_ids = {
        field.item_id
        for field in editable_brief.values()
        if field.item_id
        and field.item_id not in touched_ids
        and _is_manually_resolved(field)
    }
    if not resolved_untouched_ids:
        return compute_readiness(confirmed, unclear, missing)

    adj_confirmed = list(confirmed)
    adj_unclear = []
    adj_missing = []
    for it in unclear:
        if it.id in resolved_untouched_ids:
            adj_confirmed.append(it)
        else:
            adj_unclear.append(it)
    for it in missing:
        if it.id in resolved_untouched_ids:
            adj_confirmed.append(it)
        else:
            adj_missing.append(it)
    return compute_readiness(adj_confirmed, adj_unclear, adj_missing)


async def propose_merge(
    brief: AnalysisResult,
    reply_text: str,
    *,
    source_id: str | None = None,
    extractor: MergeExtractor = extract_merge_changes,
) -> MergeProposal:
    """
    Compare a follow-up client reply against every item in `brief` and return a verified MergeProposal.

    Nothing in `brief` is modified. Every proposed change is verified against the normalised
    reply text; any claim whose quote does not appear in the reply is quarantined in
    `proposal.unverified_claims` and excluded from `proposal.changes`.
    """
    normalized_reply, norm_report = normalize_with_report(reply_text)
    if not normalized_reply:
        raise InvalidInputError("Please paste a client reply.")
    if len(normalized_reply) > MAX_RAW_TEXT_CHARS:
        raise InputTooLongError("That reply is too long. Please shorten it and try again.")

    msg_id = _next_source_id(brief, source_id)
    message = MessageSource(
        id=msg_id,
        raw_text=normalized_reply,
        normalization=norm_report,
    )

    prompts = build_merge_prompts(brief, normalized_reply)
    extraction = await extractor(prompts.system, prompts.user)

    existing_items = brief.confirmed_items + brief.unclear_items + brief.missing_items
    by_id = {it.id: it for it in existing_items}
    # Open items take precedence over confirmed if labels somehow collide, matching human expectations.
    by_label: dict[str, Item] = {}
    for it in brief.confirmed_items + brief.missing_items + brief.unclear_items:
        by_label[_norm_label(it.label)] = it

    used_ids = {it.id for it in existing_items + brief.unverified_items}

    # First pass: verify every quote against the normalised REPLY text only.
    verified_candidates: list[tuple[Item | None, Item, bool]] = []
    unverified_claims: list[Item] = []

    for ex in extraction.changes:
        if ex.proposed_status == ItemStatus.MISSING:
            unverified_claims.append(Item(
                id=f"rx{len(unverified_claims) + 1}",
                category=ex.category,
                label=ex.label.strip() or "Untitled item",
                status=ItemStatus.UNCLEAR,
                exact_quote=(ex.exact_quote or None),
                verified=False,
                reason="A reply change cannot mark an item as missing without a quote.",
                polarity=ex.polarity,
            ))
            continue

        match = find_quote(normalized_reply, ex.exact_quote)
        if match is None:
            unverified_claims.append(Item(
                id=f"rx{len(unverified_claims) + 1}",
                category=ex.category,
                label=ex.label.strip() or "Untitled item",
                status=ex.proposed_status,
                exact_quote=(ex.exact_quote or None),
                source_id=msg_id,
                verified=False,
                reason=REASON_QUOTE_NOT_FOUND if (ex.exact_quote or "").strip() else REASON_NO_QUOTE,
                polarity=ex.polarity,
            ))
            continue

        before = _resolve_target(ex, by_id, by_label)
        item_id = before.id if before is not None else _next_item_id(ex.proposed_status, used_ids)
        category = before.category if before is not None else ex.category
        label = before.label if before is not None else (ex.label.strip() or "Untitled item")
        reason = ex.reason if ex.proposed_status == ItemStatus.UNCLEAR else None

        after = Item(
            id=item_id,
            category=category,
            label=label,
            status=ex.proposed_status,
            exact_quote=match.text,
            start=match.start,
            end=match.end,
            source_id=msg_id,
            verified=True,
            reason=reason,
            polarity=ex.polarity,
        )
        if _is_noop(before, after):
            continue
        verified_candidates.append((before, after, match.exact))

    # Reading order in the reply, then deduplicate multiple changes to the same target item.
    verified_candidates.sort(key=lambda triple: triple[1].start or 0)
    deduped: list[tuple[Item | None, Item, bool]] = []
    seen_targets: dict[str, int] = {}

    for before, after, is_exact in verified_candidates:
        if before is None:
            deduped.append((before, after, is_exact))
            continue
        prev_idx = seen_targets.get(before.id)
        if prev_idx is None:
            seen_targets[before.id] = len(deduped)
            deduped.append((before, after, is_exact))
        else:
            # Ambiguous replies stay unclear: if either candidate is unclear, prefer unclear.
            prev_before, prev_after, _ = deduped[prev_idx]
            if prev_after.status == ItemStatus.CONFIRMED and after.status == ItemStatus.UNCLEAR:
                deduped[prev_idx] = (prev_before, after, is_exact)

    changes = [
        ProposedChange(
            id=f"chg_{idx}",
            change_type=_classify_change(before, after),
            target_item_id=before.id if before is not None else None,
            before=before.model_copy() if before is not None else None,
            after=after,
            match_exact=is_exact,
        )
        for idx, (before, after, is_exact) in enumerate(deduped, start=1)
    ]

    # Simulate applying all verified changes to compute the score diff in code.
    sim_confirmed, sim_unclear, sim_missing, touched_ids = _apply_changes_to_items(brief, changes)
    projected = _compute_merged_readiness(
        sim_confirmed, sim_unclear, sim_missing, brief.editable_brief, touched_ids,
    )

    score_diff = ScoreDiff(
        score_before=brief.readiness.score,
        score_after=projected.score,
        score_delta=projected.score - brief.readiness.score,
        risk_before=brief.readiness.risk_level,
        risk_after=projected.risk_level,
        open_decisions_before=brief.readiness.open_decisions,
        open_decisions_after=projected.open_decisions,
    )

    proof = VerificationProof(
        exact_matches=sum(1 for c in changes if c.match_exact),
        tolerant_matches=sum(1 for c in changes if not c.match_exact),
        unverified_items=len(unverified_claims),
        normalization_changed=norm_report.changed,
    )

    logger.info(
        "merge proposed source=%s changes=%d unverified=%d score_before=%d score_after=%d",
        msg_id, len(changes), len(unverified_claims), score_diff.score_before, score_diff.score_after,
    )

    return MergeProposal(
        message=message,
        changes=changes,
        unverified_claims=unverified_claims,
        score_diff=score_diff,
        verification_proof=proof,
        proposed_questions=list(extraction.questions),
    )


def apply_merge(
    brief: AnalysisResult,
    proposal: MergeProposal,
    approved_change_ids: list[str],
) -> AnalysisResult:
    """
    Apply ONLY the user-approved changes from `proposal` onto a copy of `brief`.

    - Empty `approved_change_ids`: returns a copy of `brief` completely unchanged.
    - Unknown change id: raises InvalidInputError.
    - Untouched `edited=True` rows in `editable_brief` and `done=True` checklist items are preserved.
    """
    by_change_id = {chg.id: chg for chg in proposal.changes}
    approved: list[ProposedChange] = []
    seen: set[str] = set()
    for cid in approved_change_ids:
        if cid not in by_change_id:
            raise InvalidInputError(f"Unknown change id '{cid}'.")
        if cid not in seen:
            seen.add(cid)
            approved.append(by_change_id[cid])

    if not approved:
        return brief.model_copy(deep=True)

    # Guard against applying a proposal whose message id already exists on a newer brief copy.
    messages = [m.model_copy(deep=True) for m in brief.messages]
    if all(m.id != proposal.message.id for m in messages):
        messages.append(proposal.message.model_copy(deep=True))

    # Preserve evidence explicitly replaced by approved, confirmed changes.
    superseded_items = [
        it.model_copy(deep=True)
        for it in brief.superseded_items
    ]

    previous_items = {
        it.id: it
        for it in brief.confirmed_items + brief.unclear_items
    }

    for change in approved:
        previous = previous_items.get(change.target_item_id)

        if (
            previous is not None
            and previous.verified
            and change.after.verified
            and change.after.status == ItemStatus.CONFIRMED
            and _norm_label(previous.label) == _norm_label(change.after.label)
            and previous.category == change.after.category
        ):
            superseded_items.append(previous.model_copy(deep=True))

    confirmed, unclear, missing, touched_ids = _apply_changes_to_items(brief, approved)

    # Re-run deterministic brief + checklist + question builders on the merged items.
    prev_proof = brief.verification_proof
    exact_matches = (prev_proof.exact_matches if prev_proof else 0) + sum(1 for c in approved if c.match_exact)
    tolerant_matches = (prev_proof.tolerant_matches if prev_proof else 0) + sum(1 for c in approved if not c.match_exact)

    unverified = [it.model_copy() for it in brief.unverified_items]
    for claim in proposal.unverified_claims:
        unverified.append(claim.model_copy(update={"id": f"x{len(unverified) + 1}"}))

    verified_state = VerificationResult(
        confirmed=confirmed,
        unclear=unclear,
        missing=missing,
        unverified=unverified,
        exact_matches=exact_matches,
        tolerant_matches=tolerant_matches,
    )

    editable_brief, checklist = build_brief(verified_state, brief.project_type)

    # Preserve manual human edits on rows whose underlying item was NOT replaced by an approved change.
    for key, old_field in brief.editable_brief.items():
        if not old_field.edited:
            continue
        if old_field.item_id and old_field.item_id in touched_ids:
            continue
        if key in editable_brief:
            new_field = editable_brief[key]
            editable_brief[key] = BriefField(
                label=new_field.label,
                category=new_field.category,
                value=old_field.value,
                status=new_field.status,
                item_id=new_field.item_id,
                edited=True,
            )

    # Preserve `done=True` state on checklist entries whose item_id stays on the checklist.
    done_item_ids = {c.item_id for c in brief.checklist if c.done and c.item_id}
    checklist = [
        ChecklistEntry(
            id=entry.id,
            text=entry.text,
            item_id=entry.item_id,
            done=(entry.item_id in done_item_ids) if entry.item_id else entry.done,
        )
        for entry in checklist
    ]

    readiness = _compute_merged_readiness(confirmed, unclear, missing, editable_brief, touched_ids)
    questions = build_questions(proposal.proposed_questions, verified_state)

    norm_changed = (
        (prev_proof.normalization_changed if prev_proof else False)
        or bool(proposal.message.normalization and proposal.message.normalization.changed)
    )

    return AnalysisResult(
        raw_text=brief.raw_text,
        project_type=brief.project_type,
        readiness=readiness,
        normalization=brief.normalization.model_copy(deep=True) if brief.normalization else None,
        verification_proof=VerificationProof(
            exact_matches=exact_matches,
            tolerant_matches=tolerant_matches,
            unverified_items=len(unverified),
            normalization_changed=norm_changed,
        ),
        confirmed_items=confirmed,
        unclear_items=unclear,
        missing_items=missing,
        unverified_items=unverified,
        editable_brief=editable_brief,
        checklist=checklist,
        client_questions=questions,
        messages=messages,
        superseded_items=superseded_items,
    )
