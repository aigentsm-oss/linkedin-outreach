"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

async function call(action: string, payload: Record<string, unknown>) {
  const r = await fetch("/api/ui", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, ...payload }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "failed");
}

/** Dropdown of the things the owner marks by hand after doing them on LinkedIn. */
export default function OutreachActions({ id }: { id: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [when, setWhen] = useState("");
  async function run(action: string, payload: Record<string, unknown> = {}) {
    setBusy(true); setErr("");
    try { await call(action, { prospect_id: id, ...payload }); router.refresh(); } catch (e: any) { setErr(e.message); }
    setBusy(false);
  }
  return (
    <details className="dd">
      <summary className="btn">Update status</summary>
      <div className="ddmenu">
        <button disabled={busy} onClick={() => run("mark_followed")}>I followed them</button>
        <button disabled={busy} onClick={() => run("mark_connected")}>They accepted my invite</button>
        <button disabled={busy} onClick={() => run("mark_replied")}>They replied</button>
        <div className="ddrow">
          <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
          <button disabled={busy || !when} onClick={() => run("mark_meeting", { at: when })}>Meeting scheduled</button>
        </div>
        <button className="danger" disabled={busy} onClick={() => { if (window.confirm("Stop all messages to this person?")) run("mark_stopped"); }}>Stop messaging</button>
        {err && <span className="err">{err}</span>}
      </div>
    </details>
  );
}
