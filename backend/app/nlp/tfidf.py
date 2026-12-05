"""TF-IDF vectors and cosine similarity, written from scratch.

tf(word, doc)  = 1 + log(count of word in doc)              (sublinear term frequency)
idf(word)      = log((1 + N) / (1 + docs containing word)) + 1
vector         = tf * idf for every word, then scaled to length 1
cosine(a, b)   = dot product of two length-1 vectors (1 = same direction, 0 = nothing in common)
"""
import math
from collections import Counter

Vector = dict[str, float]


def _unit(vector: Vector) -> Vector:
    length = math.sqrt(sum(v * v for v in vector.values()))
    return {k: v / length for k, v in vector.items()} if length else {}


def cosine(a: Vector, b: Vector) -> float:
    if len(a) > len(b):
        a, b = b, a
    return sum(value * b.get(word, 0.0) for word, value in a.items())


class TfidfVectorizer:
    def __init__(self):
        self.idf: dict[str, float] = {}

    def fit(self, documents: list[list[str]]) -> "TfidfVectorizer":
        doc_freq = Counter()
        for tokens in documents:
            doc_freq.update(set(tokens))
        n = len(documents)
        self.idf = {word: math.log((1 + n) / (1 + df)) + 1 for word, df in doc_freq.items()}
        return self

    def transform(self, tokens: list[str]) -> Vector:
        counts = Counter(t for t in tokens if t in self.idf)
        return _unit({word: (1 + math.log(c)) * self.idf[word] for word, c in counts.items()})

    @staticmethod
    def centroid(vectors: list[Vector], keep: int = 400) -> Vector:
        """Average of many vectors (one per class), keeping the strongest words so the saved model stays small."""
        total: Counter = Counter()
        for vector in vectors:
            total.update(vector)
        strongest = dict(total.most_common(keep))
        return _unit(strongest)
