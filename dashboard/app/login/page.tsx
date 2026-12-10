"use client";
import { useState } from "react";

export default function SignIn() {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const r = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: pw }) });
    if (r.ok) { window.location.href = "/"; return; }
    setErr((await r.json().catch(() => ({}))).error || "That password did not work.");
    setBusy(false);
  }

  return (
    <form className="login card" onSubmit={submit}>
      <h1>Fleet Control</h1>
      <p className="muted">Your outreach machine. Sign in to see what it did today and what needs you.</p>
      <label htmlFor="pw"><b>Password</b></label>
      <input id="pw" type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} />
      {err && <div className="err">{err}</div>}
      <p><button className="primary big" disabled={busy || !pw}>Sign in</button></p>
    </form>
  );
}
