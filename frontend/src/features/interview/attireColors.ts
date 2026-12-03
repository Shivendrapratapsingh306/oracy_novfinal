/**
 * Outfit colour check: compares garment colours with skin colour on camera and suggests shirt and
 * blazer colours with good contrast. Runs on-device; only the result (no image) leaves the browser.
 * It is a styling tip, never part of any score. Every skin depth gets equally specific, positive advice.
 */
import type { AttireResult, ColourSwatch, DepthLabel, UndertoneLabel } from "./interviewProtocol";

export type Lab = [number, number, number];
export type Rgb = [number, number, number];

function srgbToLinear(channel: number) {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** sRGB (0-255) to CIELAB (D65). */
export function rgbToLab([r, g, b]: Rgb): Lab {
  const [lr, lg, lb] = [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
  const x = (lr * 0.4124 + lg * 0.3576 + lb * 0.1805) / 0.95047;
  const y = lr * 0.2126 + lg * 0.7152 + lb * 0.0722;
  const z = (lr * 0.0193 + lg * 0.1192 + lb * 0.9505) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const [fx, fy, fz] = [f(x), f(y), f(z)];
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function hexToRgb(hex: string): Rgb {
  const value = parseInt(hex.replace("#", ""), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function labToHex([l, a, b]: Lab): string {
  const fy = (l + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;
  const inv = (t: number) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));
  const [x, y, z] = [inv(fx) * 0.95047, inv(fy), inv(fz) * 1.08883];
  const linear = [
    x * 3.2406 + y * -1.5372 + z * -0.4986,
    x * -0.9689 + y * 1.8758 + z * 0.0415,
    x * 0.0557 + y * -0.204 + z * 1.057,
  ];
  return "#" + linear.map((c) => {
    const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
    return Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0");
  }).join("");
}

/** CIEDE2000 colour difference. */
export function deltaE2000([l1, a1, b1]: Lab, [l2, a2, b2]: Lab): number {
  const rad = Math.PI / 180;
  const c1 = Math.hypot(a1, b1);
  const c2 = Math.hypot(a2, b2);
  const cMean = (c1 + c2) / 2;
  const g = 0.5 * (1 - Math.sqrt(cMean ** 7 / (cMean ** 7 + 25 ** 7)));
  const ap1 = (1 + g) * a1;
  const ap2 = (1 + g) * a2;
  const cp1 = Math.hypot(ap1, b1);
  const cp2 = Math.hypot(ap2, b2);
  const hue = (b: number, a: number) => {
    if (a === 0 && b === 0) return 0;
    const h = Math.atan2(b, a) / rad;
    return h < 0 ? h + 360 : h;
  };
  const hp1 = hue(b1, ap1);
  const hp2 = hue(b2, ap2);
  const dl = l2 - l1;
  const dc = cp2 - cp1;
  let dh = 0;
  if (cp1 * cp2 !== 0) {
    dh = hp2 - hp1;
    if (dh > 180) dh -= 360;
    else if (dh < -180) dh += 360;
  }
  const dH = 2 * Math.sqrt(cp1 * cp2) * Math.sin((dh / 2) * rad);
  const lMean = (l1 + l2) / 2;
  const cpMean = (cp1 + cp2) / 2;
  let hMean = hp1 + hp2;
  if (cp1 * cp2 !== 0) {
    if (Math.abs(hp1 - hp2) <= 180) hMean = (hp1 + hp2) / 2;
    else hMean = hp1 + hp2 < 360 ? (hp1 + hp2 + 360) / 2 : (hp1 + hp2 - 360) / 2;
  }
  const t = 1 - 0.17 * Math.cos((hMean - 30) * rad) + 0.24 * Math.cos(2 * hMean * rad) +
    0.32 * Math.cos((3 * hMean + 6) * rad) - 0.2 * Math.cos((4 * hMean - 63) * rad);
  const sl = 1 + (0.015 * (lMean - 50) ** 2) / Math.sqrt(20 + (lMean - 50) ** 2);
  const sc = 1 + 0.045 * cpMean;
  const sh = 1 + 0.015 * cpMean * t;
  const rt = -2 * Math.sqrt(cpMean ** 7 / (cpMean ** 7 + 25 ** 7)) *
    Math.sin(60 * Math.exp(-(((hMean - 275) / 25) ** 2)) * rad);
  return Math.sqrt((dl / sl) ** 2 + (dc / sc) ** 2 + (dH / sh) ** 2 + rt * (dc / sc) * (dH / sh));
}

const chroma = ([, a, b]: Lab) => Math.hypot(a, b);
const hueDeg = ([, a, b]: Lab) => {
  const h = Math.atan2(b, a) * 180 / Math.PI;
  return h < 0 ? h + 360 : h;
};

/** Individual Typology Angle, a standard colorimetric measure of skin lightness. */
export function ita([l, , b]: Lab) {
  return Math.atan2(l - 50, Math.max(1e-3, b)) * 180 / Math.PI;
}

export function depthFromIta(angle: number): DepthLabel {
  if (angle > 41) return "light";
  if (angle > 28) return "medium";
  if (angle > 10) return "tan";
  return "deep";
}

export function undertoneFromLab(skin: Lab): UndertoneLabel {
  const h = hueDeg(skin);
  if (h >= 60) return "warm";
  if (h <= 50) return "cool";
  return "neutral";
}

function median(values: number[]) {
  const sorted = [...values].sort((x, y) => x - y);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
}

/** Median Lab after dropping the darkest and brightest 15% (shadows and highlights). */
export function robustLab(pixels: Lab[]): Lab {
  const sorted = [...pixels].sort((x, y) => x[0] - y[0]);
  const trimmed = sorted.slice(Math.floor(sorted.length * 0.15), Math.ceil(sorted.length * 0.85));
  const use = trimmed.length ? trimmed : sorted;
  return [median(use.map((p) => p[0])), median(use.map((p) => p[1])), median(use.map((p) => p[2]))];
}

/** Small k-means in Lab space. Returns clusters sorted by size. */
export function dominantColours(pixels: Lab[], k = 3, iterations = 10): { lab: Lab; share: number }[] {
  if (!pixels.length) return [];
  const sorted = [...pixels].sort((x, y) => x[0] - y[0]);
  let centres: Lab[] = Array.from({ length: k }, (_, i) => sorted[Math.floor((i + 0.5) * sorted.length / k)]);
  let assignment = new Array<number>(pixels.length).fill(0);
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    assignment = pixels.map((p) => {
      let best = 0;
      let bestDistance = Infinity;
      centres.forEach((c, index) => {
        const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2;
        if (d < bestDistance) { bestDistance = d; best = index; }
      });
      return best;
    });
    centres = centres.map((centre, index) => {
      const members = pixels.filter((_, i) => assignment[i] === index);
      if (!members.length) return centre;
      return [0, 1, 2].map((ch) => members.reduce((sum, p) => sum + p[ch], 0) / members.length) as Lab;
    });
  }
  return centres
    .map((lab, index) => ({ lab, share: assignment.filter((a) => a === index).length / pixels.length }))
    .filter((cluster) => cluster.share > 0)
    .sort((x, y) => y.share - x.share);
}

const sw = (name: string, hex: string): ColourSwatch => ({ name, hex });

const SHIRTS: Record<UndertoneLabel, ColourSwatch[]> = {
  warm: [sw("Ivory", "#FFF6E5"), sw("Light sky blue", "#C9DDF2"), sw("Soft peach", "#F6C9A9"), sw("Sage green", "#B9C8A5"),
    sw("Warm teal", "#2F7F7A"), sw("Coral pink", "#EFA39A"), sw("Mustard", "#D4A62A"), sw("Crisp white", "#FFFFFF")],
  cool: [sw("Crisp white", "#FFFFFF"), sw("Light blue", "#CFE2F7"), sw("Lavender", "#D8CCEE"), sw("Soft pink", "#F2D0DB"),
    sw("Emerald", "#1F7A5A"), sw("Sapphire blue", "#2E5AAC"), sw("Burgundy", "#7A2338"), sw("Icy grey", "#E3E7EC")],
  neutral: [sw("Crisp white", "#FFFFFF"), sw("Light blue", "#CFE2F7"), sw("Dusty pink", "#E6C3C3"), sw("Sage green", "#B9C8A5"),
    sw("Soft lilac", "#D9D0EA"), sw("Teal", "#2A7C80"), sw("Wine", "#6E2639"), sw("Ivory", "#FFF6E5")],
};

const BLAZERS: Record<UndertoneLabel, ColourSwatch[]> = {
  warm: [sw("Navy", "#1F2A44"), sw("Camel", "#B98B5B"), sw("Chocolate brown", "#4E342E"), sw("Olive", "#5A6332"),
    sw("Warm grey", "#8C857B"), sw("Beige", "#CDB99A")],
  cool: [sw("Navy", "#1F2A44"), sw("Charcoal", "#36393F"), sw("Mid grey", "#7A7F87"), sw("Cool blue", "#3D5A80"),
    sw("Light grey", "#B8BDC4"), sw("Black", "#16171A")],
  neutral: [sw("Navy", "#1F2A44"), sw("Charcoal", "#36393F"), sw("Mid grey", "#7A7F87"), sw("Taupe", "#8B7D6B"),
    sw("Stone", "#C2B8A3"), sw("Slate blue", "#4A5D79")],
};

const UNIVERSAL_SHIRT = sw("Light blue", "#CFE2F7");
const UNIVERSAL_BLAZER = sw("Navy", "#1F2A44");

/** Picks colours with clear contrast against the skin colour so the candidate stands out on camera. */
export function recommendColours(skin: Lab, undertone: UndertoneLabel) {
  const contrast = (swatch: ColourSwatch) => deltaE2000(skin, rgbToLab(hexToRgb(swatch.hex)));
  const pick = (list: ColourSwatch[], minContrast: number, count: number, must: ColourSwatch) => {
    const ranked = list.map((swatch) => ({ swatch, contrast: contrast(swatch) }));
    const good = ranked.filter((item) => item.contrast >= minContrast).map((item) => item.swatch);
    const chosen = (good.length >= count ? good : [...good, ...ranked
      .filter((item) => item.contrast < minContrast)
      .sort((x, y) => y.contrast - x.contrast).map((item) => item.swatch)]).slice(0, count);
    if (!chosen.some((item) => item.name === must.name) && contrast(must) >= minContrast * 0.6) chosen[count - 1] = must;
    return chosen;
  };
  return {
    shirts: pick(SHIRTS[undertone], 15, 4, UNIVERSAL_SHIRT),
    blazers: pick(BLAZERS[undertone], 18, 3, UNIVERSAL_BLAZER),
  };
}

export interface AttireInput {
  skin: Rgb[];
  clothes: Rgb[];
  /** Spread of garment lightness, used to spot busy patterns. */
}

export function evaluateAttire({ skin, clothes }: AttireInput): AttireResult {
  if (skin.length < 300 || clothes.length < 300) {
    return {
      verdict: "no-person", garments: [], shirts: [], blazers: [],
      reason: "We could not see enough of your face and top. Sit so your head and shoulders fill the frame, then try again.",
    };
  }
  const skinLab = robustLab(skin.map(rgbToLab));
  if (skinLab[0] < 25 || skinLab[0] > 90) {
    return {
      verdict: "poor-lighting", garments: [], shirts: [], blazers: [],
      reason: skinLab[0] < 25 ? "The light on your face is too dim to judge colours." : "Your face is overexposed, so colours look washed out.",
      lightingTip: "Face a window or put a lamp behind your screen, then run the check again.",
    };
  }
  const undertone = undertoneFromLab(skinLab);
  const depth = depthFromIta(ita(skinLab));
  const clothesLab = clothes.map(rgbToLab);
  const clusters = dominantColours(clothesLab).filter((cluster) => cluster.share >= 0.2);
  const main = clusters[0].lab;
  const lightnessSpread = Math.sqrt(clothesLab.reduce((sum, p) => sum + (p[0] - main[0]) ** 2, 0) / clothesLab.length);
  const issues: string[] = [];
  const contrast = deltaE2000(skinLab, main);
  const c = chroma(main);
  const h = hueDeg(main);

  if (contrast < 12) issues.push("Your top is very close to your skin colour on camera, so you blend into it a little.");
  if (c > 70 && main[0] > 55) issues.push("This colour is very bright for a webcam and can look neon.");
  else if (c > 55 && (h < 35 || h > 345)) issues.push("Bright red tends to glow and blur on webcams.");
  if (lightnessSpread > 26 && clusters.length >= 2 && clusters[1].share > 0.3) issues.push("The pattern looks busy on camera; a plain top keeps attention on you.");
  if (undertone === "warm" && main[0] > 80 && c < 20 && h > 200 && h < 300) issues.push("Icy pastels can look slightly washed out with your warm undertone.");
  if (undertone === "cool" && c > 40 && h > 55 && h < 95) issues.push("Orange and mustard shades are less flattering with your cool undertone than jewel tones.");

  const { shirts, blazers } = recommendColours(skinLab, undertone);
  return {
    verdict: issues.length ? "could-improve" : "works",
    reason: issues[0] ?? "Your outfit has clear contrast with your skin tone and reads well on camera.",
    undertone,
    depth,
    garments: clusters.slice(0, 2).map((cluster) => labToHex(cluster.lab)),
    shirts,
    blazers,
  };
}
