import { requireSession } from "../../lib/guard";
import { PHASES, DEADLINE, phaseProgress } from "../../lib/progress.mjs";
import Nav from "../components/Nav";

export const dynamic = "force-dynamic";

const LABEL: Record<string, string> = { todo: "Not started", building: "Building", tested: "Tested", live: "Live" };

export default function Progress() {
  requireSession();
  const total = Math.round(PHASES.reduce((a, p) => a + phaseProgress(p), 0) / PHASES.length);
  const left = Math.max(0, Math.ceil((new Date(DEADLINE).getTime() - Date.now()) / 86400000));
  return (
    <>
      <Nav />
      <main>
        <h1>Build progress</h1>
        <p className="lead">{total}% done overall. Deadline {DEADLINE}, {left} day{left === 1 ? "" : "s"} left. An item shows Tested only after its tests pass.</p>
        <div className="card">
          <div className="bar"><i className={total >= 100 ? "ok" : ""} style={{ width: `${total}%` }} /></div>
        </div>
        {PHASES.map((p) => {
          const pct = phaseProgress(p);
          return (
            <div className="card" key={p.id}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                <b>Phase {p.id}: {p.title}</b><span className="muted">{pct}%</span>
              </div>
              <div className="bar" style={{ margin: "8px 0 10px" }}><i className={pct >= 90 ? "ok" : ""} style={{ width: `${pct}%` }} /></div>
              {p.items.map((i) => (
                <div key={i.text} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "5px 0", borderTop: "1px solid var(--line)" }}>
                  <span>{i.text}</span><span className={`pill ${i.state === "tested" || i.state === "live" ? "ok" : ""}`}>{LABEL[i.state]}</span>
                </div>
              ))}
            </div>
          );
        })}
      </main>
    </>
  );
}
