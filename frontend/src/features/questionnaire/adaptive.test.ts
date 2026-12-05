import { describe, expect, it } from "vitest";
import { AdaptiveQuiz, probability, recommendation, subjectsFor, updateTheta } from "./adaptive";
import { QUESTION_BANK, SUBJECTS } from "./questionBank";

const resume = { role: "Frontend Developer", skills: ["React", "JavaScript", "MySQL"], missing: ["Docker"], projects: [], savedAt: 0 };

describe("adaptive quiz", () => {
  it("has 11 subjects and at least 20 questions in each", () => {
    expect(SUBJECTS.length).toBe(11);
    for (const s of SUBJECTS) expect(QUESTION_BANK.filter((q) => q.subject === s).length).toBeGreaterThanOrEqual(20);
  });

  it("maps resume skills to subjects", () => {
    expect(subjectsFor(["React", "Node"]).includes("Web Development")).toBe(true);
    expect(subjectsFor(["PyTorch"]).includes("Machine Learning")).toBe(true);
    expect(subjectsFor(["Docker"]).includes("Cloud & DevOps")).toBe(true);
  });

  it("raises ability after a right answer and lowers it after a wrong one", () => {
    expect(updateTheta(0, "medium", true)).toBeGreaterThan(0);
    expect(updateTheta(0, "medium", false) < 0).toBe(true);
    expect(probability(0, "medium")).toBeCloseTo(0.5);
  });

  it("asks harder questions to someone who keeps answering right", () => {
    const quiz = new AdaptiveQuiz({ count: 10, subject: "DSA", random: () => 0.5 });
    const levels: string[] = [];
    for (let pick = quiz.next(); pick; pick = quiz.next()) { levels.push(pick.question.level); quiz.record(pick.question, true); }
    expect(levels.length).toBe(10);
    expect(levels.slice(-3).every((l) => l === "hard")).toBe(true);
  });

  it("asks easier questions to someone who keeps answering wrong", () => {
    const quiz = new AdaptiveQuiz({ count: 8, subject: "DBMS", random: () => 0.5 });
    const levels: string[] = [];
    for (let pick = quiz.next(); pick; pick = quiz.next()) { levels.push(pick.question.level); quiz.record(pick.question, false); }
    expect(levels.slice(-3).every((l) => l === "easy")).toBe(true);
  });

  it("asks mostly resume subjects and never repeats a question", () => {
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const quiz = new AdaptiveQuiz({ count: 20, resume, random });
    const ids = new Set<number>();
    let fromResume = 0;
    for (let pick = quiz.next(); pick; pick = quiz.next()) {
      ids.add(pick.question.id);
      if (["Web Development", "DBMS", "Cloud & DevOps"].includes(pick.question.subject)) fromResume++;
      quiz.record(pick.question, pick.question.level !== "hard");
    }
    expect(ids.size).toBe(20);
    expect(fromResume).toBeGreaterThanOrEqual(7);
    expect(recommendation(quiz.report()).length).toBeGreaterThan(10);
  });
});
