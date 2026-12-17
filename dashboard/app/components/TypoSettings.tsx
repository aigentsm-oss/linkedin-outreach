"use client";
import { useAct } from "./act";
import { Tip } from "./bits";

type T = { on: boolean; invite: boolean; dm1: boolean; followup: boolean; every: number };
const EVERY = [20, 30, 40, 50, 60, 70];

/** Owner switch for the typo engine. Off by default. Each workflow has its own switch; replies, posts, profile text and comments are never touched. */
export default function TypoSettings({ t }: { t: T }) {
  const { run, err, busy } = useAct();
  const set = (patch: Partial<T>) => run("set_typos", patch);
  const row = (label: string, key: "invite" | "dm1" | "followup") => (
    <div className="listrow">
      <div className="grow"><div className="name">{label}</div></div>
      <button className={"toggle" + (t[key] ? " on" : "")} role="switch" aria-checked={t[key]} aria-label={label} disabled={busy || !t.on} onClick={() => set({ [key]: !t[key] })} />
    </div>
  );
  return (
    <div className="card" style={{ marginBottom: 15 }}>
      <div className="cardtitle">Occasional typos<Tip text="When on, a few small spelling slips are added to the workflows you tick below, after the message is written. Names, links, emails, numbers and blanks are never changed, and a no, a stop request or anything about price or legal terms is left alone. A person must still approve the final text, and you can see exactly what changed on the approval card." /></div>
      <div className="listrow">
        <div className="grow"><div className="name">Typo engine: {t.on ? "on" : "off"}</div><div className="sub">Off until you turn it on. Only you can change this.</div></div>
        <button className={"toggle" + (t.on ? " on" : "")} role="switch" aria-checked={t.on} aria-label="Typo engine" disabled={busy} onClick={() => set({ on: !t.on })} />
      </div>
      {row("Connection notes", "invite")}
      {row("First messages", "dm1")}
      {row("Follow-ups", "followup")}
      <div className="listrow">
        <div className="grow"><div className="name">One mistake about every</div></div>
        <select className="field" style={{ width: "auto" }} value={t.every} disabled={busy || !t.on} aria-label="Words per mistake" onChange={(e) => set({ every: Number(e.target.value) })}>
          {EVERY.map((n) => <option key={n} value={n}>{n} words</option>)}
        </select>
      </div>
      {err ? <div className="err">{err}</div> : null}
    </div>
  );
}
