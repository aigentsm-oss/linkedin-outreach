"use client";
import { useAct } from "./act";
import { Avatar, Pill } from "./bits";

const LABEL: Record<string, { text: string; tone: "" | "green" | "amber" | "red" }> = {
  not_connected: { text: "Not connected", tone: "" },
  pending: { text: "Waiting for the machine to check", tone: "amber" },
  connected: { text: "Connected", tone: "green" },
  needs_signin: { text: "Sign in needed", tone: "red" },
};

function Row({ slug, provider, a, url, hint }: { slug: string; provider: "linkedin" | "bni"; a: any; url?: string | null; hint?: string }) {
  const { run, err, busy } = useAct();
  const s = LABEL[a.status] || LABEL.not_connected;
  return (
    <div className="listrow">
      <div className="grow">
        <div className="name">{provider === "linkedin" ? "LinkedIn" : "BNI"}</div>
        {url ? <div className="sub"><a href={url} target="_blank" rel="noreferrer noopener">{url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</a></div> : null}
        {hint ? <div className="sub">{hint}</div> : null}
        {a.note ? <div className="sub">{a.note}</div> : null}
        {err ? <div className="err">{err}</div> : null}
      </div>
      <Pill tone={s.tone}>{s.text}</Pill>
      <button className="btn primary" disabled={busy || a.status === "pending"} onClick={() => run("connect_account", { slug, provider, account_url: url })}>{a.status === "connected" ? "Check again" : "Connect"}</button>
      {a.status !== "not_connected" && <button className="btn" disabled={busy} onClick={() => run("disconnect_account", { slug, provider })}>Disconnect</button>}
    </div>
  );
}

export default function ConnectCards({ senders }: { senders: any[] }) {
  if (senders.length === 0) return <div className="card empty">No profiles yet. Add a profile first.</div>;
  return (
    <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(360px,1fr))" }}>
      {senders.map((s) => (
        <div className="card" key={s.slug}>
          <div className="listrow" style={{ paddingTop: 0 }}><Avatar name={s.name} /><div className="grow"><div className="name">{s.name}</div><div className="sub">Profile strength {s.score ?? "not checked"} · outreach {s.score != null && s.score >= s.outreach_unlock ? "unlocked" : "locked"}</div></div></div>
          <Row slug={s.slug} provider="linkedin" a={s.linkedin} url={s.linkedin_url} />
          <Row slug={s.slug} provider="bni" a={s.bni} url={s.bni_url} hint={s.bni_member ? (s.chapter ? `BNI member, chapter ${s.chapter}` : "BNI member") : "Not a BNI member yet"} />
        </div>
      ))}
    </div>
  );
}
