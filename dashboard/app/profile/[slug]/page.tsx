import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "../../../lib/guard";
import { profileDetail, FleetError } from "../../../lib/fleet.mjs";
import { scoreAdvice } from "../../../lib/advice.mjs";
import { PROSPECT_STATUS, POST_STATUS, ACTIVITY_TEXT, SCORE_PARTS, pointsFrom } from "../../../lib/labels";
import Nav from "../../components/Nav";
import PersonActions from "../../components/PersonActions";
import { ScoreBar, Stat } from "../../components/bits";

export const dynamic = "force-dynamic";

const FUNNEL = ["claimed", "drafted", "invited", "connected", "messaged", "replied"];

export default async function Profile({ params }: { params: { slug: string } }) {
  requireSession();
  let d: any;
  try { d = await profileDetail(params.slug); }
  catch (e) { if (e instanceof FleetError && e.code === 404) notFound(); throw e; }
  const p = d.profile;
  const ready = p.score != null && p.score >= p.outreach_unlock;
  const latest = d.audits.length ? d.audits[d.audits.length - 1] : null;
  const breakdown: Record<string, unknown> = latest?.breakdown || {};
  const advice = scoreAdvice(breakdown, SCORE_PARTS, p.score, p.outreach_unlock);
  const counts: Record<string, number> = Object.fromEntries(d.funnel.map((f: any) => [f.status, f.n]));
  const live = d.posts.filter((x: any) => x.status === "posted" || x.status === "measured").length;

  return (
    <>
      <Nav />
      <main>
        <h1>{p.name}</h1>
        <p className="lead">{p.sells}{p.audience ? ` For ${p.audience}.` : ""}</p>
        {(p.themes || []).length > 0 && (
          <div className="row" style={{ marginBottom: 14 }}>
            <span className="muted">Posts about:</span>
            {p.themes.map((t: string) => <span className="chip" key={t}>{t}</span>)}
          </div>
        )}

        <div className="stats">
          <Stat label="Posts live" value={live} hint={`Aim: ${p.weekly_post_target} a week`} />
          <Stat label="People reached" value={d.prospects.length} hint={ready ? `${p.daily_invite_cap} a day at most` : `Starts at ${p.outreach_unlock} points`} />
          <Stat label="Said yes" value={counts.connected || 0} />
          <Stat label="Replied" value={counts.replied || 0} />
        </div>

        <h2>Profile strength</h2>
        <div className="card">
          <ScoreBar score={p.score} target={p.outreach_unlock} />
          <p>{advice.text}</p>
          {advice.gaps.length > 0 && <ol>{advice.gaps.map((g: any) => <li key={g.key}><b>{g.label}</b> (up to {g.gain} more points{g.checked ? "" : ", not checked yet"}): {g.tip}</li>)}</ol>}
          <p className="muted"><Link href={`/card/${p.slug}`}>Voice and plan</Link> decides who the machine reaches out to.</p>
        </div>
        <details className="card">
          <summary><b>Every part of the score</b></summary>
          {d.audits.length === 0 ? <p className="muted">Not checked yet.</p> : SCORE_PARTS.map((part) => {
            const pts = pointsFrom(breakdown[part.key]);
            return (
              <div className="scorerow" key={part.key}>
                <div className="scorename">{part.label}</div>
                <div className="scoremeter"><div className="bar"><i style={{ width: `${pts == null ? 0 : (pts / part.max) * 100}%` }} className={pts != null && pts >= part.max ? "ok" : ""} /></div></div>
                <div className="scorepts">{pts == null ? "not checked" : `${pts} of ${part.max}`}</div>
              </div>
            );
          })}
        </details>

        <h2>People</h2>
        {!ready ? <div className="card muted">The machine starts reaching out once the profile reaches {p.outreach_unlock} points.</div> : d.prospects.length === 0 ? <div className="card empty">No one has been picked yet.</div> : (
          <>
            <div className="stats">
              {FUNNEL.map((s) => <Stat key={s} label={PROSPECT_STATUS[s]} value={counts[s] || 0} />)}
            </div>
            <div className="scroll"><table><thead><tr><th>Person</th><th>Company</th><th>Where they are</th><th>What happened</th></tr></thead><tbody>
              {d.prospects.map((x: any) => (
                <tr key={x.id}>
                  <td><Link href={`/lead/${x.id}`}>{x.name || x.url}</Link></td>
                  <td>{x.company}</td>
                  <td><span className="pill">{PROSPECT_STATUS[x.status] || x.status}</span></td>
                  <td><PersonActions id={x.id} compact /></td>
                </tr>
              ))}
            </tbody></table></div>
          </>
        )}

        <h2>Posts</h2>
        <div className="scroll"><table><thead><tr><th>Where it is</th><th>About</th><th>Opening line</th><th className="n">Seen</th><th className="n">Likes</th><th className="n">Comments</th></tr></thead><tbody>
          {d.posts.length === 0 && <tr><td colSpan={6} className="muted">No posts yet. The machine writes them for you to approve.</td></tr>}
          {d.posts.map((x: any) => {
            const st = POST_STATUS[x.status] || { text: x.status, tone: "" as const };
            return (
              <tr key={x.id}>
                <td><span className={"pill " + st.tone}>{st.text}</span></td>
                <td>{x.theme}</td>
                <td>{x.post_url ? <a href={x.post_url} target="_blank" rel="noreferrer noopener">{x.first_line}</a> : x.first_line}</td>
                <td className="n">{x.metrics?.impressions ?? "-"}</td><td className="n">{x.metrics?.reactions ?? "-"}</td><td className="n">{x.metrics?.comments ?? "-"}</td>
              </tr>
            );
          })}
        </tbody></table></div>

        <h2>Recent activity</h2>
        <div className="card">
          {d.recent.length === 0 && <span className="muted">Nothing yet.</span>}
          {d.recent.map((e: any, i: number) => <div key={i} className="activity"><span className="muted">{new Date(e.at).toLocaleString()}</span>  {ACTIVITY_TEXT[e.kind] || e.kind.replace(/_/g, " ")}</div>)}
        </div>
      </main>
    </>
  );
}
