import Link from "next/link";
import { requireSession } from "../../../lib/guard";
import { conversations, leadDetail, replyRows, repliesOn } from "../../../lib/fleet.mjs";
import ReplyModeToggle from "../../components/ReplyModeToggle";
import { Avatar, Pill, SectionHead, StatusPill, fmtTime } from "../../components/bits";
import Composer from "../../components/Composer";
import PersonActions from "../../components/PersonActions";
import BookMeeting from "../../components/BookMeeting";

export const dynamic = "force-dynamic";

const KIND: Record<string, string> = { invite: "Connection note", dm1: "First message", fu1: "Follow-up", fu2: "Last follow-up" };

export default async function Inbox({ searchParams }: { searchParams: { lead?: string } }) {
  requireSession();
  const [list, auto]: [any[], boolean] = await Promise.all([conversations(100), repliesOn()]);
  const sel = list.find((c) => String(c.id) === searchParams.lead) || list[0];
  let msgs: any[] = [], boxes: any[] = [], lead: any = null;
  if (sel) {
    const d: any = await leadDetail(String(sel.id));
    lead = d.lead; boxes = await replyRows(sel.id);
    msgs = [
      ...d.msgs.map((m: any) => ({ mine: true, soft: !m.sent_at, text: m.body, at: m.sent_at || m.created_at, tag: (KIND[m.kind] || m.kind) + (m.sent_at ? "" : m.approval === "approved" ? " (will be sent)" : " (waiting for your OK)") })),
      ...boxes.flatMap((r: any) => [
        ...(r.inbound_text ? [{ mine: false, soft: false, text: r.inbound_text, at: r.created_at, tag: "Received" }] : []),
        ...(r.status === "sent" && r.body ? [{ mine: true, soft: false, text: r.body, at: r.sent_at, tag: "Your reply" }] : []),
      ]),
    ].sort((a, b) => new Date(a.at || 0).getTime() - new Date(b.at || 0).getTime());
  }
  const open = boxes.find((r: any) => ["awaiting_human", "ready", "failed"].includes(r.status)) || null;

  return (
    <>
      <SectionHead desc="Read what people wrote and write your own replies. The machine writes the notes and follow-ups.">
        <ReplyModeToggle auto={auto} />
      </SectionHead>
      <div className="card inbox">
        <div className="threadlist">
          <div className="cardtitle">Conversations <span className="pill">{list.length}</span></div>
          {list.length === 0 && <div className="sub">No conversations yet. They start when people say yes.</div>}
          {list.map((c) => (
            <Link key={c.id} href={`/inbox?lead=${c.id}`} className={"thread" + (sel && sel.id === c.id ? " selected" : "")}>
              <Avatar name={c.name} />
              <div className="grow">
                <div className="name">{c.name || "Unnamed"} {c.needs_reply ? <span style={{ color: "#3659d9" }}>●</span> : null}</div>
                <div className="sub">{c.last_in || c.last_out || "No messages yet"}</div>
                <div className="sub">{c.profile}</div>
              </div>
            </Link>
          ))}
        </div>
        <div className="chatpanel">
          {!sel || !lead ? <div className="empty">Pick a conversation on the left.</div> : (
            <>
              <div className="listrow" style={{ paddingTop: 0 }}>
                <Avatar name={lead.name} />
                <div className="grow"><div className="name">{lead.name || "Unnamed"}</div><div className="sub">{[lead.role, lead.company].filter(Boolean).join(" at ") || "No details"} (from {lead.profile})</div></div>
                <StatusPill status={lead.status} />
                {lead.url && <a className="btn" href={lead.url} target="_blank" rel="noreferrer noopener">Open on LinkedIn</a>}
              </div>
              <div className="chatbody">
                {msgs.length === 0 && <div className="sub">No messages yet.</div>}
                {msgs.map((m, i) => (
                  <div key={i} className={"bubble" + (m.mine ? (m.soft ? " soft" : " mine") : "")}>
                    {m.text}<div className="sub" style={{ marginTop: 5 }}>{m.tag}{m.at ? ` · ${fmtTime(m.at)}` : ""}</div>
                  </div>
                ))}
              </div>
              <Composer key={open ? open.id + open.status : "none"} reply={open} auto={auto} />
              <BookMeeting leadId={lead.id} />
              <div style={{ marginTop: 12 }}><PersonActions id={lead.id} /></div>
            </>
          )}
        </div>
      </div>
    </>
  );
}
