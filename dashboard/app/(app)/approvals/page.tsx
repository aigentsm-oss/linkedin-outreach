import { requireSession } from "../../../lib/guard";
import { pendingQueue, toDoQueue, overview, autoApproveOn } from "../../../lib/fleet.mjs";
import { Metric, Pill, SectionHead } from "../../components/bits";
import ApprovalList, { type QItem } from "../../components/ApprovalList";
import AutoApproveToggle from "../../components/AutoApproveToggle";

export const dynamic = "force-dynamic";

export default async function Approvals() {
  requireSession();
  const [pending, ready, rows, auto]: [QItem[], QItem[], any[], boolean] = await Promise.all([pendingQueue(), toDoQueue(), overview(), autoApproveOn()]);
  const names: Record<string, string> = Object.fromEntries(rows.map((r) => [r.slug, r.name]));
  return (
    <>
      <SectionHead desc="In Manual, nothing goes out until you approve it here. In Automatic, the machine approves its own work after its safety checks.">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <span className="sub" style={{ margin: 0 }}>Approval: <b>{auto ? "Automatic" : "Manual"}</b></span>
          <AutoApproveToggle on={auto} />
        </span>
        <Pill tone="amber">{pending.length} {pending.length === 1 ? "item" : "items"} waiting for you</Pill>
      </SectionHead>
      <div className="grid metrics">
        <Metric label="Waiting for you" value={pending.length} foot="Posts, messages and profile text" />
        <Metric label="Approved, ready to send" value={ready.length} foot="Out when the machine next runs" />
        <Metric label="Approval" value={auto ? "Automatic" : "Manual"} foot={auto ? "The machine approves its own work" : "You approve everything"} />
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
            <div className="sub" style={{ marginTop: 8, lineHeight: 1.7 }}>Only approved items can go out. Anything with a blank still to fill in cannot be approved. A person who replied or was stopped never gets another message. Replies to people follow the reply writer setting.</div>
          </div>
        </div>
      </div>
    </>
  );
}
