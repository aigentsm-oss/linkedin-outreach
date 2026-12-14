import { requireSession } from "../../../lib/guard";
import { accountsOverview } from "../../../lib/fleet.mjs";
import { Pill, SectionHead, Tip } from "../../components/bits";
import ConnectCards from "../../components/ConnectCards";

export const dynamic = "force-dynamic";

export default async function Accounts() {
  requireSession();
  const senders: any[] = await accountsOverview();
  const linked = senders.filter((s) => s.linkedin.status === "connected").length;
  return (
    <>
      <SectionHead desc="The logins behind each profile: LinkedIn and BNI. You sign in yourself, and no passwords are stored here.">
        <Pill tone={linked === senders.length && senders.length > 0 ? "green" : "amber"}>{linked} of {senders.length} connected</Pill>
      </SectionHead>
      <div className="card" style={{ marginBottom: 15, padding: "12px 16px" }}>
        <div className="helprow">
          <span>Your workspace login<Tip text="Your workspace password opens this dashboard. It does not connect any LinkedIn or BNI account." /></span>
          <span>One browser per account<Tip text="Normal tabs share one LinkedIn login. Right-click Sign-in link, choose Open in incognito (or use one Chrome or Edge profile per account), sign in, then click Mark connected. Disconnect opens LinkedIn's sign-in security page, where Sign out of all sessions logs out every browser and device." /></span>
          <span>BNI<Tip text="The machine reads your own BNI profile to learn what you offer and who you want to meet. Reading your BNI connections and member searches stays off until you switch it on for a profile, with daily caps." /></span>
          <span>What is stored<Tip text="Only whether each account is connected, and when it was last checked. No passwords and no login tokens." /></span>
        </div>
      </div>
      <ConnectCards senders={senders} />
    </>
  );
}
