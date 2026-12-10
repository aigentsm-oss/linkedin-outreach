import type { ReactNode } from "react";
import { requireSession } from "../../lib/guard";
import { pendingQueue, notifications } from "../../lib/fleet.mjs";
import Shell, { type Note } from "../components/Shell";

export const dynamic = "force-dynamic";

const URGENT = new Set(["reply_waiting", "reply_failed", "signin_needed", "run_blocked", "card_draft"]);

export default async function AppLayout({ children }: { children: ReactNode }) {
  requireSession();
  const [pending, raw]: [any[], any[]] = await Promise.all([pendingQueue(), notifications(12)]);
  const notes: Note[] = raw.map((n) => ({ kind: n.kind, text: n.text, href: n.href, at: new Date(n.at).toISOString(), urgent: URGENT.has(n.kind) }));
  return <Shell pending={pending.length} notes={notes}>{children}</Shell>;
}
