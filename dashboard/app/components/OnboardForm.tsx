"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function OnboardForm() {
  const router = useRouter();
  const [f, setF] = useState({ name: "", linkedin_url: "", sells: "", audience: "", bni_member: false, bni_url: "", chapter: "" });
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }));
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await fetch("/api/ui", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "onboard_profile", ...f }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErr(j.error || "Something went wrong"); setBusy(false); return; }
    router.push("/"); router.refresh();
  }
  const box = { width: "100%", padding: "10px 12px", border: "1px solid var(--line)", borderRadius: 10, font: "inherit", marginBottom: 12 } as const;
  return (
    <form className="card" onSubmit={submit}>
      <label><b>Name as it appears on LinkedIn</b></label>
      <input style={box} value={f.name} onChange={(e) => set("name", e.target.value)} required />
      <label><b>LinkedIn profile link</b></label>
      <input style={box} placeholder="https://www.linkedin.com/in/your-name" value={f.linkedin_url} onChange={(e) => set("linkedin_url", e.target.value)} required />
      <label><b>What do you sell?</b> <span className="muted">(one line)</span></label>
      <input style={box} value={f.sells} onChange={(e) => set("sells", e.target.value)} />
      <label><b>Who do you sell to?</b></label>
      <input style={box} value={f.audience} onChange={(e) => set("audience", e.target.value)} />
      <label style={{ display: "block", marginBottom: 12 }}>
        <input type="checkbox" checked={f.bni_member} onChange={(e) => set("bni_member", e.target.checked)} /> <b>I am a BNI member</b>
      </label>
      {f.bni_member && (<>
        <label><b>BNI profile link</b> <span className="muted">(optional)</span></label>
        <input style={box} placeholder="https://..." value={f.bni_url} onChange={(e) => set("bni_url", e.target.value)} />
        <label><b>BNI chapter</b></label>
        <input style={box} value={f.chapter} onChange={(e) => set("chapter", e.target.value)} />
      </>)}
      <p className="muted">No passwords are asked for here, and none are stored. You sign in to LinkedIn yourself in the Claude browser; Claude then improves the profile and starts posting by itself.</p>
      {err && <p className="health bad">{err}</p>}
      <button className="btn primary big" disabled={busy}>{busy ? "Saving…" : "Add this profile"}</button>
    </form>
  );
}
