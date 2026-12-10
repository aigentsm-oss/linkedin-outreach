import Link from "next/link";
import { requireSession } from "../../lib/guard";
import { notifications, replyRows } from "../../lib/fleet.mjs";
import Nav from "../components/Nav";
import ReplyBox from "../components/ReplyBox";

export const dynamic = "force-dynamic";

const TAG: Record<string, string> = {
  reply_waiting: "Reply waiting", reply_failed: "Send failed", accepted: "Accepted", signin_needed: "Sign in needed", run_blocked: "Run stopped", card_draft: "Approve card",
};
const URGENT = new Set(["reply_waiting", "reply_failed", "signin_needed", "run_blocked", "card_draft"]);
const fmt = (d: any) => (d ? new Date(d).toLocaleString() : "");

export default async function Notifications() {
  requireSession();
  const items: any[] = await notifications(50);
  // Reply boxes are shown inline for replies that still need you.
  const boxes = new Map<number, any>();
  for (const n of items.filter((i) => i.kind === "reply_waiting" || i.kind === "reply_failed")) {
    const pid = Number(String(n.href).split("/").pop());
    const rows: any[] = await replyRows(pid);
    const r = rows.find((x) => x.id === n.reply_id);
    if (r) boxes.set(n.reply_id, r);
  }
  return (
    <>
      <Nav />
      <main>
        <h1>Needs you</h1>
        <p className="lead">Everything that is waiting for you, newest first. Write your reply here and the machine sends it the next time it runs.</p>
        {items.length === 0 && <div className="card empty">Nothing needs you right now.</div>}
        {items.map((n, i) => (
          <div key={i}>
            <div className="card">
              <div className="row" style={{ gap: 10 }}>
                <span className={`pill ${URGENT.has(n.kind) ? "warn" : ""}`}>{TAG[n.kind] || n.kind}</span>
                <span className="grow">{n.text}</span>
                <span className="muted">{fmt(n.at)}</span>
                <Link className="btn" href={n.href}>Open</Link>
              </div>
            </div>
            {n.reply_id && boxes.get(n.reply_id) && <ReplyBox reply={boxes.get(n.reply_id)} />}
          </div>
        ))}
      </main>
    </>
  );
}
