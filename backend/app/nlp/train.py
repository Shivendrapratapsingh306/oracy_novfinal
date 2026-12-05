"""Train the resume NLP model.

Run inside backend/:
    python -m app.nlp.train                      # generated dataset (default)
    python -m app.nlp.train --data resumes.csv   # also learn roles from real resumes (columns: text, role)

What it does:
1. Builds the dataset and splits resumes 80% train / 20% test (split by resume, so test resumes are never seen).
2. Trains three Multinomial Naive Bayes classifiers (heading, line, role) and TF-IDF role profiles.
3. Measures accuracy, precision, recall and F1 on the test resumes.
4. Saves everything to app/nlp/model/resume_model.json and a readable report to TRAINING_REPORT.md.
"""
import argparse
import json
import random
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

from app.api.services.resume_analyzer import ROLE_SKILLS
from app.nlp.dataset import generate_dataset, load_role_csv, save_csv
from app.nlp.naive_bayes import MultinomialNaiveBayes
from app.nlp.resume_model import MODEL_PATH, NOT_HEADING, ResumeNLPModel, heading_features, line_features, resume_features
from app.nlp.tfidf import TfidfVectorizer

DATA_CSV = Path(__file__).resolve().parents[2] / "data" / "resume_training_data.csv"
REPORT_PATH = MODEL_PATH.parent / "TRAINING_REPORT.md"

# names used by the public Kaggle resume dataset -> roles in this app
KAGGLE_ROLE_MAP = {"data science": "data scientist", "web designing": "frontend developer", "java developer": "java developer",
                   "python developer": "python developer", "devops engineer": "devops engineer", "dotnet developer": "software developer",
                   "database": "backend developer", "business analyst": "data analyst"}


def evaluate(model: MultinomialNaiveBayes, docs: list[list[str]], labels: list[str]) -> dict:
    predictions = [model.predict(d) for d in docs]
    classes = sorted(set(labels) | set(predictions))
    confusion = {t: Counter() for t in classes}
    for truth, pred in zip(labels, predictions):
        confusion[truth][pred] += 1
    per_class = {}
    for c in classes:
        tp = confusion[c][c]
        fp = sum(confusion[t][c] for t in classes if t != c)
        fn = sum(confusion[c][p] for p in classes if p != c)
        precision = tp / (tp + fp) if tp + fp else 0.0
        recall = tp / (tp + fn) if tp + fn else 0.0
        f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
        per_class[c] = {"precision": round(precision, 3), "recall": round(recall, 3), "f1": round(f1, 3), "support": tp + fn}
    accuracy = sum(p == t for p, t in zip(predictions, labels)) / len(labels)
    macro_f1 = sum(v["f1"] for v in per_class.values()) / len(per_class)
    return {"accuracy": round(accuracy, 4), "macro_f1": round(macro_f1, 4), "test_size": len(labels), "per_class": per_class,
            "confusion": {t: dict(confusion[t]) for t in classes}}


def build_examples(resumes):
    heading_docs, heading_y, line_docs, line_y, role_docs, role_y = [], [], [], [], [], []
    for lines, role in resumes:
        for section, line, is_heading in lines:
            if is_heading:
                heading_docs.append(heading_features(line))
                heading_y.append(section)
            else:
                line_docs.append(line_features(line))
                line_y.append(section)
                if len(line.split()) <= 5 and not line.endswith("."):
                    heading_docs.append(heading_features(line))
                    heading_y.append(NOT_HEADING)
        role_docs.append(resume_features("\n".join(line for _, line, _ in lines)))
        role_y.append(role)
    return heading_docs, heading_y, line_docs, line_y, role_docs, role_y


def main() -> None:
    parser = argparse.ArgumentParser(description="Train the Oracy resume NLP model.")
    parser.add_argument("--per-role", type=int, default=120, help="generated resumes per role")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--data", type=Path, help="optional CSV of real resumes with columns text, role")
    args = parser.parse_args()

    resumes = generate_dataset(args.per_role, args.seed)
    save_csv(resumes, DATA_CSV)
    split = int(len(resumes) * 0.8)
    train, test = resumes[:split], resumes[split:]
    print(f"Dataset: {len(resumes)} resumes, {sum(len(r[0]) for r in resumes)} lines, {len(ROLE_SKILLS)} roles")
    print(f"Train: {len(train)} resumes | Test: {len(test)} resumes")

    h_x, h_y, l_x, l_y, r_x, r_y = build_examples(train)
    th_x, th_y, tl_x, tl_y, tr_x, tr_y = build_examples(test)

    real_note = ""
    if args.data:
        rows = [(text, KAGGLE_ROLE_MAP.get(role, role)) for text, role in load_role_csv(args.data)]
        rows = [(t, r) for t, r in rows if r in ROLE_SKILLS]
        random.Random(args.seed).shuffle(rows)
        cut = int(len(rows) * 0.8)
        r_x += [resume_features(t) for t, _ in rows[:cut]]
        r_y += [r for _, r in rows[:cut]]
        tr_x += [resume_features(t) for t, _ in rows[cut:]]
        tr_y += [r for _, r in rows[cut:]]
        real_note = f"Real resumes from {args.data.name}: {len(rows)} usable ({cut} train / {len(rows) - cut} test)."
        print(real_note)

    heading_clf = MultinomialNaiveBayes(alpha=0.5).fit(h_x, h_y)
    line_clf = MultinomialNaiveBayes(alpha=0.5).fit(l_x, l_y)
    role_clf = MultinomialNaiveBayes(alpha=1.0).fit(r_x, r_y)

    tfidf = TfidfVectorizer().fit(r_x)
    by_role = defaultdict(list)
    for tokens, role in zip(r_x, r_y):
        by_role[role].append(tfidf.transform(tokens))
    profiles = {role: TfidfVectorizer.centroid(vectors) for role, vectors in by_role.items()}
    keep_words = set().union(*(p.keys() for p in profiles.values()))
    idf = {w: round(v, 4) for w, v in tfidf.idf.items() if w in keep_words or w in role_clf.vocabulary}

    metrics = {
        "heading_classifier": evaluate(heading_clf, th_x, th_y),
        "line_classifier": evaluate(line_clf, tl_x, tl_y),
        "role_classifier": evaluate(role_clf, tr_x, tr_y),
    }
    data = {
        "version": 1,
        "trained_on": date.today().isoformat(),
        "algorithm": "Multinomial Naive Bayes (heading, line, role) + TF-IDF cosine role profiles",
        "dataset": {"resumes": len(resumes), "train": len(train), "test": len(test), "per_role": args.per_role, "seed": args.seed,
                    "real_data": real_note or None},
        "metrics": {k: {"accuracy": v["accuracy"], "macro_f1": v["macro_f1"], "test_size": v["test_size"]} for k, v in metrics.items()},
        "heading_classifier": heading_clf.to_dict(),
        "line_classifier": line_clf.to_dict(),
        "role_classifier": role_clf.to_dict(),
        "tfidf_idf": idf,
        "role_profiles": {r: {w: round(v, 4) for w, v in p.items()} for r, p in profiles.items()},
    }

    # check the full pipeline (sections + roles) on the test resumes
    model = ResumeNLPModel(data)
    correct = total = 0
    for lines, _ in test:
        text = "\n".join(line for _, line, _ in lines)
        predicted = [s.replace("heading:", "") for s, _ in model.segment(text)]
        truth = [s for s, _, _ in lines]
        correct += sum(p == t for p, t in zip(predicted, truth))
        total += len(truth)
    data["metrics"]["section_segmentation"] = {"accuracy": round(correct / total, 4), "test_lines": total}

    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    MODEL_PATH.write_text(json.dumps(data, separators=(",", ":"), sort_keys=True), encoding="utf-8")
    write_report(data, metrics)
    for name, m in data["metrics"].items():
        print(f"{name:24s} accuracy {m['accuracy'] * 100:5.1f}%" + (f"  macro F1 {m['macro_f1']:.3f}" if "macro_f1" in m else ""))
    print(f"Saved model to {MODEL_PATH} ({MODEL_PATH.stat().st_size // 1024} KB)")


def write_report(data: dict, metrics: dict) -> None:
    out = ["# Resume NLP model: training report", "",
           f"Trained on {data['trained_on']} with `python -m app.nlp.train`.", "",
           f"Algorithm: {data['algorithm']}.", "",
           f"Dataset: {data['dataset']['resumes']} generated resumes ({data['dataset']['per_role']} per role), "
           f"{data['dataset']['train']} for training and {data['dataset']['test']} for testing.", ""]
    if data["dataset"]["real_data"]:
        out += [data["dataset"]["real_data"], ""]
    out += ["| Model | Test accuracy | Macro F1 | Test items |", "|---|---|---|---|"]
    for name, m in data["metrics"].items():
        out.append(f"| {name} | {m['accuracy'] * 100:.1f}% | {m.get('macro_f1', '-')} | {m.get('test_size', m.get('test_lines'))} |")
    out += ["", "Note: test resumes are generated by the same templates as training resumes, so these numbers are higher",
            "than they would be on real resumes. Retrain with `--data` on real labelled resumes for an honest score.", ""]
    for name in ("role_classifier", "line_classifier"):
        out += [f"## {name}: per class", "", "| Class | Precision | Recall | F1 | Support |", "|---|---|---|---|---|"]
        for c, v in metrics[name]["per_class"].items():
            out.append(f"| {c} | {v['precision']} | {v['recall']} | {v['f1']} | {v['support']} |")
        out.append("")
    REPORT_PATH.write_text("\n".join(out), encoding="utf-8")


if __name__ == "__main__":
    main()
