import test from "node:test";
import assert from "node:assert/strict";
import { mistake, render, TYPES } from "../skills/mistake/mistake.mjs";

const TEXT = "Because the connection number was wrong, we will receive the tomorrow schedule from the support team after lunch.";
const only = (type, o = {}) => mistake(TEXT, { frequency: "high", types: [type], seed: 5, ...o });
const lettersOf = (s) => [...s.toLowerCase()].sort().join("");

test("each error type changes words in its own way", () => {
  for (const type of TYPES) {
    const r = only(type);
    assert.ok(r.changes.length > 0, `${type}: something changed`);
    for (const c of r.changes) {
      assert.notEqual(c.from, c.to);
      assert.equal(c.from[0], c.to[0], `${type}: first letter kept (${c.from} -> ${c.to})`);
      if (type === "transposition") assert.equal(lettersOf(c.from), lettersOf(c.to), "same letters, new order");
      if (type === "omission") assert.equal(c.to.length, c.from.length - 1);
      if (type === "duplication") assert.equal(c.to.length, c.from.length + 1);
      if (type === "substitution") assert.equal(c.to.length, c.from.length);
    }
  }
});

test("example 1-4: one run per type is visible in the text", () => {
  for (const type of TYPES) assert.notEqual(only(type).modified, TEXT, type);
});

test("example 5-6: a seed repeats, another seed differs", () => {
  assert.equal(mistake(TEXT, { frequency: "high", seed: 9 }).modified, mistake(TEXT, { frequency: "high", seed: 9 }).modified);
  assert.notEqual(mistake(TEXT, { frequency: "high", seed: 9 }).modified, mistake(TEXT, { frequency: "high", seed: 10 }).modified);
});

test("example 7: frequency low < medium < high over many seeds", () => {
  const total = (f) => Array.from({ length: 60 }, (_, s) => mistake(TEXT, { frequency: f, seed: s }).changes.length).reduce((a, b) => a + b, 0);
  const [l, m, h] = [total("low"), total("medium"), total("high")];
  assert.ok(l < m && m < h, `${l} < ${m} < ${h}`);
});

test("example 8: URLs, emails, numbers, handles, tags, identifiers and code are never touched", () => {
  const keep = "Write to ana@example.com or @ana_dev about https://example.com/a_b on 2026-03-04, order #12345, build_id v2 and API_KEY with `npm run build` or ```const receive = tomorrow;```.";
  for (let seed = 0; seed < 40; seed++) {
    const out = mistake(keep, { frequency: "high", seed }).modified;
    for (const piece of ["ana@example.com", "@ana_dev", "https://example.com/a_b", "2026-03-04", "#12345", "build_id", "API_KEY", "`npm run build`", "```const receive = tomorrow;```"])
      assert.ok(out.includes(piece), `seed ${seed}: ${piece} intact in: ${out}`);
  }
});

test("example 9: names in the middle of a sentence are kept", () => {
  for (let seed = 0; seed < 40; seed++) {
    const out = mistake("Please ask Pawan Jaiswal and Harshit about Wednesday plans because everyone agreed.", { frequency: "high", seed }).modified;
    assert.ok(out.includes("Pawan Jaiswal") && out.includes("Harshit"), out);
  }
});

test("example 10: short words and first letters stay", () => {
  const r = mistake("It is an ox and the cat sat on a mat.", { frequency: "high", seed: 1 });
  assert.equal(r.modified, r.original, "no word here is long enough");
});

test("example 11: punctuation and spacing are preserved", () => {
  const src = "Hello,  (because) \"tomorrow\" works!\nNew line: receive it.";
  const out = mistake(src, { frequency: "high", seed: 4 }).modified;
  assert.equal(out.replace(/[A-Za-z]+/g, "w"), src.replace(/[A-Za-z]+/g, "w"), "only letters inside words change");
});

test("example 12: bad settings are refused, English only", () => {
  assert.throws(() => mistake("hello there", { language: "fr" }), /English/);
  assert.throws(() => mistake("hello there", { frequency: "extreme" }), /frequency/);
  assert.throws(() => mistake("hello there", { types: ["leetspeak"] }), /unknown error type/);
});

test("example 13: comparison output is labelled as synthetic, never as human typing", () => {
  const r = mistake(TEXT, { frequency: "high", seed: 2 });
  const out = render(r, { compare: true });
  assert.match(out, /ORIGINAL:/);
  assert.match(out, /synthetic typos added by the mistake tool, not human typing/);
  assert.match(out, new RegExp(`CHANGES \\(${r.changes.length}\\)`));
  assert.equal(render(r), r.modified);
});

test("words per mistake: one error in each window of N words, only the fixed steps are allowed", () => {
  const words = Array.from({ length: 120 }, (_, i) => ["Please", "review", "contracts", "tomorrow", "carefully", "before", "signing"][i % 7]).join(" ");
  for (const n of [20, 30, 40, 60]) {
    const r = mistake(words, { every: n, seed: 3 });
    assert.ok(r.changes.length >= Math.floor(120 / n) - 1 && r.changes.length <= Math.ceil(120 / n), `every ${n}: ${r.changes.length}`);
  }
  assert.ok(mistake(words, { every: 20, seed: 1 }).changes.length > mistake(words, { every: 60, seed: 1 }).changes.length);
  assert.equal(mistake(words, { every: 20, seed: 4 }).modified, mistake(words, { every: 20, seed: 4 }).modified);
  assert.throws(() => mistake("hello there", { every: 25 }), /every must be one of/);
});

test("the dashboard copy gives the same output as the skill", async () => {
  const lib = await import("../dashboard/lib/mistake.mjs");
  const t = "Please review the contracts carefully before signing anything tomorrow morning, and send every question to the team so that nothing important gets missed this week by anyone at all";
  for (const o of [{ every: 20, seed: 2 }, { every: 30, seed: 5 }, { frequency: "high", seed: 3 }]) assert.deepEqual(lib.mistake(t, o), mistake(t, o));
});

test("names stay whole: listed names, and the word after Hi/Hello/Dear, are never changed", () => {
  const t = "Hi Harshit, Pawan and Nair will review contracts carefully. Pawan agreed.";
  for (let seed = 0; seed < 60; seed++) {
    const out = mistake(t, { frequency: "high", seed, keep: ["Pawan", "nair"] }).modified;
    for (const name of ["Harshit,", "Pawan", "Nair"]) assert.ok(out.includes(name), `${name} changed in: ${out}`);
  }
});

test("short everyday words such as name, will, this are never changed", () => {
  const t = "Under several different name they use name these days, and this will work when you want it.";
  for (let seed = 0; seed < 80; seed++) {
    const out = mistake(t, { frequency: "high", seed }).modified.split(" ");
    for (const [i, w] of t.split(" ").entries()) if (w.replace(/\W/g, "").length < 6) assert.equal(out[i], w, `short word changed: ${w} -> ${out[i]}`);
  }
});
