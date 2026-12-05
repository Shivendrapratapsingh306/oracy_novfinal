"""Multinomial Naive Bayes text classifier, written from scratch.

Training:   P(class) = docs in class / all docs
            P(word | class) = (count of word in class + alpha) / (all words in class + alpha * vocabulary size)
Prediction: score(class) = log P(class) + sum over words of log P(word | class)   -> softmax -> probabilities
alpha = 1 is Laplace smoothing, so an unseen word never makes a probability zero.
"""
import math
from collections import Counter, defaultdict


class MultinomialNaiveBayes:
    def __init__(self, alpha: float = 1.0):
        self.alpha = alpha
        self.classes: list[str] = []
        self.log_prior: dict[str, float] = {}
        self.log_likelihood: dict[str, dict[str, float]] = {}
        self.log_unseen: dict[str, float] = {}
        self.vocabulary: set[str] = set()

    def fit(self, documents: list[list[str]], labels: list[str]) -> "MultinomialNaiveBayes":
        if len(documents) != len(labels) or not documents:
            raise ValueError("Need the same, non-zero number of documents and labels.")
        doc_count = Counter(labels)
        word_count: dict[str, Counter] = defaultdict(Counter)
        for tokens, label in zip(documents, labels):
            word_count[label].update(tokens)
            self.vocabulary.update(tokens)

        self.classes = sorted(doc_count)
        total_docs = len(documents)
        vocab_size = len(self.vocabulary)
        for label in self.classes:
            self.log_prior[label] = math.log(doc_count[label] / total_docs)
            total_words = sum(word_count[label].values())
            denominator = total_words + self.alpha * vocab_size
            self.log_unseen[label] = math.log(self.alpha / denominator)
            self.log_likelihood[label] = {
                word: math.log((count + self.alpha) / denominator) for word, count in word_count[label].items()
            }
        return self

    def log_scores(self, tokens: list[str]) -> dict[str, float]:
        known = [t for t in tokens if t in self.vocabulary]  # words never seen in training carry no evidence
        scores = {}
        for label in self.classes:
            table, unseen = self.log_likelihood[label], self.log_unseen[label]
            scores[label] = self.log_prior[label] + sum(table.get(t, unseen) for t in known)
        return scores

    def predict_proba(self, tokens: list[str], scale_to: int | None = None) -> dict[str, float]:
        """Class probabilities. Naive Bayes is over-confident on long texts (hundreds of words multiply together),
        so `scale_to=n` rescales the scores as if the text had n words; the ranking of classes does not change."""
        scores = self.log_scores(tokens)
        known = sum(1 for t in tokens if t in self.vocabulary)
        if scale_to and known > scale_to:
            scores = {label: score * scale_to / known for label, score in scores.items()}
        top = max(scores.values())
        exp = {label: math.exp(score - top) for label, score in scores.items()}  # stable softmax
        total = sum(exp.values())
        return {label: value / total for label, value in exp.items()}

    def predict(self, tokens: list[str]) -> str:
        scores = self.log_scores(tokens)
        return max(scores, key=scores.get)

    # ---- save / load as plain JSON ----
    def to_dict(self) -> dict:
        return {
            "alpha": self.alpha,
            "classes": self.classes,
            "log_prior": {k: round(v, 5) for k, v in self.log_prior.items()},
            "log_unseen": {k: round(v, 5) for k, v in self.log_unseen.items()},
            "log_likelihood": {
                label: {w: round(v, 5) for w, v in table.items()} for label, table in self.log_likelihood.items()
            },
        }

    @classmethod
    def from_dict(cls, data: dict) -> "MultinomialNaiveBayes":
        model = cls(alpha=data["alpha"])
        model.classes = list(data["classes"])
        model.log_prior = dict(data["log_prior"])
        model.log_unseen = dict(data["log_unseen"])
        model.log_likelihood = {label: dict(table) for label, table in data["log_likelihood"].items()}
        model.vocabulary = set().union(*(table.keys() for table in model.log_likelihood.values()))
        return model
