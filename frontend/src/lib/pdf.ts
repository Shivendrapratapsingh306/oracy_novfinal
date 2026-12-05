/**
 * A small PDF writer (no library): A4 pages, Helvetica text, wrapping, lines and filled bars.
 * Enough for text reports. Characters outside Latin-1 are replaced, because the built-in PDF fonts cannot draw them.
 */

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 50;

type Rgb = [number, number, number];

// Approximate Helvetica character widths (per 1 pt of font size), good enough for line wrapping.
function charWidth(ch: string, bold: boolean): number {
  let w: number;
  if (ch === " ") w = 0.278;
  else if ("il.,:;'|!".includes(ch)) w = 0.24;
  else if ("ftjr()[]-".includes(ch)) w = 0.33;
  else if ("mwMW".includes(ch)) w = 0.85;
  else if (ch >= "A" && ch <= "Z") w = 0.68;
  else if (ch >= "0" && ch <= "9") w = 0.556;
  else w = 0.52;
  return bold ? w * 1.06 : w;
}

export function textWidth(text: string, size: number, bold = false): number {
  let sum = 0;
  for (const ch of text) sum += charWidth(ch, bold);
  return sum * size;
}

/** Map common Unicode punctuation to Latin-1 and drop what the standard fonts cannot show. */
function toLatin1(text: string): string {
  return text
    .replace(/[‘’‚′]/g, "'").replace(/[“”„″]/g, '"')
    .replace(/[–—−]/g, "-").replace(/…/g, "...").replace(/[•●·]/g, "-")
    .replace(/→/g, "->").replace(/✓|✔/g, "v").replace(/ /g, " ")
    .replace(/[^\x20-\x7e\xa0-\xff]/g, "?");
}

const escape = (text: string) => toLatin1(text).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
const n = (v: number) => (Math.round(v * 100) / 100).toString();

export class PdfDocument {
  private pages: string[][] = [];
  private y = 0;
  readonly width = PAGE_W - MARGIN * 2;
  readonly left = MARGIN;
  private footer: string;

  constructor(footer = "") {
    this.footer = footer;
    this.newPage();
  }

  newPage() {
    this.pages.push([]);
    this.y = PAGE_H - MARGIN;
  }

  private get ops() {
    return this.pages[this.pages.length - 1];
  }

  /** Starts a new page when fewer than `needed` points are left. */
  ensure(needed: number) {
    if (this.y - needed < MARGIN + 20) this.newPage();
  }

  space(points: number) {
    this.y -= points;
  }

  text(x: number, y: number, text: string, size = 10, opts: { bold?: boolean; color?: Rgb } = {}) {
    const [r, g, b] = opts.color ?? [0.12, 0.16, 0.25];
    this.ops.push(`BT /${opts.bold ? "F2" : "F1"} ${size} Tf ${n(r)} ${n(g)} ${n(b)} rg ${n(x)} ${n(y)} Td (${escape(text)}) Tj ET`);
  }

  rect(x: number, y: number, w: number, h: number, color: Rgb) {
    this.ops.push(`${n(color[0])} ${n(color[1])} ${n(color[2])} rg ${n(x)} ${n(y)} ${n(w)} ${n(h)} re f`);
  }

  line(color: Rgb = [0.85, 0.82, 0.76]) {
    this.ensure(16);
    this.y -= 6;
    this.ops.push(`${n(color[0])} ${n(color[1])} ${n(color[2])} RG 0.7 w ${n(this.left)} ${n(this.y)} m ${n(this.left + this.width)} ${n(this.y)} l S`);
    this.y -= 10;
  }

  wrap(text: string, size: number, width: number, bold = false): string[] {
    const lines: string[] = [];
    for (const para of toLatin1(text).split("\n")) {
      let line = "";
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word;
        if (textWidth(next, size, bold) <= width || !line) line = next;
        else { lines.push(line); line = word; }
      }
      lines.push(line);
    }
    return lines;
  }

  /** Wrapped paragraph at the current position. */
  paragraph(text: string, size = 10, opts: { bold?: boolean; color?: Rgb; indent?: number; gap?: number } = {}) {
    const indent = opts.indent ?? 0;
    const lead = size * 1.35;
    for (const line of this.wrap(text, size, this.width - indent, opts.bold)) {
      this.ensure(lead);
      this.y -= lead;
      this.text(this.left + indent, this.y, line, size, opts);
    }
    this.y -= opts.gap ?? 4;
  }

  heading(text: string, size = 14) {
    this.ensure(size * 3);
    this.y -= size * 0.6;
    this.paragraph(text, size, { bold: true, gap: 6 });
  }

  /** Label on the left, value on the right, one row. */
  row(label: string, value: string, size = 10) {
    const lead = size * 1.5;
    this.ensure(lead);
    this.y -= lead;
    this.text(this.left, this.y, label, size, { color: [0.35, 0.4, 0.5] });
    this.text(this.left + this.width - textWidth(toLatin1(value), size, true), this.y, value, size, { bold: true });
  }

  /** Horizontal 0-max bar with a label and value. */
  bar(label: string, value: number | null | undefined, max = 100) {
    this.ensure(26);
    this.y -= 14;
    this.text(this.left, this.y, label, 10);
    const shown = value == null ? "-" : `${value}${max === 100 ? "" : `/${max}`}`;
    this.text(this.left + this.width - textWidth(shown, 10, true), this.y, shown, 10, { bold: true });
    this.y -= 7;
    this.rect(this.left, this.y, this.width, 4, [0.9, 0.87, 0.82]);
    if (value != null) {
      const ratio = Math.max(0, Math.min(1, value / max));
      const color: Rgb = ratio >= 0.7 ? [0.2, 0.55, 0.35] : ratio >= 0.4 ? [0.8, 0.55, 0.15] : [0.75, 0.2, 0.2];
      this.rect(this.left, this.y, this.width * ratio, 4, color);
    }
    this.y -= 4;
  }

  bytes(): Uint8Array {
    const objects: string[] = [];
    const add = (body: string) => { objects.push(body); return objects.length; };
    const catalog = add("");
    const pagesId = add("");
    const fontRegular = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    const fontBold = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    const pageIds: number[] = [];
    this.pages.forEach((ops, index) => {
      const footer = [`BT /F1 8 Tf 0.45 0.5 0.6 rg ${MARGIN} 28 Td (${escape(this.footer)}) Tj ET`,
        `BT /F1 8 Tf 0.45 0.5 0.6 rg ${n(PAGE_W - MARGIN - 40)} 28 Td (${escape(`Page ${index + 1} of ${this.pages.length}`)}) Tj ET`];
      const stream = ops.concat(footer).join("\n");
      const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      pageIds.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${n(PAGE_W)} ${n(PAGE_H)}] /Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R >> >> /Contents ${content} 0 R >>`));
    });
    objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

    let out = "%PDF-1.4\n";
    const offsets: number[] = [];
    objects.forEach((body, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
    out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    // Every character is Latin-1 here, so one byte per character.
    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
    return bytes;
  }

  download(filename: string) {
    const url = URL.createObjectURL(new Blob([this.bytes().buffer as ArrayBuffer], { type: "application/pdf" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
