import { requireSession } from "../../lib/guard";
import { toDoQueue, overview } from "../../lib/fleet.mjs";
import Nav from "../components/Nav";
import { SendCard } from "../components/SendCard";
import type { QItem } from "../components/ReviewCard";

export const dynamic = "force-dynamic";

export default async function ReadyToSend() {
  requireSession();
  const [items, rows]: [QItem[], any[]] = await Promise.all([toDoQueue(), overview()]);
  const names: Record<string, string> = Object.fromEntries(rows.map((r) => [r.slug, r.name]));
  return (
    <>
      <Nav />
      <main>
        <h1>Ready to send</h1>
        <p className="lead">These are approved and not out yet. The machine sends them when it runs. If you would rather do one yourself, copy the text, send it on LinkedIn, then press the button.</p>
        {items.length === 0 && <div className="card empty">Nothing is waiting to go out.</div>}
        {items.map((i) => <SendCard key={i.entity + i.id} item={i} name={names[i.slug] || i.slug} />)}
      </main>
    </>
  );
}
