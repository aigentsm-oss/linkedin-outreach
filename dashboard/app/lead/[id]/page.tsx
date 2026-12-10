import Link from "next/link";
import { requireSession } from "../../../lib/guard";
import { leadDetail, replyRows } from "../../../lib/fleet.mjs";
import ReplyBox from "../../components/ReplyBox";
import { PROSPECT_STATUS } from "../../../lib/labels";
import Nav from "../../components/Nav";
import OutreachActions from "../../components/OutreachActions";

export const dynamic = "force-dynamic";

const STEPS = [
  { kind: "invite", label: "Connection note", when: "Day 0" },
  { kind: "dm1", label: "First message", when: "After they accept" },
  { kind: "fu1", label: "Follow-up 1", when: "+4 days" },
  { kind: "fu2", label: "Follow-up 2", when: "+10 days" },
];
const fmt = (d: any) => (d ? new Date(d).toLocaleString() : "");

function summary(l: any, byKind: Record<string, any>, replies: any[]) {
  if (l.meeting_at) return `A meeting is set for ${fmt(l.meeting_at)}. Prepare two questions about their business and confirm the time the day before.`;
  if (l.status === "replied" || replies.length) return "They replied. Answer within a day, keep it short, and suggest a 15 minute call.";
  if (["connected", "messaged"].includes(l.status)) {
    const next = STEPS.slice(1).find((s) => !byKind[s.kind]?.sent_at);
    return next ? `Connected. Next up: ${next.label.toLowerCase()} (${next.when.toLowerCase()}).${byKind[next.kind] ? " Claude has a draft ready." : " Claude writes it when due."}` : "All follow-ups are sent. Wait for a reply or close the lead.";
  }
  if (l.followed_at) return "You follow them. Next, send the connection note once the profile is ready.";
  if (byKind.invite?.sent_at) return "Invite sent. Waiting for them to accept.";
  return "Note not sent yet. Send the connection note from LinkedIn, then mark it here.";
}

export default async function Lead({ params }: { params: { id: string } }) {
  requireSession();
  const { lead: l, msgs, replies }: any = await leadDetail(params.id);
  const replyBoxes: any[] = await replyRows(params.id);
  const byKind: Record<string, any> = Object.fromEntries(msgs.map((m: any) => [m.kind, m]));
  const timeline: [string, any][] = [["Added", l.created_at], ["Followed", l.followed_at], ["Connected", l.connected_at], ["Replied", l.replied_at], ["Meeting", l.meeting_at]];
  return (
    <>
      <Nav />
      <main>
        <p><Link href="/outreach">← Outreach inbox</Link></p>
        <div className="row">
          <div className="grow">
            <h1 style={{ margin: 0 }}>{l.name || "Unnamed"}</h1>
            <div className="muted">{[l.role, l.company].filter(Boolean).join(" at ")} · from {l.profile}</div>
          </div>
          {l.url && <a className="btn" href={l.url} target="_blank" rel="noreferrer">Open on LinkedIn</a>}
          <OutreachActions id={l.id} />
        </div>
        <div className="badges">
          <span className="pill">{PROSPECT_STATUS[l.status] || l.status}</span>
          <span className={"pill " + (l.followed_at ? "ok" : "")}>{l.followed_at ? "Followed" : "Not followed"}</span>
          <span className={"pill " + (l.connected_at ? "ok" : "")}>{l.connected_at ? "Connected" : "Not connected"}</span>
          <span className={"pill " + (l.meeting_at ? "warn" : "")}>{l.meeting_at ? "Meeting " + fmt(l.meeting_at) : "No meeting"}</span>
        </div>
        <div className="card"><b>Next step</b><p style={{ margin: "6px 0 0" }}>{summary(l, byKind, replies)}</p></div>
        <h2>Timeline</h2>
        <div className="card">
          {timeline.filter(([, d]) => d).map(([k, d]) => <div className="row" key={k} style={{ padding: "4px 0" }}><b>{k}</b><span className="muted">{fmt(d)}</span></div>)}
        </div>
        <h2>Messages</h2>
        <div className="msgs">
          {STEPS.map((s) => {
            const d = byKind[s.kind];
            return (
              <div className="msg" key={s.kind}>
                <div className="msgmeta"><b>{s.label}</b><span className="muted">{s.when}</span>{d && <span className="pill">{d.sent_at ? "Sent " + fmt(d.sent_at) : d.approval === "approved" ? "Approved, ready to send" : "Waiting for approval"}</span>}</div>
                {d ? <div className={"bubble " + (d.sent_at ? "sent" : "draft")}>{d.body}</div> : <div className="muted">Claude writes this when the step comes due.</div>}
              </div>
            );
          })}
          {replies.map((r: any, i: number) => (
            <div className="msg" key={i}><div className="msgmeta"><b>Their reply</b><span className="muted">{fmt(r.at)}</span></div><div className="bubble reply">{r.note || "Marked as replied."}</div></div>
          ))}
        </div>
        {replyBoxes.length > 0 && <h2>Your replies</h2>}
        {replyBoxes.map((r) => <ReplyBox key={r.id} reply={r} who={l.name || undefined} />)}
      </main>
    </>
  );
}
