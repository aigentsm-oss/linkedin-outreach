import { requireSession } from "../../../lib/guard";
import { kpis, adviceInputs } from "../../../lib/fleet.mjs";
import { scoreAdvice, reachAdvice, suggestThemes } from "../../../lib/advice.mjs";
import { SCORE_PARTS } from "../../../lib/labels";
import { Avatar, Bar, Metric, SectionHead } from "../../components/bits";
import ThemeAdd from "../../components/ThemeAdd";

export const dynamic = "force-dynamic";

const rate = (v: number | null) => (v == null ? "n/a" : `${v}%`);

function Share({ title, desc, rows, total }: { title: string; desc: string; rows: any[]; total: number }) {
  return (
    <div className="card">
      <div className="cardtitle">{title}</div>
      {rows.length === 0 && <div className="sub">Nothing yet.</div>}
      {rows.map((r) => (
        <div key={r.label}>
          <div className="listrow" style={{ borderBottom: 0, paddingBottom: 4 }}>
            <div className="grow"><div className="name">{r.label}</div><div className="sub">{r.connected} said yes, {r.replied} replied</div></div>
            <b>{total ? Math.round((r.people / total) * 100) : 0}%</b>
          </div>
          <div className="progress"><span style={{ width: `${total ? Math.round((r.people / total) * 100) : 0}%` }} /></div>
        </div>
      ))}
      <div className="desc" style={{ marginTop: 12 }}>{desc}</div>
    </div>
  );
}

export default async function Performance() {
  requireSession();
  const k: any = await kpis();
  const inputs: any[] = await Promise.all(k.senders.map((s: any) => adviceInputs(s.slug)));
  const t = k.totals;
  return (
    <>
      <SectionHead title="Performance" desc="How your outreach is doing, where results come from, and what each profile can do next." />
      <div className="grid metrics">
        <Metric label="Requests sent" value={t.invited} foot={`${t.claimed} people picked in total`} />
        <Metric label="Said yes" value={rate(t.accept_rate)} foot={`${t.connected} accepted`} />
        <Metric label="Replied" value={rate(t.reply_rate)} foot={`${t.replied} wrote back`} />
        <Metric label="Right person check" value={rate(t.match_rate)} foot={`${t.mismatched} wrong people stopped`} />
      </div>
      <div className="grid two" style={{ marginBottom: 15 }}>
        <div className="card">
          <div className="cardtitle">From picked to meeting</div>
          <Bar label="Picked" value={t.claimed} max={Math.max(t.claimed, 1)} />
          <Bar label="Checked as the right person" value={t.matched} max={Math.max(t.claimed, 1)} />
          <Bar label="Asked" value={t.invited} max={Math.max(t.claimed, 1)} />
          <Bar label="Said yes" value={t.connected} max={Math.max(t.claimed, 1)} />
          <Bar label="First message sent" value={t.messaged} max={Math.max(t.claimed, 1)} />
          <Bar label="Replied" value={t.replied} max={Math.max(t.claimed, 1)} />
          <Bar label="Meetings" value={t.meetings} max={Math.max(t.claimed, 1)} />
        </div>
        <Share title="By industry" desc="Which fields people come from." rows={k.by_industry} total={t.claimed} />
      </div>
      <div className="grid two" style={{ marginBottom: 15 }}>
        <Share title="By country" desc="Where people are based." rows={k.by_country} total={t.claimed} />
        <Share title="By source" desc="How the machine found them." rows={k.by_source} total={t.claimed} />
      </div>

      <SectionHead title="Advice for each profile" desc="The next steps with the biggest effect. Post advice uses each profile's own posts only." />
      {inputs.length === 0 && <div className="card empty">No profiles yet.</div>}
      {inputs.map((i) => {
        const sc = scoreAdvice(i.breakdown, SCORE_PARTS, i.profile.score, i.profile.outreach_unlock);
        const rc = reachAdvice(i.posts);
        return (
          <div className="card" key={i.profile.slug} style={{ marginBottom: 15 }}>
            <div className="listrow" style={{ paddingTop: 0 }}><Avatar name={i.profile.name} /><div className="grow"><div className="name">{i.profile.name}</div><div className="sub">Profile strength: {i.profile.score ?? "not checked"} of 100</div></div></div>
            <div className="name">Profile</div>
            <div className="sub" style={{ margin: "4px 0 8px" }}>{sc.text}</div>
            {sc.gaps.map((g: any) => <div className="checklist" key={g.key}>• <span><b>{g.label}</b> (up to {g.gain} more points{g.checked ? "" : ", not checked yet"}): {g.tip}</span></div>)}
            <div className="name" style={{ marginTop: 10 }}>Posts</div>
            <div className="sub" style={{ margin: "4px 0 8px" }}>{rc.text}</div>
            <div className="name">Post themes for marketing and lead generation</div>
            <div className="sub" style={{ margin: "4px 0 8px" }}>Owned now: {i.profile.themes.length ? i.profile.themes.join(", ") : "none"}. A theme belongs to one profile only.</div>
            <ThemeAdd slug={i.profile.slug} themes={suggestThemes(i.profile.themes, i.taken)} />
          </div>
        );
      })}
    </>
  );
}
