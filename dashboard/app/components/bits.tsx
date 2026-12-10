import type { ReactNode } from "react";

/** A number with a plain label under it. */
export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="stat">
      <div className="statvalue">{value}</div>
      <div className="statlabel">{label}</div>
      {hint ? <div className="muted">{hint}</div> : null}
    </div>
  );
}

/** Profile strength as a bar, with a marker where outreach starts. */
export function ScoreBar({ score, target }: { score: number | null; target: number }) {
  const s = score ?? 0;
  return (
    <div className="scorebar">
      <div className="track">
        <i style={{ width: `${Math.min(100, s)}%` }} className={score != null && s >= target ? "ok" : ""} />
        <span className="mark" style={{ left: `${target}%` }} title={`${target} points are needed to start outreach`} />
      </div>
      <div className="scorelabel">
        <b>{score == null ? "Not checked yet" : `${s} of 100 points`}</b>
        <span className="muted"> and {target} are needed to start reaching out</span>
      </div>
    </div>
  );
}

/** A small line of stations for one person: how far they have got. */
export function MiniLine({ steps }: { steps: { label: string; lit: boolean }[] }) {
  return (
    <div className="line" style={{ gridTemplateColumns: `repeat(${steps.length}, 1fr)`, padding: "20px 8px 12px" }} role="list">
      {steps.map((s) => (
        <div key={s.label} role="listitem" className={"station" + (s.lit ? " lit" : "")}>
          <div className="node" style={{ width: 28, height: 28, borderWidth: 3, fontSize: 14 }}>{s.lit ? "✓" : ""}</div>
          <b style={{ fontSize: 14 }}>{s.label}</b>
        </div>
      ))}
    </div>
  );
}
