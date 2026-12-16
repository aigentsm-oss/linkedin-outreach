"use client";
import { useState } from "react";
import { useAct } from "./act";
import { Tip } from "./bits";
import ActiveSwitch from "./ActiveSwitch";

type P = { slug: string; name: string; active?: boolean; daily_invite_cap: number; weekly_post_target: number; outreach_unlock: number; bni_read: boolean };

/** Settings for one profile only: its daily requests, weekly posts, the score needed to start, and whether it may read BNI Connect. */
export default function ProfileSettings({ p }: { p: P }) {
  const { run, err, busy } = useAct();
  const [v, setV] = useState(p);
  const [saved, setSaved] = useState(false);
  const num = (k: "daily_invite_cap" | "weekly_post_target" | "outreach_unlock", label: string, tip: string, min: number, max: number) => (
    <label className="sub" style={{ flex: "1 1 170px" }}>{label}<Tip text={tip} />
      <input className="field" type="number" min={min} max={max} value={v[k]} onChange={(e) => { setSaved(false); setV({ ...v, [k]: Number(e.target.value) }); }} />
    </label>
  );
  async function save() {
    if (await run("set_profile_limits", { slug: p.slug, daily_invite_cap: v.daily_invite_cap, weekly_post_target: v.weekly_post_target, outreach_unlock: v.outreach_unlock })) setSaved(true);
  }
  return (
    <div className="card" id="settings" style={{ marginBottom: 15 }}>
      <div className="cardtitle">Settings for {p.name}</div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 8 }}>
        {num("daily_invite_cap", "Requests a day", "How many connection requests this profile may send each day. 20 is the safe LinkedIn maximum.", 1, 20)}
        {num("weekly_post_target", "Posts a week", "How many posts the machine aims to write for this profile each week.", 0, 21)}
        {num("outreach_unlock", "Score to start", "The profile strength this profile needs before the machine reaches out to anyone. Lower it to start sooner.", 0, 100)}
      </div>
      <div style={{ marginTop: 10, display: "flex", gap: 10, alignItems: "center" }}>
        <button className="btn primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save settings"}</button>
        {saved ? <span className="sub">Saved</span> : null}
        {err ? <span className="err">{err}</span> : null}
      </div>
      <div className="listrow" style={{ marginTop: 10 }}>
        <div className="grow">
          <div className="name">Active<Tip text="Off pauses this profile: the watcher opens no sign-in window and runs no scan or score for it. The profile and its data stay. This is not delete." /></div>
          <div className="sub">{p.active === false ? "Paused. The watcher skips this profile." : "On. The watcher works on this profile."}</div>
        </div>
        <ActiveSwitch slug={p.slug} name={p.name} active={p.active !== false} />
      </div>
      <div className="listrow" style={{ marginTop: 10 }}>
        <div className="grow">
          <div className="name">Profile strength<Tip text="The watcher opens this profile's own LinkedIn window and scores all 12 parts again: headline, About, featured, banner, photo, role, experience, skills, recommendations, activity, contact. Needs the watcher running and the voice card approved." /></div>
          <div className="sub">Score again if the profile changed or the first score missed parts.</div>
        </div>
        <button className="btn" disabled={busy} onClick={() => run("rescore", { slug: p.slug })}>Check again</button>
      </div>
      <div className="listrow" style={{ marginTop: 10 }}>
        <div className="grow">
          <div className="name">Read BNI Connect<Tip text="Off by default. When on, the machine reads this profile's own BNI connections and runs a few member searches a day, within the caps in Settings. BNI's terms limit automated reading of its member directory, so this is your decision and your account's risk." /></div>
          <div className="sub">{p.bni_read ? "On: reads BNI within the daily caps." : "Off."}</div>
        </div>
        <button className={"toggle" + (p.bni_read ? " on" : "")} role="switch" aria-checked={p.bni_read} aria-label={`Read BNI Connect for ${p.name}`} disabled={busy} onClick={() => run("set_bni_read", { slug: p.slug, on: !p.bni_read })} />
      </div>
    </div>
  );
}
