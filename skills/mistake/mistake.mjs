#!/usr/bin/env node
// mistake: adds controlled spelling errors to TEST text, for QA and typo-handling experiments.
// Pure and seeded: the same text, options and seed always give the same result.
// Usage:  node skills/mistake/mistake.mjs [--every 20|30|40|50|60|70 | --freq low|medium|high] [--keep Name1,Name2] [--types transposition,omission,duplication,substitution]
//                                          [--seed N] [--lang en] [--compare] [--json] "text"   (or pipe text in with "-")
import { fileURLToPath } from "node:url";

export const FREQ = { low: 0.08, medium: 0.2, high: 0.4 };
// "One mistake every N words": a fixed ladder, no in-between values. One error is placed at a random spot inside each window of N words.
export const EVERY = [20, 30, 40, 50, 60, 70];
// Short everyday words (name, will, this) turn into a different word or an unreadable one when one letter moves, so only longer words are touched.
const MIN = { transposition: 6, omission: 7, duplication: 6, substitution: 7 };
export const TYPES = ["transposition", "omission", "duplication", "substitution"];

// Neighbouring keys on a QWERTY keyboard, for substitution.
const NEAR = { q: "wa", w: "qes", e: "wrd", r: "etf", t: "ryg", y: "tuh", u: "yij", i: "uok", o: "ipl", p: "ol", a: "qsz", s: "awdx", d: "serfc", f: "drtgv", g: "ftyhb", h: "gyujn", j: "huikm", k: "jiol", l: "kop", z: "asx", x: "zsdc", c: "xdfv", v: "cfgb", b: "vghn", n: "bhjm", m: "njk" };

function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const CODE = /(```[\s\S]*?```|`[^`\n]*`)/;

/** A token is left alone when it looks like a URL, email, number, handle, hashtag, identifier, path or an ALL-CAPS code. */
const protectedToken = (t) => /[\d@#_/\\:.]|^[A-Z]{2,}$/.test(t.replace(/[.,;:!?)"'\]]+$/, "").replace(/^[("'[]+/, "")) && !/^[A-Za-z]+[.,;:!?]$/.test(t);

function swapOne(word, type, r) {
  const L = word.length, lo = 1; // never touch the first letter: readers still recognise the word
  const pos = (max) => lo + Math.floor(r() * (max - lo));
  for (let tries = 0; tries < 8; tries++) {
    if (type === "transposition" && L >= MIN.transposition) { const i = pos(L - 1); if (word[i].toLowerCase() !== word[i + 1].toLowerCase()) return word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2); }
    if (type === "omission" && L >= MIN.omission) { const i = pos(L); return word.slice(0, i) + word.slice(i + 1); }
    if (type === "duplication" && L >= MIN.duplication) { const i = pos(L); return word.slice(0, i + 1) + word[i] + word.slice(i + 1); }
    if (type === "substitution" && L >= MIN.substitution) {
      const i = pos(L), ch = word[i], near = NEAR[ch.toLowerCase()];
      if (near) { const n = near[Math.floor(r() * near.length)]; return word.slice(0, i) + (ch === ch.toUpperCase() ? n.toUpperCase() : n) + word.slice(i + 1); }
    }
  }
  return null;
}

/**
 * @param {string} text  explicitly supplied TEST text
 * @param {{keep?: string[], every?: 20|30|40|50|60|70, frequency?: "low"|"medium"|"high", types?: string[], seed?: number, language?: string}} o
 * @returns {{original: string, modified: string, changes: {from: string, to: string, type: string}[], options: object}}
 */
export function mistake(text, o = {}) {
  const frequency = o.frequency || "medium", types = o.types && o.types.length ? o.types : TYPES, seed = o.seed ?? 1, language = o.language || "en";
  if (language !== "en") throw new Error("only English (en) is supported");
  if (!(frequency in FREQ)) throw new Error("frequency must be low, medium or high");
  const bad = types.filter((t) => !TYPES.includes(t));
  if (bad.length) throw new Error(`unknown error type: ${bad.join(", ")}`);
  const every = o.every == null ? 0 : Number(o.every);
  if (every && !EVERY.includes(every)) throw new Error(`every must be one of ${EVERY.join(", ")}`);
  const r = rng(seed), p = FREQ[frequency], changes = [];
  // Names are never changed: the ones you list, and the word right after Hi / Hello / Hey / Dear.
  const keep = new Set((o.keep || []).map((w) => String(w).trim().toLowerCase()).filter(Boolean));
  let afterGreeting = false, sentenceStart = true, wc = 0, win = -1, target = 0, placed = false;
  const modified = String(text).split(CODE).map((part, k) => {
    if (k % 2 === 1) return part; // code is never changed
    return part.split(/(\s+)/).map((tok) => {
      if (/^\s*$/.test(tok)) return tok;
      const idx = wc++;
      if (every && Math.floor(idx / every) !== win) { win = Math.floor(idx / every); target = Math.floor(r() * every); placed = false; }
      const start = sentenceStart;
      sentenceStart = /[.!?]["')\]]*$/.test(tok);
      const m = tok.match(/^([("'[]*)([A-Za-z]+)([^A-Za-z]*)$/);
      if (!m || protectedToken(tok)) return tok;
      const [, pre, word, post] = m;
      const greeted = afterGreeting; afterGreeting = /^(hi|hello|hey|dear)$/i.test(word);
      if (greeted || keep.has(word.toLowerCase())) return tok;
      if (/^[A-Z]/.test(word) && !start) return tok; // a capital in mid-sentence is probably a name
      if (every ? placed || idx - win * every < target : r() >= p) return tok;
      const type = types[Math.floor(r() * types.length)];
      const to = swapOne(word, type, r);
      if (!to || to === word) return tok;
      placed = true;
      changes.push({ from: word, to, type });
      return pre + to + post;
    }).join("");
  }).join("");
  return { original: String(text), modified, changes, options: { frequency, every: every || null, types, seed, language } };
}

/** What the tool prints. Always says the text was changed by the tool, never that a person typed it. */
export function render(res, { compare = false } = {}) {
  if (!compare) return res.modified;
  return `ORIGINAL:\n${res.original}\n\nMODIFIED (synthetic typos added by the mistake tool, not human typing):\n${res.modified}\n\nCHANGES (${res.changes.length}): ${res.changes.map((c) => `${c.from} -> ${c.to} [${c.type}]`).join(", ") || "none"}`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const a = process.argv.slice(2), val = (f) => { const i = a.indexOf(f); return i >= 0 ? a[i + 1] : undefined; };
  const flags = new Set(["--freq", "--every", "--keep", "--types", "--seed", "--lang"]);
  const rest = a.filter((x, i) => !x.startsWith("--") && !flags.has(a[i - 1]));
  const read = async () => rest[0] === "-" || !rest.length ? (await new Promise((ok) => { let s = ""; process.stdin.on("data", (d) => (s += d)); process.stdin.on("end", () => ok(s)); })) : rest.join(" ");
  try {
    const res = mistake(await read(), { frequency: val("--freq"), every: val("--every"), keep: val("--keep")?.split(","), types: val("--types")?.split(","), seed: val("--seed") ? Number(val("--seed")) : undefined, language: val("--lang") });
    console.log(a.includes("--json") ? JSON.stringify(res, null, 2) : render(res, { compare: a.includes("--compare") }));
  } catch (e) { console.error("mistake:", e.message); process.exit(1); }
}
