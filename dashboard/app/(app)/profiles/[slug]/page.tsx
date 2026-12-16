import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "../../../../lib/guard";
import { profileDetail, getCard, ownerProfiles, accountsOverview, profileImages, gcalStatus, FleetError } from "../../../../lib/fleet.mjs";
import ImageBank from "../../../components/ImageBank";
import GoogleCalendarCard from "../../../components/GoogleCalendarCard";
import ProfileSettings from "../../../components/ProfileSettings";
import ConnectCards from "../../../components/ConnectCards";
import { scoreAdvice } from "../../../../lib/advice.mjs";
import { POST_STATUS, SCORE_PARTS } from "../../../../lib/labels";
import { Avatar, Metric, Pill, SectionHead } from "../../../components/bits";
import PlanEditor from "../../../components/PlanEditor";
import DeleteProfile from "../../../components/DeleteProfile";

export const dynamic = "force-dynamic";

export default async function ProfileDetail({ params }: { params: { slug: string } }) {
  requireSession();
  let d: any, card: any, mine: any, acct: any, images: any[] | null, gcal: any;
  try { [d, card, mine, acct, images, gcal] = await Promise.all([profileDetail(params.slug), getCard(params.slug), ownerProfiles().then((r: any[]) => r.find((x) => x.slug === params.slug)), accountsOverview().then((r: any[]) => r.find((x) => x.slug === params.slug)), profileImages(params.slug), gcalStatus(params.slug)]); }
  catch (e) { if (e instanceof FleetError && e.code === 404) notFound(); throw e; }
  const p = d.profile;
  const latest = d.audits.length ? d.audits[d.audits.length - 1] : null;
  const advice = scoreAdvice(latest?.breakdown || {}, SCORE_PARTS, p.score, p.outreach_unlock);
  const counts: Record<string, number> = Object.fromEntries(d.funnel.map((f: any) => [f.status, f.n]));
  const live = d.posts.filter((x: any) => x.status === "posted" || x.status === "measured").length;
  const pct = Math.min(100, p.score ?? 0);
  return (
    <>
      <SectionHead title={p.name} desc={`${p.sells || "No description yet."}${p.audience ? ` For ${p.audience}.` : ""}`}>
        <div className="toolbar" style={{ margin: 0 }}>
          <Link href="/accounts" className="btn">Accounts</Link>
          <Link href="/profiles" className="btn">Back to profiles</Link>
        </div>
      </SectionHead>
      <div className="grid metrics">
        <Metric label="Profile strength" value={p.score ?? "–"} foot={`${p.outreach_unlock} needed to start reaching out`} />
        <Metric label="Posts live" value={live} foot={`Aim: ${p.weekly_post_target} a week`} />
        <Metric label="Said yes" value={counts.connected || 0} foot={`${d.prospects.length} people in total`} />
        <Metric label="Replied" value={counts.replied || 0} foot={`${p.daily_invite_cap} requests a day at most`} />
      </div>

      <div style={{ marginBottom: 15 }}><PlanEditor card={card} /></div>

      <div className="grid two" style={{ marginBottom: 15 }}>
        <div className="card">
          <div className="cardtitle">Profile strength</div>
          <div className="activityline"><span>{p.score == null ? "Not checked yet" : `${p.score} of 100 points`}</span><b>{p.outreach_unlock} to start</b></div>
          <div className="progress"><span style={{ width: `${pct}%` }} /></div>
          <div className="sub" style={{ margin: "12px 0 8px" }}>
            {p.score == null ? "Not checked yet. Run /li-fleet-onboard or li-fleet-scan with this profile signed in to score it out of 100." : advice.text}
          </div>
          {advice.gaps.map((g: any) => <div className="checklist" key={g.key}>• <span><b>{g.label}</b> (up to {g.gain} more points{g.checked ? "" : ", not checked yet"}): {g.tip}</span></div>)}
        </div>
        <div className="card">
          <div className="cardtitle">Posts about</div>
          <div className="toolbar" style={{ marginBottom: 12 }}>{(p.themes || []).length ? p.themes.map((t: string) => <Pill key={t} tone="blue">{t}</Pill>) : <span className="sub">No themes yet. Add some in Performance.</span>}</div>
          <div className="cardtitle">Recent posts</div>
          {d.posts.length === 0 && <div className="sub">No posts yet. The machine writes them for you to approve.</div>}
          {d.posts.slice(0, 5).map((x: any) => {
            const st = POST_STATUS[x.status] || { text: x.status, tone: "" as const };
            return (
              <div className="listrow" key={x.id}>
                <div className="grow"><div className="name">{x.first_line}</div><div className="sub">{x.theme}{x.metrics?.impressions != null ? ` · seen ${x.metrics.impressions} times` : ""}</div></div>
                <Pill tone={st.tone === "ok" ? "green" : st.tone === "warn" ? "amber" : st.tone === "bad" ? "red" : ""}>{st.text}</Pill>
              </div>
            );
          })}
        </div>
      </div>

      {mine ? <ProfileSettings p={mine} /> : null}

      {acct ? <div style={{ marginTop: 15 }}><ConnectCards senders={[acct]} single /></div> : null}

      <GoogleCalendarCard slug={p.slug} name={p.name} status={gcal} />

      <ImageBank slug={p.slug} name={p.name} images={images} />

      <div className="card" style={{ marginTop: 15 }}>
        <div className="cardtitle">People<Link href="/people" className="btn">See all people</Link></div>
        {d.prospects.length === 0 && <div className="sub">No one picked yet.</div>}
        {d.prospects.slice(0, 6).map((x: any) => (
          <Link key={x.id} href={`/inbox?lead=${x.id}`} className="listrow" style={{ color: "inherit" }}>
            <Avatar name={x.name} />
            <div className="grow"><div className="name">{x.name || x.url}</div><div className="sub">{x.company}</div></div>
            <Pill>{x.status}</Pill>
          </Link>
        ))}
      </div>

      <DeleteProfile slug={p.slug} name={p.name} />
    </>
  );
}
