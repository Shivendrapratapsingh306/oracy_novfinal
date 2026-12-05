"""The trained resume NLP model: loads model/resume_model.json and analyses a resume.

Steps for one resume:
1. Split into lines. A trained Naive Bayes *heading classifier* decides which lines are section headings
   (Education, Projects, ...) and which section they start.
2. Lines before any heading (or in a resume with no headings) are labelled by a *line classifier*.
3. Skills are extracted with the n-gram lexicon (skills.py).
4. A *role classifier* (Naive Bayes on unigrams + bigrams) predicts which job the resume looks like,
   and TF-IDF cosine similarity measures how close it is to each role's profile.
5. The match score is a fixed formula: required skills found / required skills for the role.
"""
import json
import re
from functools import lru_cache
from pathlib import Path

from app.api.services.resume_analyzer import ROLE_SKILLS
from app.nlp.naive_bayes import MultinomialNaiveBayes
from app.nlp.preprocess import content_tokens, features, normalize, tokenize
from app.nlp.skills import extract_skills_with_evidence
from app.nlp.tfidf import TfidfVectorizer, cosine

MODEL_PATH = Path(__file__).resolve().parent / "model" / "resume_model.json"
SECTIONS = ["contact", "summary", "education", "experience", "projects", "skills", "certifications", "achievements"]
NOT_HEADING = "not_heading"

_BULLET_RE = re.compile(r"^\s*([-•●▪◦‣➢✓✔*>]|\d+[.)])\s*")
_YEAR_RE = re.compile(r"\b(19|20)\d{2}\b")


class ModelNotTrainedError(RuntimeError):
    pass


def line_shape(line: str) -> list[str]:
    """Shape features describing how a line looks (not what it says)."""
    stripped = _BULLET_RE.sub("", line.strip())
    words = stripped.split()
    letters = [c for c in stripped if c.isalpha()]
    shape = [f"__len{min(len(words), 6)}__"]
    if letters and all(c.isupper() for c in letters):
        shape.append("__allcaps__")
    elif words and all(w[:1].isupper() for w in words if w[:1].isalpha()):
        shape.append("__titlecase__")
    if stripped.endswith(":"):
        shape.append("__colon__")
    if stripped.endswith("."):
        shape.append("__period__")
    if _BULLET_RE.match(line):
        shape.append("__bullet__")
    if _YEAR_RE.search(stripped):
        shape.append("__year__")
    if "@" in stripped:
        shape.append("__email__")
    if re.search(r"\+?\d[\d\s-]{8,}\d", stripped):
        shape.append("__phone__")
    if re.search(r"https?://|www\.|linkedin|github\.com", stripped.lower()):
        shape.append("__link__")
    if re.search(r"\d+(\.\d+)?\s*(%|cgpa|gpa|/10)", stripped.lower()):
        shape.append("__score__")
    if stripped.count(",") >= 2:
        shape.append("__list__")
    return shape


def heading_features(line: str) -> list[str]:
    return content_tokens(line) + line_shape(line)


def line_features(line: str) -> list[str]:
    return features(line) + line_shape(line)


def resume_features(text: str) -> list[str]:
    return features(text)


def _clean(line: str) -> str:
    return re.sub(r"\s+", " ", _BULLET_RE.sub("", line)).strip(" :|-")


class ResumeNLPModel:
    def __init__(self, data: dict):
        self.heading_clf = MultinomialNaiveBayes.from_dict(data["heading_classifier"])
        self.line_clf = MultinomialNaiveBayes.from_dict(data["line_classifier"])
        self.role_clf = MultinomialNaiveBayes.from_dict(data["role_classifier"])
        self.tfidf = TfidfVectorizer()
        self.tfidf.idf = data["tfidf_idf"]
        self.role_profiles: dict[str, dict[str, float]] = data["role_profiles"]
        self.metrics: dict = data.get("metrics", {})

    # ---------- 1 + 2: sections ----------
    def segment(self, text: str) -> list[tuple[str, str]]:
        """Return (section, line) for every non-empty line."""
        result: list[tuple[str, str]] = []
        current: str | None = None
        for raw in text.splitlines():
            line = raw.strip()
            if not line:
                continue
            words = _clean(line).split()
            if 1 <= len(words) <= 5 and not line.endswith("."):
                probs = self.heading_clf.predict_proba(heading_features(line))
                label = max(probs, key=probs.get)
                if label != NOT_HEADING and probs[label] >= 0.6:
                    current = label
                    result.append(("heading:" + label, line))
                    continue
            section = current or self.line_clf.predict(line_features(line))
            result.append((section, line))
        return result

    @staticmethod
    def _items(lines: list[str], limit: int = 5) -> list[str]:
        """Group a section's lines: a short title line followed by its description lines."""
        items: list[list[str]] = []
        for line in lines:
            text = _clean(line)
            if not text:
                continue
            is_title = len(text.split()) <= 9 and not text.endswith(".") and not _BULLET_RE.match(line)
            if is_title or not items:
                items.append([text])
            elif len(items[-1]) < 2:
                items[-1].append(text)
        out = []
        for parts in items:
            joined = " - ".join(parts)
            out.append(joined if len(joined) <= 180 else joined[:177].rstrip() + "...")
        return out[:limit]

    # ---------- 4: roles ----------
    def role_scores(self, text: str) -> list[dict]:
        tokens = resume_features(text)
        probs = self.role_clf.predict_proba(tokens, scale_to=8)
        vector = self.tfidf.transform(tokens)
        scores = [
            {
                "role": role,
                "probability": round(probs.get(role, 0.0), 4),
                "similarity": round(cosine(vector, profile), 4),
            }
            for role, profile in self.role_profiles.items()
        ]
        return sorted(scores, key=lambda s: (s["probability"], s["similarity"]), reverse=True)

    def resolve_role(self, target_role: str) -> str | None:
        """Map free text like 'Sr. React Developer' to a known role using TF-IDF similarity to each role profile."""
        key = " ".join(tokenize(target_role))
        if key in ROLE_SKILLS:
            return key
        target = set(content_tokens(target_role))
        vector = self.tfidf.transform(features(target_role))
        best, best_score = None, 0.0
        for role in ROLE_SKILLS:
            name_overlap = len(target & set(content_tokens(role))) / max(len(content_tokens(role)), 1)
            score = name_overlap + cosine(vector, self.role_profiles.get(role, {}))
            if score > best_score:
                best, best_score = role, score
        return best if best_score >= 0.34 else None

    # ---------- full analysis ----------
    def analyze(self, text: str, target_role: str) -> dict:
        if not text.strip():
            raise ValueError("No readable text found in resume.")
        segments = self.segment(text)
        by_section: dict[str, list[str]] = {}
        for section, line in segments:
            by_section.setdefault(section, []).append(line)

        skills = extract_skills_with_evidence(text)
        skill_names = [s["name"] for s in skills]
        projects = self._items(by_section.get("projects", []))
        experience = self._items(by_section.get("experience", []))

        role_key = self.resolve_role(target_role)
        if role_key is None:
            raise ValueError(
                "This role is not known to the resume model yet. Try one of: "
                + ", ".join(r.title() for r in ROLE_SKILLS)
                + "."
            )
        requirements = sorted(ROLE_SKILLS[role_key])
        matched = [r for r in requirements if r in skill_names]
        missing = [r for r in requirements if r not in matched]
        match_score = round(len(matched) / len(requirements) * 100) if requirements else 0

        ranking = self.role_scores(text)
        predicted = ranking[0]
        target_rank = next((r for r in ranking if r["role"] == role_key), None)
        rationale = (
            f"{len(matched)} of {len(requirements)} required skills for {role_key.title()} were found. "
            f"The NLP model thinks this resume looks most like a {predicted['role'].title()} "
            f"({round(predicted['probability'] * 100)}% confidence)"
        )
        if target_rank and predicted["role"] != role_key:
            rationale += f"; text similarity to {role_key.title()} is {round(target_rank['similarity'] * 100)}%."
        else:
            rationale += "."

        suggested = []
        for item in ranking:
            if item["role"] == role_key:
                continue
            req = ROLE_SKILLS[item["role"]]
            have = sorted(set(skill_names) & req)
            if not have:
                continue
            suggested.append({
                "role": item["role"].title(),
                "match_score": round(len(have) / len(req) * 100),
                "matching_skills": have,
                "rationale": f"Model confidence {round(item['probability'] * 100)}%, {len(have)} matching skills.",
            })
            if len(suggested) == 3:
                break

        from app.nlp.questions import build_questions  # local import keeps this module light

        return {
            "extracted_skills": skills,
            "relevant_projects": projects,
            "experience_summary": experience,
            "role_requirements": requirements,
            "matched_requirements": matched,
            "missing_requirements": missing,
            "match_score": match_score,
            "fit_rationale": rationale,
            "suggested_roles": suggested,
            "interview_questions": build_questions(role_key, skills, projects, missing),
            "resolved_role": role_key.title(),
            "predicted_role": predicted["role"].title(),
            "predicted_role_confidence": predicted["probability"],
            "sections_found": sorted({s.split(":", 1)[1] for s, _ in segments if s.startswith("heading:")}),
        }


@lru_cache(maxsize=1)
def load_model(path: str = str(MODEL_PATH)) -> ResumeNLPModel:
    model_file = Path(path)
    if not model_file.exists():
        raise ModelNotTrainedError("Resume model is not trained. Run: python -m app.nlp.train (inside backend/).")
    return ResumeNLPModel(json.loads(model_file.read_text(encoding="utf-8")))


def analyze_resume(text: str, target_role: str) -> dict:
    return load_model().analyze(normalize_spacing(text), target_role)


def normalize_spacing(text: str) -> str:
    return "\n".join(line.rstrip() for line in text.replace("\r", "\n").split("\n"))


__all__ = ["ResumeNLPModel", "load_model", "analyze_resume", "ModelNotTrainedError", "SECTIONS", "normalize"]
