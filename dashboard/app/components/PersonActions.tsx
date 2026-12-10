"use client";
import { useState } from "react";
import { useAct } from "./act";

/** What happened with one person on LinkedIn. Each button tells the machine, in plain words. */
export default function PersonActions({ id, compact }: { id: number; compact?: boolean }) {
  const { run, err, busy } = useAct();
  const [when, setWhen] = useState("");
  const p = { prospect_id: id };
  return (
    <div className="row" style={{ gap: 8 }}>
      <button disabled={busy} onClick={() => run("mark_connected", p)}>They said yes</button>
      <button disabled={busy} onClick={() => run("mark_replied", p)}>They replied</button>
      {!compact && <button disabled={busy} onClick={() => run("mark_followed", p)}>I followed them</button>}
      <details className="dd">
        <summary className="btn">Set a meeting</summary>
        <div className="ddmenu">
          <div className="ddrow">
            <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Meeting time" />
            <button disabled={busy || !when} onClick={() => run("mark_meeting", { ...p, at: when })}>Save the meeting</button>
          </div>
        </div>
      </details>
      <button className="danger" disabled={busy} onClick={() => { if (window.confirm("Stop all messages to this person?")) run("mark_stopped", p); }}>Stop messaging</button>
      {err && <span className="err">{err}</span>}
    </div>
  );
}
