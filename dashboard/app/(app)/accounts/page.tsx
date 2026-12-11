import { requireSession } from "../../../lib/guard";
import { accountsOverview } from "../../../lib/fleet.mjs";
import { Pill, SectionHead } from "../../components/bits";
import ConnectCards from "../../components/ConnectCards";

export const dynamic = "force-dynamic";

export default async function Accounts() {
  requireSession();
  const senders: any[] = await accountsOverview();
  const linked = senders.filter((s) => s.linkedin.status === "connected").length;
  return (
    <>
      <SectionHead desc="Connect each profile's LinkedIn and BNI. You sign in yourself, and no passwords are stored here.">
        <Pill tone={linked === senders.length && senders.length > 0 ? "green" : "amber"}>{linked} of {senders.length} connected</Pill>
      </SectionHead>
      <div className="grid two" style={{ marginBottom: 15 }}>
        <div className="card"><div className="cardtitle">1. You sign in to Fleet Control</div><div style={{ fontSize: 27, margin: "10px 0" }}>🔑</div><b>One password for you</b><p className="desc">This opens your workspace. It does not connect any LinkedIn or BNI account.</p><Pill tone="blue">Your workspace</Pill></div>
        <div className="card"><div className="cardtitle">2. Use Incognito or separate browser profiles</div><div style={{ fontSize: 27, margin: "10px 0", color: "#1769aa", fontWeight: 800 }}>in</div><b>Keep all 5 accounts separate</b><p className="desc">Normal browser tabs share one LinkedIn login. Right-click <b>Sign-in link</b> → <b>Open in incognito</b> (or use one Chrome/Edge profile per account), sign in, then click <b>Mark connected</b>. <b>Disconnect</b> also opens LinkedIn&apos;s logout page.</p><Pill tone="amber">One session per window</Pill></div>
        <div className="card"><div className="cardtitle">3. BNI</div><div style={{ fontSize: 25, margin: "10px 0" }}>◎</div><b>Your own BNI profile only</b><p className="desc">The machine reads your own BNI profile to learn what you offer and who you want to meet. It never copies other members.</p><Pill tone="amber">Read only</Pill></div>
        <div className="card"><div className="cardtitle">4. What is stored</div><div style={{ fontSize: 25, margin: "10px 0" }}>🔒</div><b>Status only</b><p className="desc">Only whether each account is connected, and when it was last checked. No passwords and no login tokens.</p><Pill tone="green">Safe by design</Pill></div>
      </div>
      <SectionHead title="Your connections" desc="Connect, check again or disconnect each account." />
      <ConnectCards senders={senders} />
    </>
  );
}
