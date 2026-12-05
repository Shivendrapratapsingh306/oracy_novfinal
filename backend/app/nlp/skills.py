"""Skill extraction with an n-gram lexicon (gazetteer matching).

The resume is tokenized, every 1-, 2- and 3-word n-gram is looked up in the lexicon below, and each hit is
mapped to one canonical skill name ("reactjs", "react.js" -> "react"). The sentence where a skill first appears
is kept as evidence.
"""
from app.api.services.resume_analyzer import ROLE_SKILLS
from app.nlp.preprocess import ngrams, sentences, tokenize

# canonical skill -> other ways people write it
SKILL_LEXICON: dict[str, list[str]] = {
    "python": ["python3", "python 3"],
    "java": ["core java", "java 8", "java 11", "java 17"],
    "javascript": ["js", "es6", "ecmascript", "vanilla js"],
    "typescript": ["ts"],
    "c++": ["cpp", "c plus plus"],
    "c#": ["c sharp", "csharp"],
    "c": ["c programming", "c language"],
    "golang": ["go lang", "go programming"],
    "kotlin": [],
    "php": [],
    "html": ["html5"],
    "css": ["css3", "scss", "sass"],
    "react": ["reactjs", "react.js", "react js"],
    "next.js": ["nextjs", "next js"],
    "angular": ["angularjs", "angular.js"],
    "vue": ["vuejs", "vue.js"],
    "redux": [],
    "tailwind": ["tailwind css", "tailwindcss"],
    "bootstrap": [],
    "node.js": ["nodejs", "node js", "node"],
    "express": ["express.js", "expressjs"],
    "fastapi": ["fast api"],
    "django": ["django rest framework", "drf"],
    "flask": [],
    "spring boot": ["springboot", "spring framework", "spring mvc"],
    "hibernate": ["jpa"],
    "maven": [],
    "gradle": [],
    "junit": ["junit5", "junit 5"],
    "rest api": ["rest apis", "restful api", "restful apis", "rest", "restful", "api development"],
    "graphql": [],
    "sql": ["mysql", "postgresql", "postgres", "sqlite", "oracle sql", "pl/sql", "ms sql", "sql server", "t-sql"],
    "mongodb": ["mongo db", "mongo"],
    "redis": [],
    "excel": ["ms excel", "microsoft excel", "advanced excel", "vlookup", "pivot tables", "pivot table"],
    "power bi": ["powerbi", "power-bi"],
    "tableau": [],
    "statistics": ["statistical analysis", "hypothesis testing", "probability", "regression analysis"],
    "pandas": [],
    "numpy": [],
    "matplotlib": ["seaborn"],
    "scikit-learn": ["scikit learn", "sklearn"],
    "machine learning": ["ml", "supervised learning", "unsupervised learning"],
    "deep learning": ["dl", "neural networks", "neural network", "cnn", "rnn", "lstm"],
    "tensorflow": ["keras"],
    "pytorch": ["torch"],
    "nlp": ["natural language processing", "text mining"],
    "computer vision": ["opencv", "image processing"],
    "data visualization": ["data visualisation", "dashboards", "dashboard"],
    "spark": ["pyspark", "apache spark"],
    "git": ["github", "gitlab", "version control", "bitbucket"],
    "dsa": ["data structures", "algorithms", "data structures and algorithms", "leetcode", "competitive programming"],
    "oop": ["object oriented programming", "object-oriented programming", "oops"],
    "linux": ["ubuntu", "unix", "centos"],
    "bash": ["shell scripting", "shell script", "bash scripting"],
    "docker": ["containers", "containerization", "dockerfile"],
    "kubernetes": ["k8s", "helm"],
    "ci/cd": ["cicd", "ci cd", "jenkins", "github actions", "gitlab ci", "continuous integration"],
    "aws": ["amazon web services", "ec2", "s3", "lambda"],
    "azure": ["microsoft azure"],
    "gcp": ["google cloud", "google cloud platform"],
    "terraform": ["infrastructure as code"],
    "ansible": [],
    "prometheus": ["grafana", "monitoring"],
    "figma": [],
    "testing": ["unit testing", "pytest", "jest", "selenium", "test cases"],
}

# Single short words that are too ambiguous on their own ("node" can mean a graph node, "rest" can mean rest).
_ONLY_WITH_CONTEXT = {"node", "rest", "restful", "ts", "dl", "torch", "mongo", "monitoring", "containers", "probability",
                      "algorithms", "dashboard", "dashboards", "lambda", "s3", "ec2"}

_SURFACE_TO_SKILL: dict[str, str] = {}
for _canonical, _forms in SKILL_LEXICON.items():
    # a bare "c" is too common (initials, grades), so the language C only counts as "c programming" etc.
    for _form in ([] if _canonical == "c" else [_canonical]) + _forms:
        _SURFACE_TO_SKILL[" ".join(tokenize(_form))] = _canonical

# every skill used by a role must be in the lexicon
for _role_skills in ROLE_SKILLS.values():
    for _skill in _role_skills:
        _SURFACE_TO_SKILL.setdefault(" ".join(tokenize(_skill)), _skill)

_CONTEXT_WORDS = {"node": {"express", "npm", "javascript", "backend"}, "rest": {"api", "apis", "endpoint", "endpoints"},
                  "restful": {"api", "apis", "service", "services"}, "ts": {"typescript", "react", "angular"},
                  "torch": {"pytorch", "model", "deep"}, "mongo": {"database", "db", "mongoose"}}


def extract_skills_with_evidence(text: str) -> list[dict]:
    """Return [{"name": skill, "evidence": sentence}] in order of first appearance."""
    found: dict[str, str] = {}
    for sentence in sentences(text):
        tokens = tokenize(sentence)
        token_set = set(tokens)
        for n in (3, 2, 1):
            for gram in ngrams(tokens, n):
                skill = _SURFACE_TO_SKILL.get(gram)
                if not skill or skill in found:
                    continue
                if gram in _ONLY_WITH_CONTEXT and not (_CONTEXT_WORDS.get(gram, set()) & token_set) and n == 1:
                    # ambiguous single word: accept only if the sentence also looks technical
                    if not any(_SURFACE_TO_SKILL.get(t) and t not in _ONLY_WITH_CONTEXT for t in tokens):
                        continue
                found[skill] = sentence.strip()[:160]
    return [{"name": name, "evidence": evidence} for name, evidence in found.items()]


def extract_skill_names(text: str) -> list[str]:
    return [item["name"] for item in extract_skills_with_evidence(text)]
