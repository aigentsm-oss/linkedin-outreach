"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { describeItem } from "../../lib/labels";

export type QItem = {
  entity: string; id: number; slug: string; label: string; body: string;
  score?: number | null; who?: string; company?: string; url?: string;
  first_comment?: string | null; slot_at?: string | null;
};

async function call(action: string, payload: Record<string, unknown>) {
  const r = await fetch("/api/ui", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, ...payload }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "failed");
  return j;
}

function useAct() {
  const router = useRouter();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(action: string, payload: Record<string, unknown>) {
    setBusy(true); setErr("");
    try { await call(action, payload); router.refresh(); }
    catch (e: any) { setErr(e.message); setBusy(false); }
  }
  return { run, err, busy, setBusy, setErr, router };
}

function Head({ item, name }: { item: QItem; name?: string }) {
  const d = describeItem(item);
  return (
    <div className="itemhead">
      <div className="grow">
        <div className="itemtitle">{d.title}</div>
        {d.subtitle ? <div className="muted">{d.subtitle}</div> : null}
      </div>
      <span className="pill">{name || item.slug}</span>
      {item.slot_at ? <span className="pill">Time slot: {new Date(item.slot_at).toLocaleString()}</span> : null}
    </div>
  );
}

function Quality({ score }: { score?: number | null }) {
  if (score == null) return null;
  const n = Number(score);
  return (
    <span className={"pill " + (n >= 60 ? "ok" : "bad")} title="How natural the writing sounds. Higher is better.">
      Sounds human: {n >= 70 ? "great" : n >= 60 ? "good" : "needs work"} ({n})
    </span>
  );
}

export function ApproveItem({ item, name }: { item: QItem; name?: string }) {
  const { run, err, busy } = useAct();
  const key = { entity: item.entity, id: item.id };
  const d = describeItem(item);
  return (
    <div className="card item">
      <Head item={item} name={name} />
      <pre className="body">{item.body}</pre>
      {item.body.includes("{{") && <div className="err">This text still has a blank to fill in, so it can't be approved yet.</div>}
      <div className="muted whathappens">If you approve: {d.what} Nothing goes out until Claude runs for this profile.</div>
      <div className="row actions">
        <button className="primary big" disabled={busy} onClick={() => run("approve", key)}>Approve</button>
        <button className="danger" disabled={busy} onClick={() => { const reason = window.prompt("Why reject it? (optional)"); if (reason !== null) run("reject", { ...key, reason }); }}>Reject</button>
        <Quality score={item.score} />
        {item.url ? <a href={item.url} target="_blank" rel="noreferrer noopener">Open their profile</a> : null}
      </div>
      {err && <div className="err">{err}</div>}
    </div>
  );
}

export function ApproveAll({ items, name }: { items: { entity: string; id: number; body: string }[]; name: string }) {
  const { err, busy, setBusy, setErr, router } = useAct();
  const ready = items.filter((i) => !i.body.includes("{{"));
  async function go() {
    if (!window.confirm(`Approve all ${ready.length} items for ${name}?`)) return;
    setBusy(true); setErr("");
    try { for (const i of ready) await call("approve", { entity: i.entity, id: i.id }); router.refresh(); }
    catch (e: any) { setErr(e.message); setBusy(false); }
  }
  if (ready.length < 2) return null;
  return (
    <span>
      <button className="primary" disabled={busy} onClick={go}>Approve all {ready.length}</button>
      {err ? <span className="err"> {err}</span> : null}
    </span>
  );
}

export function TodoItem({ item, name }: { item: QItem; name?: string }) {
  const { run, err, busy } = useAct();
  const [copied, setCopied] = useState("");
  const copy = async (t: string, tag: string) => { try { await navigator.clipboard.writeText(t); setCopied(tag); setTimeout(() => setCopied(""), 1500); } catch { setCopied("copy failed"); } };
  const done = () => {
    if (item.entity === "post") { const u = window.prompt("Paste the LinkedIn post link (optional)", ""); if (u === null) return; run("mark_posted", { id: item.id, post_url: u }); }
    else if (item.entity === "profile_version") run("mark_applied", { id: item.id });
    else run("mark_sent", { entity: item.entity, id: item.id });
  };
  const doneLabel = item.entity === "post" ? "Done: I posted it" : item.entity === "profile_version" ? "Done: I updated the profile" : "Done: I sent it";
  return (
    <div className="card item">
      <Head item={item} name={name} />
      <pre className="body">{item.body}</pre>
      <div className="row actions">
        <button onClick={() => copy(item.body, "text")}>{copied === "text" ? "Copied" : "Copy the text"}</button>
        {item.first_comment ? <button onClick={() => copy(item.first_comment as string, "fc")}>{copied === "fc" ? "Copied" : "Copy the first comment"}</button> : null}
        {item.url ? <a className="btn" href={item.url} target="_blank" rel="noreferrer noopener">Open their profile</a> : null}
        <span className="grow" />
        <button className="primary" disabled={busy} onClick={done}>{doneLabel}</button>
      </div>
      {err && <div className="err">{err}</div>}
    </div>
  );
}

export function ProspectActions({ id }: { id: number }) {
  const { run, err, busy } = useAct();
  return (
    <span className="row">
      <button disabled={busy} onClick={() => run("mark_connected", { prospect_id: id })}>They accepted</button>
      <button disabled={busy} onClick={() => run("mark_replied", { prospect_id: id })}>They replied</button>
      <button className="danger" disabled={busy} onClick={() => { if (window.confirm("Stop all messages to this person?")) run("mark_stopped", { prospect_id: id }); }}>Stop messaging</button>
      {err && <span className="err">{err}</span>}
    </span>
  );
}
