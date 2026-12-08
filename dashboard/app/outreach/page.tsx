import Link from "next/link";
import { requireSession } from "../../lib/guard";
import { outreachAnalytics } from "../../lib/fleet.mjs";
import { PROSPECT_STATUS } from "../../lib/labels";
import Nav from "../components/Nav";
import OutreachActions from "../components/OutreachActions";
import { Kpi, Trend, SendChart, Funnel, pct } from "../components/OutreachCharts";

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
  const c = a.cur;
  const cap = a.health.reduce((s: number, h: any) => s + (h.daily_invite_cap || 0), 0) || 20;

  // fill every day in the window so the chart has no gaps
  const days: any[] = [];
  for (let i = a.days - 1; i >= 0; i--) {
    const dt = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    const s = a.daily.find((x: any) => x.day === dt), r = a.replyDaily.find((x: any) => x.day === dt);
    days.push({ day: dt, invites: s?.invites || 0, messages: s?.messages || 0, replies: r?.n || 0 });
  }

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

  const funnel = [
    { label: "Profile views", n: c.views },
    { label: "Connection requests sent", n: c.invites },
    { label: "Accepted", n: c.accepted },
    { label: "First message sent", n: c.dm1 },
    { label: "Follow-up sent", n: c.fu },
    { label: "Replied", n: c.replies },
    { label: "Meeting scheduled", n: c.meetings },
  ];

  return (
    <>
      <Nav />
      <main className="wide">
        <h1>Outreach</h1>
        <p className="lead">Sends, replies and where people drop off. Claude writes every note and follow-up; you send them and mark what happened.</p>

        <div className="kpis">
          <Kpi label="Invites sent" value={c.invites} trend={<Trend cur={c.inv7} prev={c.inv_prev} />} />
          <Kpi label="Acceptance rate" value={pct(c.accepted, c.invites) + "%"} sub={`${c.accepted} of ${c.invites}`} trend={<Trend cur={c.acc7} prev={c.acc_prev} />} />
          <Kpi label="Messages sent" value={c.messages} trend={<Trend cur={c.msg7} prev={c.msg_prev} />} />
          <Kpi label="Reply rate" value={pct(c.replies, c.messages) + "%"} sub={`${c.replies} of ${c.messages}`} trend={<Trend cur={c.rep7} prev={c.rep_prev} />} />
        </div>

        <div className="split2">
          <section className="card">
            <div className="row">
              <h3 className="grow">Sends vs replies</h3>
              <span className="seg">
                {[7, 14, 30].map((d) => (
                  <Link key={d} href={q({ days: String(d) })} className={"segbtn" + (a.days === d ? " on" : "")}>{d} days</Link>
                ))}
              </span>
            </div>
            <SendChart data={days} cap={cap} />
            <div className="legend">
              <span><i style={{ background: "#0a66c2" }} />Invites</span>
              <span><i style={{ background: "#7c3aed" }} />Messages</span>
              <span><i style={{ background: "#16794a" }} />Replies</span>
              <span><i style={{ background: "#b3261e" }} />Daily limit ({cap})</span>
            </div>
          </section>
          <section className="card">
            <h3>Account health</h3>
            {a.health.length === 0 && <div className="muted">No profiles yet.</div>}
            {a.health.map((h: any) => {
              const unlocked = h.score != null && h.score >= h.outreach_unlock;
              return (
                <div key={h.name} style={{ marginTop: 10 }}>
                  <div className="row">
                    <b className="grow">{h.name}</b>
                    <span className={"pill " + (unlocked ? "ok" : "warn")}>{unlocked ? "Outreach open" : "Outreach locked"}</span>
                  </div>
                  <div className="muted">Profile score {h.score ?? "-"} / {h.outreach_unlock} · invites today {h.invites_today} / {h.daily_invite_cap}</div>
                  <div className="ftrack"><i style={{ width: Math.min(100, ((h.score || 0) / h.outreach_unlock) * 100) + "%" }} /></div>
                </div>
              );
            })}
            <p className="muted" style={{ margin: "12px 0 0" }}>Healthy range: keep acceptance above 25%, stay under {cap} invites a day, and never send the same note twice.</p>
          </section>
        </div>

        <section className="card">
          <h3>Sequence funnel</h3>
          <Funnel steps={funnel} />
        </section>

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
