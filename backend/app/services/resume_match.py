"""Deterministic role-match scoring.

The LLM only extracts facts (skills, projects, role requirement names). The percentage is computed here with a fixed
formula, so the same resume and role always give the same number.
"""
import hashlib
import re

from app.api.services.resume_analyzer import ROLE_SKILLS, SKILL_ALIASES, normalize_text

_ALIASES_FOR: dict[str, set[str]] = {}
for _alias, _canonical in SKILL_ALIASES.items():
    _ALIASES_FOR.setdefault(_canonical, set()).add(_alias)

_ANALYSIS_CACHE: dict[str, dict] = {}
_REQUIREMENT_CACHE: dict[str, list[str]] = {}
_CACHE_LIMIT = 200


def cache_key(resume_text: str, role: str) -> str:
    return hashlib.sha256((normalize_text(role) + "\x00" + resume_text).encode("utf-8", "ignore")).hexdigest()


def cached_analysis(key: str) -> dict | None:
    return _ANALYSIS_CACHE.get(key)


def store_analysis(key: str, value: dict) -> None:
    if len(_ANALYSIS_CACHE) >= _CACHE_LIMIT:
        _ANALYSIS_CACHE.pop(next(iter(_ANALYSIS_CACHE)))
    _ANALYSIS_CACHE[key] = value


def requirements_for(role: str, llm_requirements: list[str]) -> list[str]:
    """Configured roles use the built-in list; any other role uses the first list the LLM produced for it (then frozen)."""
    key = normalize_text(role)
    if key in ROLE_SKILLS:
        return sorted(ROLE_SKILLS[key])
    if key not in _REQUIREMENT_CACHE:
        cleaned: list[str] = []
        for item in llm_requirements:
            name = normalize_text(item)
            name = SKILL_ALIASES.get(name, name)
            if name and len(name) <= 30 and name not in cleaned:
                cleaned.append(name)
        _REQUIREMENT_CACHE[key] = cleaned[:10]
    return _REQUIREMENT_CACHE[key]


def _present(skill: str, text: str) -> bool:
    for term in {skill} | _ALIASES_FOR.get(skill, set()):
        if re.search(r"(?<![a-z0-9+#.])" + re.escape(term) + r"(?![a-z0-9+#.])", text):
            return True
    return False


def match_role(resume_text: str, extra_skills: list[str], requirements: list[str]) -> dict:
    """Share of required skills that appear in the resume text or in the extracted skill list."""
    text = normalize_text(resume_text) + " " + " ".join(normalize_text(s) for s in extra_skills)
    matched = [r for r in requirements if _present(r, text)]
    missing = [r for r in requirements if r not in matched]
    score = round(len(matched) / len(requirements) * 100) if requirements else 0
    return {"match_score": score, "matched": matched, "missing": missing}
