import Link from "next/link";
import { requireSession } from "../../lib/guard";
import { outreachAnalytics } from "../../lib/fleet.mjs";
import { PROSPECT_STATUS } from "../../lib/labels";
import Nav from "../components/Nav";
import OutreachActions from "../components/OutreachActions";
import OutreachOverview from "../components/OutreachOverview";

export const dynamic = "force-dynamic";

const STEPS = [
  { kind: "invite", label: "Connection note", when: "Day 0" },
  { kind: "dm1", label: "First message", when: "After they accept" },
  { kind: "fu1", label: "Follow-up 1", when: "+4 days" },
  { kind: "fu2", label: "Follow-up 2", when: "+10 days" },
];
const FILTERS: [string, string][] = [["all", "All"], ["drafted", "Note ready"], ["invited", "Invited"], ["connected", "Connected"], ["messaged", "Messaged"], ["replied", "Replied"], ["meeting", "Meeting"]];

function stepState(d: any) {
  if (!d) return { tone: "", text: "Not written yet" };
  if (d.sent_at) return { tone: "ok", text: "Sent " + new Date(d.sent_at).toLocaleDateString() };
  if (d.approval === "approved") return { tone: "warn", text: "Approved, ready to send" };
  return { tone: "", text: "Waiting for approval" };
}

export default async function Outreach({ searchParams }: { searchParams: { days?: string; status?: string; lead?: string } }) {
  requireSession();
  const a: any = await outreachAnalytics(Number(searchParams.days) || 14);

  const status = searchParams.status || "all";
  const leads = a.leads.filter((l: any) => (status === "all" ? true : status === "meeting" ? !!l.meeting_at : l.status === status));
  const sel = a.leads.find((l: any) => String(l.id) === searchParams.lead) || leads[0];
  const thread = sel ? a.msgs.filter((m: any) => m.prospect_id === sel.id) : [];
  const byKind: Record<string, any> = Object.fromEntries(thread.map((m: any) => [m.kind, m]));
  const replyNotes = sel ? a.replies.filter((r: any) => r.prospect_id === sel.id) : [];
  const q = (o: Record<string, string>) => {
    const base: Record<string, string> = { days: String(a.days), status };
    if (sel) base.lead = String(sel.id);
    const merged = { ...base, ...o };
    Object.keys(merged).forEach((k) => { if (merged[k] === "") delete merged[k]; });
    return "/outreach?" + new URLSearchParams(merged).toString();
  };

  return (
    <>
      <Nav />
      <main className="wide">
        <h1>Conversations</h1>
        <p className="lead">Who you have reached, who said yes, who replied, and where people drop off. The machine writes the notes and follow-ups; you write every reply.</p>

        <OutreachOverview a={a} base="/outreach" />

        <h2>Inbox</h2>
        <div className="inbox">
          <aside className="inboxlist card">
            <div className="seg" style={{ flexWrap: "wrap", marginBottom: 8 }}>
              {FILTERS.map(([k, l]) => (
                <Link key={k} href={q({ status: k, lead: "" })} className={"segbtn" + (status === k ? " on" : "")}>{l}</Link>
              ))}
            </div>
            {leads.length === 0 && <div className="muted" style={{ padding: 10 }}>No one here yet. Outreach opens when a profile scores 70 or more.</div>}
            {leads.map((l: any) => (
              <Link key={l.id} href={q({ lead: String(l.id) })} className={"lead" + (sel && sel.id === l.id ? " on" : "")}>
                <b>{l.name || "Unnamed"}</b>
                <span className="muted">{[l.role, l.company].filter(Boolean).join(" at ") || l.profile}</span>
                <span className="pill">{PROSPECT_STATUS[l.status] || l.status}</span>
              </Link>
            ))}
          </aside>
          <section className="thread card">
            {!sel ? (
              <div className="muted">Select a person to see the conversation.</div>
            ) : (
              <>
                <div className="row">
                  <div className="grow">
                    <h3 style={{ margin: 0 }}>{sel.name || "Unnamed"}</h3>
                    <div className="muted">{[sel.role, sel.company].filter(Boolean).join(" at ")} · from {sel.profile}</div>
                  </div>
                  {sel.url && <a className="btn" href={sel.url} target="_blank" rel="noreferrer">Open on LinkedIn</a>}
                  <OutreachActions id={sel.id} />
                </div>
                <div className="badges">
                  <span className={"pill " + (sel.followed_at ? "ok" : "")}>{sel.followed_at ? "Followed" : "Not followed"}</span>
                  <span className={"pill " + (["connected", "messaged", "replied"].includes(sel.status) ? "ok" : "")}>{["connected", "messaged", "replied"].includes(sel.status) ? "Connected" : "Not connected"}</span>
                  <span className={"pill " + (sel.status === "replied" ? "ok" : "")}>{sel.status === "replied" ? "Replied" : "No reply yet"}</span>
                  <span className={"pill " + (sel.meeting_at ? "warn" : "")}>{sel.meeting_at ? "Meeting " + new Date(sel.meeting_at).toLocaleString() : "No meeting yet"}</span>
                </div>
                <div className="msgs">
                  {STEPS.map((s) => {
                    const d = byKind[s.kind], st = stepState(d);
                    return (
                      <div className="msg" key={s.kind}>
                        <div className="msgmeta"><b>{s.label}</b><span className="muted">{s.when}</span><span className={"pill " + st.tone}>{st.text}</span></div>
                        {d ? <div className={"bubble " + (d.sent_at ? "sent" : "draft")}>{d.body}</div> : <div className="muted">Claude writes this when the step comes due.</div>}
                      </div>
                    );
                  })}
                  {replyNotes.map((r: any, i: number) => (
                    <div className="msg" key={i}>
                      <div className="msgmeta"><b>Their reply</b><span className="muted">{new Date(r.at).toLocaleString()}</span></div>
                      <div className="bubble reply">{r.note || "Marked as replied."}</div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>
        </div>
      </main>
    </>
  );
}
