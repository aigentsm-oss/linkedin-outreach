"use client";
import { useState } from "react";
import { useAct } from "./act";
import { askConfirm } from "./dialog";

/** Tell the machine what happened with one person on LinkedIn, in plain words. */
export default function PersonActions({ id }: { id: number }) {
  const { run, err, busy } = useAct();
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState("");
  const p = { prospect_id: id };
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
      <button className="btn" disabled={busy} onClick={() => run("mark_connected", p)}>They said yes</button>
      <button className="btn" disabled={busy} onClick={() => run("mark_followed", p)}>I followed them</button>
      <button className="btn" disabled={busy} onClick={() => setOpen(!open)}>Set a meeting</button>
      <button className="btn danger" disabled={busy} onClick={async () => { if (await askConfirm("Stop messaging this person?", "No more messages or follow-ups will go to them.", "Stop messaging", true)) run("mark_stopped", p); }}>Stop messaging</button>
      {open && (
        <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input className="field" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Meeting time" style={{ width: "auto" }} />
          <button className="btn primary" disabled={busy || !when} onClick={() => run("mark_meeting", { ...p, at: when })}>Save</button>
        </span>
      )}
      {err && <span className="err">{err}</span>}
    </div>
  );
}
