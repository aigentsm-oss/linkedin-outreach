"use client";
import { useEffect, useState } from "react";
// @ts-expect-error @types/react-dom is not installed; the portal keeps the pop-up out of the blurred sidebar so it can cover the screen
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { callUi } from "./act";
import { Icon } from "./Shell";

const BLANK = { name: "", linkedin_url: "", sells: "", audience: "", bni_member: false, bni_url: "", chapter: "", connect_google: false };

/** The "Add profile" button and its form. No passwords are asked for.
 *  first: opens by itself once per sign-in session (used when there is no profile yet). side: a menu-style button for the sidebar. */
export default function AddProfileModal({ first = false, side = false }: { first?: boolean; side?: boolean }) {
  const router = useRouter();
  const [show, setShow] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
    if (first && !sessionStorage.getItem("orbit-first-popup")) { sessionStorage.setItem("orbit-first-popup", "1"); setShow(true); }
  }, [first]);
  const [f, setF] = useState(BLANK);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }));
  async function save() {
    setBusy(true); setErr("");
    try { await callUi("onboard_profile", f); setShow(false); setF(BLANK); router.push("/accounts"); router.refresh(); }
    catch (e: any) { setErr(e.message); }
    setBusy(false);
  }
  const dialog = (
      <div className={"modalbg" + (show ? " show" : "")} role="dialog" aria-modal="true" aria-label="Add a profile">
        <div className="modal">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><h3>{first ? "Connect your LinkedIn account and BNI" : "Add a profile"}</h3><button className="btn" onClick={() => setShow(false)} aria-label="Close">✕</button></div>
          <p className="desc">Give the LinkedIn link, and the BNI details if this person is a member. No passwords are asked for.</p>
          <div style={{ marginTop: 14, display: "grid", gap: 10 }}>
            <div><label className="sub" htmlFor="n">Name, as it shows on LinkedIn</label><input id="n" className="field" value={f.name} onChange={(e) => set("name", e.target.value)} /></div>
            <div><label className="sub" htmlFor="u">Link to the LinkedIn profile</label><input id="u" className="field" placeholder="https://www.linkedin.com/in/your-name" value={f.linkedin_url} onChange={(e) => set("linkedin_url", e.target.value)} /></div>
            <div><label className="sub" htmlFor="s">What do you sell? (optional, helps the first draft)</label><input id="s" className="field" value={f.sells} onChange={(e) => set("sells", e.target.value)} /></div>
            <div><label className="sub" htmlFor="a">Who do you sell to? (optional)</label><input id="a" className="field" value={f.audience} onChange={(e) => set("audience", e.target.value)} /></div>
            <label className="checklist"><input type="checkbox" checked={f.bni_member} onChange={(e) => set("bni_member", e.target.checked)} /> This person is a BNI member</label>
            {f.bni_member && (
              <>
                <div><label className="sub" htmlFor="b">Link to the BNI profile (optional)</label><input id="b" className="field" placeholder="https://..." value={f.bni_url} onChange={(e) => set("bni_url", e.target.value)} /></div>
                <div><label className="sub" htmlFor="c">BNI chapter</label><input id="c" className="field" value={f.chapter} onChange={(e) => set("chapter", e.target.value)} /></div>
              </>
            )}
            <label className="checklist"><input type="checkbox" checked={f.connect_google} onChange={(e) => set("connect_google", e.target.checked)} /> Connect Google account (opens LinkedIn and Google sign-in for this person, so meetings can go on their calendar)</label>
          </div>
          {err && <div className="err">{err}</div>}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 17 }}>
            <button className="btn" onClick={() => setShow(false)}>Cancel</button>
            <button className="btn primary" disabled={busy || !f.name.trim() || !f.linkedin_url.trim()} onClick={save}>{busy ? "Saving..." : "Add profile"}</button>
          </div>
        </div>
      </div>
  );
  return (
    <>
      {side
        ? <button className="nav" onClick={() => setShow(true)}><span className="ico"><Icon name="plus" /></span><span className="navtext">Add profile</span></button>
        : <button className="btn primary" onClick={() => setShow(true)}>＋ Add profile</button>}
      {ready ? createPortal(dialog, document.body) : null}
    </>
  );
}
