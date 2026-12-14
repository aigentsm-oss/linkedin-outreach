"use client";
import { useState } from "react";
import { useAct } from "./act";

/** The owner of this workspace: name and city. Free text, saved with one button. */
export default function WorkspaceCard({ info }: { info: { name: string; city: string } }) {
  const { run, err, busy } = useAct();
  const [v, setV] = useState(info);
  const [saved, setSaved] = useState(false);
  return (
    <div className="card" style={{ marginBottom: 15 }}>
      <div className="cardtitle">Your workspace</div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 8 }}>
        <label className="sub" style={{ flex: "1 1 200px" }}>Owner name
          <input className="field" value={v.name} maxLength={80} onChange={(e) => { setSaved(false); setV({ ...v, name: e.target.value }); }} placeholder="Your name" />
        </label>
        <label className="sub" style={{ flex: "1 1 200px" }}>Owner city
          <input className="field" value={v.city} maxLength={80} onChange={(e) => { setSaved(false); setV({ ...v, city: e.target.value }); }} placeholder="Your city" />
        </label>
      </div>
      <div style={{ marginTop: 10, display: "flex", gap: 10, alignItems: "center" }}>
        <button className="btn primary" disabled={busy} onClick={async () => { if (await run("set_workspace", v)) setSaved(true); }}>{busy ? "Saving…" : "Save"}</button>
        {saved ? <span className="sub">Saved</span> : null}
        {err ? <span className="err">{err}</span> : null}
      </div>
    </div>
  );
}
