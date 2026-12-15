"use client";
import { useState } from "react";
import { useAct } from "./act";
import { Pill } from "./bits";

const csv = (a: string[] = []) => a.join(", ");

/** The checker's technical messages, said in plain words. */
function plain(p: string): string {
  if (/voice card/.test(p)) return "Write a few sentences about how this person writes (at least 40 characters).";
  if (/'sells'/.test(p)) return "Say what they offer, in one or two sentences.";
  if (/'wants'/.test(p)) return "Add who they would like to meet (for example: clinic owners, property developers).";
  if (/no gap categories/.test(p)) return "Add at least one new industry to reach out to.";
  const m = p.match(/gap category '(.+)' has no angle/);
  if (m) return `Say in one sentence why ${m[1]} would care.`;
  return p;
}

function Field({ label, help, children }: { label: string; help: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="name" style={{ fontSize: 13 }}>{label}</div>
      <div className="sub" style={{ margin: "2px 0 6px" }}>{help}</div>
      {children}
    </div>
  );
}

/** The writing style and the outreach plan for one profile. The machine drafts it from the person's own LinkedIn; you check it and approve it. */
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
    if (j) setMsg(j.problems?.length ? "Saved. Before you can approve, please fix the items listed below." : "Saved. Everything is filled in: you can approve now.");
  }
  async function approve() {
    const j = await run("card_approve", { slug: card.slug });
    if (j) setMsg("Approved. The system can now find people to contact and write first messages for you to review.");
  }
  const tone = card.card_status === "approved" ? "green" : card.card_status === "draft" ? "amber" : "";
  const pill = card.card_status === "none" ? "Not started" : card.card_status === "draft" ? "Waiting for your check" : "Approved";
  return (
    <div className="card">
      <div className="cardtitle">Writing style and outreach plan <Pill tone={tone as any}>{pill}</Pill></div>
      <p className="desc" style={{ marginTop: -6, marginBottom: 12 }}>
        The system read this person&apos;s own LinkedIn page and wrote the draft below. Read it, correct anything that is wrong, then press
        <b> Approve</b>. Until you approve, the system does not contact anyone for this person. After that, every message it writes follows this page.
      </p>
      <div style={{ display: "grid", gap: 14 }}>
        <Field label="How this person writes" help="What their posts and messages sound like. Every message written for them copies this style, so make sure it sounds like them.">
          <textarea id="v" className="field" rows={6} value={voice} onChange={(e) => setVoice(e.target.value)} />
        </Field>
        <Field label="What they offer" help="Their work in one or two plain sentences, the way you would explain it to a friend.">
          <input id="s" className="field" value={sells} onChange={(e) => setSells(e.target.value)} />
        </Field>
        <Field label="Who they already know" help="The kinds of businesses already among their contacts. Separate with commas.">
          <input id="nw" className="field" value={network} onChange={(e) => setNetwork(e.target.value)} />
        </Field>
        <Field label="Who they want to meet" help="The kinds of people who would be a good new contact for them, for example: clinic owners, property developers. Separate with commas.">
          <input id="w" className="field" value={wants} onChange={(e) => setWants(e.target.value)} />
        </Field>
        <Field label="New industries to reach out to" help="The system looks for people in these industries and writes each of them a first message. Separate with commas.">
          <input id="g" className="field" value={gaps} onChange={(e) => setGaps(e.target.value)} />
        </Field>
        {gapList.map((g) => (
          <Field key={g} label={`Why ${g} would care`} help={`One sentence that tells someone in ${g} how this person can help them. It becomes the reason in the first message.`}>
            <input className="field" value={angles[g] || ""} onChange={(e) => setAngles((a) => ({ ...a, [g]: e.target.value }))} />
          </Field>
        ))}
      </div>
      {card.problems?.length > 0 && (
        <div className="sub" style={{ marginTop: 12 }}>
          <b>Still to do before you can approve:</b>
          {card.problems.map((p: string) => <div key={p}>• {plain(p)}</div>)}
        </div>
      )}
      {err && <div className="err">{/card is not complete/.test(err) ? "Some items above are still empty. Fill them in, press Save, then approve." : err}</div>}
      {msg && <div className="okmsg">{msg}</div>}
      <div className="toolbar" style={{ marginTop: 14, marginBottom: 0 }}>
        <button className="btn" disabled={busy} onClick={save}>Save changes</button>
        <button className="btn primary" disabled={busy || card.card_status === "approved"} onClick={approve}>{card.card_status === "approved" ? "Approved" : "Approve"}</button>
        <span className="sub">Press Save first, then Approve. If you change anything after approving, it goes back to &quot;Waiting for your check&quot;. You still review each message before it is sent, unless you turned on automatic approval.</span>
      </div>
    </div>
  );
}
