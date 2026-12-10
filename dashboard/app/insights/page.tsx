import { requireSession } from "../../lib/guard";
import { kpis, adviceInputs } from "../../lib/fleet.mjs";
import { scoreAdvice, reachAdvice, suggestThemes } from "../../lib/advice.mjs";
import { SCORE_PARTS } from "../../lib/labels";
import Nav from "../components/Nav";
import ThemeAdd from "../components/ThemeAdd";

export const dynamic = "force-dynamic";

function Group({ title, rows }: { title: string; rows: any[] }) {
  return (
    <div className="card">
      <b>{title}</b>
      {rows.length === 0 ? <p className="muted">Nothing yet.</p> : (
        <table style={{ marginTop: 8 }}>
          <thead><tr><th>{title.replace("By ", "")}</th><th>People</th><th>Accepted</th><th>Replied</th><th>Meetings</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.label}><td>{r.label}</td><td>{r.people}</td><td>{r.connected}</td><td>{r.replied}</td><td>{r.meetings}</td></tr>)}</tbody>
        </table>
      )}
    </div>
  );
}

export default async function Insights() {
  requireSession();
  const k: any = await kpis();
  const inputs: any[] = await Promise.all(k.senders.map((s: any) => adviceInputs(s.slug)));
  return (
    <>
      <Nav />
      <main>
        <h1>Insights and advice</h1>
        <p className="lead">Where results come from, and what each sender should do next. Reach advice uses each sender's own posts only. Senders are never compared on reach.</p>

        <h2>Where results come from</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))", gap: 14 }}>
          <Group title="By country" rows={k.by_country} />
          <Group title="By industry" rows={k.by_industry} />
          <Group title="By source" rows={k.by_source} />
        </div>

        <h2>Advice for each sender</h2>
        {inputs.map((i) => {
          const sc = scoreAdvice(i.breakdown, SCORE_PARTS, i.profile.score, i.profile.outreach_unlock);
          const rc = reachAdvice(i.posts);
          const ideas = suggestThemes(i.profile.themes, i.taken);
          return (
            <div className="card" key={i.profile.slug}>
              <b style={{ fontSize: 18 }}>{i.profile.name}</b>
              <h3>Profile score</h3>
              <p>{sc.text}</p>
              {sc.gaps.length > 0 && <ol>{sc.gaps.map((g: any) => <li key={g.key}><b>{g.label}</b> (up to +{g.gain}{g.checked ? "" : ", not checked yet"}): {g.tip}</li>)}</ol>}
              <h3>Post reach</h3>
              <p>{rc.text}</p>
              <h3>Themes for digital marketing and lead generation</h3>
              <p className="muted">Owned now: {i.profile.themes.length ? i.profile.themes.join(", ") : "none"}. A theme belongs to one sender only.</p>
              <ThemeAdd slug={i.profile.slug} themes={ideas} />
            </div>
          );
        })}
        {inputs.length === 0 && <div className="card empty">No senders yet.</div>}
      </main>
    </>
  );
}
