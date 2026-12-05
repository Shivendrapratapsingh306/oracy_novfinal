"""Resume-specific interview questions from templates (filled with the skills and projects the NLP model found)."""

SKILL_QUESTIONS: dict[str, tuple[str, str]] = {
    "python": ("What is the difference between a list and a tuple in Python, and when would you use each?",
               "Lists are mutable, tuples are immutable and hashable; tuples for fixed records or dict keys, lists for changing collections."),
    "sql": ("How would you find the second highest salary from an employees table in SQL?",
            "Use ORDER BY with LIMIT/OFFSET, a subquery with MAX below the max, or DENSE_RANK; mention handling duplicates and NULLs."),
    "java": ("Explain the difference between an interface and an abstract class in Java.",
             "Interfaces define a contract (multiple inheritance, default methods); abstract classes share state and code; pick by is-a vs can-do."),
    "javascript": ("What is the difference between let, const and var in JavaScript?",
                   "var is function scoped and hoisted; let and const are block scoped; const cannot be reassigned but objects stay mutable."),
    "react": ("How do useState and useEffect work in React, and when does a component re-render?",
              "useState holds state that triggers re-render on change; useEffect runs side effects after render based on its dependency array."),
    "typescript": ("Why would a team choose TypeScript over JavaScript?",
                   "Static types catch errors early, better editor help and refactoring, self-documenting interfaces; compiles to JavaScript."),
    "html": ("What is semantic HTML and why does it matter?",
             "Tags like header, nav, main, article describe meaning; helps accessibility, SEO and readable code."),
    "css": ("Explain the difference between Flexbox and CSS Grid.",
            "Flexbox is one-dimensional (row or column), Grid is two-dimensional; Grid for page layouts, Flexbox for aligning items."),
    "git": ("What is the difference between git merge and git rebase?",
            "Merge keeps history and adds a merge commit; rebase rewrites commits onto a new base for a linear history; never rebase shared branches."),
    "rest api": ("What makes an API RESTful, and which HTTP status codes do you use most?",
                 "Resources with URLs, stateless requests, HTTP verbs; 200, 201, 400, 401, 404, 500 with correct meaning."),
    "fastapi": ("How does FastAPI use type hints, and what do you get from them?",
                "Pydantic validates request data from type hints, generates OpenAPI docs automatically, async support."),
    "django": ("Explain Django's MVT architecture and the role of the ORM.",
               "Model (data + ORM), View (logic), Template (HTML); ORM maps Python classes to tables and builds SQL queries."),
    "pandas": ("How do you handle missing values in a pandas DataFrame?",
               "Find with isna, then dropna or fillna (mean/median/mode/forward fill) depending on the data and why values are missing."),
    "numpy": ("Why are NumPy arrays faster than Python lists?",
              "Contiguous memory of one type, vectorized operations in C, broadcasting; no per-element Python overhead."),
    "excel": ("How would you use a pivot table or VLOOKUP/XLOOKUP to answer a business question?",
              "Pivot tables summarise by groups; VLOOKUP/XLOOKUP join data from another table by a key; give a concrete example."),
    "power bi": ("How do you build a dashboard in Power BI from raw data?",
                 "Load and clean in Power Query, build a data model with relationships, write DAX measures, choose clear visuals."),
    "tableau": ("What is the difference between a dimension and a measure in Tableau?",
                "Dimensions are categories that slice data; measures are numbers that get aggregated."),
    "statistics": ("Explain p-value in simple words.",
                   "Probability of seeing results this extreme if the null hypothesis were true; small p-value means evidence against it."),
    "machine learning": ("How do you detect and reduce overfitting?",
                         "Gap between train and validation scores; fix with more data, regularization, simpler model, cross-validation, early stopping."),
    "scikit-learn": ("Walk me through training and evaluating a model in scikit-learn.",
                     "Split data, build a pipeline (preprocessing + model), fit, predict, evaluate with the right metric, tune with cross-validation."),
    "deep learning": ("What is the role of an activation function in a neural network?",
                      "Adds non-linearity so the network can learn complex patterns; ReLU, sigmoid, softmax examples."),
    "docker": ("What is the difference between a Docker image and a container?",
               "Image is the read-only template built from a Dockerfile; a container is a running instance of an image."),
    "kubernetes": ("What problems does Kubernetes solve?",
                   "Scheduling containers, scaling, self-healing, rolling updates, service discovery and load balancing."),
    "linux": ("Which Linux commands do you use to check running processes and disk usage?",
              "ps, top/htop, kill; df -h, du -sh; explain one real situation."),
    "aws": ("Which AWS services would you use to deploy a simple web app?",
            "EC2 or Elastic Beanstalk/ECS for compute, S3 for files, RDS for database, IAM for access, CloudWatch for logs."),
    "ci/cd": ("Describe a CI/CD pipeline you have built or would build.",
              "On push: install, lint, test, build artifact/image, deploy to staging then production, with rollback."),
    "node.js": ("What is the event loop in Node.js?",
                "Single thread runs JS; I/O is handed off and callbacks are queued; non-blocking code keeps the server responsive."),
    "mongodb": ("When would you choose MongoDB over a SQL database?",
                "Flexible or nested documents, fast changing schema, horizontal scaling; SQL for strong relations and transactions."),
    "dsa": ("How would you detect a cycle in a linked list?",
            "Floyd's slow and fast pointers: if they meet there is a cycle; O(n) time, O(1) space."),
    "spring boot": ("What does Spring Boot auto-configuration do?",
                    "Configures beans based on dependencies on the classpath and properties, so less boilerplate setup."),
}


def build_questions(role: str, skills: list[dict], projects: list[str], missing: list[str], count: int = 8) -> list[dict]:
    questions: list[dict] = []
    for project in projects[:2]:
        title = project.split(" - ")[0][:80]
        questions.append({
            "q": f"Tell me about your project '{title}'. What problem did it solve and what exactly was your part?",
            "topic": "Project deep-dive",
            "ideal": "State the problem, your own contribution, the tech you used and why, one challenge you solved, and the result.",
        })
    for skill in skills:
        name = skill["name"]
        if len(questions) >= count - 1:
            break
        if name in SKILL_QUESTIONS:
            q, ideal = SKILL_QUESTIONS[name]
            questions.append({"q": q, "topic": name.title(), "ideal": ideal})
    for skill in skills:
        if len(questions) >= count - 1:
            break
        if skill["name"] not in SKILL_QUESTIONS:
            questions.append({
                "q": f"Your resume mentions {skill['name']}. Describe a time you used it and what you learned.",
                "topic": skill["name"].title(),
                "ideal": "Give a specific situation, what you built or solved with it, and a measurable outcome.",
            })
    if missing and len(questions) < count:
        questions.append({
            "q": f"{role.title()} roles often need {missing[0]}. How would you learn it in the next month?",
            "topic": "Learning plan",
            "ideal": "A concrete plan: resources, a small project to practise, and how you would show the skill.",
        })
    return questions[:count]
