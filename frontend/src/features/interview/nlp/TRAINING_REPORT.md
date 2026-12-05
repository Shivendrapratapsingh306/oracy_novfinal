# Answer scoring model: training report

Trained with `npm run train:answers` (scripts/train-answer-model.mts).

Algorithm: 15 NLP features (TF-IDF cosine, key-term coverage, bigram overlap, discourse cues) + ridge linear regression, one model for technical and one for behavioural answers.

Training data: 4226 generated answers (3996 technical, 230 behavioural), split by question so test questions are never seen in training.

| Model | Train answers | Test answers | MAE (marks) | RMSE | R² | Pearson r | Verdict band accuracy | Baseline MAE |
|---|---|---|---|---|---|---|---|---|
| technical | 3186 | 810 | 0.828 | 1.165 | 0.856 | 0.925 | 75.3% | 2.826 |
| behavioural | 184 | 46 | 0.694 | 0.829 | 0.928 | 0.968 | 84.8% | 2.81 |

MAE = average difference from the true mark (out of 10). Baseline = always guessing the average mark.

Note: the answers are generated from the question bank, so real spoken answers will score less accurately. Labels follow how much of the correct content an answer holds, plus examples and reasoning.

## Feature weights (standardised)

| Feature | Technical | Behavioural |
|---|---|---|
| ref_similarity | 0.752 | 0.000 |
| key_coverage | 0.837 | 0.000 |
| bigram_overlap | 0.635 | 0.000 |
| question_similarity | -0.039 | 0.112 |
| length | -0.118 | 1.882 |
| very_short | 0.178 | 0.124 |
| example | 0.570 | 0.000 |
| reasoning | 0.610 | -0.121 |
| star | -0.050 | 0.812 |
| numbers | -0.018 | 0.258 |
| first_person | 0.178 | 0.295 |
| filler | 0.065 | -0.243 |
| uncertainty | -0.806 | -0.276 |
| diversity | -0.119 | 0.252 |
| learning | 0.000 | 0.108 |
