"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callUi } from "./act";

const field = { width: "100%", padding: "10px 12px", border: "1px solid var(--line)", borderRadius: 8, font: "inherit", marginBottom: 14, background: "var(--panel)", color: "var(--ink)" } as const;

export default function AddProfileForm() {
  const router = useRouter();
  const [f, setF] = useState({ name: "", linkedin_url: "", sells: "", audience: "", bni_member: false, bni_url: "", chapter: "" });
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }));
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    try { await callUi("onboard_profile", f); router.push("/connect"); router.refresh(); }
    catch (x: any) { setErr(x.message); setBusy(false); }
  }
  return (
    <form className="card" onSubmit={submit}>
      <label htmlFor="n"><b>Name, as it shows on LinkedIn</b></label>
      <input id="n" style={field} value={f.name} onChange={(e) => set("name", e.target.value)} required />
      <label htmlFor="u"><b>Link to the LinkedIn profile</b></label>
      <input id="u" style={field} placeholder="https://www.linkedin.com/in/your-name" value={f.linkedin_url} onChange={(e) => set("linkedin_url", e.target.value)} required />
      <label htmlFor="s"><b>What do you sell?</b> <span className="muted">One line is enough.</span></label>
      <input id="s" style={field} value={f.sells} onChange={(e) => set("sells", e.target.value)} />
      <label htmlFor="a"><b>Who do you sell to?</b></label>
      <input id="a" style={field} value={f.audience} onChange={(e) => set("audience", e.target.value)} />
      <label style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 14 }}>
        <input type="checkbox" checked={f.bni_member} onChange={(e) => set("bni_member", e.target.checked)} /> <b>This person is a BNI member</b>
      </label>
      {f.bni_member && (<>
        <label htmlFor="b"><b>Link to the BNI profile</b> <span className="muted">Optional.</span></label>
        <input id="b" style={field} placeholder="https://..." value={f.bni_url} onChange={(e) => set("bni_url", e.target.value)} />
        <label htmlFor="c"><b>BNI chapter</b></label>
        <input id="c" style={field} value={f.chapter} onChange={(e) => set("chapter", e.target.value)} />
      </>)}
      <p className="muted">No passwords are asked for here and none are stored. You sign in to LinkedIn yourself, then the machine improves the profile and starts working.</p>
      {err && <p className="health bad">{err}</p>}
      <button className="primary big" disabled={busy}>{busy ? "Saving..." : "Add this profile"}</button>
    </form>
  );
}
