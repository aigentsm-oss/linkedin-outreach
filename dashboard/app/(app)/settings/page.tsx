import { requireSession } from "../../../lib/guard";
import { autoApproveOn, followupMode, matchCheckOn, overlapCheck, ownerLimits, ownerProfiles } from "../../../lib/fleet.mjs";
import OwnerControls from "../../components/OwnerControls";
import { Pill, SectionHead } from "../../components/bits";
import AutoApproveToggle from "../../components/AutoApproveToggle";
import FollowupModeToggle from "../../components/FollowupModeToggle";
import MatchCheckToggle from "../../components/MatchCheckToggle";

export const dynamic = "force-dynamic";

export default async function Settings() {
  requireSession();
  const [auto, fup, match, overlap, limits, senders]: [boolean, "manual" | "auto", boolean, any, any, any[]] = await Promise.all([autoApproveOn(), followupMode(), matchCheckOn(), overlapCheck(), ownerLimits(), ownerProfiles()]);
  const clean = Object.values(overlap).every((v) => v === 0);
  return (
    <>
      <SectionHead desc="How much the machine does on its own, and the checks you can adjust." />
      <OwnerControls limits={limits} senders={senders} />
      <div className="card" style={{ marginBottom: 15 }}>
        <div className="listrow">
          <div className="grow"><div className="name">Let the machine approve its own work</div><div className="sub">Its posts and messages go out after its safety checks pass: no repeats, no blanks, daily limits kept. Turn this off and everything waits for your OK.</div></div>
          <AutoApproveToggle on={auto} />
        </div>
        <div className="listrow">
          <div className="grow">
            <div className="name">Follow-ups: {fup === "auto" ? "automatic" : "manual"}</div>
            <div className="sub">{fup === "auto"
              ? "The machine approves and sends the +4 day and +10 day follow-ups after you send the first message and request. You still send the connection request by hand."
              : "You approve each follow-up before it goes out (+4 day and +10 day, after you send the request and first message by hand)."}</div>
          </div>
          <FollowupModeToggle mode={fup} />
        </div>
        <div className="listrow">
          <div className="grow"><div className="name">Replies to people are written by you</div><div className="sub">The machine only sends a reply after you save it. Replies are never auto-written.</div></div>
          <Pill tone="green">Owner only</Pill>
        </div>
        <div className="listrow">
          <div className="grow"><div className="name">Daily limits</div><div className="sub">5 new people for each profile each day, and at most 20 connection requests a day for each profile.</div></div>
          <Pill>Capped</Pill>
        </div>
        <div className="listrow">
          <div className="grow"><div className="name">Right person check: {match ? "on" : "off"}</div><div className="sub">{match
            ? "Before any connection request, the name and company on the real profile must match. A wrong match is stopped for good."
            : "Off: requests and follows can go out without the name/company check. Turn it back on for safer outreach."}</div></div>
          <MatchCheckToggle on={match} />
        </div>
        <div className="listrow">
          <div className="grow"><div className="name">Safety check</div><div className="sub">{clean ? "Nobody is being contacted by two profiles." : `A problem was found (${JSON.stringify(overlap)}). Pause the machine and tell your developer.`}</div></div>
          <Pill tone={clean ? "green" : "red"}>{clean ? "All clear" : "Problem"}</Pill>
        </div>
      </div>
    </>
  );
}
