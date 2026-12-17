import Link from "next/link";
import { requireSession } from "../../../lib/guard";
import { autoApproveOn, followupMode, houseRules, matchCheckOn, overlapCheck, ownerLimits, typoSettings, ownerProfiles, repliesOn, workspaceInfo } from "../../../lib/fleet.mjs";
import HouseRules from "../../components/HouseRules";
import ReplyWriter from "../../components/ReplyWriter";
import { Pill, SectionHead, Tip } from "../../components/bits";
import AutoApproveToggle from "../../components/AutoApproveToggle";
import FollowupModeToggle from "../../components/FollowupModeToggle";
import MatchCheckToggle from "../../components/MatchCheckToggle";
import OwnerControls from "../../components/OwnerControls";
import Tabs from "../../components/Tabs";
import TypoSettings from "../../components/TypoSettings";
import ReplyModeToggle from "../../components/ReplyModeToggle";
import LowercaseToggle from "../../components/LowercaseToggle";
import WorkspaceCard from "../../components/WorkspaceCard";

export const dynamic = "force-dynamic";

export default async function Settings() {
  requireSession();
  const [auto, fup, match, overlap, limits, senders, replies, info, rules, typos]: [boolean, "manual" | "auto", boolean, any, any, any[], boolean, { name: string; city: string }, string, any] =
    await Promise.all([autoApproveOn(), followupMode(), matchCheckOn(), overlapCheck(), ownerLimits(), ownerProfiles(), repliesOn(), workspaceInfo(), houseRules(), typoSettings()]);
  const clean = Object.values(overlap).every((v) => v === 0);
  return (
    <>
      <SectionHead desc="Settings for the whole workspace. Each profile has its own settings on its page." />
      <Tabs tabs={[
        { name: "Workspace", node: <>
      <WorkspaceCard info={info} />
      <div className="card" style={{ marginBottom: 15 }}>
        <div className="cardtitle">How much the machine does on its own</div>
        <div className="listrow">
          <div className="grow"><div className="name">Approve its own work<Tip text="Its posts and messages go out after its safety checks pass: no repeats, no blanks, daily limits kept. Turn this off and everything waits for your OK." /></div></div>
          <AutoApproveToggle on={auto} />
        </div>
        <div className="listrow">
          <div className="grow"><div className="name">Follow-ups: {fup === "auto" ? "automatic" : "manual"}<Tip text={fup === "auto" ? "The machine approves and sends the +4 day and +10 day follow-ups after the first message and request. You still send the connection request by hand." : "You approve each follow-up before it goes out (+4 day and +10 day, after you send the request and first message by hand)."} /></div></div>
          <FollowupModeToggle mode={fup} />
        </div>
        <div className="listrow">
          <div className="grow"><ReplyModeToggle auto={replies} /></div>
        </div>
        <div className="listrow">
          <div className="grow"><div className="name">Reply writer: {limits.reply_writer === "off" ? "off" : limits.reply_writer === "draft" ? "draft" : "auto"}</div><div className="sub">Who answers when a prospect writes back. Sending still follows the Replies switch above.</div></div>
          <ReplyWriter mode={limits.reply_writer} />
        </div>
        <div className="listrow">
          <div className="grow"><div className="name">Write messages in lowercase: {limits.style_lowercase ? "on" : "off"}</div><div className="sub">Connection notes, messages, follow-ups and comments. Posts keep normal capitals.</div></div>
          <LowercaseToggle on={limits.style_lowercase} />
        </div>
        <div className="listrow">
          <div className="grow"><div className="name">Right person check: {match ? "on" : "off"}<Tip text={match ? "Before any connection request, the name and company on the real profile must match. A wrong match is stopped for good." : "Off: requests and follows can go out without the name and company check. Turn it back on for safer outreach."} /></div></div>
          <MatchCheckToggle on={match} />
        </div>
        <div className="listrow">
          <div className="grow"><div className="name">Safety check<Tip text={clean ? "Nobody is being contacted by two profiles." : `A problem was found (${JSON.stringify(overlap)}). Pause the machine and tell your developer.`} /></div></div>
          <Pill tone={clean ? "green" : "red"}>{clean ? "All clear" : "Problem"}</Pill>
        </div>
      </div>
</> },
        { name: "Limits", node: <OwnerControls limits={limits} /> },
        { name: "House rules", node: <HouseRules rules={rules} /> },
        { name: "Typos", node: <TypoSettings t={typos} /> },
        { name: "Profiles", node: <>
      <div className="card">
        <div className="cardtitle">Each profile<Tip text="Requests a day, posts a week, the score needed to start, and reading BNI Connect are set per profile, on that profile's page." /></div>
        {senders.map((s) => (
          <Link key={s.slug} href={`/profiles/${s.slug}#settings`} className="listrow" style={{ color: "inherit" }}>
            <div className="grow"><div className="name">{s.name}</div><div className="sub">{s.daily_invite_cap} requests a day · {s.weekly_post_target} posts a week · starts at score {s.outreach_unlock}</div></div>
            <span className="btn">Open settings</span>
          </Link>
        ))}
      </div>
</> },
      ]} />
    </>
  );
}
