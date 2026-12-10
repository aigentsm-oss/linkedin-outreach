import { requireSession } from "../../../lib/guard";
import { autoApproveOn, overlapCheck } from "../../../lib/fleet.mjs";
import { Pill, SectionHead } from "../../components/bits";
import AutoApproveToggle from "../../components/AutoApproveToggle";

export const dynamic = "force-dynamic";

export default async function Settings() {
  requireSession();
  const [auto, overlap]: [boolean, any] = await Promise.all([autoApproveOn(), overlapCheck()]);
  const clean = Object.values(overlap).every((v) => v === 0);
  return (
    <>
      <SectionHead title="Settings" desc="How much the machine does on its own, and the rules it always follows." />
      <div className="card" style={{ marginBottom: 15 }}>
        <div className="listrow">
          <div className="grow"><div className="name">Let the machine approve its own work</div><div className="sub">Its posts and messages go out after its safety checks pass: no repeats, no blanks, daily limits kept. Turn this off and everything waits for your OK.</div></div>
          <AutoApproveToggle on={auto} />
        </div>
        <div className="listrow">
          <div className="grow"><div className="name">Replies to people are written by you</div><div className="sub">The machine only sends a reply after you save it. This cannot be turned off.</div></div>
          <Pill tone="green">Always on</Pill>
        </div>
        <div className="listrow">
          <div className="grow"><div className="name">Daily limits</div><div className="sub">5 new people for each profile each day, and at most 20 connection requests a day for each profile.</div></div>
          <Pill>Fixed</Pill>
        </div>
        <div className="listrow">
          <div className="grow"><div className="name">Right person check</div><div className="sub">Before any connection request, the name and company on the real profile must match. A wrong match is stopped for good.</div></div>
          <Pill tone="green">Always on</Pill>
        </div>
        <div className="listrow">
          <div className="grow"><div className="name">Safety check</div><div className="sub">{clean ? "Nobody is being contacted by two profiles." : `A problem was found (${JSON.stringify(overlap)}). Pause the machine and tell your developer.`}</div></div>
          <Pill tone={clean ? "green" : "red"}>{clean ? "All clear" : "Problem"}</Pill>
        </div>
      </div>
    </>
  );
}
