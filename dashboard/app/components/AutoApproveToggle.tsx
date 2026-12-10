"use client";
import { useAct } from "./act";

/** The one switch that changes how much the machine does on its own. */
export default function AutoApproveToggle({ on }: { on: boolean }) {
  const { run, err, busy } = useAct();
  return (
    <>
      <button className={"toggle" + (on ? " on" : "")} role="switch" aria-checked={on} aria-label="Let the machine approve its own work" disabled={busy} onClick={() => run("set_auto_approve", { on: !on })} />
      {err ? <span className="err"> {err}</span> : null}
    </>
  );
}
