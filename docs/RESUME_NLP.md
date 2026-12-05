# Resume parsing with our own NLP model

Resume analysis no longer calls Gemini or any other AI tool. It uses an NLP model written from scratch in
`backend/app/nlp/` (plain Python, no ML library) and trained by `python -m app.nlp.train`.

## Pipeline

```
PDF / DOCX
  -> text extraction            (pymupdf, python-docx; only reads the file)
  -> preprocessing              preprocess.py: lowercase, tokenize, stop-word removal, stemming, n-grams
  -> section segmentation       heading classifier + line classifier (Multinomial Naive Bayes)
  -> skill extraction           skills.py: 1-3 word n-gram lookup in a skill lexicon with aliases
  -> role prediction            role classifier (Naive Bayes on unigrams + bigrams)
  -> role similarity            TF-IDF vectors + cosine similarity to each role's profile
  -> match score                required skills found / required skills for the role x 100
  -> interview questions        questions.py: templates filled with the skills and projects found
```

## Files

| File | What it does |
|---|---|
| `app/nlp/preprocess.py` | Tokenizer (keeps `c++`, `node.js`, `ci/cd`), stop words, light suffix stemmer, n-grams |
| `app/nlp/naive_bayes.py` | Multinomial Naive Bayes with Laplace smoothing; save/load as JSON |
| `app/nlp/tfidf.py` | TF-IDF vectorizer, cosine similarity, class centroids |
| `app/nlp/skills.py` | Skill lexicon and n-gram skill extraction with evidence sentences |
| `app/nlp/dataset.py` | Builds the labelled training dataset |
| `app/nlp/train.py` | Trains, tests (80/20 split) and saves the model |
| `app/nlp/resume_model.py` | Loads the trained model and analyses a resume |
| `app/nlp/model/resume_model.json` | The trained model (word probabilities, TF-IDF weights) |
| `app/nlp/model/TRAINING_REPORT.md` | Accuracy, precision, recall, F1 from the last training |
| `data/resume_training_data.csv` | The training data, one row per resume line |

## The three classifiers

1. **Heading classifier**: is a short line a section heading, and of which section? Classes: contact, summary,
   education, experience, projects, skills, certifications, achievements, not_heading. Features: words plus
   "shape" features such as ALL CAPS, ends with a colon, number of words.
2. **Line classifier**: which section does a line belong to, used when a resume has no clear headings.
3. **Role classifier**: which of the 10 roles the whole resume looks like.

Naive Bayes formula: `P(class | words) ∝ P(class) × Π P(word | class)`, with
`P(word | class) = (count + α) / (total words in class + α × vocabulary size)`.

## Training data

No public resume dataset could be downloaded while building this, so `dataset.py` generates 1,200 labelled resumes
(120 per role) from templates: different heading styles, section orders, role-specific projects and experience,
a random part of each role's skills and some noise skills from other roles. Because test resumes come from the same
templates, the test accuracy in the report is close to 100% and is optimistic.

`tests/test_resume_nlp.py` also checks five hand-written resumes in different layouts that were never in training.

To train on real resumes (for example the Kaggle "Resume Dataset", columns `Resume` and `Category`):

```
cd backend
python -m app.nlp.train --data path/to/UpdatedResumeDataSet.csv
```

## Run

```
cd backend
python -m app.nlp.train      # retrain (about 2 seconds)
pytest tests/test_resume_nlp.py
```
