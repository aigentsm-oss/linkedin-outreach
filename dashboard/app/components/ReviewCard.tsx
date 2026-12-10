"use client";
import { describeItem } from "../../lib/labels";
import { useAct, callUi } from "./act";

export type QItem = {
  entity: string; id: number; slug: string; label: string; body: string;
  score?: number | null; who?: string; company?: string; url?: string;
  first_comment?: string | null; slot_at?: string | null;
};

const when = (d: string) => new Date(d).toLocaleString();

/** One thing the machine wrote, waiting for a yes or a no. */
export function ReviewCard({ item, name }: { item: QItem; name?: string }) {
  const { run, err, busy } = useAct();
  const key = { entity: item.entity, id: item.id };
  const d = describeItem(item);
  const blank = item.body.includes("{{");
  const score = item.score == null ? null : Number(item.score);
  return (
    <div className="card item">
      <div className="itemhead">
        <div className="grow">
          <div className="itemtitle">{d.title}</div>
          {d.subtitle ? <div className="muted">{d.subtitle}</div> : null}
        </div>
        <span className="pill">{name || item.slug}</span>
        {item.slot_at ? <span className="pill">Goes out {when(item.slot_at)}</span> : null}
      </div>
      <pre className="body">{item.body}</pre>
      {blank && <div className="err">This text still has a blank to fill in, so it cannot be approved yet.</div>}
      <p className="muted whathappens">If you approve: {d.what} It goes out the next time the machine runs for this profile.</p>
      <div className="row actions">
        <button className="primary" disabled={busy || blank} onClick={() => run("approve", key)}>Approve</button>
        <button className="danger" disabled={busy} onClick={() => { const reason = window.prompt("Why not? (you can leave this empty)"); if (reason !== null) run("reject", { ...key, reason }); }}>Do not use this</button>
        {score != null && <span className={"pill " + (score >= 60 ? "ok" : "bad")} title="How natural the writing sounds">Reads naturally: {score >= 70 ? "very well" : score >= 60 ? "well" : "needs work"}</span>}
        {item.url ? <a href={item.url} target="_blank" rel="noreferrer noopener">Open their profile</a> : null}
      </div>
      {err && <div className="err">{err}</div>}
    </div>
  );
}

/** Approve every item of one profile in one go. */
export function ApproveAll({ items, name }: { items: { entity: string; id: number; body: string }[]; name: string }) {
  const { err, busy, setBusy, setErr, router } = useAct();
  const ready = items.filter((i) => !i.body.includes("{{"));
  async function go() {
    if (!window.confirm(`Approve all ${ready.length} items for ${name}?`)) return;
    setBusy(true); setErr("");
    try { for (const i of ready) await callUi("approve", { entity: i.entity, id: i.id }); router.refresh(); }
    catch (e: any) { setErr(e.message); }
    setBusy(false);
  }
  if (ready.length < 2) return null;
  return (
    <span>
      <button className="primary" disabled={busy} onClick={go}>Approve all {ready.length}</button>
      {err ? <span className="err"> {err}</span> : null}
    </span>
  );
}
