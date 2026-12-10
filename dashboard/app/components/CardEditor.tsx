"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

const box = { width: "100%", padding: "10px 12px", border: "1px solid var(--line)", borderRadius: 10, font: "inherit", marginBottom: 12 } as const;
const csv = (a: string[] = []) => a.join(", ");

export default function CardEditor({ card }: { card: any }) {
  const router = useRouter();
  const st = card.strategy || {};
  const [voice, setVoice] = useState<string>(card.voice || "");
  const [sells, setSells] = useState<string>(st.sells || "");
  const [network, setNetwork] = useState<string>(csv(st.network));
  const [wants, setWants] = useState<string>(csv(st.wants));
  const [gaps, setGaps] = useState<string>(csv(st.gap_categories));
  const [angles, setAngles] = useState<Record<string, string>>(st.angle_map || {});
  const [msg, setMsg] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);

  const gapList = gaps.split(",").map((g) => g.trim()).filter(Boolean);
  const strategy = () => ({ sells, network, wants, gap_categories: gaps, angle_map: Object.fromEntries(gapList.map((g) => [g, angles[g] || ""])) });

  async function call(action: string, withBody: boolean) {
    setBusy(true); setErr(""); setMsg("");
    const body: any = { action, slug: card.slug };
    if (withBody) { body.voice = voice; body.strategy = strategy(); }
    const r = await fetch("/api/ui", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErr(j.error || "Something went wrong"); return; }
    setMsg(action === "card_approve" ? "Card approved." : j.problems?.length ? `Saved as draft. Still missing: ${j.problems.join("; ")}` : "Saved as draft. Ready to approve.");
    router.refresh();
  }

  return (
    <div className="card">
      <p><span className={`pill ${card.card_status === "approved" ? "ok" : ""}`}>{card.card_status === "none" ? "No card yet" : card.card_status === "draft" ? "Draft" : "Approved"}</span></p>
      <label><b>Voice card</b> <span className="muted">(how this person writes)</span></label>
      <textarea style={{ ...box, minHeight: 170 }} value={voice} onChange={(e) => setVoice(e.target.value)} />
      <label><b>What they sell</b></label>
      <input style={box} value={sells} onChange={(e) => setSells(e.target.value)} />
      <label><b>Industries already in their network</b> <span className="muted">(comma separated)</span></label>
      <input style={box} value={network} onChange={(e) => setNetwork(e.target.value)} />
      <label><b>Who they want to meet</b> <span className="muted">(comma separated)</span></label>
      <input style={box} value={wants} onChange={(e) => setWants(e.target.value)} />
      <label><b>Gap categories to reach next</b> <span className="muted">(comma separated)</span></label>
      <input style={box} value={gaps} onChange={(e) => setGaps(e.target.value)} />
      {gapList.map((g) => (
        <div key={g}>
          <label><b>Angle for {g}</b> <span className="muted">(one sentence: their offer meets this industry's problem)</span></label>
          <input style={box} value={angles[g] || ""} onChange={(e) => setAngles((a) => ({ ...a, [g]: e.target.value }))} />
        </div>
      ))}
      {card.problems?.length > 0 && <p className="muted">Missing: {card.problems.join("; ")}</p>}
      {err && <p className="health bad">{err}</p>}
      {msg && <p className="health ok">{msg}</p>}
      <div style={{ display: "flex", gap: 10 }}>
        <button className="btn" disabled={busy} onClick={() => call("card_update", true)}>Save draft</button>
        <button className="btn primary" disabled={busy || card.card_status === "approved"} onClick={() => call("card_approve", false)}>Approve card</button>
      </div>
      <p className="muted" style={{ marginTop: 10 }}>Save draft first, then Approve. Any edit sends the card back to draft.</p>
    </div>
  );
}
