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


def normalize_text(text: str) -> str:
    """
    Return the cleaned message. Safe to call twice: normalize_text(normalize_text(x)) == normalize_text(x).
    May return "" (e.g. input was only invisible characters); the pipeline treats that as InvalidInputError.
    """
    # NFC = compose characters in the standard way, so "é" typed as e + accent
    # and "é" typed as one character compare equal. (NFKC would change too much,
    # e.g. it rewrites ligatures and superscripts, so we avoid it.)
    text = unicodedata.normalize("NFC", text)

    # Line endings first, so the per-line cleanup below sees real "\n"s.
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = _EXTRA_NEWLINES_RE.sub("\n", text)

    text = text.translate(_QUOTE_MAP)
    text = _SPACE_LIKE_RE.sub(" ", text)
    text = _INVISIBLE_RE.sub("", text)
    text = _CONTROL_RE.sub("", text)

    # Per-line: collapse runs of spaces/tabs and trim the ends. Newlines are kept
    # because WhatsApp messages use them to separate requirements.
    lines = [_SPACES_TABS_RE.sub(" ", line).strip() for line in text.split("\n")]
    text = "\n".join(lines)

    # At most one empty line in a row, and no leading/trailing whitespace.
    return _MANY_NEWLINES_RE.sub("\n\n", text).strip()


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