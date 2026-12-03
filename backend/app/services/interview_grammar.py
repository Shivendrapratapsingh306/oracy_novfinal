import re
from typing import Protocol

from pydantic import BaseModel


class TranscriptWord(Protocol):
    text: str
    start_ms: int
    end_ms: int
    probability: float


class GrammarSuggestion(BaseModel):
    start_ms: int
    end_ms: int
    original: str
    suggestion: str
    explanation: str


AGREEMENT = {
    "i": {"is": "am", "has": "have", "does": "do", "doesn't": "don't"},
    **{subject: {"is": "are", "has": "have", "does": "do", "doesn't": "don't"}
       for subject in ("you", "we", "they")},
    **{subject: {"are": "is", "have": "has", "do": "does", "don't": "doesn't"}
       for subject in ("he", "she", "it")},
}
PAST_TO_BASE = {
    "went": "go", "saw": "see", "took": "take", "made": "make", "gave": "give", "came": "come",
    "wrote": "write", "found": "find", "chose": "choose", "spoke": "speak", "bought": "buy",
    "brought": "bring", "thought": "think", "worked": "work", "tested": "test", "created": "create",
}
MODALS_AND_DO = {"do", "does", "did", "can", "could", "will", "would", "shall", "should", "may", "might", "must"}


def normalized(text: str):
    return text.lower().replace("’", "'").strip("\".,!?;:")


def find_grammar_suggestions(words: list[TranscriptWord], new_at: int):
    """Check common spoken-English patterns in finalized transcript words."""
    suggestions = []
    for index in range(max(1, new_at), len(words)):
        previous, current = words[index - 1:index + 1]
        if (re.search(r"[.,!?;:]$", previous.text) or current.start_ms - previous.end_ms > 700
                or min(previous.probability, current.probability) < 0.45):
            continue
        first, second = normalized(previous.text), normalized(current.text)
        preceding = words[index - 2] if index >= 2 else None
        auxiliary = (normalized(preceding.text) if preceding and not re.search(r"[.,!?;:]$", preceding.text)
                     and previous.start_ms - preceding.end_ms <= 700 else "")
        replacement = AGREEMENT.get(first, {}).get(second) if auxiliary not in MODALS_AND_DO else None
        start = previous
        explanation = "Match the verb to its subject."
        if second in PAST_TO_BASE and (first in {"did", "didn't"} or auxiliary == "did" and first in AGREEMENT):
            replacement = PAST_TO_BASE[second]
            if auxiliary == "did" and first in AGREEMENT and preceding is not None:
                start = preceding
            explanation = "Use the base form of the verb after ‘did’ or ‘didn’t’."
        if not replacement:
            continue
        phrase = f"{start.text} {previous.text}" if start is not previous else previous.text
        suggestions.append(GrammarSuggestion(
            start_ms=start.start_ms, end_ms=current.end_ms,
            original=f"{phrase} {current.text}".rstrip(".,!?;:"),
            suggestion=f"{phrase} {replacement}", explanation=explanation,
        ))
    return suggestions
