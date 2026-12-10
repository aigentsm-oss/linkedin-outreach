import Link from "next/link";
import { overview, pendingQueue, toDoQueue, navLeads, notificationCount } from "../../lib/fleet.mjs";
import SideNav from "./SideNav";

const TAG: Record<string, string> = { connected: "Said yes", messaged: "Talking", replied: "Replied", invited: "Asked" };

export default async function Nav() {
  const [rows, waiting, ready, leads, alerts]: [any[], any[], any[], any[], number] = await Promise.all([overview(), pendingQueue(), toDoQueue(), navLeads(), notificationCount()]);
  const byProfile = new Map<string, any[]>();
  for (const l of leads) { if (!byProfile.has(l.profile)) byProfile.set(l.profile, []); byProfile.get(l.profile)!.push(l); }
  return (
    <header className="nav side">
      <Link href="/" className="brand">Fleet Control</Link>
      <span className="brandsub">Your outreach machine</span>

      <SideNav items={[
        { href: "/", label: "Today" },
        { href: "/notifications", label: "Needs you", badge: alerts },
        { href: "/approvals", label: "Check and approve", badge: waiting.length },
        { href: "/outreach", label: "Conversations" },
        { href: "/insights", label: "Results and advice" },
      ]} />

      <div className="sidehead">Your accounts</div>
      <SideNav items={[
        { href: "/connect", label: "Connect accounts" },
        { href: "/onboard", label: "Add a profile" },
      ]} />

      <div className="sidehead">Your profiles</div>
      {rows.length === 0 ? <span className="muted" style={{ padding: "6px 12px", display: "block" }}>None yet</span> : <SideNav items={rows.map((p) => ({ href: `/profile/${p.slug}`, label: p.name }))} />}

      <div className="sidehead">People you are talking to</div>
      {leads.length === 0 ? (
        <span className="muted" style={{ padding: "6px 12px", display: "block" }}>People who say yes appear here.</span>
      ) : Array.from(byProfile.entries()).map(([name, list]) => (
        <details className="sidedd" key={name}>
          <summary>{name} <span className="badge calm">{list.length}</span></summary>
          {list.map((l) => (
            <Link key={l.id} href={`/lead/${l.id}`} className="sidelead">
              <b>{l.name || "Unnamed"}</b>
              <span className="muted">{l.meeting_at ? "Meeting set" : TAG[l.status] || (l.followed_at ? "Followed" : l.status)}</span>
            </Link>
          ))}
        </details>
      ))}

      <div className="sidehead">Behind the scenes</div>
      <SideNav items={[
        { href: "/todo", label: "Ready to send", badge: ready.length, calm: true },
        { href: "/activity", label: "What the machine did" },
        { href: "/progress", label: "Build progress" },
      ]} />
    </header>
  );
}
