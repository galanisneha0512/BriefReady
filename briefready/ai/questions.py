"""
ai/questions.py  -  Stage 6: the prioritised questions to send to the client

Owner: Sneha

Gemini writes the question TEXT and a rough priority. This module does the parts that should not be
left to a language model:
    - drop questions about things the client already confirmed, empty ones and duplicates
    - link each question to the audit item it resolves (so the UI can jump to it)
    - sort, trim to at most 5, and renumber priorities 1..n with no gaps or ties
    - if Gemini gave fewer than 3 questions, add plain templated ones for the most important open items,
      so the user never gets an empty "Questions" tab
"""

from ai.schemas import ClientQuestion, ExtractedQuestion, Item
from ai.scoring import CATEGORY_WEIGHTS
from ai.verifier import VerificationResult

MIN_QUESTIONS = 3
MAX_QUESTIONS = 5
MAX_QUESTION_CHARS = 300   # a question longer than this is not "one line on WhatsApp"


def _norm(text: str) -> str:
    return " ".join(text.lower().split())


def _fallback_text(item: Item) -> str:
    """Plain wording used only when Gemini supplied too few questions."""
    if item.exact_quote:
        return f'You mentioned "{item.exact_quote}". Could you tell me exactly what you have in mind?'
    return f'Could you share details on "{item.label}"?'


def build_questions(extracted: list[ExtractedQuestion], result: VerificationResult) -> list[ClientQuestion]:
    open_items = result.unclear + result.missing
    open_by_label = {_norm(i.label): i for i in open_items}
    # A label that is confirmed AND not open anywhere means "already answered": do not ask about it again.
    confirmed_only = {_norm(i.label) for i in result.confirmed} - set(open_by_label)

    # ---- 1. clean what Gemini gave us ----------------------------------------------------------
    candidates: list[tuple[int, int, str, Item | None]] = []     # (priority, original position, text, linked item)
    seen_text: set[str] = set()
    for position, q in enumerate(extracted):
        text = " ".join(q.text.split())
        if not text or len(text) > MAX_QUESTION_CHARS or _norm(text) in seen_text:
            continue
        label = _norm(q.about_label) if q.about_label else None
        if label in confirmed_only:
            continue
        seen_text.add(_norm(text))
        priority = min(max(q.priority, 1), 5)                    # clamp nonsense like 0 or 9
        candidates.append((priority, position, text, open_by_label.get(label) if label else None))

    candidates.sort(key=lambda c: (c[0], c[1]))                  # most important first; ties keep Gemini's order

    # ---- 2. one question per item, at most MAX_QUESTIONS ---------------------------------------
    kept: list[tuple[str, Item | None]] = []
    linked: set[str] = set()
    for _, _, text, item in candidates:
        if item is not None and item.id in linked:
            continue
        if item is not None:
            linked.add(item.id)
        kept.append((text, item))
        if len(kept) == MAX_QUESTIONS:
            break

    # ---- 3. top up with templated questions if there are too few -------------------------------
    if len(kept) < MIN_QUESTIONS:
        waiting = [i for i in open_items if i.id not in linked]
        # Most impactful pillar first (same weights as the readiness score); sort is stable, so ties keep audit order.
        waiting.sort(key=lambda i: -CATEGORY_WEIGHTS[i.category])
        for item in waiting:
            if len(kept) >= MIN_QUESTIONS:
                break
            kept.append((_fallback_text(item), item))

    # ---- 4. final numbering: 1..n, unique, already in order ------------------------------------
    return [
        ClientQuestion(id=f"q{n}", priority=n, text=text, item_id=item.id if item else None)
        for n, (text, item) in enumerate(kept, start=1)
    ]