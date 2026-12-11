import Link from "next/link";
import { requireSession } from "../../../lib/guard";
import { kpis, accountsOverview } from "../../../lib/fleet.mjs";
import { senderStatus } from "../../../lib/today.mjs";
import { Avatar, Pill, SectionHead } from "../../components/bits";
import AddProfileModal from "../../components/AddProfileModal";

export const dynamic = "force-dynamic";

const TONE: Record<string, "green" | "amber" | "red"> = { ok: "green", warn: "amber", bad: "red" };

export default async function Profiles() {
  requireSession();
  const [k, accounts]: [any, any[]] = await Promise.all([kpis(), accountsOverview()]);
  const acc: Record<string, any> = Object.fromEntries(accounts.map((a) => [a.slug, a]));
  return (
    <>
      <SectionHead desc="A profile is the person you are building: their voice, plan and people. It is not a login. Connect that person's LinkedIn and BNI under Accounts.">
        <AddProfileModal />
      </SectionHead>
      {k.senders.length === 0 && <div className="card empty">No profiles yet. Press Add profile to start.</div>}
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(340px,1fr))" }}>
        {k.senders.map((s: any) => {
          const st = senderStatus(s);
          const a = acc[s.slug];
          return (
            <div className="card" key={s.slug}>
              <div className="listrow" style={{ paddingTop: 0 }}>
                <Avatar name={s.name} />
                <div className="grow"><div className="name">{s.name}</div><div className="sub">{st.text}</div></div>
                <Pill tone={TONE[st.tone]}>{st.tone === "ok" ? "Working" : st.tone === "bad" ? "Not connected" : "Needs attention"}</Pill>
              </div>
              <div className="grid three" style={{ margin: "4px 0 12px" }}>
                <div><div className="metricvalue" style={{ fontSize: 21 }}>{s.score ?? "–"}</div><div className="metriclabel">Profile strength</div></div>
                <div><div className="metricvalue" style={{ fontSize: 21 }}>{s.invited}</div><div className="metriclabel">Asked</div></div>
                <div><div className="metricvalue" style={{ fontSize: 21 }}>{s.connected}</div><div className="metriclabel">Said yes</div></div>
              </div>
              <div className="toolbar" style={{ marginBottom: 8 }}>
                <Pill tone={a?.linkedin.status === "connected" ? "green" : ""}>LinkedIn {a?.linkedin.status === "connected" ? "connected" : "not connected"}</Pill>
                <Pill tone={s.card_status === "approved" ? "green" : s.card_status === "draft" ? "amber" : ""}>Plan {s.card_status === "none" ? "not made" : s.card_status === "draft" ? "to check" : "approved"}</Pill>
              </div>
              <Link href={`/profiles/${s.slug}`} className="btn primary">Voice, plan and details</Link>
            </div>
          );
        })}
      </div>
    </>
  );
}
