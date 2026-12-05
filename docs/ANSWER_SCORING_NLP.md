# Video interview: NLP answer scoring

Maya asks 10 shuffled questions (technical, behavioural or mixed, 5 + 5). After each answer, the speech-to-text
transcript is marked out of 10 by our own NLP model in the browser. No LLM or AI service is called for marks.

Code: `frontend/src/features/interview/nlp/` · training: `frontend/scripts/train-answer-model.mts`.

## How an answer is marked

1. **Preprocessing:** lowercase, tokenize, remove stop words and fillers, light stemming.
2. **Compare with the ideal answer** (technical questions have one in `technicalBank.ts`; role questions use their tip):
   - TF-IDF cosine similarity between the answer and the ideal answer
   - key-term coverage: share of the ideal answer's 8 highest TF-IDF words found in the answer
   - bigram overlap with the ideal answer
3. **Compare with the question:** TF-IDF cosine similarity, to see whether the answer is on topic.
4. **Discourse cues:** example given, reasoning words ("because", "so that"), STAR parts, numbers, first person,
   filler rate, "I don't know", vocabulary variety, lesson learned, length.
5. **Linear regression** (ridge, solved from scratch) turns the 15 features into marks 0-10. There is one model for
   technical answers and one for behavioural answers. An answer under 12 words gets 0.

The feedback card also shows five criteria (accuracy, depth, structure, clarity, relevance) computed from the same
features, the key points covered and missed, and the ideal answer.

## Training

```
cd frontend
npm run train:answers
```

The script generates 2,930 graded answers from the question banks: full, 75%, 50% and 25% of the ideal answer's
points, with or without examples and reasoning, paraphrased, vague, answers to a different question, "I don't know",
and STAR stories with parts missing. Each gets a mark from how much correct content it holds. The split is by question:
test questions are never seen in training. Results are in `nlp/TRAINING_REPORT.md` (MAE about 0.9 marks out of 10 for
technical answers on unseen questions, against 2.9 for always guessing the average).

## Limits

- Bag-of-words: an answer that uses the right words in a wrong sentence can still get some marks.
- Synonyms the stemmer does not join ("memory" vs "RAM") are not matched.
- Training answers are generated, so marks on real spoken answers are less accurate than the report says.
