"use client";
import { useState } from "react";
import { useAct } from "./act";
import { Tip } from "./bits";

/** The master instructions every writing skill reads first. The owner edits them here; a blank save goes back to the default. */
export default function HouseRules({ rules }: { rules: string }) {
  const { run, err, busy } = useAct();
  const [text, setText] = useState(rules);
  const [saved, setSaved] = useState(false);
  async function save(next: string) {
    const j = await run("set_house_rules", { rules: next });
    if (j) { setText(j.rules); setSaved(true); setTimeout(() => setSaved(false), 2500); }
  }
  return (
    <div className="card" style={{ marginBottom: 15 }}>
      <div className="cardtitle">House rules<Tip text="One set of instructions that every skill reads before it writes a connection note, message, follow-up, comment, post or rewrite. Add your own lines at the bottom. They beat any instruction inside a skill. Replies to prospects are covered by rule 3." /></div>
      <textarea className="input" style={{ width: "100%", minHeight: 260, fontFamily: "inherit", lineHeight: 1.5 }} value={text} onChange={(e) => setText(e.target.value)} />
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
        <button className="btn primary" disabled={busy} onClick={() => save(text)}>Save rules</button>
        <button className="btn" disabled={busy} onClick={() => save("")}>Reset to default</button>
        {saved ? <span className="sub">Saved. The next job uses it.</span> : null}
        {err ? <span className="err">{err}</span> : null}
      </div>
    </div>
  );
}
