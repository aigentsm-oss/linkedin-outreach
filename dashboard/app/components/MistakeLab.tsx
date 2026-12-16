"use client";
import { useMemo, useState } from "react";
import { EVERY, mistake } from "../../lib/mistake.mjs";

const SAMPLE = "Thanks for connecting. I run operations for a small design studio and we are looking at how other teams handle client onboarding. Would love to hear what has worked for you, because the first two weeks seem to decide everything for us.";

/** A test bench: paste TEST text, pick how many words per mistake, see the result. Runs in this page only. Nothing here is saved, queued or sent. */
export default function MistakeLab() {
  const [text, setText] = useState(SAMPLE);
  const [step, setStep] = useState(1); // index into EVERY
  const [seed, setSeed] = useState(1);
  const every = EVERY[step];
  const res = useMemo(() => { try { return mistake(text, { every: every as 20, seed }); } catch { return null; } }, [text, every, seed]);
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return (
    <div className="card" style={{ marginBottom: 15 }}>
      <div className="cardtitle">Typo test bench</div>
      <div className="sub" style={{ marginBottom: 12 }}>For testing only. Paste any sample text to see how the typo tool changes it. This does not touch your messages, posts or replies, and nothing here is saved or sent. Text changed this way is labelled as synthetic, never as human typing.</div>
      <textarea className="field" rows={4} value={text} onChange={(e) => setText(e.target.value)} aria-label="Sample text" />
      <div style={{ margin: "14px 0 4px", display: "flex", justifyContent: "space-between", fontSize: 12 }}>
        <b>One mistake every {every} words</b><span className="sub">{words} words in the sample</span>
      </div>
      <input type="range" min={0} max={EVERY.length - 1} step={1} value={step} onChange={(e) => setStep(Number(e.target.value))} aria-label="Words per mistake" style={{ width: "100%" }} />
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#687386" }}>{EVERY.map((n) => <span key={n}>{n}</span>)}</div>
      <div className="toolbar" style={{ margin: "12px 0" }}><button className="btn" onClick={() => setSeed(seed + 1)}>Try another variation</button></div>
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
