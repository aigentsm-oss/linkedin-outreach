"use client";
import { useState } from "react";
import { describeItem } from "../../lib/labels";
import { useAct } from "./act";
import type { QItem } from "./ReviewCard";

/** Something approved that is not out yet. You can copy it, do it by hand, and mark it done. */
export function SendCard({ item, name }: { item: QItem; name?: string }) {
  const { run, err, busy } = useAct();
  const [copied, setCopied] = useState("");
  const d = describeItem(item);
  const copy = async (text: string, tag: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(tag); setTimeout(() => setCopied(""), 1500); } catch { setCopied("could not copy"); }
  };
  const done = () => {
    if (item.entity === "post") { const link = window.prompt("Paste the link to the post (you can leave this empty)", ""); if (link === null) return; run("mark_posted", { id: item.id, post_url: link }); }
    else if (item.entity === "profile_version") run("mark_applied", { id: item.id });
    else run("mark_sent", { entity: item.entity, id: item.id });
  };
  const doneLabel = item.entity === "post" ? "I posted it" : item.entity === "profile_version" ? "I changed the profile" : "I sent it";
  return (
    <div className="card item">
      <div className="itemhead">
        <div className="grow">
          <div className="itemtitle">{d.title}</div>
          {d.subtitle ? <div className="muted">{d.subtitle}</div> : null}
        </div>
        <span className="pill">{name || item.slug}</span>
      </div>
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
