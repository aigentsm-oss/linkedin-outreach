import { requireSession } from "../../../lib/guard";
import { pendingQueue, toDoQueue, overview, autoApproveOn } from "../../../lib/fleet.mjs";
import { Metric, Pill, SectionHead } from "../../components/bits";
import ApprovalList, { type QItem } from "../../components/ApprovalList";

export const dynamic = "force-dynamic";

export default async function Approvals() {
  requireSession();
  const [pending, ready, rows, auto]: [QItem[], QItem[], any[], boolean] = await Promise.all([pendingQueue(), toDoQueue(), overview(), autoApproveOn()]);
  const names: Record<string, string> = Object.fromEntries(rows.map((r) => [r.slug, r.name]));
  return (
    <>
      <SectionHead title="Approvals" desc="Nothing goes out until it is approved here, unless you turned on auto-approve in Settings.">
        <Pill tone="amber">{pending.length} {pending.length === 1 ? "item" : "items"} waiting for you</Pill>
      </SectionHead>
      <div className="grid metrics">
        <Metric label="Waiting for you" value={pending.length} foot="Posts, messages and profile text" />
        <Metric label="Approved, ready to send" value={ready.length} foot="Out when the machine next runs" />
        <Metric label="Auto-approve" value={auto ? "On" : "Off"} foot={auto ? "The machine approves its own work" : "You approve everything"} />
        <Metric label="Replies to people" value="Yours" foot="You always write them yourself" />
      </div>
      <ApprovalList pending={pending} ready={ready} names={names} />
      <div className="card">
        <div className="cardtitle">How approval works</div>
        <div className="grid two">
          <div>
            <div className="name">What needs your approval</div>
            <div className="checklist">✓ Connection notes and messages</div>
            <div className="checklist">✓ Posts and comments</div>
            <div className="checklist">✓ New profile headline and About text</div>
          </div>
          <div>
            <div className="name">The rules</div>
            <div className="sub" style={{ marginTop: 8, lineHeight: 1.7 }}>Only approved items can go out. Anything with a blank still to fill in cannot be approved. A person who replied or was stopped never gets another message. Replies to people are always written by you.</div>
          </div>
        </div>
      </div>
    </>
  );
}
