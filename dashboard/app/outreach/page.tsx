import { requireSession } from "../../lib/guard";
import { outreachBoard } from "../../lib/fleet.mjs";
import { PROSPECT_STATUS } from "../../lib/labels";
import Nav from "../components/Nav";
import OutreachActions from "../components/OutreachActions";

export const dynamic = "force-dynamic";

const STEPS: { kind: string; label: string; when: string }[] = [
  { kind: "invite", label: "Connection note", when: "Day 0" },
  { kind: "dm1", label: "First message", when: "After they accept" },
  { kind: "fu1", label: "Follow-up 1", when: "+4 days" },
  { kind: "fu2", label: "Follow-up 2", when: "+10 days" },
];

function stepState(d: any) {
  if (!d) return { tone: "", text: "Not written yet" };
  if (d.sent_at) return { tone: "ok", text: "Sent " + new Date(d.sent_at).toLocaleDateString() };
  if (d.approval === "approved") return { tone: "warn", text: "Approved, ready to send" };
  return { tone: "", text: "Waiting for approval" };
}

export default async function Outreach() {
  requireSession();
  const { rows, funnel }: { rows: any[]; funnel: any[] } = await outreachBoard();
  const counts: Record<string, number> = Object.fromEntries(funnel.map((f) => [f.status, f.n]));
  const people = new Map<number, any>();
  for (const r of rows) {
    if (!people.has(r.prospect_id)) people.set(r.prospect_id, { ...r, drafts: {} });
    people.get(r.prospect_id).drafts[r.kind] = r;
  }
  const list = Array.from(people.values());
  const sent = rows.filter((r) => r.sent_at).length;

  return (
    <>
      <Nav />
      <main>
        <h1>Outreach</h1>
        <p className="lead">Every connection note, message and follow-up: what is written, what is approved, and what you have sent.</p>

        <div className="stats">
          <div className="stat"><div className="statvalue">{list.length}</div><div className="statlabel">People in outreach</div></div>
          <div className="stat"><div className="statvalue">{sent}</div><div className="statlabel">Messages sent</div></div>
          <div className="stat"><div className="statvalue">{counts.connected || 0}</div><div className="statlabel">Connected</div></div>
          <div className="stat"><div className="statvalue">{counts.replied || 0}</div><div className="statlabel">Replied</div></div>
          <div className="stat"><div className="statvalue">{list.filter((x) => x.meeting_at).length}</div><div className="statlabel">Meetings scheduled</div></div>
        </div>

        {list.length === 0 ? (
          <div className="card empty">
            <b>No outreach yet.</b>
            <p className="muted" style={{ margin: "8px 0 0" }}>Outreach unlocks when a profile scores 70 or more. Claude then writes a connection note for each person from your list, plus the first message and two follow-ups. You send them by hand from the Ready to go out page, and they show up here.</p>
          </div>
        ) : list.map((p) => (
          <section className="card" key={p.prospect_id}>
            <div className="row">
              <div className="grow"><b>{p.who || "Unnamed"}</b> <span className="muted">{[p.role, p.company].filter(Boolean).join(" at ")}</span></div>
              <span className="pill">{PROSPECT_STATUS[p.prospect_status] || p.prospect_status}</span>
              <span className="chip">{p.profile}</span>
              <OutreachActions id={p.prospect_id} />
            </div>
            <div className="badges">
              <span className={"pill " + (p.followed_at ? "ok" : "")}>{p.followed_at ? "Followed" : "Not followed"}</span>
              <span className={"pill " + (["connected", "messaged", "replied"].includes(p.prospect_status) ? "ok" : "")}>{["connected", "messaged", "replied"].includes(p.prospect_status) ? "Connected" : "Not connected"}</span>
              <span className={"pill " + (p.prospect_status === "replied" ? "ok" : "")}>{p.prospect_status === "replied" ? "Replied" : "No reply yet"}</span>
              <span className={"pill " + (p.meeting_at ? "warn" : "")}>{p.meeting_at ? "Meeting " + new Date(p.meeting_at).toLocaleString() : "No meeting yet"}</span>
            </div>
            <details className="fold" open>
              <summary>Messages and follow-ups</summary>
            <div className="timeline">
              {STEPS.map((s) => {
                const d = p.drafts[s.kind], st = stepState(d);
                return (
                  <div className={"tl " + st.tone} key={s.kind}>
                    <div className="tlhead"><b>{s.label}</b><span className="muted">{s.when}</span></div>
                    <div className={"pill " + st.tone}>{st.text}</div>
                    {d && <div className="tlbody">{d.body}</div>}
                  </div>
                );
              })}
            </div>
            </details>
          </section>
        ))}
      </main>
    </>
  );
}
