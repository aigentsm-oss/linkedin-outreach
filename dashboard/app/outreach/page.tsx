import Link from "next/link";
import { requireSession } from "../../lib/guard";
import { outreachAnalytics } from "../../lib/fleet.mjs";
import { PROSPECT_STATUS } from "../../lib/labels";
import Nav from "../components/Nav";

export const dynamic = "force-dynamic";

// People are grouped by how far the conversation has got, most urgent first.
const GROUPS: { status: string; title: string; hint: string }[] = [
  { status: "replied", title: "They replied", hint: "Open each one and write your answer." },
  { status: "connected", title: "Said yes", hint: "The machine writes the first message." },
  { status: "messaged", title: "Talking", hint: "Waiting for them to write back." },
  { status: "invited", title: "Asked", hint: "Waiting for them to say yes." },
  { status: "drafted", title: "Note ready", hint: "The connection note is written." },
];

export default async function Conversations({ searchParams }: { searchParams: { p?: string } }) {
  requireSession();
  const a: any = await outreachAnalytics(14);
  const profiles: string[] = Array.from(new Set<string>(a.leads.map((l: any) => l.profile))).sort();
  const leads = a.leads.filter((l: any) => !searchParams.p || l.profile === searchParams.p);

  return (
    <>
      <Nav />
      <main>
        <h1>Conversations</h1>
        <p className="lead">Everyone you are talking to, by how far each conversation has got. The machine writes the notes and follow-ups. You write every reply.</p>
        {profiles.length > 1 && (
          <div className="row" style={{ marginBottom: 16 }}>
            <Link href="/outreach" className={"chip" + (!searchParams.p ? " on" : "")}>Everyone ({a.leads.length})</Link>
            {profiles.map((n) => <Link key={n} href={`/outreach?p=${encodeURIComponent(n)}`} className={"chip" + (searchParams.p === n ? " on" : "")}>{n}</Link>)}
          </div>
        )}
        {leads.length === 0 && <div className="card empty">No conversations yet. People appear here once a profile is strong enough to start reaching out.</div>}
        {GROUPS.map((g) => {
          const list = leads.filter((l: any) => l.status === g.status);
          if (list.length === 0) return null;
          return (
            <section key={g.status}>
              <h2>{g.title} <span className="muted">({list.length}). {g.hint}</span></h2>
              <div className="card" style={{ padding: 6 }}>
                {list.map((l: any) => (
                  <Link key={l.id} href={`/lead/${l.id}`} className="lead" style={{ gridTemplateColumns: "1fr auto", alignItems: "center" }}>
                    <span>
                      <b>{l.name || "Unnamed"}</b>
                      <span className="muted" style={{ display: "block" }}>{[l.role, l.company].filter(Boolean).join(" at ") || "No details"} (from {l.profile})</span>
                    </span>
                    <span className="row" style={{ gap: 6 }}>
                      {l.meeting_at && <span className="pill warn">Meeting set</span>}
                      <span className="pill">{PROSPECT_STATUS[l.status] || l.status}</span>
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          );
        })}
      </main>
    </>
  );
}
