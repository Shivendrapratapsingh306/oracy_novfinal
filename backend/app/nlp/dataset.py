"""Builds the labelled training dataset for the resume model.

No public resume dataset could be downloaded here, so resumes are generated from templates with a fixed random seed:
real-looking section headings in many styles, role-specific projects and experience, a random subset of each role's
skills plus noise skills from other roles, and missing sections. Every line knows its true section and every resume
knows its true role, which gives labelled data for all three classifiers.

To train on real resumes instead, pass a CSV with columns `text,role` to the training script (--data file.csv).
"""
import csv
import random
from pathlib import Path

from app.api.services.resume_analyzer import ROLE_SKILLS

FIRST = ["Aarav", "Riya", "Ishaan", "Ananya", "Kabir", "Priya", "Rohan", "Sneha", "Arjun", "Kavya", "Aditya", "Meera",
         "Vivaan", "Pooja", "Siddharth", "Neha", "Yash", "Tanvi", "Harsh", "Diya", "Akanksha", "Shivendra", "Nikhil", "Sakshi"]
LAST = ["Sharma", "Verma", "Patel", "Singh", "Iyer", "Reddy", "Gupta", "Bokade", "Deshmukh", "Nair", "Joshi", "Kulkarni",
        "Mehta", "Chauhan", "Rao", "Kapoor", "Pandey", "Mishra", "Jain", "Thakur"]
CITIES = ["Nagpur", "Pune", "Mumbai", "Bengaluru", "Hyderabad", "Delhi", "Indore", "Chennai", "Jaipur", "Bhopal"]
COLLEGES = ["Visvesvaraya National Institute of Technology", "Shri Ramdeobaba College of Engineering", "Pune Institute of Computer Technology",
            "Vellore Institute of Technology", "Government College of Engineering", "SRM Institute of Science and Technology",
            "Manipal Institute of Technology", "Medi-Caps University", "G H Raisoni College of Engineering", "Amity University"]
DEGREES = ["B.Tech in Computer Science and Engineering", "B.E. in Information Technology", "B.Sc in Computer Science",
           "BCA", "MCA", "B.Tech in Electronics and Telecommunication", "M.Sc in Data Science", "B.Tech in Artificial Intelligence and Data Science"]
COMPANIES = ["Infosys", "TCS", "Wipro", "Accenture", "Persistent Systems", "a fintech startup", "Zensar", "Capgemini",
             "an ed-tech startup", "Cognizant", "LTIMindtree", "a healthcare analytics firm", "Tech Mahindra"]

HEADINGS = {
    "summary": ["Summary", "Professional Summary", "Profile", "Career Objective", "Objective", "About Me", "About", "Profile Summary", "Introduction"],
    "education": ["Education", "Academic Background", "Academic Qualifications", "Educational Qualification", "Academics", "Education Details"],
    "experience": ["Experience", "Work Experience", "Professional Experience", "Internships", "Internship Experience", "Employment History", "Work History"],
    "projects": ["Projects", "Academic Projects", "Personal Projects", "Key Projects", "Project Work", "Projects Undertaken"],
    "skills": ["Skills", "Technical Skills", "Core Competencies", "Tech Stack", "Key Skills", "Technical Proficiency", "Tools and Technologies"],
    "certifications": ["Certifications", "Certificates", "Courses and Certifications", "Licenses and Certifications", "Online Courses"],
    "achievements": ["Achievements", "Awards", "Accomplishments", "Honors and Awards", "Extra-Curricular Activities", "Positions of Responsibility"],
    "contact": ["Contact", "Contact Details", "Personal Details", "Contact Information"],
}

# role -> (words that describe the work, project templates, experience templates)
ROLE_FLAVOUR = {
    "data analyst": (
        ["dashboard", "kpi", "insights", "reporting", "business", "stakeholders", "trends", "sales data", "cleaning", "ad-hoc analysis"],
        [("Sales Performance Dashboard", "Built an interactive dashboard in {a} tracking monthly KPIs and regional sales trends."),
         ("Customer Churn Analysis", "Analysed churn data with {a} and {b} and presented insights that reduced churn by 8%."),
         ("Retail Store Analysis", "Cleaned 50k rows of transaction data in {a}, created pivot reports and charts for stakeholders."),
         ("HR Attrition Report", "Used {a} to find drivers of employee attrition and built a {b} report for managers."),
         ("COVID-19 Data Explorer", "Collected public data, cleaned it with {a} and visualised trends in {b}.")],
        ["Prepared weekly business reports using {a} and {b} for the operations team.",
         "Automated data cleaning in {a}, cutting reporting time by 40%.",
         "Wrote {a} queries to pull sales data and shared insights with stakeholders."],
    ),
    "python developer": (
        ["backend", "scripts", "automation", "apis", "web application", "endpoints", "modules", "packages"],
        [("Task Manager API", "Developed a REST API with {a} and {b} supporting authentication and CRUD operations."),
         ("Web Scraper and Notifier", "Wrote a Python automation script that scrapes prices and sends alerts, scheduled with cron."),
         ("Blog Platform", "Built a blog web application using {a} with {b} database and user login."),
         ("Expense Tracker", "Created an expense tracking app in Python with {a} backend and charts."),
         ("Library Management System", "Implemented a {a} application with {b} for issuing and returning books.")],
        ["Built backend APIs in {a} and wrote unit tests with pytest.",
         "Automated report generation using Python scripts, saving 10 hours a week.",
         "Integrated third-party APIs into the {a} backend and optimised {b} queries."],
    ),
    "software developer": (
        ["software", "features", "debugging", "code review", "object oriented", "problem solving", "modules", "agile"],
        [("Online Code Judge", "Designed a code judge in {a} that compiles and tests submissions against test cases."),
         ("Chat Application", "Built a real-time chat app using {a} and sockets with message history in {b}."),
         ("Inventory Management Software", "Developed inventory software in {a} using OOP principles and {b} storage."),
         ("Pathfinding Visualizer", "Implemented BFS, DFS and Dijkstra algorithms in {a} with a visual grid."),
         ("Hotel Booking System", "Created a booking system in {a} with {b} database and role based access.")],
        ["Developed and debugged features in {a} in an agile team of six.",
         "Fixed 30+ bugs and took part in code reviews using {a}.",
         "Improved module performance by optimising data structures in {a}."],
    ),
    "machine learning engineer": (
        ["model", "training", "prediction", "accuracy", "features", "deployment", "pipeline", "classification", "regression"],
        [("House Price Prediction", "Trained regression models with {a} and {b}, achieving R2 of 0.89 after feature engineering."),
         ("Fake News Classifier", "Built a text classification model using TF-IDF and {a}, reaching 93% accuracy."),
         ("Credit Card Fraud Detection", "Handled class imbalance with SMOTE and trained models in {a}; deployed with {b}."),
         ("Movie Recommendation System", "Developed a recommendation engine using collaborative filtering in {a}."),
         ("Model Serving Pipeline", "Packaged a trained {a} model behind a {b} API with monitoring.")],
        ["Trained and evaluated machine learning models using {a} and {b}.",
         "Built a feature engineering pipeline that improved model accuracy by 6%.",
         "Deployed ML models as APIs and monitored prediction drift."],
    ),
    "frontend developer": (
        ["responsive", "ui", "user interface", "components", "web pages", "accessibility", "design", "browser", "animations"],
        [("Portfolio Website", "Designed a responsive portfolio website with {a} and {b}, scoring 98 on Lighthouse."),
         ("E-commerce Frontend", "Built product listing, cart and checkout pages in {a} with reusable components."),
         ("Weather App", "Created a weather app in {a} that fetches data from a public API with loading states."),
         ("Admin Dashboard UI", "Developed an admin dashboard UI using {a} and {b} with dark mode."),
         ("Landing Page Clone", "Recreated a SaaS landing page with {a}, {b} and smooth animations.")],
        ["Built responsive UI components in {a} from Figma designs.",
         "Improved page load time by 35% by code splitting in {a}.",
         "Fixed cross-browser and accessibility issues using {a} and {b}."],
    ),
    "java developer": (
        ["java", "enterprise", "microservices", "backend services", "spring", "jvm", "multithreading", "collections"],
        [("Banking Microservice", "Developed account and transaction microservices with {a} and {b}."),
         ("Employee Management System", "Built a CRUD application using {a}, Hibernate and {b}."),
         ("Online Quiz Portal", "Created a quiz portal in {a} with JSP, servlets and {b}."),
         ("Library REST Service", "Implemented REST endpoints in {a} with JUnit tests and Maven build.")],
        ["Developed REST services in {a} and wrote JUnit tests.",
         "Worked on {a} microservices and fixed multithreading issues.",
         "Migrated legacy modules to {a} improving response time by 25%."],
    ),
    "backend developer": (
        ["server", "backend", "apis", "database design", "caching", "scalability", "authentication", "microservices"],
        [("URL Shortener Service", "Built a URL shortener with {a}, {b} caching and rate limiting."),
         ("Food Delivery Backend", "Designed REST APIs and database schema with {a} and {b} for orders and payments."),
         ("Authentication Service", "Implemented JWT based auth service in {a} with {b} storage."),
         ("Realtime Notification Server", "Developed a notification server in {a} using websockets and queues.")],
        ["Designed and built scalable backend APIs using {a} and {b}.",
         "Added caching with {a} which reduced database load by 50%.",
         "Containerised backend services with {a} and set up logging."],
    ),
    "full stack developer": (
        ["full stack", "frontend", "backend", "end to end", "web application", "deployment", "mern", "features"],
        [("MERN Social App", "Built a social media app with {a} frontend and {b} backend, deployed on cloud."),
         ("Job Portal", "Developed a full stack job portal using {a} and {b} with resume upload."),
         ("Event Booking Platform", "Created an end to end booking platform with {a}, {b} and payment gateway."),
         ("Collaborative Notes App", "Built a realtime notes app with {a} and {b} using websockets.")],
        ["Developed end to end features across {a} frontend and {b} backend.",
         "Built and deployed full stack web applications for clients using {a}.",
         "Integrated payment and authentication into a {a} application."],
    ),
    "data scientist": (
        ["data", "modeling", "experiments", "insights", "statistical", "predictive", "hypothesis", "analysis", "research"],
        [("Customer Segmentation", "Applied K-Means clustering in {a} on purchase data and profiled segments with {b}."),
         ("Sales Forecasting", "Built time series forecasting models with {a}, reducing error by 15%."),
         ("Sentiment Analysis of Reviews", "Used NLP and {a} to classify product review sentiment."),
         ("A/B Test Analysis", "Designed experiment analysis with statistics and {a} to measure conversion lift."),
         ("Image Classifier", "Trained a CNN with deep learning and {a} for plant disease detection.")],
        ["Built predictive models with {a} and communicated insights to business teams.",
         "Ran statistical tests and experiments using {a} and {b}.",
         "Explored large datasets with {a} and built features for models."],
    ),
    "devops engineer": (
        ["infrastructure", "deployment", "pipeline", "automation", "cloud", "uptime", "monitoring", "servers", "containers"],
        [("CI/CD Pipeline for Microservices", "Set up a pipeline with {a} and {b} for automated build, test and deploy."),
         ("Kubernetes Cluster Setup", "Deployed applications on a {a} cluster with autoscaling and {b}."),
         ("Infrastructure as Code", "Provisioned cloud infrastructure using {a} and automated configuration."),
         ("Monitoring Stack", "Configured Prometheus and Grafana monitoring with alerts for {a} services.")],
        ["Automated deployments with {a} and {b}, cutting release time by 60%.",
         "Managed Linux servers and containers using {a}.",
         "Maintained cloud infrastructure on {a} with 99.9% uptime."],
    ),
}

CERTIFICATES = ["AWS Certified Cloud Practitioner", "Google Data Analytics Professional Certificate - Coursera",
                "Machine Learning by Andrew Ng - Coursera", "Python for Everybody - Coursera", "Meta Front-End Developer Certificate",
                "Oracle Certified Associate Java Programmer", "Certified Kubernetes Administrator (CKA)", "Microsoft Power BI Data Analyst (PL-300)",
                "NPTEL Programming in Java - Elite", "Deep Learning Specialization - Coursera", "IBM Data Science Professional Certificate",
                "The Complete Web Developer Bootcamp - Udemy", "Docker Mastery - Udemy", "SQL for Data Science - Coursera"]
ACHIEVEMENTS = ["Winner, Smart India Hackathon {y}", "Solved 400+ problems on LeetCode and GeeksforGeeks",
                "Secured 2nd place in college coding contest {y}", "Technical head of the coding club for one year",
                "Top 5% in Flipkart GRiD {y}", "Organised a 24-hour hackathon with 300 participants",
                "Published a paper at a national conference {y}", "Volunteer at NSS, led a digital literacy drive",
                "Finalist in Google Solution Challenge {y}", "Rated 4 star on CodeChef"]
SUMMARY = ["{adj} {role} with hands-on experience in {a}, {b} and {c}, looking to build {work}.",
           "Final year student passionate about {work}. Skilled in {a} and {b}.",
           "Aspiring {role} who enjoys {work} and has built projects using {a} and {b}.",
           "Detail-oriented graduate with strong skills in {a}, {b} and {c}, eager to contribute to {work}.",
           "{role} with {n} years of experience delivering {work} using {a}."]
ADJ = ["Motivated", "Results-driven", "Enthusiastic", "Curious", "Detail-oriented", "Self-driven"]
# projects any CS student might list, whatever role they apply for (makes the role harder to guess)
GENERIC_PROJECTS = [("College Event Website", "Made a website for the college fest with registration and a {a} backend."),
                    ("Attendance Management System", "Built an attendance system for classes using {a} and {b}."),
                    ("Chatbot for FAQs", "Created a simple FAQ chatbot using {a}."),
                    ("Tic Tac Toe Game", "Wrote a two player game in {a} with a score board."),
                    ("Student Result Portal", "Developed a portal where students check results, built with {a} and {b}.")]
SOFT = ["communication", "teamwork", "leadership", "problem solving", "time management"]


def _style(heading: str, rng: random.Random) -> str:
    choice = rng.random()
    if choice < 0.4:
        return heading.upper()
    if choice < 0.6:
        return heading + ":"
    if choice < 0.7:
        return heading.upper() + ":"
    if choice < 0.8:
        return heading.lower()
    return heading


def _bullet(text: str, rng: random.Random) -> str:
    return rng.choice(["- ", "• ", "* ", "", "", "➢ "]) + text


def _skills_for(role: str, rng: random.Random) -> list[str]:
    core = sorted(ROLE_SKILLS[role])
    take = rng.sample(core, k=max(2, round(len(core) * rng.uniform(0.45, 1.0))))
    others = sorted(set().union(*ROLE_SKILLS.values()) - set(core))
    take += rng.sample(others, k=rng.randint(0, 6))
    rng.shuffle(take)
    return take


def _fill(template: str, skills: list[str], rng: random.Random, role: str) -> str:
    picks = rng.sample(skills, k=min(3, len(skills))) + ["Python", "SQL", "Git"]
    words, projects, _ = ROLE_FLAVOUR[role]
    return template.format(a=picks[0], b=picks[1], c=picks[2], role=role.title(), adj=rng.choice(ADJ),
                           work=rng.choice(words), n=rng.randint(1, 4), y=rng.randint(2021, 2025))


def generate_resume(role: str, rng: random.Random) -> tuple[list[tuple[str, str, bool]], str]:
    """Return ([(section, line, is_heading)], role)."""
    skills = _skills_for(role, rng)
    words, projects, experience = ROLE_FLAVOUR[role]
    lines: list[tuple[str, str, bool]] = []
    name = f"{rng.choice(FIRST)} {rng.choice(LAST)}"
    lines.append(("contact", name.upper() if rng.random() < 0.5 else name, False))
    if rng.random() < 0.35:
        lines.append(("contact", rng.choice([role.title(), f"Aspiring {role.title()}"]), False))
    contact = [f"{name.split()[0].lower()}.{name.split()[1].lower()}{rng.randint(1, 99)}@gmail.com",
               f"+91 {rng.randint(70000, 99999)} {rng.randint(10000, 99999)}", f"{rng.choice(CITIES)}, India",
               f"linkedin.com/in/{name.split()[0].lower()}-{name.split()[1].lower()}", f"github.com/{name.split()[0].lower()}{rng.randint(1, 99)}"]
    rng.shuffle(contact)
    if rng.random() < 0.5:
        lines.append(("contact", " | ".join(contact[: rng.randint(3, 5)]), False))
    else:
        lines += [("contact", c, False) for c in contact[: rng.randint(2, 5)]]

    blocks: dict[str, list[str]] = {
        "summary": [_fill(rng.choice(SUMMARY), skills, rng, role)],
        "education": [],
        "experience": [],
        "projects": [],
        "skills": [],
        "certifications": rng.sample(CERTIFICATES, k=rng.randint(1, 3)),
        "achievements": [_fill(a, skills, rng, role) for a in rng.sample(ACHIEVEMENTS, k=rng.randint(1, 3))],
    }
    year = rng.randint(2022, 2026)
    blocks["education"] += [f"{rng.choice(DEGREES)}", f"{rng.choice(COLLEGES)}, {rng.choice(CITIES)} | {year - 4} - {year}",
                            rng.choice([f"CGPA: {rng.uniform(6.5, 9.6):.2f}/10", f"Percentage: {rng.randint(62, 92)}%", f"GPA {rng.uniform(7, 9.5):.1f}"])]
    if rng.random() < 0.5:
        blocks["education"] += [f"Class XII, {rng.choice(['CBSE', 'State Board', 'ICSE'])}, {year - 4}, {rng.randint(65, 96)}%"]
    chosen = rng.sample(projects, k=rng.randint(1, 3))
    if rng.random() < 0.4:
        chosen.append(rng.choice(GENERIC_PROJECTS))
    rng.shuffle(chosen)
    for title, template in chosen:
        blocks["projects"].append(title + (f" | {', '.join(rng.sample(skills, k=min(2, len(skills))))}" if rng.random() < 0.5 else ""))
        blocks["projects"].append(_bullet(_fill(template, skills, rng, role), rng))
        if rng.random() < 0.4:
            blocks["projects"].append(_bullet(f"Focused on {rng.choice(words)} and clean, tested code.", rng))
    if rng.random() < 0.75:
        company = rng.choice(COMPANIES)
        title = rng.choice([f"{role.title()} Intern", f"Junior {role.title()}", role.title(), "Software Engineer Intern", "Trainee",
                            "Intern", "Project Intern", "Associate Engineer", "Graduate Engineer Trainee"])
        blocks["experience"].append(f"{title}, {company}" if rng.random() < 0.5 else f"{title} | {company} | {rng.choice(['Jan', 'May', 'Jun', 'Dec'])} {year - 1} - Present")
        for template in rng.sample(experience, k=rng.randint(1, len(experience))):
            blocks["experience"].append(_bullet(_fill(template, skills, rng, role), rng))
    style = rng.random()
    if style < 0.4:
        blocks["skills"].append(", ".join(skills))
    elif style < 0.75:
        half = len(skills) // 2
        blocks["skills"] += [f"Languages: {', '.join(skills[:half])}", f"Tools and Frameworks: {', '.join(skills[half:])}"]
    else:
        blocks["skills"] += [_bullet(s, rng) for s in skills]
    if rng.random() < 0.5:
        blocks["skills"].append(f"Soft skills: {', '.join(rng.sample(SOFT, k=3))}")

    order = ["summary", "education", "skills", "projects", "experience", "certifications", "achievements"]
    if rng.random() < 0.5:
        order = ["summary", "experience", "projects", "skills", "education", "certifications", "achievements"]
    if rng.random() < 0.3:
        middle = order[1:5]
        rng.shuffle(middle)
        order = [order[0], *middle, *order[5:]]
    for section in order:
        if section in ("summary", "certifications", "achievements") and rng.random() < 0.3:
            continue
        if not blocks[section]:
            continue
        lines.append((section, _style(rng.choice(HEADINGS[section]), rng), True))
        lines += [(section, line, False) for line in blocks[section]]
    return lines, role


def generate_dataset(per_role: int = 120, seed: int = 42) -> list[tuple[list[tuple[str, str, bool]], str]]:
    rng = random.Random(seed)
    data = []
    for role in sorted(ROLE_SKILLS):
        for _ in range(per_role):
            data.append(generate_resume(role, rng))
    rng.shuffle(data)
    return data


def save_csv(data, path: Path) -> None:
    """Saves the dataset so it can be opened in Excel: one row per line, with resume id, role, section, heading flag."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["resume_id", "role", "section", "is_heading", "line"])
        for index, (lines, role) in enumerate(data):
            for section, line, heading in lines:
                writer.writerow([index, role, section, int(heading), line])


def load_role_csv(path: Path) -> list[tuple[str, str]]:
    """Real data option: CSV with columns text (or Resume) and role (or Category)."""
    rows = []
    with path.open(newline="", encoding="utf-8", errors="ignore") as handle:
        for row in csv.DictReader(handle):
            text = row.get("text") or row.get("Resume") or row.get("resume") or ""
            role = (row.get("role") or row.get("Category") or row.get("category") or "").strip().lower()
            if text and role:
                rows.append((text, role))
    return rows
