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
    <form className="login card" onSubmit={submit} style={{ margin: "14vh auto" }}>
      <div className="brand" style={{ padding: "0 0 18px" }}><div className="brandmark">F</div><div><div className="brandname">Fleet Control</div><div className="brandsub">Outreach workspace</div></div></div>
      <p className="desc" style={{ marginBottom: 14 }}>Sign in to see what the machine did today and what needs you.</p>
      <label className="sub" htmlFor="pw">Password</label>
      <input id="pw" className="field" type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} style={{ margin: "6px 0 12px" }} />
      {err && <div className="err">{err}</div>}
      <button className="btn primary" style={{ marginTop: 10 }} disabled={busy || !pw}>Sign in</button>
    </form>
  );
}
