import { notFound } from "next/navigation";
import { requireSession } from "../../../lib/guard";
import { profileDetail, FleetError } from "../../../lib/fleet.mjs";
import { PROSPECT_STATUS, POST_STATUS, ACTIVITY_TEXT, SCORE_PARTS, pointsFrom } from "../../../lib/labels";
import Nav from "../../components/Nav";
import { ProspectActions } from "../../components/Item";
import { ScoreBar, Step } from "../../components/ui";

export const dynamic = "force-dynamic";

const FUNNEL = ["claimed", "drafted", "invited", "connected", "messaged", "replied"];

export default async function ProfilePage({ params }: { params: { slug: string } }) {
  requireSession();
  let d: any;
  try { d = await profileDetail(params.slug); }
  catch (e) { if (e instanceof FleetError && e.code === 404) notFound(); throw e; }
  const p = d.profile;
  const ready = p.score != null && p.score >= p.outreach_unlock;
  const latest = d.audits.length ? d.audits[d.audits.length - 1] : null;
  const breakdown: Record<string, unknown> = latest?.breakdown || {};
  const provisional = breakdown.provisional === true;
  const counts: Record<string, number> = Object.fromEntries(d.funnel.map((f: any) => [f.status, f.n]));
  const live = d.posts.filter((x: any) => x.status === "posted" || x.status === "measured").length;

  return (
    <>
      <Nav />
      <main>
        <h1>{p.name}</h1>
        <p className="lead">{p.sells}{p.audience ? ` · for ${p.audience}` : ""}</p>
        {(p.themes || []).length > 0 && (
          <div className="row" style={{ marginBottom: 14 }}>
            <span className="muted">Posts about:</span>
            {p.themes.map((t: string) => <span className="chip" key={t}>{t}</span>)}
          </div>
        )}

        <div className="steps">
          <Step n={1} title="Improve the profile" state={ready ? "done" : "doing"}><ScoreBar score={p.score} target={p.outreach_unlock} /></Step>
          <Step n={2} title="Post on LinkedIn" state={live > 0 ? "doing" : "todo"}><div><b>{live}</b> posts live</div><div className="muted">Aim: {p.weekly_post_target} a week</div></Step>
          <Step n={3} title="Reach out to people" state={ready ? "doing" : "locked"}>{ready ? <div>{p.daily_invite_cap} a day at most</div> : <div className="muted">Unlocks at {p.outreach_unlock}.</div>}</Step>
        </div>

        <h2>What makes up the profile score</h2>
        {provisional && <div className="note">This score is a first estimate. Some parts of the profile had not been seen yet, so they count as 0 until a full check is done.</div>}
        <div className="card">
          {d.audits.length === 0 ? <span className="muted">Not scored yet. Run /li-fleet-onboard in Claude Code.</span> : SCORE_PARTS.map((part) => {
            const pts = pointsFrom(breakdown[part.key]);
            const full = pts != null && pts >= part.max;
            return (
              <div className="scorerow" key={part.key}>
                <div className="scorename">{part.label}</div>
                <div className="scoremeter"><div className="bar"><i style={{ width: `${pts == null ? 0 : (pts / part.max) * 100}%` }} className={full ? "ok" : ""} /></div></div>
                <div className="scorepts">{pts == null ? "not checked" : `${pts} of ${part.max}`}</div>
                <div className="muted scoretip">{full ? "Nothing to improve here." : part.tip}</div>
              </div>
            );
          })}
        </div>

        <h2>People you are reaching out to</h2>
        {!ready ? <div className="card muted">Outreach starts once the profile reaches {p.outreach_unlock}.</div> : (
          <>
            <div className="stats">
              {FUNNEL.map((s) => <div className="stat" key={s}><div className="statvalue">{counts[s] || 0}</div><div className="statlabel">{PROSPECT_STATUS[s]}</div></div>)}
            </div>
            {d.prospects.length > 0 && (
              <div className="scroll"><table><thead><tr><th>Person</th><th>Company</th><th>Where they are</th><th>What happened on LinkedIn?</th></tr></thead><tbody>
                {d.prospects.map((x: any) => (
                  <tr key={x.id}>
                    <td><a href={x.url} target="_blank" rel="noreferrer noopener">{x.name || x.url}</a></td>
                    <td>{x.company}</td><td><span className="pill">{PROSPECT_STATUS[x.status] || x.status}</span></td>
                    <td><ProspectActions id={x.id} /></td>
                  </tr>
                ))}
              </tbody></table></div>
            )}
          </>
        )}

        <h2>Posts</h2>
        <div className="scroll"><table><thead><tr><th>Where it is</th><th>About</th><th>Opening line</th><th className="n">Views</th><th className="n">Likes</th><th className="n">Comments</th></tr></thead><tbody>
          {d.posts.length === 0 && <tr><td colSpan={6} className="muted">No posts yet. Run /li-fleet-posts in Claude Code.</td></tr>}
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
          {d.recent.map((e: any, i: number) => <div key={i} className="activity"><span className="muted">{new Date(e.at).toLocaleString()}</span> · {ACTIVITY_TEXT[e.kind] || e.kind}</div>)}
        </div>
      </main>
    </>
  );
}
