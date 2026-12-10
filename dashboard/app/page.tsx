import Link from "next/link";
import { requireSession } from "../lib/guard";
import { overlapCheck, pendingQueue, autoApproveOn, metricsSummary, kpis, notifications } from "../lib/fleet.mjs";
import { briefing, stations, senderStatus } from "../lib/today.mjs";
import AutoApprove from "./components/AutoApprove";
import Nav from "./components/Nav";
import { Stat } from "./components/bits";

export const dynamic = "force-dynamic";

export default async function Today() {
  requireSession();
  const [waiting, auto, m, k, notes, overlap]: [any[], boolean, any, any, any[], any] = await Promise.all([pendingQueue(), autoApproveOn(), metricsSummary(), kpis(), notifications(50), overlapCheck()]);
  const b = briefing({ totals: k.totals, senders: k.senders, notes, waiting: waiting.length });
  const line = stations(k.totals);
  const clean = Object.values(overlap).every((v) => v === 0);

  return (
    <>
      <Nav />
      <main>
        <section className="briefing">
          <h1>{b.headline}</h1>
          <ul>{b.items.map((i: any, n: number) => <li key={n} className={i.good ? "good" : ""}>{i.text}</li>)}</ul>
        </section>

        {b.needs.length > 0 && (
          <>
            <h2>What needs you</h2>
            <div className="needs">
              {b.needs.map((n: any, i: number) => (
                <Link key={i} href={n.href} className="need">
                  <div className="what">
                    <b>{n.title}</b>
                    <span className="muted">{n.detail}</span>
                    {n.preview && <span className="muted" style={{ display: "block", fontStyle: "italic" }}>&ldquo;{String(n.preview).slice(0, 140)}&rdquo;</span>}
                  </div>
                  <span className="go">{n.go}</span>
                </Link>
              ))}
            </div>
          </>
        )}

        <h2>How people move through your machine</h2>
        <div className="line" role="list" aria-label="People by stage, from picked to meeting">
          {line.map((s: any) => (
            <div key={s.key} role="listitem" className={"station" + (s.lit ? " lit" : "")}>
              <div className="node">{s.n}</div>
              <b>{s.label}</b>
              <span>{s.help}</span>
            </div>
          ))}
        </div>
        <p className="muted">Each circle counts the people who got that far. Left to right is the order things happen.</p>

        <h2>Your profiles</h2>
        {k.senders.length === 0 ? (
          <div className="card empty">No profiles yet. <Link href="/onboard">Add your first profile</Link> to begin.</div>
        ) : (
          <div className="people">
            {k.senders.map((s: any) => {
              const st = senderStatus(s);
              return (
                <div className="person" key={s.slug}>
                  <h3><Link href={`/profile/${s.slug}`} style={{ color: "inherit" }}>{s.name}</Link></h3>
                  <div className="status"><span className={"dot " + st.tone} />{st.text}</div>
                  <div className="mini">
                    <div><b>{s.invited}</b><span>asked</span></div>
                    <div><b>{s.connected}</b><span>said yes</span></div>
                    <div><b>{s.replied}</b><span>replied</span></div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <h2>This week</h2>
        <div className="stats">
          <Stat label="Posts live this week" value={m.live_7d} hint={`${m.scheduled} more are scheduled`} />
          <Stat label="Times your posts were seen" value={m.impressions} hint={`${m.reactions} reactions, ${m.comments} comments`} />
          <Stat label="Said yes to you" value={k.totals.connected} hint={`${k.totals.accept_rate ?? 0}% of requests`} />
          <Stat label="Done by the machine" value={m.events_7d} hint={`${m.auto_7d} approved on its own`} />
        </div>

        <h2>Your control</h2>
        <AutoApprove on={auto} />

        <div className={"health " + (clean ? "ok" : "bad")}>
          {clean ? "Safety check passed: nobody is being contacted by two profiles." : `Safety check failed (${JSON.stringify(overlap)}). Pause the machine and tell your developer.`}
        </div>
      </main>
    </>
  );
}
