"use client";
import { useState } from "react";
import { useAct } from "./act";
import { Pill } from "./bits";

const csv = (a: string[] = []) => a.join(", ");

/** The voice and plan for one profile. The machine drafts it, you correct it and approve it. */
export default function PlanEditor({ card }: { card: any }) {
  const { run, err, busy } = useAct();
  const st = card.strategy || {};
  const [voice, setVoice] = useState<string>(card.voice || "");
  const [sells, setSells] = useState<string>(st.sells || "");
  const [network, setNetwork] = useState<string>(csv(st.network));
  const [wants, setWants] = useState<string>(csv(st.wants));
  const [gaps, setGaps] = useState<string>(csv(st.gap_categories));
  const [angles, setAngles] = useState<Record<string, string>>(st.angle_map || {});
  const [msg, setMsg] = useState("");
  const gapList = gaps.split(",").map((g) => g.trim()).filter(Boolean);
  const strategy = () => ({ sells, network, wants, gap_categories: gaps, angle_map: Object.fromEntries(gapList.map((g) => [g, angles[g] || ""])) });

  async function save() {
    const j = await run("card_update", { slug: card.slug, voice, strategy: strategy() });
    if (j) setMsg(j.problems?.length ? `Saved as a draft. Still missing: ${j.problems.join("; ")}` : "Saved as a draft. Ready to approve.");
  }
  async function approve() {
    const j = await run("card_approve", { slug: card.slug });
    if (j) setMsg("Plan approved. The machine can start reaching out.");
  }
  const tone = card.card_status === "approved" ? "green" : card.card_status === "draft" ? "amber" : "";
  return (
    <div className="card">
      <div className="cardtitle">Voice and plan <Pill tone={tone as any}>{card.card_status === "none" ? "No plan yet" : card.card_status === "draft" ? "Draft" : "Approved"}</Pill></div>
      <p className="desc" style={{ marginTop: -6, marginBottom: 12 }}>The machine drafts this after you connect LinkedIn and BNI. Fix anything that is wrong, then approve. Every first message uses it.</p>
      <div style={{ display: "grid", gap: 10 }}>
        <div><label className="sub" htmlFor="v">How this person writes</label><textarea id="v" className="field" rows={5} value={voice} onChange={(e) => setVoice(e.target.value)} /></div>
        <div><label className="sub" htmlFor="s">What they sell</label><input id="s" className="field" value={sells} onChange={(e) => setSells(e.target.value)} /></div>
        <div><label className="sub" htmlFor="nw">Industries already in their network (comma separated)</label><input id="nw" className="field" value={network} onChange={(e) => setNetwork(e.target.value)} /></div>
        <div><label className="sub" htmlFor="w">Who they want to meet (comma separated)</label><input id="w" className="field" value={wants} onChange={(e) => setWants(e.target.value)} /></div>
        <div><label className="sub" htmlFor="g">Industries to reach next (comma separated)</label><input id="g" className="field" value={gaps} onChange={(e) => setGaps(e.target.value)} /></div>
        {gapList.map((g) => (
          <div key={g}><label className="sub">What they can do for {g}, in one sentence</label><input className="field" value={angles[g] || ""} onChange={(e) => setAngles((a) => ({ ...a, [g]: e.target.value }))} /></div>
        ))}
      </div>
      {card.problems?.length > 0 && <div className="sub" style={{ marginTop: 10 }}>Still missing: {card.problems.join("; ")}</div>}
      {err && <div className="err">{err}</div>}
      {msg && <div className="okmsg">{msg}</div>}
      <div className="toolbar" style={{ marginTop: 14, marginBottom: 0 }}>
        <button className="btn" disabled={busy} onClick={save}>Save draft</button>
        <button className="btn primary" disabled={busy || card.card_status === "approved"} onClick={approve}>Approve plan</button>
        <span className="sub">Save the draft first, then approve. Any edit sends the plan back to draft.</span>
      </div>
    </div>
  );
}
