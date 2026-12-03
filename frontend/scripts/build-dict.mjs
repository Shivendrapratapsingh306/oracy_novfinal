// Builds src/lib/i18n/dict/<lang>.json from the plain-text word lists in i18n/source/*.txt.
// Each line:  English || Hindi || Telugu || Kannada || Marathi || Punjabi || Bengali
import fs from "node:fs";
import path from "node:path";
const langs = ["hi", "te", "kn", "mr", "pa", "bn"];
const dir = path.resolve("i18n/source");
const out = langs.map(() => ({}));
let rows = 0, bad = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".txt")).sort()) {
  for (const line of fs.readFileSync(path.join(dir, f), "utf8").split("\n")) {
    if (!line.trim() || line.startsWith("#")) continue;
    const parts = line.split(" || ").map((x) => x.trim());
    if (parts.length !== 7) { console.warn(`BAD (${parts.length} parts) in ${f}: ${line.slice(0, 70)}`); bad++; continue; }
    const key = parts[0].replace(/\s+/g, " ");
    langs.forEach((_, i) => { if (parts[i + 1]) out[i][key] = parts[i + 1]; });
    rows++;
  }
}
langs.forEach((l, i) => fs.writeFileSync(`src/lib/i18n/dict/${l}.json`, JSON.stringify(out[i])));
console.log(`${rows} rows, ${bad} bad`);
