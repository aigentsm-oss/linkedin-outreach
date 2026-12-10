import { requireSession } from "../../lib/guard";
import { activityFeed } from "../../lib/fleet.mjs";
import Nav from "../components/Nav";

export const dynamic = "force-dynamic";

const LABEL: Record<string, string> = {
  post: "Post written", auto_approved: "Post approved automatically", posted: "Post published", audit: "Profile re-scored",
  profile_upsert: "Profile saved", draft: "Message drafted", onboard_requested: "New profile added", onboarded: "Profile onboarded",
  task_run: "Scheduled run", task_failed: "Scheduled run failed",
};

export default async function Activity() {
  requireSession();
  const rows: any[] = await activityFeed(80);
  return (
    <>
      <Nav />
      <main>
        <h1>What the machine did</h1>
        <p className="lead">Everything it did on its own, newest first. Nothing here needs you.</p>
        <div className="card">
          {rows.length === 0 && <div className="muted">Nothing yet.</div>}
          {rows.map((e) => (
            <div className="row" key={e.id} style={{ padding: "7px 0", borderBottom: "1px solid #eee" }}>
              <span className={"pill " + (e.detail?.ok === false || e.kind === "task_failed" ? "bad" : "")}>{LABEL[e.kind] || e.kind.replace(/_/g, " ")}</span>
              <div className="grow muted">{e.profile || ""} {e.detail?.note ? "· " + e.detail.note : e.detail?.score != null ? "· score " + e.detail.score : e.detail?.theme ? "· " + e.detail.theme : ""}</div>
              <span className="muted">{new Date(e.at).toLocaleString()}</span>
            </div>
          ))}
        </div>
      </main>
    </>
  );
}
