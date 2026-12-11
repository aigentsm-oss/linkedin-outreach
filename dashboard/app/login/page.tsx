"use client";
import { useState, type FormEvent } from "react";

export default function SignIn() {
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const r = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: pw }) });
    if (r.ok) { window.location.href = "/"; return; }
    setErr((await r.json().catch(() => ({}))).error || "That password did not work. Try again.");
    setBusy(false);
  }

  return (
    <div className="signin">
      <aside className="signin-brand" aria-hidden="true">
        <div className="signin-pitch">
          <h2>Every profile. One calm place.</h2>
          <p>Draft, review and keep outreach moving across all your senders, without stepping on each other.</p>
          <ul className="signin-list">
            <li><span className="signin-tick">✓</span> See exactly what needs you today</li>
            <li><span className="signin-tick">✓</span> Approve everything before it goes out</li>
            <li><span className="signin-tick">✓</span> One shared database, zero overlap</li>
          </ul>
        </div>

        <div className="signin-brandfoot">
          <span className="signin-pulse" />
          Private dashboard · Owner access only
        </div>
      </aside>

      <main className="signin-panel">
        <div className="signin-card">
          <div className="signin-eyebrow">Welcome back</div>
          <h1 className="signin-title">Sign in</h1>
          <p className="signin-copy">Enter your password to continue.</p>

          <form onSubmit={submit} noValidate>
            <label className="signin-label" htmlFor="pw">Password</label>
            <div className={"signin-field" + (err ? " bad" : "")}>
              <input
                id="pw"
                type={show ? "text" : "password"}
                autoFocus
                autoComplete="current-password"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                placeholder="Your password"
                aria-invalid={!!err}
                aria-describedby={err ? "pw-err" : undefined}
              />
              <button
                type="button"
                className="signin-show"
                onClick={() => setShow(!show)}
                aria-label={show ? "Hide password" : "Show password"}
                title={show ? "Hide password" : "Show password"}
              >
                {show ? (
                  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3l18 18" /><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A9.7 9.7 0 0 1 12 5c5 0 9 4 10 7a12 12 0 0 1-3.2 4.3" /><path d="M6.1 6.1C3.9 7.5 2.4 9.6 2 12c1 3 5 7 10 7 1.5 0 2.9-.3 4.1-.9" /></svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12c1-3 5-7 10-7s9 4 10 7c-1 3-5 7-10 7S3 15 2 12z" /><circle cx="12" cy="12" r="3" /></svg>
                )}
              </button>
            </div>

            {err && <div className="signin-err" id="pw-err" role="alert">{err}</div>}

            <button className="signin-btn" type="submit" disabled={busy || !pw}>
              {busy ? "Checking…" : "Sign in"}
            </button>
          </form>

          <div className="signin-foot">Protected dashboard · Fleet Control</div>
        </div>
      </main>
    </div>
  );
}
