import { describe, expect, it } from "vitest";
import { buildAsks } from "./interviewPlan";

describe("interview plan", () => {
  it("builds 10 unique shuffled questions for each type", () => {
    for (const type of ["technical", "behavioural", "mixed"] as const) {
      const asks = buildAsks(type, "Python Developer");
      expect(asks).toHaveLength(10);
      expect(new Set(asks.map((a) => a.q)).size).toBe(10);
      if (type === "technical") expect(asks.every((a) => a.kind === "technical")).toBe(true);
      if (type === "behavioural") expect(asks.every((a) => a.kind === "behavioural")).toBe(true);
      if (type === "mixed") {
        expect(asks.filter((a) => a.kind === "technical")).toHaveLength(5);
        asks.slice(1).forEach((a, i) => expect(a.kind).not.toBe(asks[i].kind));
      }
    }
  });
});
