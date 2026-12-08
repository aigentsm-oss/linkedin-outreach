import Link from "next/link";
import { overview, pendingQueue, toDoQueue } from "../../lib/fleet.mjs";

export default async function Nav() {
  const [rows, waiting, ready]: [any[], any[], any[]] = await Promise.all([overview(), pendingQueue(), toDoQueue()]);
  return (
    <header className="nav">
      <div className="navtop">
        <b className="brand">Fleet Control</b>
        <Link href="/">Home</Link>
        <Link href="/approvals">
          Needs your OK {waiting.length > 0 && <span className="badge">{waiting.length}</span>}
        </Link>
        <Link href="/outreach">Outreach</Link>
        <Link href="/activity">Activity</Link>
        <Link href="/onboard">Add profile</Link>
        <Link href="/todo">
          Ready to go out {ready.length > 0 && <span className="badge calm">{ready.length}</span>}
        </Link>
      </div>
      {rows.length > 0 && (
        <div className="navprofiles">
          <span className="muted">Profiles:</span>
          {rows.map((p) => <Link key={p.slug} href={`/profile/${p.slug}`} className="chip">{p.name}</Link>)}
        </div>
      )}
    </header>
  );
}
