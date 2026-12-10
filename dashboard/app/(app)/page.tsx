import Link from "next/link";
import { requireSession } from "../../lib/guard";
import { kpis, notifications, pendingQueue, conversations } from "../../lib/fleet.mjs";
import { briefing, senderStatus } from "../../lib/today.mjs";
import { Avatar, Bar, Metric, Pill, SectionHead } from "../components/bits";

export const dynamic = "force-dynamic";

const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };
const TONE: Record<string, "green" | "amber" | "red"> = { ok: "green", warn: "amber", bad: "red" };

export default async function Overview() {
  requireSession();
  const [k, notes, pending, convos]: [any, any[], any[], any[]] = await Promise.all([kpis(), notifications(50), pendingQueue(), conversations(4)]);
  const t = k.totals;
  const b = briefing({ totals: t, senders: k.senders, notes, waiting: pending.length });
  const daily = Math.max(1, t.senders) * 5;

  return (
    <>
      <SectionHead title={`${greeting()}`} desc={b.headline + " Here is how your outreach is going."}>
        <Link href="/profiles" className="btn primary">＋ Add profile</Link>
      </SectionHead>

      <div className="grid metrics">
        <Metric label="People picked today" value={t.claimed_today} foot={`of ${daily} (5 for each profile)`} />
        <Metric label="Requests sent" value={t.invited} foot={`${t.matched} checked as the right person`} />
        <Metric label="Said yes" value={t.connected} foot={t.accept_rate == null ? "No requests yet" : <><span className="positive">{t.accept_rate}%</span> of requests</>} />
        <Metric label="Replies waiting for you" value={t.replies_waiting} foot={t.replies_waiting ? "Write your answer in Conversations" : "All answered"} />
      </div>

      <div className="grid two">
        <div className="card">
          <div className="cardtitle">Today's progress</div>
          <Bar label="People picked" value={t.claimed_today} max={daily} />
          <Bar label="Checked as the right person" value={t.matched} max={Math.max(t.claimed, 1)} />
          <Bar label="Connection requests sent" value={t.invited} max={Math.max(t.claimed, 1)} />
          <Bar label="Said yes" value={t.connected} max={Math.max(t.invited, 1)} />
          <Bar label="Replied" value={t.replied} max={Math.max(t.connected, 1)} />
        </div>

        <div className="card">
          <div className="cardtitle">Needs you <Link href="/approvals" className="btn">Open approvals</Link></div>
          {b.needs.length === 0 && <div className="sub">All clear. Nothing needs you today.</div>}
          {b.needs.map((n: any, i: number) => (
            <div className="listrow" key={i}>
              <div className="grow"><div className="name">{n.title}</div><div className="sub">{n.detail}</div></div>
              <Link href={n.href} className="btn">{n.go}</Link>
            </div>
          ))}
        </div>

        <div className="card">
          <div className="cardtitle">Recent conversations <Link href="/inbox" className="btn">Open conversations</Link></div>
          {convos.length === 0 && <div className="sub">No conversations yet. They start when people say yes.</div>}
          {convos.map((c: any) => (
            <Link key={c.id} href={`/inbox?lead=${c.id}`} className="listrow" style={{ color: "inherit" }}>
              <Avatar name={c.name} />
              <div className="grow"><div className="name">{c.name || "Unnamed"}</div><div className="sub">{c.last_in || c.last_out || "No messages yet"}</div></div>
              {c.needs_reply ? <Pill tone="amber">Needs reply</Pill> : <Pill tone="green">{c.status === "replied" ? "Replied" : "Active"}</Pill>}
            </Link>
          ))}
        </div>

        <div className="card">
          <div className="cardtitle">Your profiles <Link href="/profiles" className="btn">Manage</Link></div>
          {k.senders.length === 0 && <div className="sub">No profiles yet.</div>}
          {k.senders.map((s: any) => {
            const st = senderStatus(s);
            return (
              <div className="listrow" key={s.slug}>
                <Avatar name={s.name} />
                <div className="grow"><div className="name">{s.name}</div><div className="sub">{st.text}</div></div>
                <Pill tone={TONE[st.tone]}>{st.tone === "ok" ? "Working" : st.tone === "bad" ? "Not connected" : "Needs attention"}</Pill>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
