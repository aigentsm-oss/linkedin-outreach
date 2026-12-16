import type { ReactNode } from "react";
import { requireSession } from "../../lib/guard";
import { pendingQueue, notifications, sidebarData, workspaceInfo } from "../../lib/fleet.mjs";
import { senderStatus } from "../../lib/today.mjs";
import Shell, { type Note, type SideProfile } from "../components/Shell";

export const dynamic = "force-dynamic";

const URGENT = new Set(["reply_waiting", "reply_failed", "signin_needed", "run_blocked", "card_draft", "meeting_proposed"]);

export default async function AppLayout({ children }: { children: ReactNode }) {
  requireSession();
  const [pending, raw, side, owner]: [any[], any[], any, { name: string; city: string }] = await Promise.all([pendingQueue(), notifications(12), sidebarData(), workspaceInfo()]);
  const notes: Note[] = raw.map((n) => ({ kind: n.kind, text: n.text, href: n.href, at: new Date(n.at).toISOString(), urgent: URGENT.has(n.kind) }));
  const profiles: SideProfile[] = side.profiles.map((p: any) => {
    const st = senderStatus(p);
    return { slug: p.slug, name: p.name, tone: st.tone as SideProfile["tone"], text: st.text, replies: p.replies_waiting };
  });
  return <Shell pending={pending.length} replies={side.replies_waiting} profiles={profiles} owner={owner.name} notes={notes}>{children}</Shell>;
}
