import { describe, expect, it } from "vitest";
import { contentTerms, cosine, keyPoints, scoreAnswer, stem, tfidf, tokenize, type AnswerModel } from "./answerScorer";
import trained from "./answerModel.json";

const model = trained as AnswerModel;
const question = "What is the difference between a process and a thread?";
const reference = "A process has its own address space; threads of one process share code, heap and files but have separate stacks and registers. Threads are lighter to create and switch.";
const technical = (answer: string) => scoreAnswer({ question, answer, reference, kind: "technical" }, model);

describe("NLP answer scorer", () => {
  it("preprocesses speech-like text", () => {
    expect(tokenize("Threads share the HEAP, e.g. in C++.")).toEqual(["threads", "share", "the", "heap", "e.g", "in", "c++"]);
    expect(stem("scheduling")).toBe(stem("scheduled"));
    expect(contentTerms("the process and the thread")).toEqual(["process", "thread"]);
  });

  it("computes TF-IDF cosine similarity", () => {
    const a = tfidf(["process", "thread"], {}, 1);
    expect(cosine(a, a)).toBeCloseTo(1);
    expect(cosine(a, tfidf(["sql", "join"], {}, 1))).toBe(0);
  });

  it("splits the reference into key points", () => {
    expect(keyPoints(reference).length).toBeGreaterThanOrEqual(3);
  });

  it("ranks a complete answer above a vague one, and a vague one above 'I don't know'", () => {
    const good = technical("a process has its own memory so its address space is separate whereas threads live inside a process and share the heap the code and open files but each thread has its own stack and registers because of that threads are lighter and switching between them is faster for example a browser runs many threads in one process");
    const vague = technical("process and thread are both very important concepts in operating systems and they are used everywhere in computers and companies ask this a lot in interviews");
    const unsure = technical("sorry i don't know this one i am not sure about the difference at all");
    expect(good.score).toBeGreaterThanOrEqual(7);
    expect(good.score).toBeGreaterThan(vague.score);
    expect(vague.score).toBeGreaterThanOrEqual(unsure.score);
    expect(unsure.score).toBeLessThanOrEqual(2);
  });

  it("gives 0 to very short answers and keeps marks in 0-10", () => {
    expect(technical("a thread is small").score).toBe(0);
    const result = technical("threads share memory ".repeat(40));
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(10);
  });

  it("scores behavioural answers on the STAR structure", () => {
    const q = "Tell me about a time you disagreed with a teammate. How did you handle it and what was the outcome?";
    const star = scoreAnswer({ question: q, kind: "behavioural", answer: "in my third year we had a college project with a team of four and i disagreed with a teammate about the database my goal was to finish the backend before the deadline so i listened to his reasons then i set up a short call and we compared the trade offs as a result we finished two days early and the query time dropped by 40 percent i learned that data beats opinions" }, model);
    const generic = scoreAnswer({ question: q, kind: "behavioural", answer: "i am a team player and i always respect everyone so i never really have disagreements with people i just go with the flow every time" }, model);
    expect(star.score).toBeGreaterThan(generic.score + 3);
    expect(star.verdict).toMatch(/Strong|Good/);
  });

  it("is deterministic", () => {
    const answer = "threads share the heap but each has its own stack because they belong to the same process";
    expect(technical(answer)).toEqual(technical(answer));
  });
});
