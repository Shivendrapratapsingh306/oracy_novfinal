import { describe, expect, it } from "vitest";
import { InterviewPlanner, projectTitle, topicWeights } from "./interviewPlan";

const resume = {
  skills: ["React", "Node.js", "MongoDB"], missing_skills: ["Docker"],
  projects: ["Oracy – AI interview coach built with Next.js and FastAPI"], experience: [],
  questions: [{ q: "How did you manage state in your React app?", topic: "React", ideal: "useState, context, lifting state up, reducers, server state with fetch caching." }],
};

function run(planner: InterviewPlanner, score: (i: number) => number) {
  const asks = [planner.first()];
  for (let n = planner.next(score(0)); n; n = planner.next(score(asks.length))) asks.push(n);
  return asks;
}

describe("personalised interview planner", () => {
  it("opens with an introduction, asks about the resume project and closes with 'why this role'", () => {
    const asks = run(new InterviewPlanner({ type: "mixed", role: "Frontend Developer", resume }), () => 60);
    expect(asks.length).toBe(10);
    expect(asks[0].topic).toBe("Introduction");
    expect(asks.some((a) => a.topic === "Your project" && a.q.includes("Oracy"))).toBe(true);
    expect(asks[asks.length - 1].topic).toBe("Closing");
    expect(new Set(asks.map((a) => a.q)).size).toBe(10);
    expect(asks.every((a) => a.say.includes(a.q))).toBe(true);
  });

  it("weights topics from the resume and role", () => {
    const w = topicWeights("Frontend Developer", resume);
    expect(w["Web Development"]).toBe(3);
    expect(w["DBMS & SQL"]).toBe(3);
    expect(w["Cloud & DevOps"]).toBe(1.5);
    expect(w["Operating Systems"]).toBe(0.5);
  });

  it("asks the resume skill question and mostly resume topics", () => {
    const asks = run(new InterviewPlanner({ type: "technical", role: "Frontend Developer", resume }), () => 60);
    expect(asks.some((a) => a.say.includes("Your resume mentions React"))).toBe(true);
    const tech = asks.filter((a) => a.kind === "technical");
    const personal = tech.filter((a) => ["Web Development", "DBMS & SQL", "React", "Cloud & DevOps"].includes(a.topic)).length;
    expect(personal >= tech.length / 2).toBe(true);
  });

  it("goes deeper after a strong answer and simpler after a weak one", () => {
    const strong = run(new InterviewPlanner({ type: "technical", role: "Backend Developer", random: () => 0.3 }), () => 90);
    expect(strong.some((a) => a.say.includes("go a bit deeper"))).toBe(true);
    expect(strong[strong.length - 1].level).toBe("hard");
    const weak = run(new InterviewPlanner({ type: "technical", role: "Backend Developer", random: () => 0.3 }), () => 20);
    expect(weak.some((a) => a.say.includes("simpler one"))).toBe(true);
    expect(weak[weak.length - 1].level).toBe("easy");
  });

  it("asks only the selected role's topics", () => {
    const cases: [string, string[]][] = [
      ["Frontend Developer", ["Web Development"]],
      ["DevOps Engineer", ["Cloud & DevOps", "Operating Systems", "Computer Networks"]],
      ["Machine Learning Engineer", ["Machine Learning", "Python"]],
      ["Java Developer", ["Java & DSA", "DBMS & SQL"]],
    ];
    for (const [role, topics] of cases) {
      for (let attempt = 0; attempt < 5; attempt++) {
        const asks = run(new InterviewPlanner({ type: "technical", role, resume: { ...resume, questions: [] } }), () => 60);
        const tech = asks.filter((a) => a.kind === "technical");
        expect(tech.length).toBe(8);
        expect(tech.every((a) => topics.includes(a.topic))).toBe(true);
        expect(new Set(asks.map((a) => a.q)).size).toBe(asks.length);
      }
    }
  });

  it("drops resume skill questions that do not fit the role", () => {
    const javaQ = { q: "Explain the JVM memory model.", topic: "Java", ideal: "heap stack metaspace garbage collection" };
    const asks = run(new InterviewPlanner({ type: "technical", role: "Frontend Developer", resume: { ...resume, questions: [javaQ, ...resume.questions] } }), () => 60);
    expect(asks.some((a) => a.q === javaQ.q)).toBe(false);
    expect(asks.some((a) => a.q.includes("React app"))).toBe(true);
  });

  it("shortens project lines into a title", () => {
    expect(projectTitle("• Oracy – AI interview coach built with Next.js")).toBe("Oracy");
  });
});
