"use client";
import { useState } from "react";
import { useAct } from "./act";
import { Tip } from "./bits";

type Limits = { new_per_day: number; search_cap: number; low_water_mark: number; bni_open_cap: number; bni_search_cap: number };

function Num({ label, tip, value, min, max, onChange }: { label: string; tip: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="listrow">
      <div className="grow"><div className="name">{label}<Tip text={tip} /></div></div>
      <input className="field" style={{ width: 84 }} type="number" min={min} max={max} value={value} aria-label={label} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

/** Workspace-wide daily numbers. Per-profile limits live on each profile's own page. Every value is checked again on the server. */
export default function OwnerControls({ limits }: { limits: Limits }) {
  const { run, err, busy } = useAct();
  const [l, setL] = useState(limits);
  const [saved, setSaved] = useState(false);
  const set = (k: keyof Limits) => (n: number) => { setSaved(false); setL({ ...l, [k]: n }); };
  return (
    <div className="card" style={{ marginBottom: 15 }}>
      <div className="cardtitle">Daily numbers for every profile</div>
      <Num label="New people per profile, per day" tip="How many people each profile picks every day (1 to 20)." value={l.new_per_day} min={1} max={20} onChange={set("new_per_day")} />
      <Num label="Searches per profile, per day" tip="How many LinkedIn search results each profile may read a day (1 to 100)." value={l.search_cap} min={1} max={100} onChange={set("search_cap")} />
      <Num label="Warn when the pool is low" tip="Shows a warning when fewer people than this are waiting (5 to 1000)." value={l.low_water_mark} min={5} max={1000} onChange={set("low_water_mark")} />
      <Num label="BNI profiles opened per day" tip="Only used for profiles where you switched on Read BNI Connect (1 to 60). Set per profile on its own page." value={l.bni_open_cap} min={1} max={60} onChange={set("bni_open_cap")} />
      <Num label="BNI searches per day" tip="Only used for profiles where you switched on Read BNI Connect (1 to 30)." value={l.bni_search_cap} min={1} max={30} onChange={set("bni_search_cap")} />
      <div style={{ marginTop: 12, display: "flex", gap: 10, alignItems: "center" }}>
        <button className="btn primary" disabled={busy} onClick={async () => { if (await run("set_limits", l)) setSaved(true); }}>{busy ? "Saving…" : "Save"}</button>
        {saved ? <span className="sub">Saved</span> : null}
        {err ? <span className="err">{err}</span> : null}
      </div>
    </div>
  );
}
