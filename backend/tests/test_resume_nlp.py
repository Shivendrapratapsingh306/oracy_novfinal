"""Tests for the from-scratch resume NLP model (no database, no network, no LLM).

The sample resumes below are hand-written in different layouts and were never part of the training data.
"""
import pytest

from app.nlp.naive_bayes import MultinomialNaiveBayes
from app.nlp.preprocess import content_tokens, stem, tokenize
from app.nlp.resume_model import load_model
from app.nlp.skills import extract_skill_names
from app.nlp.tfidf import TfidfVectorizer, cosine

DATA_ANALYST = """Sneha Kulkarni
sneha.k@gmail.com | +91 98220 11223 | Nagpur

CAREER OBJECTIVE
Commerce graduate turned analyst who loves finding stories in numbers.

EDUCATION
B.Com (Hons), Hislop College, Nagpur, 2020 - 2023
Post Graduate Diploma in Business Analytics, 2024

TECHNICAL SKILLS
MS Excel (VLOOKUP, pivot tables), MySQL, Power BI, basic Python (pandas)

PROJECTS
Zomato Orders Dashboard
• Cleaned 1 lakh order records and built a Power BI dashboard showing city wise revenue and delivery delays.
Bank Loan Report
• Wrote SQL queries to segment defaulters and summarised findings in an Excel report for the risk team.

INTERNSHIP
Business Analyst Intern, Mahindra Finance (Jan 2024 - Jun 2024)
• Prepared weekly MIS reports and tracked KPIs for branch managers.
"""

FRONTEND = """ROHAN MEHTA
Frontend Engineer
rohan.dev@outlook.com  github.com/rohanm

About
I build fast, accessible web interfaces.

Tech Stack:
React.js, Next.js, TypeScript, JavaScript (ES6), HTML5, CSS3, Tailwind CSS, Git

Work History:
UI Developer Intern - Pixel Labs, Pune (2024)
- Converted Figma screens into responsive React components used by 20k users.
- Cut bundle size by 30% with code splitting and lazy loading.

Personal Projects:
Movie Finder
- Next.js app with search, infinite scroll and dark mode, deployed on Vercel.
"""

DEVOPS = """Kabir Thakur | kabir.thakur@gmail.com | Bengaluru

Professional Summary
Cloud and DevOps engineer with 2 years of experience automating infrastructure.

Experience
DevOps Engineer, CloudNine Systems, 2023 - Present
- Built Jenkins and GitHub Actions pipelines that deploy Docker images to Kubernetes (EKS).
- Wrote Terraform modules for AWS VPC, EC2 and S3; managed Ubuntu servers with Ansible and Bash scripts.
- Set up Prometheus and Grafana dashboards and on-call alerts.

Skills
Linux, Docker, Kubernetes, Terraform, AWS, Jenkins, Git, Bash, Python

Education
B.E. Computer Engineering, PICT Pune, 2022
"""

ML_ENGINEER = """Ananya Iyer
ananya.iyer@gmail.com

Summary
Machine learning engineer focused on NLP and model deployment.

Skills: Python, NumPy, Pandas, Scikit-learn, PyTorch, TensorFlow, SQL, Docker, FastAPI, Statistics

Projects
Resume Screening Model
- Trained a text classifier with TF-IDF features and logistic regression to rank resumes, 91% F1.
Demand Forecasting
- LSTM model in PyTorch to forecast daily demand; served predictions through a FastAPI endpoint.

Experience
ML Intern, Fractal Analytics, Mumbai, 2024
- Tuned gradient boosting models and reduced validation error by 12%.

Education
M.Sc Data Science, Symbiosis, 2025
"""

JAVA = """PRIYA SINGH
Java Developer | priya.singh@yahoo.com | +91 99887 66554

OBJECTIVE:
To work as a Java backend developer in a product company.

ACADEMIC QUALIFICATION:
B.Tech Information Technology, VIT Vellore, CGPA 8.7/10, 2024

KEY SKILLS:
Core Java, Spring Boot, Hibernate, MySQL, REST APIs, Maven, JUnit, Git, Data Structures and Algorithms

PROJECTS UNDERTAKEN:
Hospital Management System
- Spring Boot microservices for patients, doctors and billing with JWT login.
Online Bookstore
- REST service with Hibernate and MySQL, 85% test coverage with JUnit.

CERTIFICATIONS:
Oracle Certified Associate, Java SE 11
"""


def test_preprocessing_basics():
    assert tokenize("Built APIs with Node.js, C++ and CI/CD.") == ["built", "apis", "with", "node.js", "c++", "and", "ci/cd"]
    assert stem("developing") == stem("developed") == "develop"
    assert "the" not in content_tokens("the model and the data")


def test_naive_bayes_learns_simple_classes():
    docs = [["python", "pandas"], ["pandas", "numpy"], ["react", "css"], ["css", "html"]]
    labels = ["data", "data", "web", "web"]
    model = MultinomialNaiveBayes().fit(docs, labels)
    assert model.predict(["numpy"]) == "data"
    assert model.predict(["html", "react"]) == "web"
    probs = model.predict_proba(["python"])
    assert abs(sum(probs.values()) - 1) < 1e-9 and probs["data"] > probs["web"]
    again = MultinomialNaiveBayes.from_dict(model.to_dict())
    assert again.predict(["css"]) == "web"


def test_tfidf_cosine():
    docs = [["python", "sql"], ["react", "css"], ["python", "pandas"]]
    vec = TfidfVectorizer().fit(docs)
    a, b, c = (vec.transform(d) for d in docs)
    assert cosine(a, a) == pytest.approx(1.0)
    assert cosine(a, c) > cosine(a, b) == 0


def test_skill_extraction_handles_aliases():
    skills = extract_skill_names("Worked with ReactJS, node js, sklearn, Postgres and k8s. Spring 2023 semester.")
    assert {"react", "node.js", "scikit-learn", "sql", "kubernetes"} <= set(skills)
    assert "spring boot" not in skills  # "Spring 2023" is a season, not the framework


@pytest.mark.parametrize(
    "resume, expected_role",
    [(DATA_ANALYST, "Data Analyst"), (FRONTEND, "Frontend Developer"), (DEVOPS, "Devops Engineer"),
     (ML_ENGINEER, "Machine Learning Engineer"), (JAVA, "Java Developer")],
)
def test_role_prediction_on_unseen_resumes(resume, expected_role):
    result = load_model().analyze(resume, expected_role)
    top_two = [result["predicted_role"]] + [s["role"] for s in result["suggested_roles"][:1]]
    assert expected_role in top_two, result["fit_rationale"]


def test_sections_projects_and_experience_are_found():
    result = load_model().analyze(DATA_ANALYST, "Data Analyst")
    assert {"education", "skills", "projects"} <= set(result["sections_found"])
    assert any("Zomato" in p for p in result["relevant_projects"])
    assert any("Mahindra" in e for e in result["experience_summary"])
    assert {"excel", "sql", "power bi", "pandas", "python"} <= set(result["matched_requirements"])
    assert result["match_score"] == round(len(result["matched_requirements"]) / len(result["role_requirements"]) * 100)
    assert 1 <= len(result["interview_questions"]) <= 8


def test_free_text_role_is_mapped_and_unknown_role_is_rejected():
    model = load_model()
    assert model.resolve_role("Senior React Developer") == "frontend developer"
    assert model.resolve_role("Data Analyst") == "data analyst"
    with pytest.raises(ValueError, match="not known"):
        model.analyze(JAVA, "Pastry Chef")


def test_same_input_gives_same_score():
    model = load_model()
    assert model.analyze(JAVA, "Java Developer") == model.analyze(JAVA, "Java Developer")


def test_resume_endpoint_uses_nlp_model(monkeypatch):
    import asyncio
    from io import BytesIO

    from starlette.datastructures import UploadFile

    from app.api.v1.endpoints import resume as resume_endpoint

    monkeypatch.setattr(resume_endpoint, "extract_resume_text", lambda content, filename: JAVA)

    async def inline(func, *args):
        return func(*args)

    monkeypatch.setattr(resume_endpoint, "run_in_threadpool", inline)
    upload = UploadFile(filename="resume.pdf", file=BytesIO(b"pdf bytes"))
    response = asyncio.run(resume_endpoint.analyze_resume(target_role="Java Developer", file=upload))

    assert response["analysis_source"] == "nlp"
    assert response["status"] == "role_match"
    assert response["comparison"]["match_score"] == response["nlp_analysis"]["match_score"]
    assert "spring boot" in response["resume_skills"]
