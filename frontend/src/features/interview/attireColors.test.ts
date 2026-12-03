import { describe, expect, it } from "vitest";
import { deltaE2000, depthFromIta, evaluateAttire, hexToRgb, ita, labToHex, recommendColours, rgbToLab, type Lab, type Rgb } from "./attireColors";

const fill = (rgb: Rgb, n = 2000): Rgb[] => Array.from({ length: n }, () => rgb);

describe("colour maths", () => {
  it("converts sRGB to Lab", () => {
    const [l, a, b] = rgbToLab([255, 255, 255]);
    expect(l).toBeCloseTo(100, 0);
    expect(Math.abs(a) + Math.abs(b)).toBeLessThan(0.5);
    expect(labToHex(rgbToLab(hexToRgb("#1f2a44"))).toLowerCase()).toBe("#1f2a44");
  });
  it("matches published CIEDE2000 reference pairs", () => {
    // Sharma, Wu & Dalal (2005) test data, pairs 1 and 7.
    expect(deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 3);
    expect(deltaE2000([50, 0, 0], [50, -1, 2])).toBeCloseTo(2.3669, 3);
  });
  it("buckets skin depth by ITA", () => {
    expect(depthFromIta(50)).toBe("light");
    expect(depthFromIta(35)).toBe("medium");
    expect(depthFromIta(15)).toBe("tan");
    expect(depthFromIta(-20)).toBe("deep");
  });
});

// Representative skin colours across all depth buckets and undertones.
const SKINS: Record<string, Lab> = {
  lightCool: [75, 12, 12], lightWarm: [74, 10, 20], medium: [65, 13, 21], tan: [55, 14, 24],
  deepWarm: [40, 12, 20], deepNeutral: [32, 10, 14], deepCool: [28, 11, 9],
};

describe("fair, specific recommendations for every skin depth", () => {
  for (const [name, skin] of Object.entries(SKINS)) {
    it(`gives 4 shirts and 3 blazers with clear contrast for ${name}`, () => {
      for (const undertone of ["warm", "cool", "neutral"] as const) {
        const { shirts, blazers } = recommendColours(skin, undertone);
        expect(shirts).toHaveLength(4);
        expect(blazers).toHaveLength(3);
        const contrast = (hex: string) => deltaE2000(skin, rgbToLab(hexToRgb(hex)));
        expect(Math.min(...shirts.map((s) => contrast(s.hex)))).toBeGreaterThan(8);
        expect(new Set(shirts.map((s) => s.name)).size).toBe(4);
      }
    });
  }
  it("every ITA bucket is reachable from the sample skins", () => {
    const buckets = new Set(Object.values(SKINS).map((lab) => depthFromIta(ita(lab))));
    expect(buckets).toEqual(new Set(["light", "medium", "tan", "deep"]));
  });
});

describe("outfit evaluation", () => {
  const skin: Rgb = [198, 150, 120];
  it("flags a top that blends into the skin colour", () => {
    const result = evaluateAttire({ skin: fill(skin), clothes: fill([200, 152, 124]) });
    expect(result.verdict).toBe("could-improve");
    expect(result.reason).toMatch(/close to your skin/);
    expect(result.shirts.length).toBe(4);
  });
  it("approves a navy top with clear contrast", () => {
    expect(evaluateAttire({ skin: fill(skin), clothes: fill([31, 42, 68]) }).verdict).toBe("works");
  });
  it("flags neon colours", () => {
    expect(evaluateAttire({ skin: fill(skin), clothes: fill([57, 255, 20]) }).reason).toMatch(/neon/);
  });
  it("refuses to judge in poor light or without a person", () => {
    expect(evaluateAttire({ skin: fill([20, 15, 12]), clothes: fill([31, 42, 68]) }).verdict).toBe("poor-lighting");
    expect(evaluateAttire({ skin: [], clothes: [] }).verdict).toBe("no-person");
  });
  it("never ranks or judges skin in its wording", () => {
    for (const lab of Object.values(SKINS)) {
      const rgb = hexToRgb(labToHex(lab));
      const text = JSON.stringify(evaluateAttire({ skin: fill(rgb), clothes: fill([31, 42, 68]) }));
      expect(text).not.toMatch(/better skin|fair is|dark skin is|unattractive|ugly/i);
    }
  });
});
