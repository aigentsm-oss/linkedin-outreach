import type { ReactNode } from "react";
import { requireSession } from "../../lib/guard";
import { pendingQueue, notifications, sidebarData, autoApproveOn } from "../../lib/fleet.mjs";
import { senderStatus } from "../../lib/today.mjs";
import Shell, { type Note, type SideProfile } from "../components/Shell";

export const dynamic = "force-dynamic";

const URGENT = new Set(["reply_waiting", "reply_failed", "signin_needed", "run_blocked", "card_draft"]);

export default async function AppLayout({ children }: { children: ReactNode }) {
  requireSession();
  const [pending, raw, side, auto]: [any[], any[], any, boolean] = await Promise.all([pendingQueue(), notifications(12), sidebarData(), autoApproveOn()]);
  const notes: Note[] = raw.map((n) => ({ kind: n.kind, text: n.text, href: n.href, at: new Date(n.at).toISOString(), urgent: URGENT.has(n.kind) }));
  const profiles: SideProfile[] = side.profiles.map((p: any) => {
    const st = senderStatus(p);
    return { slug: p.slug, name: p.name, tone: st.tone as SideProfile["tone"], text: st.text, replies: p.replies_waiting };
  });
  return <Shell pending={pending.length} replies={side.replies_waiting} profiles={profiles} auto={auto} notes={notes}>{children}</Shell>;
}
