import Link from "next/link";
import { overview, pendingQueue, toDoQueue, navLeads, notificationCount } from "../../lib/fleet.mjs";

const TAG: Record<string, string> = { connected: "Connected", messaged: "Messaged", replied: "Replied", invited: "Invited" };

export default async function Nav() {
  const [rows, waiting, ready, leads, alerts]: [any[], any[], any[], any[], number] = await Promise.all([overview(), pendingQueue(), toDoQueue(), navLeads(), notificationCount()]);
  const byProfile = new Map<string, any[]>();
  for (const l of leads) { if (!byProfile.has(l.profile)) byProfile.set(l.profile, []); byProfile.get(l.profile)!.push(l); }
  return (
    <header className="nav side">
      <b className="brand">Fleet Control</b>
      <nav className="sidelinks">
        <Link href="/">Dashboard</Link>
        <Link href="/notifications">Notifications {alerts > 0 && <span className="badge">{alerts}</span>}</Link>
        <Link href="/outreach">Outreach inbox</Link>
        <Link href="/approvals">Needs your OK {waiting.length > 0 && <span className="badge">{waiting.length}</span>}</Link>
        <Link href="/todo">Ready to go out {ready.length > 0 && <span className="badge calm">{ready.length}</span>}</Link>
        <Link href="/activity">Activity</Link>
        <Link href="/onboard">Add profile</Link>
        <Link href="/insights">Insights and advice</Link>
        <Link href="/connect">Connect accounts</Link>
        <Link href="/progress">Build progress</Link>
      </nav>

      <div className="sidehead">Profiles</div>
      <nav className="sidelinks">
        {rows.length === 0 && <span className="muted" style={{ padding: "6px 12px" }}>None yet</span>}
        {rows.map((p) => <Link key={p.slug} href={`/profile/${p.slug}`}>{p.name}</Link>)}
      </nav>

      <div className="sidehead">Connections &amp; follows</div>
      {leads.length === 0 ? (
        <span className="muted" style={{ padding: "6px 12px", display: "block" }}>People you connect with or follow appear here.</span>
      ) : Array.from(byProfile.entries()).map(([name, list]) => (
        <details className="sidedd" key={name} open>
          <summary>{name} <span className="badge calm">{list.length}</span></summary>
          {list.map((l) => (
            <Link key={l.id} href={`/lead/${l.id}`} className="sidelead">
              <b>{l.name || "Unnamed"}</b>
              <span className="muted">{l.meeting_at ? "Meeting set" : TAG[l.status] || (l.followed_at ? "Followed" : l.status)}</span>
            </Link>
          ))}
        </details>
      ))}
    </header>
  );
}
