# Answer scoring model: training report

Trained with `npm run train:answers` (scripts/train-answer-model.mts).

Algorithm: 15 NLP features (TF-IDF cosine, key-term coverage, bigram overlap, discourse cues) + ridge linear regression, one model for technical and one for behavioural answers.

Training data: 2930 generated answers (2700 technical, 230 behavioural), split by question so test questions are never seen in training.

| Model | Train answers | Test answers | MAE (marks) | RMSE | R² | Pearson r | Verdict band accuracy | Baseline MAE |
|---|---|---|---|---|---|---|---|---|
| technical | 2160 | 540 | 0.871 | 1.262 | 0.841 | 0.919 | 75.4% | 2.91 |
| behavioural | 184 | 46 | 0.588 | 0.732 | 0.923 | 0.962 | 78.3% | 2.393 |

MAE = average difference from the true mark (out of 10). Baseline = always guessing the average mark.

Note: the answers are generated from the question bank, so real spoken answers will score less accurately. Labels follow how much of the correct content an answer holds, plus examples and reasoning.

## Feature weights (standardised)

| Feature | Technical | Behavioural |
|---|---|---|
| ref_similarity | 0.786 | 0.000 |
| key_coverage | 0.710 | 0.000 |
| bigram_overlap | 0.707 | 0.000 |
| question_similarity | -0.000 | -0.057 |
| length | -0.070 | 1.971 |
| very_short | 0.145 | 0.008 |
| example | 0.574 | -0.031 |
| reasoning | 0.564 | 0.013 |
| star | -0.047 | 0.857 |
| numbers | -0.005 | 0.253 |
| first_person | 0.188 | 0.404 |
| filler | 0.106 | -0.101 |
| uncertainty | -0.787 | -0.416 |
| diversity | -0.090 | 0.578 |
| learning | 0.000 | 0.045 |
