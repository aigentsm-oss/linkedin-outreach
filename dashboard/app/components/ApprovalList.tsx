"use client";
import { useEffect, useState } from "react";
import { describeItem } from "../../lib/labels";
import { useAct } from "./act";
import { Pill, fmtTime } from "./bits";
import { askConfirm, askText } from "./dialog";

export type QItem = {
  entity: string; id: number; slug: string; label: string; body: string; score?: number | null;
  who?: string; company?: string; url?: string; first_comment?: string | null; slot_at?: string | null; regen?: boolean;
  body_original?: string | null; typo_changes?: { from: string; to: string; type: string }[] | null;
};

function Card({ item, name, mode }: { item: QItem; name: string; mode: "approve" | "send" }) {
  const { run, err, busy } = useAct();
  const [copied, setCopied] = useState("");
  const d = describeItem(item);
  const blank = item.body.includes("{{");
  const key = { entity: item.entity, id: item.id };
  const copy = async (text: string, tag: string) => { try { await navigator.clipboard.writeText(text); setCopied(tag); setTimeout(() => setCopied(""), 1500); } catch { setCopied("could not copy"); } };
  const done = async () => {
    if (item.entity === "post") { const link = await askText("Paste the link to the post", "You can leave this empty.", "https://www.linkedin.com/posts/…", "Save"); if (link === null) return; run("mark_posted", { id: item.id, post_url: link }); }
    else if (item.entity === "profile_version") run("mark_applied", { id: item.id });
    else run("mark_sent", key);
  };
  const doneLabel = item.entity === "post" ? "I posted it" : item.entity === "profile_version" ? "I changed it myself" : "I sent it";
  const score = item.score == null ? null : Number(item.score);
  return (
    <div className={"card item" + (mode === "approve" ? " pending" : "")}>
      <div className="itemtop">
        <div className="grow"><div className="name">{d.title}{d.subtitle ? `: ${d.subtitle}` : ""}</div><div className="sub" suppressHydrationWarning>Written by the machine for {name}{item.slot_at ? ` · goes out ${fmtTime(item.slot_at)}` : ""}</div></div>
        <Pill tone={mode === "approve" ? "amber" : "green"}>{mode === "approve" ? "Waiting for you" : "Approved"}</Pill>
      </div>
      <div className="sub" style={{ margin: "12px 0 6px" }}>What it says</div>
      <textarea className="field" rows={3} readOnly value={item.body} aria-label="What it says" />
      {item.typo_changes?.length ? <div className="sub" style={{ marginTop: 6 }}>Typos added by the mistake tool ({item.typo_changes.length}): {item.typo_changes.map((c) => `${c.from} → ${c.to}`).join(", ")}. Reject or regenerate for a clean version. Original: “{item.body_original}”</div> : null}
      {blank && <div className="err">This text still has a blank to fill in, so it cannot be approved yet.</div>}
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 10 }}>
        <span className="sub">
          {mode === "approve" ? d.what : item.entity === "profile_version" ? "Approved. The machine puts it on LinkedIn by itself when the watcher runs. Click the button only if you did it by hand." : "Approved. The machine sends it when it runs, or you can send it yourself."}
          {score != null ? ` Reads naturally: ${score >= 70 ? "very well" : score >= 60 ? "well" : "needs work"}.` : ""}
        </span>
        <div className="toolbar" style={{ margin: 0 }}>
          {item.url && <a className="btn" href={item.url} target="_blank" rel="noreferrer noopener">Open their profile</a>}
          {mode === "approve" ? (
            <>
              <button className="btn" disabled={busy || !!item.regen} title="The watcher writes a new version and it replaces this text" onClick={async () => { const note = await askText("Rewrite this", "Anything to change? For example: shorter, warmer, mention the Pune event. You can leave this empty.", "Optional note", "Rewrite"); if (note !== null) run("regenerate", { ...key, note }); }}>{item.regen ? "Rewriting…" : "Regenerate"}</button>
              <button className="btn danger" disabled={busy} onClick={async () => { const reason = await askText("Do not use this", "Why not? You can leave this empty.", "Optional reason", "Do not use"); if (reason !== null) run("reject", { ...key, reason }); }}>Do not use</button>
              <button className="btn primary" disabled={busy || blank} onClick={() => run("approve", key)}>Approve</button>
            </>
          ) : (
            <>
              <button className="btn" onClick={() => copy(item.body, "text")}>{copied === "text" ? "Copied" : "Copy the text"}</button>
              {item.first_comment ? <button className="btn" onClick={() => copy(item.first_comment as string, "fc")}>{copied === "fc" ? "Copied" : "Copy the first comment"}</button> : null}
              <button className="btn primary" disabled={busy} onClick={done}>{doneLabel}</button>
            </>
          )}
        </div>
      </div>
      {err && <div className="err">{err}</div>}
    </div>
  );
}

export default function ApprovalList({ pending, ready, names }: { pending: QItem[]; ready: QItem[]; names: Record<string, string> }) {
  const [view, setView] = useState<"pending" | "ready">("pending");
  const { run, err, busy, router } = useAct();
  const items = view === "pending" ? pending : ready;
  const okItems = pending.filter((i) => !i.body.includes("{{"));
  const asking = pending.some((i) => i.regen);
  useEffect(() => { if (!asking) return; const t = setInterval(() => router.refresh(), 6000); return () => clearInterval(t); }, [asking, router]);
  return (
    <>
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <select className="field" style={{ width: "auto" }} value={view} onChange={(e) => setView(e.target.value as any)} aria-label="Show">
            <option value="pending">Waiting for you ({pending.length})</option>
            <option value="ready">Approved, ready to send ({ready.length})</option>
          </select>
          <span className="desc" style={{ alignSelf: "center" }}>Read the words and who they are for before you decide.</span>
          {view === "pending" && okItems.length > 1 && (
            <button className="btn primary" style={{ marginLeft: "auto" }} disabled={busy} onClick={async () => { if (!(await askConfirm(`Approve all ${okItems.length} items?`, "Each one is approved as it is written now.", "Approve all"))) return; for (const i of okItems) await run("approve", { entity: i.entity, id: i.id }); }}>Approve all {okItems.length}</button>
          )}
        </div>
        {err && <div className="err">{err}</div>}
        {items.length === 0 && <div className="empty">{view === "pending" ? "Nothing is waiting for you. New work from the machine shows up here." : "Nothing is waiting to go out."}</div>}
        {items.map((i) => <Card key={i.entity + i.id} item={i} name={names[i.slug] || i.slug} mode={view === "pending" ? "approve" : "send"} />)}
      </div>
    </>
  );
}
