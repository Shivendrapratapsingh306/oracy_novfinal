import { normalize } from "./languages";

type Dict = Record<string, string>;

const ATTRS = ["placeholder", "aria-label", "title", "alt"];
const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "CODE", "PRE", "TEXTAREA", "SVG", "PATH", "CANVAS"]);

/**
 * Swaps visible English text for its translation, in place. Text it cannot find stays as it is (English).
 * The original of every changed node is remembered so switching language, or back to English, always starts from the source text.
 */
export class DomTranslator {
  private dict: Dict | null = null;
  private originals = new WeakMap<Node, string>();
  private lastSet = new WeakMap<Node, string>();
  private attrOriginals = new WeakMap<Element, Record<string, string>>();
  private observer: MutationObserver | null = null;
  private paused = false;

  setDict(dict: Dict | null) {
    this.dict = dict;
    this.paused = true;
    this.walk(document.body);
    this.paused = false;
    if (!this.observer) this.start();
  }

  private start() {
    this.observer = new MutationObserver((records) => {
      if (this.paused) return;
      this.paused = true;
      for (const r of records) {
        if (r.type === "characterData") this.text(r.target);
        else if (r.type === "attributes") this.attrs(r.target as Element);
        else r.addedNodes.forEach((n) => this.walk(n));
      }
      this.paused = false;
    });
    this.observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  stop() { this.observer?.disconnect(); this.observer = null; }

  private translate(src: string): string | undefined {
    if (!this.dict) return undefined;
    return this.dict[normalize(src)];
  }

  private text(node: Node) {
    const parent = node.parentElement;
    if (!parent || SKIP.has(parent.tagName.toUpperCase()) || parent.closest("[data-notranslate]")) return;
    const current = node.nodeValue ?? "";
    // If React wrote new text, that is the new source.
    if (this.lastSet.get(node) !== current) this.originals.set(node, current);
    const original = this.originals.get(node) ?? current;
    const tr = this.translate(original);
    const next = tr ? `${/^\s*/.exec(original)?.[0] ?? ""}${tr}${/\s*$/.exec(original)?.[0] ?? ""}` : original;
    if (next !== current) node.nodeValue = next;
    this.lastSet.set(node, next);
    if (!this.originals.has(node)) this.originals.set(node, original);
  }

  private attrs(el: Element) {
    if (el.closest("[data-notranslate]")) return;
    const saved = this.attrOriginals.get(el) ?? {};
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (v == null) continue;
      const marker = saved[`~${a}`];
      if (marker !== v) saved[a] = v; // changed by the app, so this is the new source
      const tr = this.translate(saved[a]);
      const next = tr ?? saved[a];
      if (next !== v) el.setAttribute(a, next);
      saved[`~${a}`] = next;
    }
    this.attrOriginals.set(el, saved);
  }

  private walk(root: Node) {
    if (root.nodeType === Node.TEXT_NODE) { this.text(root); return; }
    if (root.nodeType !== Node.ELEMENT_NODE) return;
    const el = root as Element;
    if (SKIP.has(el.tagName.toUpperCase())) return;
    this.attrs(el);
    el.querySelectorAll("*").forEach((child) => { if (!SKIP.has(child.tagName.toUpperCase())) this.attrs(child); });
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n: Node | null;
    while ((n = walker.nextNode())) this.text(n);
  }
}
