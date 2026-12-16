"use client";
import { useMemo, useState } from "react";
import { EVERY, TYPES, mistake } from "../../lib/mistake.mjs";

const SAMPLES: Record<string, string> = {
  "Connection note": "Hi Anna, saw your post on how Northwind cut onboarding from three weeks to one. I run operations for a small design studio and we are stuck on the same problem. Would love to follow along and learn what worked for you.",
  "First message": "Thanks for connecting, Rahul. I help B2B teams turn scattered campaigns into one predictable lead system. You mentioned hiring two sales reps this quarter, so I thought a short note on how we set up pipeline reviews might be useful. Happy to share it if you want it.",
  "Follow-up": "Hi Meera, just checking that my note about the Pune event did not get buried. We are keeping eight seats for founders who handle their own sales, and I would be glad to hold one for you. No pressure at all if the timing is wrong.",
  "Comment": "This matches what we saw last year. The campaigns spiked for a month and then went quiet because nobody owned the follow-up. Curious whether you track replies per week or per campaign, since that changed our results more than the copy did.",
  "Post": "Growth breaks when it is built on activity instead of structure. Most founders do not have a traffic problem, they have a system problem. Across fifteen hundred brands the same pattern repeats: campaigns spike, then go quiet, and nobody planned the gap. Here is the three-step review we use to catch it early.",
};

/** A test bench: paste TEST text, pick how many words per mistake, see the result. Runs in this page only. Nothing here is saved, queued or sent. */
export default function MistakeLab() {
  const [text, setText] = useState(SAMPLES["Connection note"]);
  const [step, setStep] = useState(1); // index into EVERY
  const [seed, setSeed] = useState(1);
  const [keep, setKeep] = useState("");
  const [types, setTypes] = useState<string[]>([...TYPES]);
  const every = EVERY[step];
  const res = useMemo(() => {
    try { return mistake(text, { every: every as 20, seed, types, keep: keep.split(/[,\n]/) }); } catch { return null; }
  }, [text, every, seed, types, keep]);
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const flip = (t: string) => setTypes(types.includes(t) ? types.filter((x) => x !== t) : [...types, t]);
  return (
    <div className="card" style={{ marginBottom: 15 }}>
      <div className="cardtitle">Typo test bench</div>
      <div className="sub" style={{ marginBottom: 12 }}>For testing only. Paste any sample text to see how the typo tool changes it. This does not touch your messages, posts or replies, and nothing here is saved or sent. Text changed this way is labelled as synthetic, never as human typing.</div>

      <div className="toolbar" style={{ margin: "0 0 8px" }}>
        {Object.keys(SAMPLES).map((k) => <button key={k} className="btn" onClick={() => { setText(SAMPLES[k]); setSeed(1); }}>{k}</button>)}
      </div>
      <textarea className="field" rows={4} value={text} onChange={(e) => setText(e.target.value)} aria-label="Sample text" />

      <div style={{ margin: "14px 0 4px", display: "flex", justifyContent: "space-between", fontSize: 12 }}>
        <b>One mistake every {every} words</b><span className="sub">{words} words in the sample</span>
      </div>
      <input type="range" min={0} max={EVERY.length - 1} step={1} value={step} onChange={(e) => setStep(Number(e.target.value))} aria-label="Words per mistake" style={{ width: "100%" }} />
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#687386" }}>{EVERY.map((n) => <span key={n}>{n}</span>)}</div>

      <div style={{ margin: "14px 0 4px", fontSize: 12 }}><b>Names to keep as they are</b> <span className="sub">(separate with commas)</span></div>
      <input className="field" value={keep} onChange={(e) => setKeep(e.target.value)} placeholder="Anna, Northwind, Pawan" aria-label="Names to keep" />
      <div className="sub" style={{ marginTop: 4 }}>Capitalised words in the middle of a sentence, and the word after Hi, Hello, Hey or Dear, are kept already. List a name here if it starts a sentence.</div>

      <div style={{ margin: "14px 0 6px", fontSize: 12 }}><b>Kinds of mistake</b></div>
      <div className="toolbar" style={{ margin: 0 }}>
        {TYPES.map((t: string) => (
          <label key={t} style={{ fontSize: 12, display: "inline-flex", gap: 5, alignItems: "center" }}>
            <input type="checkbox" checked={types.includes(t)} onChange={() => flip(t)} disabled={types.includes(t) && types.length === 1} />
            {{ transposition: "Swapped letters", omission: "Missing letter", duplication: "Doubled letter", substitution: "Wrong key" }[t]}
          </label>
        ))}
      </div>

      <div className="toolbar" style={{ margin: "14px 0" }}><button className="btn" onClick={() => setSeed(seed + 1)}>Try another variation</button></div>
      {res ? (
        <>
          <div className="sub">Result (synthetic typos added by the test tool, not human typing)</div>
          <div className="bubble" style={{ margin: "6px 0 10px", maxWidth: "none" }}>{res.modified}</div>
          <div className="sub">{res.changes.length ? `${res.changes.length} change${res.changes.length > 1 ? "s" : ""}: ${res.changes.map((c: any) => `${c.from} → ${c.to}`).join(", ")}` : words < every ? `No change: the text is shorter than ${every} words.` : "No change this time. Try another variation."}</div>
        </>
      ) : null}
    </div>
  );
}
