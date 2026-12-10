import Link from "next/link";
import { requireSession } from "../lib/guard";
import { overview, overlapCheck, pendingQueue, toDoQueue, autoApproveOn, recentPosts, metricsSummary, statsHistory, outreachAnalytics, kpis } from "../lib/fleet.mjs";
import { FleetKpis, SenderFlows } from "./components/FleetKpis";
import OutreachOverview from "./components/OutreachOverview";
import AutoApprove from "./components/AutoApprove";
import Spark from "./components/Spark";
import Nav from "./components/Nav";
import { ScoreBar, Step, Stat } from "./components/ui";

export const dynamic = "force-dynamic";

const sum = (rows: any[], k: string) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);

function nextStep(r: any): string {
  const ready = r.score != null && r.score >= r.outreach_unlock;
  if (r.score == null) return "Run /li-fleet-onboard in Claude Code to score this profile and improve it.";
  if (!ready) return `Improve the profile: it needs ${r.outreach_unlock - r.score} more points before outreach can start. Run /li-fleet-onboard, and post regularly.`;
  if (r.prospects === 0) return "The profile is ready. Next, add people to the outreach list, then run /li-fleet-run.";
  if (r.drafts_pending > 0) return "Review the connection notes waiting for your OK.";
  return "Run /li-fleet-run for the next batch of connection notes.";
}

export default async function Home({ searchParams }: { searchParams: { days?: string } }) {
  requireSession();
  const [rows, waiting, ready, overlap, auto, posts, m, reach, oa, fk]: [any[], any[], any[], any, boolean, any[], any, any[], any, any] = await Promise.all([overview(), pendingQueue(), toDoQueue(), overlapCheck(), autoApproveOn(), recentPosts(), metricsSummary(), statsHistory(), outreachAnalytics(Number(searchParams.days) || 14), kpis()]);
  const clean = Object.values(overlap).every((v) => v === 0);

  return (
    <>
      <Nav />
      <main>
        <h1>Welcome back</h1>
        <p className="lead">Claude writes and prepares everything. You only approve. Here is where each LinkedIn profile stands.</p>

        <FleetKpis k={fk} />
        <h2>Every sender, from sign-up to meeting</h2>
        <SenderFlows k={fk} />

        <AutoApprove on={auto} />
        {waiting.length > 0 ? (
          <Link href="/approvals" className="callout warn">
            <div className="calloutnum">{waiting.length}</div>
            <div className="grow">
              <div className="calloutTitle">{waiting.length === 1 ? "1 thing is" : `${waiting.length} things are`} waiting for your OK</div>
              <div className="muted">Profile text, posts and messages that Claude wrote. Click to review them.</div>
            </div>
            <span className="btn primary big">Review now</span>
          </Link>
        ) : (
          <div className="callout ok"><div className="calloutnum">✓</div><div className="grow"><div className="calloutTitle">Nothing is waiting for you</div><div className="muted">You are all caught up.</div></div></div>
        )}
        {ready.length > 0 && (
          <Link href="/todo" className="callout">
            <div className="calloutnum">{ready.length}</div>
            <div className="grow"><div className="calloutTitle">Approved and ready to go out</div><div className="muted">Approved items that are not out on LinkedIn yet.</div></div>
            <span className="btn">See them</span>
          </Link>
        )}

        <h2>This week</h2>
        <div className="stats">
          <Stat label="Posts live" value={m.live} hint={`${m.live_7d} in the last 7 days`} />
          <Stat label="Posts scheduled" value={m.scheduled} />
          <Stat label="Impressions" value={m.impressions} hint={`${m.reactions} reactions, ${m.comments} comments`} />
          <Stat label="Avg human score" value={m.avg_human} hint="posts need 70 or more" />
          <Stat label="Done by Claude (7 days)" value={m.events_7d} hint={`${m.auto_7d} approved automatically`} />
        </div>
        <h2>Reach</h2>
        {reach.length === 0 ? (
          <div className="card empty"><b>Reach numbers appear here.</b><p className="muted" style={{ margin: "8px 0 0" }}>Claude reads profile views, post impressions and search appearances from LinkedIn every 3 hours and charts them.</p></div>
        ) : reach.map((r: any) => {
          const pts = r.points || [], last = pts[pts.length - 1] || {};
          const tiles: [string, string, string][] = [["Profile views", "views", "#0a66c2"], ["Post impressions", "imp", "#7c3aed"], ["Search appearances", "search", "#16794a"]];
          return (
            <div className="stats" key={r.slug}>
              {tiles.map(([label, k, color]) => (
                <div className="stat" key={k}>
                  <div className="statvalue">{last[k] ?? "-"}</div>
                  <div className="statlabel">{label} <span className="muted">Â· {r.name}</span></div>
                  <Spark values={pts.map((x: any) => Number(x[k]) || 0)} color={color} />
                </div>
              ))}
            </div>
          );
        })}
        {m.scores.map((s: any) => (
          <div className="card" key={s.slug}>
            <div className="row"><b className="grow">{s.name}: profile score over time</b><span className="muted">{(s.history || []).join(" > ")}</span></div>
            <svg viewBox="0 0 200 40" width="100%" height="48" preserveAspectRatio="none" aria-hidden="true">
              <line x1="0" x2="200" y1="12" y2="12" stroke="#999" strokeDasharray="3 3" />
              <polyline fill="none" stroke="#2563eb" strokeWidth="2" points={(s.history || []).map((v: number, i: number, a: number[]) => `${a.length > 1 ? (i * 200) / (a.length - 1) : 100},${40 - (Math.min(100, v) * 40) / 100}`).join(" ")} />
            </svg>
            <div className="muted">Dashed line = 70, where outreach unlocks.</div>
          </div>
        ))}
        {rows.filter((r) => r.onboarding === "requested").map((r) => (
          <div className="callout warn" key={r.slug}>
            <div className="calloutnum">...</div>
            <div className="grow"><div className="calloutTitle">{r.name} is waiting to be set up</div><div className="muted">Claude picks it up within the hour. Sign in to that LinkedIn account in the Claude browser when asked.</div></div>
          </div>
        ))}

        <div className="stats">
          <Stat label="People in your outreach list" value={sum(rows, "prospects")} />
          <Stat label="Messages and invites sent" value={sum(rows, "drafts_sent")} />
          <Stat label="People who replied" value={sum(rows, "replies")} />
          <Stat label="Posts live on LinkedIn" value={sum(rows, "posts_published")} />
        </div>

        <h2>Outreach</h2>
        <OutreachOverview a={oa} base="/" />
        <p><Link href="/outreach" className="btn">Open the outreach inbox</Link></p>

        <h2>Posts</h2>
        <div className="card">
          {posts.length === 0 ? <div className="muted">No posts yet.</div> : posts.map((q) => (
            <div className="row" key={q.id} style={{ padding: "6px 0", borderBottom: "1px solid #eee" }}>
              <span className={"pill " + (q.status === "posted" || q.status === "measured" ? "ok" : q.status === "approved" ? "warn" : "")}>{q.status === "posted" || q.status === "measured" ? "Live" : q.status === "approved" ? "Approved, due" : q.status}</span>
              <div className="grow"><b>{q.theme}</b> <span className="muted">· {q.name} · {q.preview}…</span></div>
              <span className="muted">{q.posted_at ? "posted " + new Date(q.posted_at).toLocaleString() : q.slot_at ? "slot " + new Date(q.slot_at).toLocaleString() : ""}</span>
              {q.post_url ? <a href={q.post_url} target="_blank" rel="noreferrer">open</a> : null}
            </div>
          ))}
        </div>

        <h2>Your LinkedIn profiles</h2>
        {rows.length === 0 && <div className="card">No profiles yet. In Claude Code, run <code>/li-fleet-onboard</code> to add the first one.</div>}
        {rows.map((r) => {
          const profileReady = r.score != null && r.score >= r.outreach_unlock;
          const live = r.posts_published, waitingPosts = r.posts_pending + r.posts_to_publish;
          const needOk = r.rewrites_pending + r.drafts_pending + r.posts_pending;
          return (
            <section className="card profile" key={r.slug}>
              <div className="row">
                <h3 className="grow"><Link href={`/profile/${r.slug}`}>{r.name}</Link></h3>
                <Link href={`/profile/${r.slug}`} className="btn">Open</Link>
              </div>
              <div className="muted" style={{ marginBottom: 10 }}>{needOk > 0 ? `${needOk} waiting for your OK` : "Nothing waiting for your OK"}</div>
              <div className="steps">
                <Step n={1} title="Improve the profile" state={profileReady ? "done" : "doing"}>
                  <ScoreBar score={r.score} target={r.outreach_unlock} />
                </Step>
                <Step n={2} title="Post on LinkedIn" state={live > 0 ? "doing" : "todo"}>
                  <div><b>{live}</b> live · <b>{waitingPosts}</b> waiting</div>
                  <div className="muted">Aim: {r.weekly_post_target} posts a week</div>
                </Step>
                <Step n={3} title="Reach out to people" state={profileReady ? (r.prospects > 0 ? "doing" : "todo") : "locked"}>
                  {profileReady ? (
                    <>
                      <div><b>{r.prospects}</b> people · <b>{r.drafts_sent}</b> sent · <b>{r.replies}</b> replied</div>
                      <div className="muted">Today: {r.invites_today} of {r.daily_invite_cap} allowed</div>
                    </>
                  ) : <div className="muted">Unlocks when the profile reaches {r.outreach_unlock}.</div>}
                </Step>
              </div>
              <div className="nextstep"><b>Next:</b> {nextStep(r)}</div>
            </section>
          );
        })}

        <details className="card how">
          <summary>How this works</summary>
          <ol>
            <li><b>Claude prepares.</b> It scores each profile, writes better profile text, posts and messages.</li>
            <li><b>You approve.</b> Look at each item on the "Needs your OK" page and click Approve or Reject. Nothing is used without your OK.</li>
            <li><b>It goes out.</b> Approved items are posted or sent from the right profile.</li>
          </ol>
          <p className="muted">Outreach to people only starts after a profile is good enough (score {rows[0]?.outreach_unlock ?? 70} or more), and only to people in your own list.</p>
        </details>

        <p className={"health " + (clean ? "ok" : "bad")}>
          {clean ? "System check: all clear. No person is being contacted by two profiles." : `System check: a problem was found (${JSON.stringify(overlap)}). Stop outreach and tell your developer.`}
        </p>
      </main>
    </>
  );
}
