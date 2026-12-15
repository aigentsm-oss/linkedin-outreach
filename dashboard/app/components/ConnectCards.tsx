"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAct } from "./act";
import { Avatar, Pill } from "./bits";
import ActiveSwitch from "./ActiveSwitch";

const LABEL: Record<string, { text: string; tone: "" | "green" | "amber" | "red" }> = {
  not_connected: { text: "Not connected", tone: "" },
  pending: { text: "Sign in in the window that opens", tone: "amber" },
  connected: { text: "Connected", tone: "green" },
  needs_signin: { text: "Sign in needed", tone: "red" },
};

function Row({ slug, provider, a, url, hint }: { slug: string; provider: "linkedin" | "bni"; a: any; url?: string | null; hint?: string }) {
  const { run, err, busy } = useAct();
  const [draftUrl, setDraftUrl] = useState(url || "");
  const [editing, setEditing] = useState(provider === "linkedin" && !url);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setDraftUrl(url || "");
    if (provider === "linkedin" && !url) setEditing(true);
  }, [url, provider]);

  const s = LABEL[a.status] || LABEL.not_connected;
  const connectUrl = editing ? draftUrl.trim() : (url || draftUrl).trim();
  const signInUrl = provider === "linkedin" ? "https://www.linkedin.com/login" : (url || "");

  async function submit(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const res = await run("connect_account", { slug, provider, account_url: connectUrl });
    if (res?.ok) setEditing(false);
  }

  async function confirm() {
    const res = await run("confirm_account", { slug, provider, account_url: connectUrl });
    if (res?.ok) setEditing(false);
  }

  async function disconnect() {
    const logoutWin = provider === "linkedin" ? window.open("", "_blank") : null;
    if (logoutWin) logoutWin.opener = null;
    const res = await run("disconnect_account", { slug, provider });
    if (res?.ok && logoutWin) {
      // LinkedIn's sign-in security page has "Sign out of all sessions", which ends every
      // browser/device session, not just this tab.
      logoutWin.location.href = "https://www.linkedin.com/psettings/sign-in-security";
    } else if (logoutWin) {
      logoutWin.close();
    }
  }

  async function copySignIn() {
    const target = signInUrl || url || "";
    if (!target) return;
    try {
      await navigator.clipboard.writeText(target);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  }

  return (
    <div className="listrow" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 11, flexWrap: "wrap" }}>
        <div className="grow">
          <div className="name">{provider === "linkedin" ? "LinkedIn" : "BNI"}</div>
          {url && !editing ? (
            <div className="sub">
              <a href={url} target="_blank" rel="noreferrer noopener">{url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</a>
              {" · "}
              <button type="button" onClick={() => setEditing(true)} style={{ border: 0, background: "none", padding: 0, color: "var(--accent)", fontSize: "inherit", textDecoration: "underline" }}>Edit link</button>
            </div>
          ) : null}
          {!url && !editing && provider === "bni" ? (
            <div className="sub">
              {hint ? `${hint} · ` : ""}
              <button type="button" onClick={() => setEditing(true)} style={{ border: 0, background: "none", padding: 0, color: "var(--accent)", fontSize: "inherit", textDecoration: "underline" }}>Add BNI link</button>
            </div>
          ) : null}
          {url && hint ? <div className="sub">{hint}</div> : null}
        </div>
        <Pill tone={s.tone}>{s.text}</Pill>
        {(a.status === "pending" || a.status === "needs_signin") ? (
          <>
            {signInUrl ? <a className="btn" href={signInUrl} target="_blank" rel="noreferrer noopener" title="Right-click and choose Open link in incognito window">Sign-in link</a> : null}
            {signInUrl ? <button type="button" className="btn" onClick={copySignIn}>{copied ? "Copied" : "Copy link"}</button> : null}
            <button className="btn primary" disabled={busy} onClick={confirm}>Mark connected</button>
          </>
        ) : (
          <button className="btn primary" disabled={busy} onClick={() => submit()}>
            {a.status === "connected" ? "Check again" : "Connect"}
          </button>
        )}
        {a.status !== "not_connected" && (
          <button className="btn" disabled={busy} onClick={disconnect}>Disconnect</button>
        )}
      </div>
      {a.note ? <div className="sub" style={{ marginTop: 0 }}>{a.note}</div> : null}
      {(a.status === "pending" || a.status === "needs_signin") && provider === "linkedin" && (
        <div className="sub" style={{ marginTop: 0 }}>
          A Chrome window for this person opens on its own. Sign in to LinkedIn there and this turns to Connected by itself. If no window opens, use <b>Sign-in link</b> in a separate Chrome profile, sign in, then click <b>Mark connected</b>.
        </div>
      )}
      {editing && (
        <form noValidate onSubmit={submit} style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input
            className="field"
            type="text"
            inputMode="url"
            value={draftUrl}
            onChange={(e) => setDraftUrl(e.target.value)}
            placeholder={provider === "linkedin" ? "https://www.linkedin.com/in/your-name" : "https://... (optional BNI profile link)"}
            aria-label={provider === "linkedin" ? "LinkedIn profile link" : "BNI profile link"}
          />
          {url && (
            <button type="button" className="btn" onClick={() => { setDraftUrl(url); setEditing(false); }}>Cancel</button>
          )}
        </form>
      )}
      {err ? <div className="err" style={{ marginTop: 0 }}>{err}</div> : null}
    </div>
  );
}

export default function ConnectCards({ senders, single }: { senders: any[]; single?: boolean }) {
  if (senders.length === 0) return <div className="card empty">No profiles yet. Add a profile first.</div>;
  return (
    <div className="grid" style={{ gridTemplateColumns: single ? "1fr" : "repeat(auto-fill,minmax(360px,1fr))", alignItems: "start" }}>
      {senders.map((s) => {
        const unlocked = s.score != null && s.score >= s.outreach_unlock;
        return (
          <div className="card" key={s.slug} style={s.active === false ? { opacity: 0.6 } : undefined}>
            {single ? <div className="cardtitle">LinkedIn and BNI logins</div> : <div className="listrow" style={{ paddingTop: 0 }}>
              <Avatar name={s.name} />
              <div className="grow">
                <div className="name">{s.name}{s.active === false ? <> <Pill tone="amber">Paused</Pill></> : null}</div>
                <div className="sub">Profile strength {s.score ?? "not checked"} · outreach {unlocked ? "unlocked" : `locked (needs ${s.outreach_unlock})`}</div>
                <div className="sub">{s.card_status === "approved" ? "Voice card approved" : s.card_status === "draft" ? "Voice card is a draft: open Voice & plan to approve it" : s.linkedin.status === "connected" ? "Reading this profile now. The draft voice card appears here when it is done." : "Connect LinkedIn to start reading this profile."}</div>
              </div>
              <ActiveSwitch slug={s.slug} name={s.name} active={s.active !== false} />
              <Link href={`/profiles/${s.slug}`} className="btn">Voice &amp; plan</Link>
            </div>}
            <Row slug={s.slug} provider="linkedin" a={s.linkedin} url={s.linkedin_url} />
            <Row slug={s.slug} provider="bni" a={s.bni} url={s.bni_url} hint={s.bni_member ? (s.chapter ? `BNI member, chapter ${s.chapter}` : "BNI member") : "Not a BNI member yet"} />
          </div>
        );
      })}
    </div>
  );
}
