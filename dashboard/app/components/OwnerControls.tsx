"use client";
import { useState } from "react";
import { useAct } from "./act";

type Limits = { new_per_day: number; search_cap: number; low_water_mark: number; bni_open_cap: number; bni_search_cap: number; replies_on: boolean };
type Sender = { slug: string; name: string; daily_invite_cap: number; weekly_post_target: number; bni_read: boolean };

function Num({ label, hint, value, min, max, onChange }: { label: string; hint: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="listrow">
      <div className="grow"><div className="name">{label}</div><div className="sub">{hint}</div></div>
      <input className="field" style={{ width: 84 }} type="number" min={min} max={max} value={value} aria-label={label} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

/** The owner's real controls: daily numbers, replies on/off, and per-sender limits. Every value is checked again on the server. */
export default function OwnerControls({ limits, senders }: { limits: Limits; senders: Sender[] }) {
  const { run, err, busy } = useAct();
  const [l, setL] = useState(limits);
  const [rows, setRows] = useState(senders);
  const [saved, setSaved] = useState("");
  const set = (k: keyof Limits) => (n: number) => setL({ ...l, [k]: n });

  async function saveAll() {
    setSaved("");
    const a = await run("set_limits", { new_per_day: l.new_per_day, search_cap: l.search_cap, low_water_mark: l.low_water_mark, bni_open_cap: l.bni_open_cap, bni_search_cap: l.bni_search_cap, replies_on: l.replies_on });
    if (!a) return;
    for (const s of rows) if (!(await run("set_profile_limits", { slug: s.slug, daily_invite_cap: s.daily_invite_cap, weekly_post_target: s.weekly_post_target }))) return;
    setSaved("Saved");
  }
  const edit = (slug: string, patch: Partial<Sender>) => setRows(rows.map((r) => (r.slug === slug ? { ...r, ...patch } : r)));

  return (
    <div className="card" style={{ marginBottom: 15 }}>
      <div className="cardtitle">Owner controls</div>
      <p className="desc">You are the owner of this workspace. Only you can change these, and each one is held inside a safe range.</p>
      <Num label="New people per profile, per day" hint="How many people each profile picks every day (1 to 20)." value={l.new_per_day} min={1} max={20} onChange={set("new_per_day")} />
      <Num label="Searches per profile, per day" hint="How many LinkedIn search results each profile may read a day (1 to 100)." value={l.search_cap} min={1} max={100} onChange={set("search_cap")} />
      <Num label="Warn when the pool is low" hint="Shows a warning when fewer people than this are waiting (5 to 1000)." value={l.low_water_mark} min={5} max={1000} onChange={set("low_water_mark")} />
      <div className="listrow">
        <div className="grow"><div className="name">Send saved replies</div><div className="sub">{l.replies_on ? "On: a reply you save is sent by the machine." : "Off: nothing is sent. You can still write replies and they wait."}</div></div>
        <button className={"toggle" + (l.replies_on ? " on" : "")} role="switch" aria-checked={l.replies_on} aria-label="Send saved replies" onClick={() => setL({ ...l, replies_on: !l.replies_on })} />
      </div>

      <div className="cardtitle" style={{ marginTop: 16 }}>Each profile</div>
      {rows.map((s) => (
        <div className="listrow" key={s.slug} style={{ flexWrap: "wrap" }}>
          <div className="grow"><div className="name">{s.name}</div></div>
          <label className="sub">Invites a day (1–20)
            <input className="field" style={{ width: 76, marginLeft: 8 }} type="number" min={1} max={20} value={s.daily_invite_cap} onChange={(e) => edit(s.slug, { daily_invite_cap: Number(e.target.value) })} />
          </label>
          <label className="sub">Posts a week (0–21)
            <input className="field" style={{ width: 76, marginLeft: 8 }} type="number" min={0} max={21} value={s.weekly_post_target} onChange={(e) => edit(s.slug, { weekly_post_target: Number(e.target.value) })} />
          </label>
        </div>
      ))}
      <div style={{ marginTop: 12, display: "flex", gap: 10, alignItems: "center" }}>
        <button className="btn primary" disabled={busy} onClick={saveAll}>{busy ? "Saving…" : "Save controls"}</button>
        {saved ? <span className="sub">{saved}</span> : null}
        {err ? <span className="err">{err}</span> : null}
      </div>

      <div className="cardtitle" style={{ marginTop: 18 }}>Reading BNI Connect (off unless you turn it on)</div>
      <p className="desc">Turn it on only for a profile whose BNI session you signed in yourself. The machine then reads that profile&apos;s own connections and runs a few member searches a day, one profile at a time, within the caps below. BNI&apos;s terms limit automated reading of its member directory, so this is your decision and your account&apos;s risk.</p>
      <Num label="Profiles opened per day" hint="Per profile (1 to 60)." value={l.bni_open_cap} min={1} max={60} onChange={set("bni_open_cap")} />
      <Num label="Searches per day" hint="Per profile (1 to 30)." value={l.bni_search_cap} min={1} max={30} onChange={set("bni_search_cap")} />
      {senders.map((s) => <BniSwitch key={s.slug} s={s} />)}
    </div>
  );
}

function BniSwitch({ s }: { s: Sender }) {
  const { run, err, busy } = useAct();
  return (
    <div className="listrow">
      <div className="grow"><div className="name">{s.name}</div><div className="sub">{s.bni_read ? "On: reads BNI within the caps." : "Off."}</div></div>
      <button className={"toggle" + (s.bni_read ? " on" : "")} role="switch" aria-checked={s.bni_read} aria-label={`Read BNI Connect for ${s.name}`} disabled={busy} onClick={() => run("set_bni_read", { slug: s.slug, on: !s.bni_read })} />
      {err ? <span className="err"> {err}</span> : null}
    </div>
  );
}
