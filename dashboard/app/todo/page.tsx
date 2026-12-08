import { requireSession } from "../../lib/guard";
import { toDoQueue, overview } from "../../lib/fleet.mjs";
import Nav from "../components/Nav";
import { TodoItem, QItem } from "../components/Item";

export const dynamic = "force-dynamic";

export default async function Todo() {
  requireSession();
  const [items, rows]: [QItem[], any[]] = await Promise.all([toDoQueue(), overview()]);
  const names: Record<string, string> = Object.fromEntries(rows.map((r) => [r.slug, r.name]));
  return (
    <>
      <Nav />
      <main>
        <h1>Ready to go out</h1>
        <p className="lead">
          These are approved and not out on LinkedIn yet. When Claude publishes or sends them, they leave this list.
          Until then you can copy the text, do it by hand on the right profile, and click <b>Done</b>.
        </p>
        {items.length === 0 && <div className="card empty">Nothing is waiting to go out.</div>}
        {items.map((i) => <TodoItem key={i.entity + i.id} item={i} name={names[i.slug] || i.slug} />)}
      </main>
    </>
  );
}
