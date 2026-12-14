"""
ai/conflicts.py  -  Round 3, Improvement 3: Conflict detection (AI side)

Owner: Sneha

Two distinct outputs, both backed by TWO verified quotes shown side by side:
    1. CONTRADICTION       ("no online payment" vs "pay online", or conflicting dates/amounts)
    2. FEASIBILITY_WARNING ("full custom app with live GPS" vs "simple 2-day job")

Two-pass pipeline:
    Pass 1 (deterministic rules, cheap and reliable):
        - conflicting explicit dates (respecting date ranges and distinct milestone roles)
        - conflicting monetary amounts / disjoint budget ranges (respecting ranges & split terms)
        - opposite-polarity verified items on the same topic
    Pass 2 (Gemini semantic analysis):
        - catches non-numeric contradictions & scope-vs-timeline/budget feasibility warnings
        - EVERY Gemini quote pair is verified against `Brief.raw_text` / `Brief.messages[]` via
          `verifier.find_quote()`; any conflict missing either verified quote is dropped.
"""

import logging
import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime

from ai.brief_builder import norm_label
from ai.errors import InvalidInputError
from ai.gemini_client import extract_conflicts
from ai.prompts import build_conflict_prompts
from ai.schemas import (
    AnalysisResult,
    Conflict,
    ConflictExtractionResult,
    ConflictKind,
    ConflictQuote,
    ConflictReport,
    ConflictSeverity,
    ConflictSource,
    ConflictSummary,
    Polarity,
)
from ai.verifier import find_quote

logger = logging.getLogger(__name__)

ConflictExtractor = Callable[[str, str], Awaitable[ConflictExtractionResult]]

# ----------------------------------------------------------------------------
# Rule-based date extraction & comparison
# ----------------------------------------------------------------------------

_MONTHS: dict[str, int] = {
    "jan": 1, "january": 1,
    "feb": 2, "february": 2,
    "mar": 3, "march": 3,
    "apr": 4, "april": 4,
    "may": 5,
    "jun": 6, "june": 6,
    "jul": 7, "july": 7,
    "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10,
    "nov": 11, "november": 11,
    "dec": 12, "december": 12,
}

_MONTH_PAT = "|".join(sorted(_MONTHS.keys(), key=len, reverse=True))
_DATE_RE = re.compile(
    rf"\b(?P<dmy_d>\d{{1,2}})(?:st|nd|rd|th)?\s+(?P<dmy_m>{_MONTH_PAT})(?:,?\s+(?P<dmy_y>20\d{{2}}))?\b"
    rf"|\b(?P<mdy_m>{_MONTH_PAT})\s+(?P<mdy_d>\d{{1,2}})(?:st|nd|rd|th)?(?:,?\s+(?P<mdy_y>20\d{{2}}))?\b"
    rf"|\b(?P<iso_y>20\d{{2}})[-/](?P<iso_m>\d{{1,2}})[-/](?P<iso_d>\d{{1,2}})\b"
    rf"|\b(?P<num_d>\d{{1,2}})[-/](?P<num_m>\d{{1,2}})[-/](?P<num_y>(?:20)?\d{{2}})\b",
    re.IGNORECASE,
)

_RANGE_SEP_RE = re.compile(r"^\s*(?:to|through|till|until|-|–|—|and)\s*$", re.IGNORECASE)
_RANGE_LEAD_RE = re.compile(r"\b(?:from|between)\s*$", re.IGNORECASE)
_START_ROLE_RE = re.compile(r"\b(?:start|starting|kickoff|begin|commence|available\s+from)\b", re.IGNORECASE)
_REVIEW_ROLE_RE = re.compile(r"\b(?:review|draft|feedback|demo|mockup|prototype)\b", re.IGNORECASE)
_ASSET_ROLE_RE = re.compile(r"\b(?:photos?|content|menu\s+text|copy|assets?|files?|send|share)\b", re.IGNORECASE)
_DEADLINE_ROLE_RE = re.compile(r"\b(?:launch|deliver\w*|deadline|go\s+live|live|ready|due)\b", re.IGNORECASE)


@dataclass
class _DateMention:
    source_id: str | None
    start: int
    end: int
    exact_quote: str
    year: int | None
    month: int
    day: int
    role: str
    range_group: int


def _classify_date_role(text: str, start: int, end: int, prev_end: int = 0) -> str:
    # Restrict the role window to the local clause so one milestone's label never bleeds into the next.
    left = max(prev_end, start - 50)
    for sep in (".", ",", ";", "\n"):
        idx = text.rfind(sep, left, start)
        if idx != -1:
            left = max(left, idx + 1)
    right = min(len(text), end + 20)
    for sep in (".", ",", ";", "\n"):
        idx = text.find(sep, end, right)
        if idx != -1:
            right = min(right, idx)

    window = text[left:right]
    if _REVIEW_ROLE_RE.search(window):
        return "review"
    if _START_ROLE_RE.search(window):
        return "start"
    # Delivering client assets is not the same as delivering the project.
    explicit_launch = re.search(
        r"\b(?:launch|go\s+live|website\s+delivery|project\s+delivery)\b",
        window,
        re.IGNORECASE,
    )

    if _ASSET_ROLE_RE.search(window) and not explicit_launch:
        return "asset_handoff"
    if _DEADLINE_ROLE_RE.search(window):
        return "deadline"
    return "unspecified"


def _parse_date_match(m: re.Match) -> tuple[int | None, int, int] | None:
    if m.group("dmy_d"):
        day = int(m.group("dmy_d"))
        month = _MONTHS[m.group("dmy_m").lower()]
        year = int(m.group("dmy_y")) if m.group("dmy_y") else None
    elif m.group("mdy_m"):
        month = _MONTHS[m.group("mdy_m").lower()]
        day = int(m.group("mdy_d"))
        year = int(m.group("mdy_y")) if m.group("mdy_y") else None
    elif m.group("iso_y"):
        year = int(m.group("iso_y"))
        month = int(m.group("iso_m"))
        day = int(m.group("iso_d"))
    else:
        a = int(m.group("num_d"))
        b = int(m.group("num_m"))
        y_raw = int(m.group("num_y"))
        year = 2000 + y_raw if y_raw < 100 else y_raw
        # Default DD/MM unless second part > 12 (MM/DD).
        if b > 12 and a <= 12:
            month, day = a, b
        else:
            day, month = a, b

    try:
        datetime(year or 2024, month, day)
    except ValueError:
        return None
    return year, month, day


def _extract_dates(source_id: str | None, text: str) -> list[_DateMention]:
    mentions: list[_DateMention] = []
    group = 0
    for m in _DATE_RE.finditer(text):
        parsed = _parse_date_match(m)
        if parsed is None:
            continue
        year, month, day = parsed
        prev_end = mentions[-1].end if mentions else 0
        role = _classify_date_role(text, m.start(), m.end(), prev_end)

        if mentions:
            prev = mentions[-1]
            between = text[prev.end:m.start()]
            lead = text[max(0, prev.start - 15):prev.start]
            is_range = bool(_RANGE_SEP_RE.match(between)) and (
                between.strip().lower() != "and" or bool(_RANGE_LEAD_RE.search(lead))
            )
            cur_group = prev.range_group if is_range else (group := group + 1)
        else:
            cur_group = group

        mentions.append(_DateMention(
            source_id=source_id,
            start=m.start(),
            end=m.end(),
            exact_quote=m.group(0),
            year=year,
            month=month,
            day=day,
            role=role,
            range_group=cur_group,
        ))
    return mentions


def _dates_same(d1: _DateMention, d2: _DateMention) -> bool:
    if d1.month != d2.month or d1.day != d2.day:
        return False
    if d1.year is not None and d2.year is not None and d1.year != d2.year:
        return False
    return True


def _roles_compatible_for_conflict(r1: str, r2: str) -> bool:
    distinct_milestones = {"start", "review", "asset_handoff"}
    if (r1 in distinct_milestones and r2 == "deadline") or (r2 in distinct_milestones and r1 == "deadline"):
        return False
    if r1 in distinct_milestones and r2 in distinct_milestones and r1 != r2:
        return False
    return True


# ----------------------------------------------------------------------------
# Rule-based monetary amount extraction & comparison
# ----------------------------------------------------------------------------

_AMOUNT_RE = re.compile(
    r"(?:"
    r"(?P<cur_pre>Rs\.?|INR|₹|\$|USD|€|EUR|£|GBP)\s*(?P<num_pre>\d[\d,]*(?:\.\d+)?)\s*(?P<suf_pre>k|lakh|lakhs|lac|lacs|m)?\b"
    r"|"
    r"(?P<num_post>\d[\d,]*(?:\.\d+)?)\s*(?P<suf_post>k|lakh|lakhs|lac|lacs)\b"
    r"|"
    r"(?P<num_cur>\d[\d,]*(?:\.\d+)?)\s*(?P<cur_post>Rs\.?|INR|USD|EUR|GBP)\b"
    r")",
    re.IGNORECASE,
)

_NON_TOTAL_CONTEXT_RE = re.compile(
    r"\b(?:advance|deposit|upfront|milestone|installment|emi|on\s+delivery|"
    r"per\s+(?:month|week|day|page|screen|hour)|monthly|yearly|annual|"
    r"hosting|domain|maintenance|discount)\b",
    re.IGNORECASE,
)

_MULTIPLIERS = {
    "k": 1_000.0,
    "lakh": 100_000.0,
    "lakhs": 100_000.0,
    "lac": 100_000.0,
    "lacs": 100_000.0,
    "m": 1_000_000.0,
}


def _currency_family(raw: str | None) -> str:
    if not raw:
        return "UNSPEC"
    low = raw.lower().rstrip(".")
    if low in ("rs", "inr", "₹"):
        return "INR"
    if low in ("$", "usd"):
        return "USD"
    if low in ("€", "eur"):
        return "EUR"
    if low in ("£", "gbp"):
        return "GBP"
    return "UNSPEC"


@dataclass
class _AmountMention:
    source_id: str | None
    start: int
    end: int
    exact_quote: str
    min_val: float
    max_val: float
    currency: str


def _extract_amounts(source_id: str | None, text: str) -> list[_AmountMention]:
    raw_hits: list[_AmountMention] = []
    for m in _AMOUNT_RE.finditer(text):
        window = text[max(0, m.start() - 25):min(len(text), m.end() + 25)]
        if _NON_TOTAL_CONTEXT_RE.search(window):
            continue

        if m.group("num_pre"):
            num_str, suf, cur = m.group("num_pre"), m.group("suf_pre"), m.group("cur_pre")
        elif m.group("num_post"):
            num_str, suf, cur = m.group("num_post"), m.group("suf_post"), None
        else:
            num_str, suf, cur = m.group("num_cur"), None, m.group("cur_post")

        base = float(num_str.replace(",", ""))
        mult = _MULTIPLIERS.get((suf or "").lower(), 1.0)
        val = base * mult
        currency = _currency_family(cur)
        if suf and suf.lower().startswith("la") and currency == "UNSPEC":
            currency = "INR"

        raw_hits.append(_AmountMention(
            source_id=source_id,
            start=m.start(),
            end=m.end(),
            exact_quote=m.group(0),
            min_val=val,
            max_val=val,
            currency=currency,
        ))

    # Merge explicit ranges like "Rs 15,000 to Rs 20,000" or "15k - 20k" into one range entry.
    merged: list[_AmountMention] = []
    for hit in raw_hits:
        if merged:
            prev = merged[-1]
            between = text[prev.end:hit.start]
            compatible_cur = (
                prev.currency == hit.currency or prev.currency == "UNSPEC" or hit.currency == "UNSPEC"
            )
            if compatible_cur and _RANGE_SEP_RE.match(between):
                lead = text[max(0, prev.start - 15):prev.start]
                if between.strip().lower() != "and" or _RANGE_LEAD_RE.search(lead):
                    merged[-1] = _AmountMention(
                        source_id=source_id,
                        start=prev.start,
                        end=hit.end,
                        exact_quote=text[prev.start:hit.end],
                        min_val=min(prev.min_val, hit.min_val),
                        max_val=max(prev.max_val, hit.max_val),
                        currency=prev.currency if prev.currency != "UNSPEC" else hit.currency,
                    )
                    continue
        merged.append(hit)
    return merged


def _currencies_compatible(c1: str, c2: str) -> bool:
    return c1 == c2 or c1 == "UNSPEC" or c2 == "UNSPEC"


def _ranges_disjoint(a1: _AmountMention, a2: _AmountMention) -> bool:
    return a1.max_val < a2.min_val or a2.max_val < a1.min_val


# ----------------------------------------------------------------------------
# Quote verification & span helpers
# ----------------------------------------------------------------------------

def _message_sources(brief: AnalysisResult) -> list[tuple[str | None, str]]:
    return [(None, brief.raw_text)] + [(m.id, m.raw_text) for m in brief.messages]


def _item_span_lookup(brief: AnalysisResult) -> dict[tuple[str | None, int, int], str]:
    return {
        (it.source_id, it.start, it.end): it.id
        for it in brief.confirmed_items + brief.unclear_items
        if it.verified and it.start is not None and it.end is not None
    }


def _spans_overlap(q1: ConflictQuote, q2: ConflictQuote) -> bool:
    return q1.source_id == q2.source_id and max(q1.start, q2.start) < min(q1.end, q2.end)


def _pair_matches(c1: Conflict, c2: Conflict) -> bool:
    direct = _spans_overlap(c1.quote_a, c2.quote_a) and _spans_overlap(c1.quote_b, c2.quote_b)
    swapped = _spans_overlap(c1.quote_a, c2.quote_b) and _spans_overlap(c1.quote_b, c2.quote_a)
    return direct or swapped


def _verify_quote(
    quote_text: str,
    preferred_source_id: str | None,
    sources: list[tuple[str | None, str]],
    item_lookup: dict[tuple[str | None, int, int], str],
) -> ConflictQuote | None:
    if not quote_text or not quote_text.strip():
        return None

    ordered = list(sources)
    if preferred_source_id is not None:
        ordered.sort(key=lambda pair: 0 if pair[0] == preferred_source_id else 1)

    for sid, text in ordered:
        m = find_quote(text, quote_text)
        if m is not None:
            return ConflictQuote(
                exact_quote=m.text,
                start=m.start,
                end=m.end,
                source_id=sid,
                item_id=item_lookup.get((sid, m.start, m.end)),
                verified=True,
            )
    return None


# ----------------------------------------------------------------------------
# Pass 1: Rule-based pass
# ----------------------------------------------------------------------------

def _is_superseded(
    brief: AnalysisResult,
    source_id: str | None,
    start: int,
    end: int,
) -> bool:
    """Exclude historical evidence only when covered by an approved replacement."""

    def covers(item):
        return (
            item.verified
            and item.source_id == source_id
            and item.start is not None
            and item.end is not None
            and item.start <= start
            and end <= item.end
        )

    # Evidence still referenced by active items must remain available.
    if any(
        covers(item)
        for item in brief.confirmed_items + brief.unclear_items
    ):
        return False

    return any(covers(item) for item in brief.superseded_items)


def detect_rule_conflicts(brief: AnalysisResult) -> list[Conflict]:
    """
    Cheap, deterministic checks for conflicting dates, conflicting budget amounts,
    and opposite-polarity items sharing a label.
    """
    sources = _message_sources(brief)
    item_lookup = _item_span_lookup(brief)
    found: list[Conflict] = []

    # 1. Conflicting dates across all messages
    all_dates: list[_DateMention] = []
    for sid, text in sources:
        all_dates.extend(
            mention
            for mention in _extract_dates(sid, text)
            if not _is_superseded(
                brief, sid, mention.start, mention.end
            )
        )

    for i in range(len(all_dates)):
        for j in range(i + 1, len(all_dates)):
            d1, d2 = all_dates[i], all_dates[j]
            if d1.source_id == d2.source_id and d1.range_group == d2.range_group:
                continue
            if _dates_same(d1, d2):
                continue
            if not _roles_compatible_for_conflict(d1.role, d2.role):
                continue
            qa = ConflictQuote(
                exact_quote=d1.exact_quote, start=d1.start, end=d1.end, source_id=d1.source_id,
                item_id=item_lookup.get((d1.source_id, d1.start, d1.end)),
            )
            qb = ConflictQuote(
                exact_quote=d2.exact_quote, start=d2.start, end=d2.end, source_id=d2.source_id,
                item_id=item_lookup.get((d2.source_id, d2.start, d2.end)),
            )
            found.append(Conflict(
                id=f"cf_{len(found) + 1}",
                kind=ConflictKind.CONTRADICTION,
                severity=ConflictSeverity.HIGH,
                title="Conflicting timeline dates",
                explanation=(
                    f"The client gave two different dates ('{d1.exact_quote}' and '{d2.exact_quote}'); "
                    "confirm which date is the true deadline."
                ),
                quote_a=qa,
                quote_b=qb,
                source=ConflictSource.RULE,
            ))

    # 2. Conflicting monetary amounts / disjoint budget ranges
    all_amounts: list[_AmountMention] = []
    for sid, text in sources:
        all_amounts.extend(
            mention
            for mention in _extract_amounts(sid, text)
            if not _is_superseded(
                brief, sid, mention.start, mention.end
            )
        )

    for i in range(len(all_amounts)):
        for j in range(i + 1, len(all_amounts)):
            a1, a2 = all_amounts[i], all_amounts[j]
            if not _currencies_compatible(a1.currency, a2.currency):
                continue
            if not _ranges_disjoint(a1, a2):
                continue
            qa = ConflictQuote(
                exact_quote=a1.exact_quote, start=a1.start, end=a1.end, source_id=a1.source_id,
                item_id=item_lookup.get((a1.source_id, a1.start, a1.end)),
            )
            qb = ConflictQuote(
                exact_quote=a2.exact_quote, start=a2.start, end=a2.end, source_id=a2.source_id,
                item_id=item_lookup.get((a2.source_id, a2.start, a2.end)),
            )
            found.append(Conflict(
                id=f"cf_{len(found) + 1}",
                kind=ConflictKind.CONTRADICTION,
                severity=ConflictSeverity.HIGH,
                title="Conflicting budget amounts",
                explanation=(
                    f"Two incompatible amounts appear ('{a1.exact_quote}' vs '{a2.exact_quote}'); "
                    "confirm the actual budget before quoting."
                ),
                quote_a=qa,
                quote_b=qb,
                source=ConflictSource.RULE,
            ))

    # 3. Opposite-polarity verified items sharing the same normalised label
    by_label: dict[str, list] = {}
    for it in brief.confirmed_items + brief.unclear_items:
        if it.verified and it.start is not None and it.end is not None:
            by_label.setdefault(norm_label(it.label), []).append(it)

    for items in by_label.values():
        inc = [it for it in items if it.polarity == Polarity.INCLUDED]
        exc = [it for it in items if it.polarity == Polarity.EXCLUDED]
        if inc and exc:
            a, b = inc[0], exc[0]
            qa = ConflictQuote(
                exact_quote=a.exact_quote, start=a.start, end=a.end,
                source_id=a.source_id, item_id=a.id,
            )
            qb = ConflictQuote(
                exact_quote=b.exact_quote, start=b.start, end=b.end,
                source_id=b.source_id, item_id=b.id,
            )
            if not _spans_overlap(qa, qb):
                found.append(Conflict(
                    id=f"cf_{len(found) + 1}",
                    kind=ConflictKind.CONTRADICTION,
                    severity=ConflictSeverity.HIGH,
                    title=f"Contradictory requirement for {a.label}",
                    explanation=(
                        f"'{a.exact_quote}' asks for {a.label} while '{b.exact_quote}' excludes it."
                    ),
                    quote_a=qa,
                    quote_b=qb,
                    source=ConflictSource.RULE,
                ))

    return found


# ----------------------------------------------------------------------------
# Combined Rule + AI conflict detector
# ----------------------------------------------------------------------------

async def detect_conflicts(
    brief: AnalysisResult,
    *,
    extractor: ConflictExtractor = extract_conflicts,
) -> ConflictReport:
    """
    Detect contradictions and feasibility warnings across `brief.raw_text` and `brief.messages`.

    Runs the deterministic rule-based pass for dates/amounts/polarities first, then calls
    Gemini for semantic contradictions and feasibility warnings. Every reported conflict
    is verified to carry two distinct, real quotes from the client's messages.
    """
    sources = _message_sources(brief)
    item_lookup = _item_span_lookup(brief)

    rule_conflicts = detect_rule_conflicts(brief)

    prompts = build_conflict_prompts(brief)
    extraction = await extractor(prompts.system, prompts.user)

    accepted: list[Conflict] = list(rule_conflicts)
    dropped_unverified = 0

    for ex in extraction.conflicts:
        qa = _verify_quote(ex.quote_a, ex.quote_a_source_id, sources, item_lookup)
        qb = _verify_quote(ex.quote_b, ex.quote_b_source_id, sources, item_lookup)
        if qa is None or qb is None:
            dropped_unverified += 1
            continue
        if _spans_overlap(qa, qb):
            dropped_unverified += 1
            continue

        if (
            _is_superseded(brief, qa.source_id, qa.start, qa.end)
            or _is_superseded(brief, qb.source_id, qb.start, qb.end)
        ):
            continue

        candidate = Conflict(
            id="cf_tmp",
            kind=ex.kind,
            severity=ex.severity,
            title=" ".join(ex.title.split()) or "Detected conflict",
            explanation=" ".join(ex.explanation.split()),
            quote_a=qa,
            quote_b=qb,
            source=ConflictSource.AI,
        )
        if any(_pair_matches(existing, candidate) for existing in accepted):
            continue
        accepted.append(candidate)

    # Contradictions first, then feasibility warnings; assign stable cf_1..cf_N IDs.
    accepted.sort(key=lambda c: 0 if c.kind == ConflictKind.CONTRADICTION else 1)
    numbered = [
        cf.model_copy(update={"id": f"cf_{idx}"})
        for idx, cf in enumerate(accepted, start=1)
    ]

    summary = ConflictSummary(
        total=len(numbered),
        contradictions=sum(1 for c in numbered if c.kind == ConflictKind.CONTRADICTION),
        feasibility_warnings=sum(1 for c in numbered if c.kind == ConflictKind.FEASIBILITY_WARNING),
        rule_detected=sum(1 for c in numbered if c.source == ConflictSource.RULE),
        ai_detected=sum(1 for c in numbered if c.source == ConflictSource.AI),
        dropped_unverified=dropped_unverified,
    )

    logger.info(
        "conflicts detected total=%d contradictions=%d warnings=%d rule=%d ai=%d dropped=%d",
        summary.total, summary.contradictions, summary.feasibility_warnings,
        summary.rule_detected, summary.ai_detected, summary.dropped_unverified,
    )

    return ConflictReport(conflicts=numbered, summary=summary)


def validate_conflict_report(report: ConflictReport, brief: AnalysisResult) -> None:
    """
    Verify every quote in `report` slices directly to `exact_quote` in `brief.raw_text`
    or `brief.messages[]`. Raises InvalidInputError on mismatch.
    """
    ConflictReport.model_validate(report.model_dump())
    source_map = dict(_message_sources(brief))

    for cf in report.conflicts:
        for side, q in (("quote_a", cf.quote_a), ("quote_b", cf.quote_b)):
            if q.source_id not in source_map:
                raise InvalidInputError(f"{cf.id}.{side}: unknown source_id '{q.source_id}'")
            text = source_map[q.source_id]
            if q.end > len(text) or text[q.start:q.end] != q.exact_quote:
                raise InvalidInputError(
                    f"{cf.id}.{side}: offsets [{q.start}:{q.end}] do not match '{q.exact_quote}'"
                )
