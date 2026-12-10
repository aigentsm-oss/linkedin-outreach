"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

const fmt = (d: any) => (d ? new Date(d).toLocaleString() : "");

export default function ReplyBox({ reply, who }: { reply: any; who?: string }) {
  const router = useRouter();
  const [text, setText] = useState<string>(reply.body || "");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);

  async function call(action: string, body?: string) {
    setBusy(true); setErr("");
    const r = await fetch("/api/ui", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, id: reply.id, body }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErr(j.error || "Something went wrong"); return; }
    router.refresh();
  }

  const open = ["awaiting_human", "ready", "failed"].includes(reply.status);
  return (
    <div className="card">
      <div className="msgmeta"><b>{who ? `${who} replied` : "Their reply"}</b><span className="muted">{fmt(reply.created_at)}</span></div>
      {reply.inbound_text && <div className="bubble reply">{reply.inbound_text}</div>}
      {reply.status === "sent" && (<>
        <div className="msgmeta"><b>Your reply</b><span className="pill ok">Sent {fmt(reply.sent_at)}</span></div>
        <div className="bubble sent">{reply.body}</div>
      </>)}
      {reply.status === "dismissed" && <p className="muted">You chose not to reply.</p>}
      {open && (<>
        {reply.status === "failed" && <p className="health bad">Sending failed: {reply.fail_note || "no reason given"}. Save again to retry.</p>}
        {reply.status === "ready" && <p className="muted">Saved. Claude sends it at its next run. You can still change it until it is sent.</p>}
        <label><b>Your reply</b> <span className="muted">(you write it, Claude only sends it)</span></label>
        <textarea style={{ width: "100%", minHeight: 110, padding: "10px 12px", border: "1px solid var(--line)", borderRadius: 10, font: "inherit", margin: "6px 0 10px" }}
          value={text} onChange={(e) => setText(e.target.value)} placeholder="Write your answer here" />
        {err && <p className="health bad">{err}</p>}
        <div style={{ display: "flex", gap: 10 }}>
          <button className="btn primary" disabled={busy} onClick={() => call("reply_save", text)}>{reply.status === "ready" ? "Update reply" : "Save and send"}</button>
          {reply.status !== "ready" && <button className="btn" disabled={busy} onClick={() => call("reply_dismiss")}>No reply needed</button>}
        </div>
      </>)}
    </div>
  );
}
