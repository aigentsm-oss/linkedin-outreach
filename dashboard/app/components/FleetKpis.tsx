import Link from "next/link";
import { Kpi, Funnel } from "./OutreachCharts";

const steps = (s: any) => [
  { label: "Picked for outreach", n: s.claimed },
  { label: "Name and company verified", n: s.matched },
  { label: "Connection request sent", n: s.invited },
  { label: "Accepted", n: s.connected },
  { label: "First message sent", n: s.messaged },
  { label: "Replied", n: s.replied },
  { label: "Meeting set", n: s.meetings },
];
const rate = (v: number | null) => (v == null ? "n/a" : `${v}%`);

/** The numbers that matter, across every sender. Counts are read from the database, never estimated. */
export function FleetKpis({ k }: { k: any }) {
  const t = k.totals;
  return (
    <div className="kpis">
      <Kpi label="Senders ready" value={`${t.unlocked} of ${t.senders}`} sub="score at the unlock line" />
      <Kpi label="Accounts connected" value={t.accounts_connected} sub="LinkedIn and BNI" />
      <Kpi label="Picked today" value={t.claimed_today} sub={`of ${t.senders * 5} (5 per sender)`} />
      <Kpi label="Name match rate" value={rate(t.match_rate)} sub={`${t.mismatched} wrong person stopped`} />
      <Kpi label="Requests sent" value={t.invited} />
      <Kpi label="Acceptance rate" value={rate(t.accept_rate)} sub={`${t.connected} accepted`} />
      <Kpi label="Reply rate" value={rate(t.reply_rate)} sub={`${t.replied} replied`} />
      <Kpi label="Replies waiting for you" value={t.replies_waiting} sub={t.replies_waiting ? "see Notifications" : "all answered"} />
      <Kpi label="Meetings" value={t.meetings} />
      <Kpi label="Posts live this week" value={t.posts_week} />
      <Kpi label="Impressions this week" value={t.impressions_week} />
    </div>
  );
}

/** One funnel per sender: from sign-up to meeting. */
export function SenderFlows({ k }: { k: any }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))", gap: 14 }}>
      {k.senders.map((s: any) => (
        <div className="card" key={s.slug}>
          <div className="row"><b className="grow">{s.name}</b><Link href={`/profile/${s.slug}`}>Open</Link></div>
          <div className="muted" style={{ margin: "4px 0 10px" }}>
            Score {s.score ?? "not scored"} · card {s.card_status === "none" ? "not made" : s.card_status} · {s.accounts_connected} account{s.accounts_connected === 1 ? "" : "s"} connected
          </div>
          <Funnel steps={steps(s)} />
        </div>
      ))}
      {k.senders.length === 0 && <div className="card empty">No senders yet.</div>}
    </div>
  );
}
