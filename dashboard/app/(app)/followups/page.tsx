import Link from "next/link";
import { requireSession } from "../../../lib/guard";
import { overview, fleetAction, followupMode } from "../../../lib/fleet.mjs";
import { Avatar, Pill, SectionHead, fmtDate } from "../../components/bits";

export const dynamic = "force-dynamic";

const NEXT: Record<string, string> = { dm1: "First message", fu1: "Follow-up", fu2: "Last follow-up" };

export default async function FollowUps() {
  requireSession();
  const fup = await followupMode();
  const profiles: any[] = await overview();
  const groups = await Promise.all(profiles.map(async (p) => ({ p, due: ((await fleetAction("due_followups", { slug: p.slug }).catch(() => ({ due: [] }))) as any).due as any[] })));
  const total = groups.reduce((n, g) => n + g.due.length, 0);
  return (
    <>
      <SectionHead desc={fup === "auto"
        ? "Messages due next. Automatic is on, so follow-ups are approved and sent by the machine after you send the request and first message."
        : "Messages due next. Manual is on, so you approve each follow-up before it goes out."}>
        <Pill tone={total ? "amber" : "green"}>{total ? `${total} due` : "Nothing due"}</Pill>
      </SectionHead>
      {total === 0 && (
        <div className="card empty">Nothing is due. The first message goes out after someone says yes, then a follow-up 4 days later and a last one at 10 days.</div>
      )}
      {groups.filter((g) => g.due.length > 0).map(({ p, due }) => (
        <div className="card" key={p.slug} style={{ marginBottom: 15 }}>
          <div className="cardtitle">{p.name} <span className="pill">{due.length}</span></div>
          {due.map((d: any) => (
            <div className="listrow" key={d.prospect_id + d.next_kind}>
              <Avatar name={d.name} />
              <div className="grow"><div className="name">{d.name || "Unnamed"}</div><div className="sub">Next: {NEXT[d.next_kind] || d.next_kind}{d.company ? ` · ${d.company}` : ""}</div></div>
              <Pill tone="amber">Due {fmtDate(d.due_at)}</Pill>
              <Link className="btn" href={`/inbox?lead=${d.prospect_id}`}>Open</Link>
            </div>
          ))}
        </div>
      ))}
    </>
  );
}
