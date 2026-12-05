"""Text preprocessing: tokenization, stop-word removal, stemming, n-grams.

Everything is plain Python so each step can be explained and tested.
"""
import re

STOPWORDS = frozenset(
    """
    a above after again against all am an and any are as at be because been before being below between both but
    by can could did do does doing down during each few for from further had has have having he her here hers herself
    him himself his how i if in into is it its itself just me more most my myself no nor not now of off on once only or
    other our ours ourselves out over own same she should so some such than that the their theirs them themselves then
    there these they this those through to too under until up very was we were what when where which while who whom why
    will with would you your yours yourself yourselves also using used use etc via per within across like well new
    """.split()
)

_TOKEN_RE = re.compile(r"[a-z0-9][a-z0-9+#./-]*")
_SENTENCE_RE = re.compile(r"(?<=[.!?])\s+|\n+")


def normalize(text: str) -> str:
    """Lowercase and turn fancy bullets / dashes / quotes into plain characters."""
    text = text.lower()
    text = re.sub(r"[•●▪◦‣⁃➢✓✔*]", " ", text)
    text = re.sub(r"[–—]", "-", text)
    text = re.sub(r"[‘’“”]", "'", text)
    return text


def tokenize(text: str) -> list[str]:
    """Split text into word tokens. Keeps skill-like tokens such as c++, c#, node.js, ci/cd, scikit-learn."""
    tokens = []
    for raw in _TOKEN_RE.findall(normalize(text)):
        token = raw.rstrip(".-/")
        if token:
            tokens.append(token)
    return tokens


def stem(word: str) -> str:
    """A light suffix-stripping stemmer (simplified Porter idea): developing/developed/develops -> develop."""
    if len(word) <= 4 or not word.isalpha():
        return word
    for suffix in ("ational", "ization", "ations", "ation", "ments", "ment", "ingly", "ness", "ities", "ity",
                   "ings", "ing", "ies", "ers", "er", "ed", "es", "ly", "s"):
        if suffix == "s" and word.endswith(("ss", "us", "is")):
            continue  # process, status, analysis keep their s
        if word.endswith(suffix) and len(word) - len(suffix) >= 3:
            base = word[: -len(suffix)]
            if suffix == "ies":
                base += "y"
            # developping -> develop (remove doubled last letter)
            if suffix in ("ing", "ed", "er", "ers", "ings") and len(base) > 3 and base[-1] == base[-2] and base[-1] not in "ls":
                base = base[:-1]
            return base
    return word


def content_tokens(text: str) -> list[str]:
    """Tokens without stop words and pure numbers, then stemmed. Used as classifier features."""
    return [stem(t) for t in tokenize(text) if t not in STOPWORDS and not t.isdigit() and len(t) > 1]


def ngrams(tokens: list[str], n: int) -> list[str]:
    return [" ".join(tokens[i : i + n]) for i in range(len(tokens) - n + 1)]


def features(text: str, bigrams: bool = True) -> list[str]:
    """Unigram + bigram features (bag of n-grams)."""
    toks = content_tokens(text)
    return toks + (ngrams(toks, 2) if bigrams else [])


def sentences(text: str) -> list[str]:
    return [s.strip() for s in _SENTENCE_RE.split(text) if s and s.strip()]
