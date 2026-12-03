import { describe, expect, it } from "vitest";
import { pickTechnical } from "./technicalBank";

describe("technical question bank", () => {
  it("never repeats a topic twice in a row and starts at medium", () => {
    for (let run = 0; run < 30; run++) {
      const picked = pickTechnical(8);
      expect(picked).toHaveLength(8);
      expect(picked[0].level).toBe("medium");
      picked.slice(1).forEach((item, i) => expect(item.topic).not.toBe(picked[i].topic));
      expect(new Set(picked.map((item) => item.q)).size).toBe(8);
    }
  });
});
