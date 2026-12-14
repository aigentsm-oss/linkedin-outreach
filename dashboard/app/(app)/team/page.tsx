import { requireSession } from "../../../lib/guard";
import { teamStatus } from "../../../lib/fleet.mjs";
import { Avatar, Bar, Pill, SectionHead, fmtTime } from "../../components/bits";

export const dynamic = "force-dynamic";

const STATE: Record<string, { text: string; tone: "" | "green" | "amber" | "red" | "blue" }> = {
  ok: { text: "Running well", tone: "green" },
  idle: { text: "No run yet", tone: "" },
  waiting: { text: "Waiting for card approval", tone: "amber" },
  stale: { text: "No run for 36 hours", tone: "amber" },
  failed: { text: "Last run failed", tone: "red" },
  needs_signin: { text: "Sign in needed", tone: "red" },
};
const REPORT: Record<string, string> = { ok: "ok", failed: "failed", needs_signin: "sign in needed", skipped: "skipped" };

function Counts({ c }: { c: Record<string, number> }) {
  const e = Object.entries(c || {});
  return e.length ? <> {e.map(([k, v]) => `${k.replace(/_/g, " ")} ${v}`).join(" · ")}</> : null;
}

export default async function Team() {
  requireSession();
  const t: any = await teamStatus();
  const pool = t.pool;
  const lead = (a: any, name: string, what: string) => (
    <div className="card">
      <div className="cardtitle">{name}</div>
      <p className="desc">{what}</p>
      {a ? <><Pill tone={a.status === "ok" ? "green" : a.status === "failed" ? "red" : "amber"}>{REPORT[a.status]}</Pill>
        <div className="sub" style={{ marginTop: 6 }} suppressHydrationWarning>{fmtTime(a.at)}<Counts c={a.counts} />{a.error ? ` · ${a.error}` : ""}</div></> : <Pill>No run yet</Pill>}
    </div>
  );
  return (
    <>
      <SectionHead desc="One agent per profile, a lead agent that starts them one by one, and a review agent that checks all of them. Each profile works in its own browser and never sees the others." />
      <div className="grid two" style={{ marginBottom: 15 }}>
        {lead(t.orchestrator, "Lead agent", "Starts each profile's run, 10 to 20 minutes apart.")}
        {lead(t.review, "Review agent", "Reads every report, flags failures, sessions to sign in, and a low pool.")}
      </div>

      <div className="card" style={{ marginBottom: 15 }}>
        <div className="cardtitle">The pool</div>
        <p className="desc">People waiting to be picked, shared by all profiles. Nobody is in it twice and nobody is handed to two profiles.</p>
        <div className="grid three" style={{ marginTop: 8 }}>
          <div><div className="metriclabel">Ready to pick</div><div className="metricvalue">{pool.ready}</div><div className="metricfoot">{pool.days_left == null ? "" : `about ${pool.days_left} days at today's pace`}</div></div>
          <div><div className="metriclabel">Waiting for a LinkedIn match</div><div className="metricvalue">{pool.unlinked}</div><div className="metricfoot">No link yet; never sent until matched</div></div>
          <div><div className="metriclabel">Already used</div><div className="metricvalue">{pool.used}</div><div className="metricfoot">of {pool.total} in total</div></div>
        </div>
        <div style={{ marginTop: 12 }}><Bar label={`Ready vs the warning level (${pool.low_mark})`} value={pool.ready} max={Math.max(pool.low_mark, pool.ready)} /></div>
        {pool.low && pool.imported > 0 ? <div style={{ marginTop: 8 }}><Pill tone="amber">Running low. Add more people on the People page.</Pill></div> : null}
        {pool.need_roster ? <div style={{ marginTop: 8 }}><Pill tone="amber">BNI people are running low. Import a fresh BNI roster.</Pill></div> : null}
      </div>

      <SectionHead title="Profile agents" desc="Each one signs in once by hand in its own browser. After that it runs on its own." />
      <div className="grid three">
        {t.workers.map((w: any) => {
          const s = STATE[w.state] || STATE.idle;
          return (
            <div className="card" key={w.slug}>
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}><Avatar name={w.name} /><div className="grow"><div className="name">{w.name}</div><div className="sub" suppressHydrationWarning>{w.last_at ? `Last run ${fmtTime(w.last_at)}` : "No run yet"}</div></div></div>
              <div style={{ margin: "10px 0" }}><Pill tone={s.tone}>{s.text}</Pill></div>
              <div className="sub">LinkedIn: {w.session.linkedin.replace("_", " ")} · BNI: {w.session.bni.replace("_", " ")}</div>
              {w.tasks.slice(0, 4).map((r: any) => (
                <div className="activityline" key={r.task} style={{ marginTop: 6 }}><span>{r.task || "run"}</span><b>{REPORT[r.status]}</b></div>
              ))}
            </div>
          );
        })}
      </div>
    </>
  );
}
