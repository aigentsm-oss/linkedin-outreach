"use client";
import { useAct } from "./act";
import { Tip } from "./bits";

/** Who writes the answer when a prospect replies: you (off), the machine with you sending (draft), or the machine on its own (auto). */
export default function ReplyWriter({ mode }: { mode: "off" | "draft" | "auto" }) {
  const { run, err, busy } = useAct();
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <select className="field" style={{ width: "auto" }} value={mode} disabled={busy} aria-label="Reply writer" onChange={(e) => run("set_limits", { reply_writer: e.target.value })}>
        <option value="off">Off: I write every reply</option>
        <option value="draft">Draft: machine writes, I send</option>
        <option value="auto">Auto: machine writes and sends</option>
      </select>
      {err ? <span className="err">{err}</span> : null}
      <Tip text="Off: you write every reply. Draft: when a prospect writes back, the machine writes an answer in that profile's voice and puts it in your reply box; you read it, change it if you like, and send it. Auto: the machine writes it and it goes out by itself (Replies must be Automatic). A person who says no, or asks for a meeting, always waits for you." />
    </span>
  );
}
