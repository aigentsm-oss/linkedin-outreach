import type { ReactNode } from "react";

/** Profile score as a bar with a marker at the score needed to start outreach. */
export function ScoreBar({ score, target }: { score: number | null; target: number }) {
  const s = score ?? 0;
  return (
    <div className="scorebar">
      <div className="track">
        <i style={{ width: `${Math.min(100, s)}%` }} className={score != null && s >= target ? "ok" : ""} />
        <span className="mark" style={{ left: `${target}%` }} title={`${target} needed to start outreach`} />
      </div>
      <div className="scorelabel">
        <b>{score == null ? "Not scored yet" : `${s} out of 100`}</b>
        <span className="muted"> · {target} needed to start outreach</span>
      </div>
    </div>
  );
}

export type StepState = "done" | "doing" | "locked" | "todo";

/** One step in a profile's journey: optimise the profile, then post, then outreach. */
export function Step({ n, title, state, children }: { n: number; title: string; state: StepState; children: ReactNode }) {
  const badge = state === "done" ? "Done" : state === "doing" ? "In progress" : state === "locked" ? "Locked" : "To do";
  return (
    <div className={"step " + state}>
      <div className="stephead">
        <span className="stepnum">{state === "done" ? "✓" : n}</span>
        <b>{title}</b>
        <span className={"pill " + (state === "done" ? "ok" : state === "doing" ? "warn" : "")}>{badge}</span>
      </div>
      <div className="stepbody">{children}</div>
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="stat">
      <div className="statvalue">{value}</div>
      <div className="statlabel">{label}</div>
      {hint ? <div className="muted">{hint}</div> : null}
    </div>
  );
}
