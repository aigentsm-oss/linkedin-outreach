import Link from "next/link";
import { requireSession } from "../../lib/guard";
import { pendingQueue, overview } from "../../lib/fleet.mjs";
import Nav from "../components/Nav";
import { ApproveItem, ApproveAll, QItem } from "../components/Item";

export const dynamic = "force-dynamic";

export default async function Approvals({ searchParams }: { searchParams: { p?: string } }) {
  requireSession();
  const [all, rows]: [QItem[], any[]] = await Promise.all([pendingQueue(), overview()]);
  const names: Record<string, string> = Object.fromEntries(rows.map((r) => [r.slug, r.name]));
  const slugs = Array.from(new Set(all.map((i) => i.slug))).sort();
  const shown = searchParams.p ? slugs.filter((s) => s === searchParams.p) : slugs;

  return (
    <>
      <Nav />
      <main>
        <h1>Check and approve</h1>
        <p className="lead">
          Everything below was written by Claude. Read it, then click <b>Approve</b> if you are happy, or <b>Reject</b> if not.
          Nothing is used until you approve it.
        </p>
        {slugs.length > 1 && (
          <div className="row" style={{ marginBottom: 14 }}>
            <Link href="/approvals" className={"chip " + (!searchParams.p ? "on" : "")}>Everyone ({all.length})</Link>
            {slugs.map((s) => <Link key={s} href={`/approvals?p=${s}`} className={"chip " + (searchParams.p === s ? "on" : "")}>{names[s] || s} ({all.filter((i) => i.slug === s).length})</Link>)}
          </div>
        )}
        {all.length === 0 && <div className="card empty">Nothing is waiting. When Claude writes something new, it will show up here.</div>}
        {shown.map((s) => {
          const items = all.filter((i) => i.slug === s);
          return (
            <section key={s}>
              <div className="row grouphead">
                <h2 className="grow">{names[s] || s} <span className="muted">· {items.length} to review</span></h2>
                <ApproveAll items={items.map((i) => ({ entity: i.entity, id: i.id, body: i.body }))} name={names[s] || s} />
              </div>
              {items.map((i) => <ApproveItem key={i.entity + i.id} item={i} name={names[s] || s} />)}
            </section>
          );
        })}
      </main>
    </>
  );
}
