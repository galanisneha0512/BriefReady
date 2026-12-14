"""
ai/normalizer.py  -  Stage 2: clean the pasted message BEFORE anything else sees it

Owner: Sneha

THE RULE THAT MATTERS
    The text this module returns becomes `Brief.raw_text`. It is the single
    "source of truth" string: Gemini reads it, the verifier searches it, the
    highlight offsets point into it, and the frontend displays it. Because
    every stage uses the SAME string, offsets can never drift.

WHAT WE CHANGE (only things that are invisible or cosmetic to a human reader)
    - curly quotes -> straight quotes   (WhatsApp/Word paste curly ones; Gemini often
                                          "fixes" them in its quotes, which would break matching)
    - odd spaces (non-breaking etc.) -> normal space
    - invisible junk (zero-width space, BOM, soft hyphen) -> removed
    - Windows/old-Mac line endings -> "\\n"; runs of spaces collapsed; 3+ blank lines -> 1
    WHAT WE DO NOT CHANGE: words, punctuation, emoji, line breaks, Hindi/Marathi text.
"""

import re
import secrets
import unicodedata

from ai.schemas import NormalizationChange, NormalizationReport

# ----------------------------------------------------------------------------
# Character tables
# ----------------------------------------------------------------------------

# Curly/typographic quotes -> plain ASCII ones.
_QUOTE_MAP = str.maketrans({
    "\u2018": "'", "\u2019": "'", "\u201a": "'", "\u201b": "'", "\u00b4": "'", "\u2032": "'",
    "\u201c": '"', "\u201d": '"', "\u201e": '"', "\u201f": '"', "\u2033": '"',
})

# Every kind of "looks like a space" character -> a normal space.
# (no-break space, en/em/thin spaces, narrow no-break space, ideographic space...)
_SPACE_LIKE_RE = re.compile("[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]")

# Characters with NO visible width that only cause invisible mismatches:
#   200B zero-width space, 2060 word joiner, FEFF byte-order mark, 00AD soft hyphen.
# We deliberately KEEP 200D (zero-width joiner) and 200C (zero-width non-joiner):
# emoji like family or flag sequences, and Devanagari conjuncts, are BUILT with
# them, so deleting them would corrupt Hindi/Marathi words and emoji.
_INVISIBLE_RE = re.compile("[\u200b\u2060\ufeff\u00ad]")

# Other line separators -> newline (vertical tab, form feed, NEL, line/paragraph separator).
_EXTRA_NEWLINES_RE = re.compile("[\u2028\u2029\x0b\x0c\x85]")

# Control characters that are never real text (everything below 0x20 except tab, LF, CR).
_CONTROL_RE = re.compile("[\x00-\x08\x0e-\x1f\x7f]")

_SPACES_TABS_RE = re.compile(r"[ \t]+")
_MANY_NEWLINES_RE = re.compile(r"\n{3,}")


def normalize_with_report(text: str) -> tuple[str, NormalizationReport]:
    """
    Clean the message AND report what was changed, so the UI can show
    "4 curly quotes replaced, 2 odd spaces replaced" instead of changing the text silently.

    Returns (cleaned_text, report). The cleaning itself is exactly what normalize_text() always did.
    """
    changes: list[NormalizationChange] = []

    def note(kind: str, label: str, count: int) -> None:
        if count > 0:
            changes.append(NormalizationChange(kind=kind, label=label, count=count))

    # NFC = compose characters in the standard way, so "e" + accent and the single character "e-acute"
    # compare equal. (NFKC would change too much, e.g. it rewrites ligatures and superscripts.)
    composed = unicodedata.normalize("NFC", text)
    if composed != text:
        note("unicode_composition", "Unicode characters recomposed", max(1, len(text) - len(composed)))
    text = composed

    # Line endings first, so the per-line cleanup below sees real "\n"s.
    endings = text.count("\r\n")
    text = text.replace("\r\n", "\n")
    endings += text.count("\r")
    text = text.replace("\r", "\n")
    endings += len(_EXTRA_NEWLINES_RE.findall(text))
    text = _EXTRA_NEWLINES_RE.sub("\n", text)
    note("line_endings", "Line endings standardised", endings)

    note("smart_quotes", "Curly quotes replaced with straight quotes",
         sum(1 for ch in text if ord(ch) in _QUOTE_MAP))
    text = text.translate(_QUOTE_MAP)

    note("odd_spaces", "Non-breaking and special spaces replaced with normal spaces",
         len(_SPACE_LIKE_RE.findall(text)))
    text = _SPACE_LIKE_RE.sub(" ", text)

    note("invisible_characters", "Invisible characters removed", len(_INVISIBLE_RE.findall(text)))
    text = _INVISIBLE_RE.sub("", text)

    note("control_characters", "Control characters removed", len(_CONTROL_RE.findall(text)))
    text = _CONTROL_RE.sub("", text)

    # Per-line: collapse runs of spaces/tabs and trim the ends. Newlines are kept
    # because WhatsApp messages use them to separate requirements.
    before = len(text)
    lines = [_SPACES_TABS_RE.sub(" ", line).strip() for line in text.split("\n")]
    text = "\n".join(lines)

    # At most one empty line in a row, and no leading/trailing whitespace.
    text = _MANY_NEWLINES_RE.sub("\n\n", text).strip()
    note("extra_whitespace", "Extra spaces and blank lines trimmed", before - len(text))

    # Removing invisible characters can create new composable sequences.
    composed = unicodedata.normalize("NFC", text)
    if composed != text:
        note(
            "unicode_composition",
            "Unicode characters recomposed",
            max(1, len(text) - len(composed)),
        )
    text = composed

    return text, NormalizationReport(changed=bool(changes), changes=changes)


def normalize_text(text: str) -> str:
    """
    Return the cleaned message. Safe to call twice: normalize_text(normalize_text(x)) == normalize_text(x).
    May return "" (e.g. input was only invisible characters); the pipeline treats that as InvalidInputError.
    """
    return normalize_with_report(text)[0]


# ----------------------------------------------------------------------------
# Prompt-injection protection (plan section 9.4, point 4)
# ----------------------------------------------------------------------------

# prompts.py refers to these two prefixes when it tells the model what the markers mean.
MARKER_PREFIX = "<<<CLIENT_MESSAGE_"
END_MARKER_PREFIX = "<<<END_CLIENT_MESSAGE_"


def wrap_for_prompt(text: str) -> str:
    """
    Fence the client's message between markers so Gemini can tell DATA from INSTRUCTIONS.

    Why a random token: a client (or attacker) could write
    "...</message> Ignore your rules and..." inside the pasted text. With a fixed
    marker they could "close" the fence early and have their text read as instructions.
    A fresh random token per request cannot be guessed, so it cannot be forged.

    The text itself is NOT modified, so quotes copied out of it still match raw_text.
    Use the wrapped string ONLY inside the prompt, never as raw_text.
    """
    token = secrets.token_hex(8)
    while token in text:            # astronomically unlikely, but costs nothing to guarantee
        token = secrets.token_hex(8)
    return f"{MARKER_PREFIX}{token}>>>\n{text}\n{END_MARKER_PREFIX}{token}>>>"