import Link from "next/link";
import { requireSession } from "../../../lib/guard";
import { leadDetail, replyRows } from "../../../lib/fleet.mjs";
import { PROSPECT_STATUS } from "../../../lib/labels";
import Nav from "../../components/Nav";
import PersonActions from "../../components/PersonActions";
import ReplyBox from "../../components/ReplyBox";
import { MiniLine } from "../../components/bits";

export const dynamic = "force-dynamic";

const STEPS = [
  { kind: "invite", label: "Connection note", when: "Day 0" },
  { kind: "dm1", label: "First message", when: "After they say yes" },
  { kind: "fu1", label: "Follow-up", when: "4 days later" },
  { kind: "fu2", label: "Last follow-up", when: "10 days later" },
];
const fmt = (d: any) => (d ? new Date(d).toLocaleString() : "");

function nextStep(l: any, byKind: Record<string, any>, hasReply: boolean) {
  if (l.meeting_at) return `A meeting is set for ${fmt(l.meeting_at)}. Prepare two questions about their business.`;
  if (l.status === "replied" || hasReply) return "They replied. Write your answer below. The machine sends it the next time it runs.";
  if (["connected", "messaged"].includes(l.status)) {
    const next = STEPS.slice(1).find((s) => !byKind[s.kind]?.sent_at);
    return next ? `They said yes. Next is the ${next.label.toLowerCase()} (${next.when.toLowerCase()}).` : "All messages are sent. Wait for a reply.";
  }
  if (byKind.invite?.sent_at) return "The request is sent. Waiting for them to say yes.";
  return "The connection note is not sent yet.";
}

export default async function Person({ params }: { params: { id: string } }) {
  requireSession();
  const { lead: l, msgs, replies }: any = await leadDetail(params.id);
  const boxes: any[] = await replyRows(params.id);
  const byKind: Record<string, any> = Object.fromEntries(msgs.map((m: any) => [m.kind, m]));
  const hasReply = replies.length > 0 || boxes.length > 0;
  const steps = [
    { label: "Picked", lit: l.status !== "new" },
    { label: "Asked", lit: !!byKind.invite?.sent_at || ["invited", "connected", "messaged", "replied"].includes(l.status) },
    { label: "Said yes", lit: !!l.connected_at },
    { label: "Talking", lit: !!byKind.dm1?.sent_at },
    { label: "Replied", lit: !!l.replied_at || l.status === "replied" },
    { label: "Meeting", lit: !!l.meeting_at },
  ];
  return (
    <>
      <Nav />
      <main>
        <p><Link href="/outreach">Back to conversations</Link></p>
        <div className="row">
          <div className="grow">
            <h1 style={{ margin: 0 }}>{l.name || "Unnamed"}</h1>
            <div className="muted">{[l.role, l.company].filter(Boolean).join(" at ") || "No details"} (from {l.profile})</div>
          </div>
          <span className="pill">{PROSPECT_STATUS[l.status] || l.status}</span>
          {l.url && <a className="btn" href={l.url} target="_blank" rel="noreferrer noopener">Open on LinkedIn</a>}
        </div>

        <MiniLine steps={steps} />
        <div className="card"><b>What happens next</b><p style={{ margin: "6px 0 0" }}>{nextStep(l, byKind, hasReply)}</p></div>

        {boxes.length > 0 && <h2>Their reply and your answer</h2>}
        {boxes.map((r) => <ReplyBox key={r.id} reply={r} who={l.name || undefined} />)}

        <h2>Messages</h2>
        <div className="msgs">
          {STEPS.map((s) => {
            const d = byKind[s.kind];
            return (
              <div className="msg" key={s.kind}>
                <div className="msgmeta">
                  <b>{s.label}</b><span className="muted">{s.when}</span>
                  {d && <span className={"pill " + (d.sent_at ? "ok" : "")}>{d.sent_at ? "Sent " + fmt(d.sent_at) : d.approval === "approved" ? "Approved, will be sent" : "Waiting for your OK"}</span>}
                </div>
                {d ? <div className={"bubble " + (d.sent_at ? "sent" : "draft")}>{d.body}</div> : <div className="muted">The machine writes this when it is due.</div>}
              </div>
            );
          })}
        </div>

        <h2>Tell the machine what happened</h2>
        <div className="card"><PersonActions id={l.id} /></div>
      </main>
    </>
  );
}
