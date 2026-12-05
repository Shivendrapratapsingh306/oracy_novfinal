# Personalised quiz and interview (no LLM, no API)

All of this runs in the browser. The candidate's resume skills and quiz ability are kept in `localStorage`
(`src/lib/skillProfile.ts`): `oracy.profile.resume` and `oracy.profile.mastery`.

## 1. Question bank

| Subject | Questions |
|---|---|
| DSA, Java, OOPs, Computer Networks, Operating Systems, DBMS | 36–38 each |
| Python, Web Development, Machine Learning, Software Engineering, Cloud & DevOps (new) | 20 each |

There are 306 questions in total, each with a level (easy / medium / hard). Older questions get their level from
`estimateLevel()`, which uses keywords and question length. New questions are in `questionnaire/questionBankExtra.ts`.

## 2. Adaptive quiz: `questionnaire/adaptive.ts`

**Item Response Theory (Rasch, 1-parameter model) with an Elo-style update.** GRE and GMAT style computer-adaptive tests use the same idea.

- Each subject has an ability score θ. Question difficulty is b: easy = −1, medium = 0, hard = +1.
- Probability of a correct answer: `P = 1 / (1 + e^-(θ − b))`.
- After each answer: `θ ← θ + K·(y − P)`, where K = 0.6, y = 1 for right and 0 for wrong. θ is clamped to [−3, 3].
- The next question in that subject is the one whose b is closest to θ, because that question gives the most information (*maximum information* item selection).
- **Resume personalisation**: a keyword lexicon (`SKILL_SUBJECTS`) maps resume skills to subjects. A skill on the resume gives relevance 1. The target role and missing skills give 0.6.
- **Subject choice** is a weighted random pick: `w = (1 + 4·relevance + 1.5·(1 − sigmoid(θ))) / (1 + 0.5·askedSoFar)`. A subject that came twice in a row has its weight cut sharply.
- **Weak topic**: a topic answered wrong earlier is preferred again, at a lower difficulty.
- **Starting θ**: the saved θ from the last quiz if there is one; otherwise +0.4 for a subject on the resume and −0.4 for any other subject.
- **Results**: a level per subject (Beginner < −0.5 ≤ Intermediate < 0.6 ≤ Advanced) and a recommendation of weak topics to study.
- Every question shows *"Why this question"*, for example "React is on your resume" or "You got the last one right, so a hard one".

The group quiz stays a fixed random quiz, so everyone in the room gets the same questions.

## 3. Personalised interview: `interview/interviewPlan.ts` → `InterviewPlanner`

The interview is built like a real one:

1. A greeting with the candidate's first name, then "Tell me about yourself".
2. A project deep-dive: the first project line from the resume becomes "Walk me through *Oracy*…".
3. Resume skill questions, introduced with "Your resume mentions React…".
4. **Only the selected role's topics are asked** (`ROLE_TOPICS` / `roleTopics()` in `interviewPlan.ts`): e.g. Frontend Developer → Web Development only; DevOps Engineer → Cloud & DevOps, OS, Networks; Java Developer → Java & DSA, DBMS. A role not in the table is matched by keywords; with no match, all topics are used. Resume skill questions that don't fit the role are dropped.
   Within those topics, the **topic choice** is a weighted random pick. A topic from a resume skill has weight 3, from a role keyword 2, from a missing skill 1.5, and any other topic 0.5.
5. **Adaptive difficulty**: the NLP score (0–100) of the last technical answer decides the next question.
   - ≥ 75: a harder question on the same topic ("Good answer. Let's go a bit deeper on DBMS & SQL").
   - < 45: an easier question on the same topic ("That's okay. Let's take a simpler one…").
   - In between: a new topic at the current level.
   - The interview stays on one topic for at most two questions in a row.
6. Closing question: "Why do you want this *role*…".

The technical bank has 148 questions with ideal answers. Python, Web Development, Machine Learning and Cloud & DevOps were added.
The answer-scoring model was retrained on these questions (`npm run train:answers`). On questions it never saw, it scores R² 0.86 and MAE 0.83 out of 10.

This applies to the offline interviewer (Maya, using the browser's voice). In AI-key mode, the realtime model asks its own questions.
