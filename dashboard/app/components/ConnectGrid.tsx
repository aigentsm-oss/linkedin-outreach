"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

const LABEL: Record<string, string> = {
  not_connected: "Not connected",
  pending: "Waiting for Claude to check",
  connected: "Connected",
  needs_signin: "Sign in needed",
};

function Chip({ status }: { status: string }) {
  const cls = status === "connected" ? "ok" : status === "needs_signin" ? "bad" : "";
  return <span className={`pill ${cls}`}>{LABEL[status] || status}</span>;
}

export default function ConnectGrid({ senders }: { senders: any[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(""); const [err, setErr] = useState("");

  async function act(action: string, slug: string, provider: string, account_url?: string) {
    setBusy(`${slug}:${provider}`); setErr("");
    const r = await fetch("/api/ui", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, slug, provider, account_url }) });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) { setErr(j.error || "Something went wrong"); return; }
    router.refresh();
  }

  if (senders.length === 0) return <div className="card empty">No senders yet. Add a profile first.</div>;
  return (
    <>
      {err && <p className="health bad">{err}</p>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 14 }}>
        {senders.map((s) => (
          <div className="card" key={s.slug}>
            <b style={{ fontSize: 18 }}>{s.name}</b>
            <div className="muted" style={{ marginBottom: 12 }}>
              Score {s.score ?? "not scored"} · outreach {s.score != null && s.score >= s.outreach_unlock ? "unlocked" : "locked"}
            </div>
            <div style={{ marginBottom: 8 }}>
              <Link href={`/card/${s.slug}`}>Strategy card</Link>{" "}
              <span className={`pill ${s.card_status === "approved" ? "ok" : ""}`}>{s.card_status === "none" ? "none yet" : s.card_status}</span>
            </div>
            {(["linkedin", "bni"] as const).map((prov) => {
              const a = s[prov];
              const key = `${s.slug}:${prov}`;
              return (
                <div key={prov} style={{ padding: "10px 0", borderTop: "1px solid var(--line)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <b>{prov === "linkedin" ? "LinkedIn" : "BNI"}</b>
                    <Chip status={a.status} />
                  </div>
                  {a.note && <div className="muted">{a.note}</div>}
                  <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
                    <button className="btn primary" disabled={busy === key || a.status === "pending"}
                      onClick={() => act("connect_account", s.slug, prov, prov === "linkedin" ? s.linkedin_url : s.bni_url)}>
                      {a.status === "connected" ? "Check again" : "Connect"}
                    </button>
                    {a.status !== "not_connected" && (
                      <button className="btn" disabled={busy === key} onClick={() => act("disconnect_account", s.slug, prov)}>Disconnect</button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
}
