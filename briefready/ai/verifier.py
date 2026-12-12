"""
ai/verifier.py  -  Stage 4: THE ANTI-HALLUCINATION GUARDRAIL

Owner: Sneha

Gemini says: "the client said 'order cakes easily'". Is that true? Gemini might
paraphrase, merge two sentences, or invent a quote outright. This module does not
trust it: ordinary code searches the client's message for that exact phrase.

    found     -> item is VERIFIED, and gets start/end offsets for highlighting
    not found -> item is NOT shown as evidence; it is returned as "unverified"

HOW STRICT IS "FOUND"?   Strict on words, relaxed on formatting only.
    allowed : different line breaks / spacing between words, different letter case,
              curly vs straight quotes (e.g. Gemini returns "Let's", text has Let's)
    rejected: paraphrases, dropped or reordered words, "..." joining two fragments,
              a quote that starts or ends in the middle of a word ("order" in "reorder"),
              quotes shorter than MIN_QUOTE_CHARS (a 1-letter quote "proves" nothing)

    Whatever matched, `exact_quote` in the result is REPLACED by the real text
    taken from the message (raw_text[start:end]). So the quote the UI displays is
    guaranteed to be words the client actually wrote, never Gemini's version.

IMPORTANT: `raw_text` must be the NORMALISED text (output of normalizer.normalize_text),
the same string that was sent to Gemini and that the frontend will display.
"""

import re
import unicodedata
from dataclasses import dataclass, field

from ai.normalizer import normalize_text
from ai.rubric import decisions_for
from ai.schemas import ExtractedItem, Item, ItemStatus, Polarity, ProjectType

# A quote shorter than this is rejected: "a" or "I" appears everywhere, so matching
# it is meaningless evidence. Two characters still allows real short quotes like "AI" or "UI".
MIN_QUOTE_CHARS = 2

# Shown in the UI next to items that failed verification (replaces Gemini's own reason,
# which would be talking about a claim we could not confirm).
REASON_QUOTE_NOT_FOUND = (
    "The AI cited wording that does not appear in the client's message, so it was not used."
)
REASON_NO_QUOTE = "The AI gave no supporting quote for this item, so it was not used."
REASON_NOT_ADDRESSED = "No supporting wording was found in the message. The builder needs: {look_for}"


# ----------------------------------------------------------------------------
# Finding ONE quote in the text
# ----------------------------------------------------------------------------

@dataclass(frozen=True)
class QuoteMatch:
    """Where a quote was found."""
    start: int      # index of the first character in raw_text
    end: int        # index AFTER the last character (so raw_text[start:end] is the phrase)
    text: str       # the REAL text found in raw_text (may differ from the AI's version in case/spacing)
    exact: bool     # True if it matched character for character, False if whitespace/case/quote tolerance was needed


def _is_word_char(ch: str) -> bool:
    """
    Is `ch` part of a word? Letters, digits and "_", PLUS combining marks and joiners.

    The marks matter for Hindi/Marathi: the vowel sign in "\u0926\u0941\u0915\u093e\u0928\u093e" is a combining mark
    (Unicode category M*), which Python's isalnum() and regex \\w both call "not a letter". Without this,
    the quote "\u0926\u0941\u0915\u093e\u0928" would be accepted inside "\u0926\u0941\u0915\u093e\u0928\u093e", i.e. cut in the middle of a word.
    """
    return ch.isalnum() or ch == "_" or unicodedata.category(ch).startswith("M") or ch in "\u200c\u200d"


def _search(raw_text: str, core: str, first: str, last: str, flags: int) -> re.Match | None:
    """
    Find `core` in raw_text as a WHOLE-WORD match: if the quote begins with a word character, the
    character before the match must not be one (so "order" cannot match inside "reorder"); same at the end.

    We check the edges in Python instead of with regex lookarounds, because \\w cannot see combining marks
    (see _is_word_char). Matches are tried one start position at a time, so a rejected match never hides
    a valid one that overlaps it.
    """
    pattern = re.compile(core, flags)
    check_start, check_end = _is_word_char(first), _is_word_char(last)
    pos = 0
    while pos <= len(raw_text):
        m = pattern.search(raw_text, pos)
        if m is None:
            return None
        starts_mid_word = check_start and m.start() > 0 and _is_word_char(raw_text[m.start() - 1])
        ends_mid_word = check_end and m.end() < len(raw_text) and _is_word_char(raw_text[m.end()])
        if not starts_mid_word and not ends_mid_word:
            return m
        pos = m.start() + 1
    return None


def find_quote(raw_text: str, quote: str | None) -> QuoteMatch | None:
    """Return where `quote` occurs in `raw_text`, or None if it does not (the unverified case)."""
    if not quote:
        return None

    # --- Attempt 1: literal, character-for-character ---------------------------
    literal = quote.strip()
    if len(literal) >= MIN_QUOTE_CHARS:
        m = _search(raw_text, re.escape(literal), literal[0], literal[-1], 0)
        if m:
            return QuoteMatch(m.start(), m.end(), m.group(0), exact=True)

    # --- Attempt 2: tolerant on formatting only --------------------------------
    # Clean the quote exactly like the text was cleaned (curly quotes -> straight, etc.),
    # then match word by word with ANY whitespace between words, ignoring case.
    cleaned = normalize_text(quote)
    if len(cleaned) < MIN_QUOTE_CHARS:
        return None
    words = cleaned.split()
    core = r"\s+".join(re.escape(w) for w in words)
    m = _search(raw_text, core, cleaned[0], cleaned[-1], re.IGNORECASE)
    if m:
        return QuoteMatch(m.start(), m.end(), m.group(0), exact=False)

    return None


# ----------------------------------------------------------------------------
# Verifying ALL items Gemini returned, and sorting them into the API buckets
# ----------------------------------------------------------------------------

@dataclass
class VerificationResult:
    """Items converted to the strict API model (schemas.Item), with ids assigned."""
    confirmed: list[Item] = field(default_factory=list)    # ids c1, c2, ...  (all verified)
    unclear: list[Item] = field(default_factory=list)      # ids u1, u2, ...  (all verified)
    missing: list[Item] = field(default_factory=list)      # ids m1, m2, ...  (no quote by definition)
    unverified: list[Item] = field(default_factory=list)   # ids x1, x2, ...  (claims we could not prove)
    exact_matches: int = 0
    tolerant_matches: int = 0


def _label(item: ExtractedItem) -> str:
    return item.label.strip() or "Untitled item"


def verify_items(
    raw_text: str,
    extracted: list[ExtractedItem],
    *,
    source_id: str | None = None,
) -> VerificationResult:
    """
    Check every item Gemini returned against `raw_text`.

    - MISSING items have nothing to quote, so they pass straight through
      (any quote the model attached is discarded).
    - CONFIRMED / UNCLEAR items must have a quote that find_quote() locates.
      Otherwise they go to `unverified`, keeping their claimed status.
    """
    confirmed_found: list[tuple[ExtractedItem, QuoteMatch]] = []
    unclear_found: list[tuple[ExtractedItem, QuoteMatch]] = []
    missing_src: list[ExtractedItem] = []
    unverified_src: list[ExtractedItem] = []

    for ex in extracted:
        if ex.status == ItemStatus.MISSING:
            missing_src.append(ex)
            continue
        match = find_quote(raw_text, ex.exact_quote)
        if match is None:
            unverified_src.append(ex)
        elif ex.status == ItemStatus.CONFIRMED:
            confirmed_found.append((ex, match))
        else:
            unclear_found.append((ex, match))

    # Reading order: items appear in the same order as their quotes in the message,
    # so the right-hand list lines up with the highlights on the left.
    confirmed_found.sort(key=lambda pair: pair[1].start)
    unclear_found.sort(key=lambda pair: pair[1].start)

    matches = [
        match
        for _, match in confirmed_found + unclear_found
    ]

    result = VerificationResult(
        exact_matches=sum(m.exact for m in matches),
        tolerant_matches=sum(not m.exact for m in matches),
    )

    for n, (ex, m) in enumerate(confirmed_found, start=1):
        result.confirmed.append(Item(
            id=f"c{n}", category=ex.category, label=_label(ex), status=ItemStatus.CONFIRMED,
            exact_quote=m.text, start=m.start, end=m.end, source_id=source_id,
            verified=True, reason=ex.reason, polarity=ex.polarity,
        ))
    for n, (ex, m) in enumerate(unclear_found, start=1):
        result.unclear.append(Item(
            id=f"u{n}", category=ex.category, label=_label(ex), status=ItemStatus.UNCLEAR,
            exact_quote=m.text, start=m.start, end=m.end, source_id=source_id,
            verified=True, reason=ex.reason, polarity=ex.polarity,
        ))
    for n, ex in enumerate(missing_src, start=1):
        result.missing.append(Item(
            id=f"m{n}", category=ex.category, label=_label(ex), status=ItemStatus.MISSING,
            exact_quote=None, reason=ex.reason,
        ))
    for n, ex in enumerate(unverified_src, start=1):
        result.unverified.append(Item(
            id=f"x{n}", category=ex.category, label=_label(ex), status=ex.status,
            exact_quote=(ex.exact_quote or None), source_id=source_id, verified=False,
            reason=REASON_QUOTE_NOT_FOUND if (ex.exact_quote or "").strip() else REASON_NO_QUOTE,
            polarity=ex.polarity,
        ))

    return result


# ----------------------------------------------------------------------------
# Stage 4b: completeness. Did every checklist decision get an answer?
# ----------------------------------------------------------------------------

def _norm_label(label: str) -> str:
    return " ".join(label.lower().split())


def fill_uncovered_decisions(result: VerificationResult, project_type: ProjectType) -> list[Item]:
    """
    Make sure EVERY decision on the project type's checklist ends up as confirmed, unclear or missing.

    Why: the plan promises "a fixed checklist finds the gaps the same way every time" (section 3.5).
    If we relied on Gemini alone, a skipped decision would silently vanish from the audit, the
    score and the brief. So any checklist decision with no VERIFIED answer is added as MISSING.

    A decision counts as answered only if a confirmed / unclear / missing item carries its label.
    A claim that failed verification (in `unverified`) does NOT answer it: the client did not
    provably say it, so it stays a gap.

    Known trade-off: matching is by label. The prompt tells Gemini to reuse checklist labels exactly;
    if it renames one, we add a Missing row for the decision and the renamed item stays as an extra.
    That errs on the safe side (one extra question) and never invents a fact.

    Mutates `result.missing` and returns the items it added (handy for logging and tests).
    """
    answered = {_norm_label(i.label) for i in result.confirmed + result.unclear + result.missing}
    added: list[Item] = []
    for decision in decisions_for(project_type):
        if _norm_label(decision.label) in answered:
            continue
        item = Item(
            id=f"m{len(result.missing) + 1}", category=decision.category, label=decision.label,
            status=ItemStatus.MISSING, exact_quote=None,
            reason=REASON_NOT_ADDRESSED.format(look_for=decision.look_for),
        )
        result.missing.append(item)
        added.append(item)
    return added