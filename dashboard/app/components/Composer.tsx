"use client";
import { useState } from "react";
import { useAct } from "./act";

/** The box where you write your answer. The machine only sends what you save here. */
export default function Composer({ reply, auto = true }: { reply: { id: number; body: string | null; status: string; fail_note?: string } | null; auto?: boolean }) {
  const { run, err, busy } = useAct();
  const [text, setText] = useState(reply?.body || "");
  if (!reply || !["awaiting_human", "ready", "failed"].includes(reply.status)) {
    return (
      <div className="composer">
        <div className="sub">Nothing to answer right now. When this person writes back, the answer goes here: written by you, or by the machine if the reply writer is on.</div>
      </div>
    );
  }
  return (
    <div className="composer">
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
        <span className="sub">{reply.status === "awaiting_human" && reply.body ? "Written by the machine for you. Read it, change it if you like, then send." : "Your reply"}</span>
        {reply.status === "ready" && <span className="pill blue">{auto ? "Saved, will be sent" : "Saved, not sent (manual): send it yourself"}</span>}
        {reply.status === "failed" && <span className="pill red">Did not send</span>}
      </div>
      {reply.status === "failed" && <div className="err" style={{ marginBottom: 8 }}>{reply.fail_note || "It could not be sent."} Save again to retry.</div>}
      <textarea className="field" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a reply..." />
      {err && <div className="err">{err}</div>}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 9, gap: 8 }}>
        <span className="sub">Read it once before you save.</span>
        <span style={{ display: "flex", gap: 8 }}>
          {reply.status !== "ready" && <button className="btn" disabled={busy} onClick={() => run("reply_dismiss", { id: reply.id })}>No reply needed</button>}
          <button className="btn primary" disabled={busy || !text.trim()} onClick={() => run("reply_save", { id: reply.id, body: text })}>{reply.status === "ready" ? "Update reply ↗" : auto ? "Send reply ↗" : "Save reply ↗"}</button>
        </span>
      </div>
    </div>
  );
}
