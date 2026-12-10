// Pure advice functions: no database, no network. Pages and tests pass the data in.

const pointsFrom = (v) => {
  const m = String(v ?? "").match(/^\s*(\d+(?:\.\d+)?)\s*\/\s*\d+/);
  return m ? Number(m[1]) : null;
};

/** The three biggest gaps in the profile score, each with the fix and the most it can add. */
export function scoreAdvice(breakdown, parts, score, target = 70) {
  const gaps = parts
    .map((p) => {
      const pts = pointsFrom(breakdown?.[p.key]);
      return { key: p.key, label: p.label, tip: p.tip, max: p.max, points: pts, checked: pts != null, gain: p.max - (pts ?? 0) };
    })
    .filter((g) => g.gain > 0)
    .sort((a, b) => b.gain - a.gain || Number(b.checked) - Number(a.checked) || a.label.localeCompare(b.label))
    .slice(0, 3);
  const needed = Math.max(0, target - (score ?? 0));
  const reachable = gaps.reduce((a, g) => a + g.gain, 0);
  return {
    unlocked: score != null && score >= target,
    needed,
    gaps,
    text: score == null ? "Not scored yet."
      : score >= target ? "Outreach is unlocked. Keep the profile fresh."
      : `${needed} more point${needed === 1 ? "" : "s"} unlock outreach. Fixing these ${gaps.length} can add up to ${reachable}.`,
  };
}

const lengthBucket = (body) => {
  const n = String(body || "").length;
  return n < 1000 ? "under 1,000 characters" : n < 1200 ? "1,000 to 1,199 characters" : "1,200 characters or more";
};

const MIN_MEASURED = 4;

/** What to repeat, from this sender's own measured posts only. Never compares senders to each other. */
export function reachAdvice(posts) {
  const rows = posts
    .map((p) => ({ type: p.post_type, hook: p.hook_id == null ? null : `#${p.hook_id}`, length: lengthBucket(p.body), imp: Number(p.metrics?.impressions) }))
    .filter((r) => Number.isFinite(r.imp));
  if (rows.length < MIN_MEASURED)
    return { enough: false, measured: rows.length, repeat: [], text: `${rows.length} post${rows.length === 1 ? "" : "s"} measured. Advice starts at ${MIN_MEASURED}.` };
  const repeat = [];
  for (const [dimension, key] of [["Post type", "type"], ["Hook", "hook"], ["Length", "length"]]) {
    const groups = new Map();
    for (const r of rows) {
      if (r[key] == null) continue;
      const g = groups.get(r[key]) || { n: 0, sum: 0 };
      g.n++; g.sum += r.imp; groups.set(r[key], g);
    }
    const ranked = [...groups.entries()].filter(([, g]) => g.n >= 2).map(([value, g]) => ({ dimension, value, n: g.n, avg: Math.round(g.sum / g.n) })).sort((a, b) => b.avg - a.avg);
    if (ranked.length >= 2 && ranked[0].avg > ranked[ranked.length - 1].avg) repeat.push(ranked[0]);
  }
  return {
    enough: true,
    measured: rows.length,
    repeat,
    text: repeat.length ? "Repeat what worked for this profile: " + repeat.map((r) => `${r.dimension.toLowerCase()} ${r.value} (${r.avg} impressions on average, ${r.n} posts)`).join("; ") + "."
      : "Results are too even to pick a winner yet. Keep varying type and hook.",
  };
}

/** Digital marketing and lead-generation themes. Each sender owns its own, so none repeats across senders. */
export const THEME_PACK = [
  "lead generation basics",
  "outreach that gets replies",
  "content that brings leads",
  "follow-up sequences",
  "offers and landing pages",
  "marketing automation",
  "measuring what works",
  "organic versus paid",
];

export function suggestThemes(owned = [], takenByOthers = [], pack = THEME_PACK, max = 4) {
  const gone = new Set([...owned, ...takenByOthers].map((t) => String(t).toLowerCase().trim()));
  return pack.filter((t) => !gone.has(t.toLowerCase())).slice(0, max);
}
