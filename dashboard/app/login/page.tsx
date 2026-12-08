"use client";
import { useState } from "react";

export default function Login() {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const r = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: pw }) });
    if (r.ok) { window.location.href = "/"; return; }
    setErr((await r.json().catch(() => ({}))).error || "login failed");
    setBusy(false);
  }

  return (
    <form className="login card" onSubmit={submit}>
      <h1>Fleet Control</h1>
      <p className="muted">Private dashboard. Approvals happen here and nowhere else.</p>
      <input type="password" autoFocus placeholder="Dashboard password" value={pw} onChange={(e) => setPw(e.target.value)} />
      {err && <div className="err">{err}</div>}
      <p><button className="primary" disabled={busy || !pw}>Sign in</button></p>
    </form>
  );
}
