import Link from "next/link";
import { Kpi, Trend, SendChart, Funnel, pct } from "./OutreachCharts";

/** KPI cards, sends-vs-replies chart, account health and funnel. Used on the dashboard and the outreach inbox. */
export default function OutreachOverview({ a, base }: { a: any; base: string }) {
  const c = a.cur;
  const cap = a.health.reduce((s: number, h: any) => s + (h.daily_invite_cap || 0), 0) || 20;
  const days: any[] = [];
  for (let i = a.days - 1; i >= 0; i--) {
    const dt = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    const s = a.daily.find((x: any) => x.day === dt), r = a.replyDaily.find((x: any) => x.day === dt);
    days.push({ day: dt, invites: s?.invites || 0, messages: s?.messages || 0, replies: r?.n || 0 });
  }
  const funnel = [
    { label: "Profile views", n: c.views },
    { label: "Connection requests sent", n: c.invites },
    { label: "Accepted", n: c.accepted },
    { label: "First message sent", n: c.dm1 },
    { label: "Follow-up sent", n: c.fu },
    { label: "Replied", n: c.replies },
    { label: "Meeting scheduled", n: c.meetings },
  ];
  const q = (d: number) => base + (base.includes("?") ? "&" : "?") + "days=" + d;
  return (
    <>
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
                  <Link key={d} href={q(d)} className={"segbtn" + (a.days === d ? " on" : "")}>{d} days</Link>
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

    </>
  );
}
