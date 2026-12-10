import { requireSession } from "../../lib/guard";
import { activityFeed } from "../../lib/fleet.mjs";
import Nav from "../components/Nav";

export const dynamic = "force-dynamic";

const LABEL: Record<string, string> = {
  post: "Post written", auto_approved: "Post approved on its own", posted: "Post published", audit: "Profile checked",
  profile_upsert: "Profile saved", draft: "Message written", onboard_requested: "Profile added", onboarded: "Profile set up",
  task_run: "Ran on schedule", task_failed: "A scheduled run failed", claim: "People picked", find: "Searched for people",
  match: "Checked a person", card_drafted: "Plan drafted", card_approved: "Plan approved", card_edited: "Plan edited",
  connect_requested: "Account connection asked", account_status: "Account checked", reply: "A reply came in", reply_sent: "Your reply was sent",
  reply_failed: "Your reply did not send", send_times: "Send times set", outreach: "Outreach step done", outreach_run: "Outreach run", outreach_blocked: "Outreach stopped",
};

function detail(e: any) {
  const d = e.detail || {};
  return d.note || (d.score != null ? `score ${d.score}` : "") || d.theme || "";
}

export default async function WhatTheMachineDid() {
  requireSession();
  const rows: any[] = await activityFeed(80);
  return (
    <>
      <Nav />
      <main>
        <h1>What the machine did</h1>
        <p className="lead">Everything it did on its own, newest first. Nothing on this page needs you.</p>
        <div className="card">
          {rows.length === 0 && <div className="muted">Nothing yet.</div>}
          {rows.map((e) => (
            <div className="row" key={e.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
              <span className={"pill " + (e.detail?.ok === false || e.kind === "task_failed" || e.kind === "outreach_blocked" || e.kind === "reply_failed" ? "bad" : "")}>{LABEL[e.kind] || e.kind.replace(/_/g, " ")}</span>
              <div className="grow muted">{[e.profile, detail(e)].filter(Boolean).join(": ")}</div>
              <span className="muted">{new Date(e.at).toLocaleString()}</span>
            </div>
          ))}
        </div>
      </main>
    </>
  );
}
