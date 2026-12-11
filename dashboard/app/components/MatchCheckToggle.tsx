"use client";
import { useAct } from "./act";

/** Name/company match check: on by default, the owner can switch it off. */
export default function MatchCheckToggle({ on }: { on: boolean }) {
  const { run, err, busy } = useAct();
  return (
    <>
      <button
        className={"toggle" + (on ? " on" : "")}
        role="switch"
        aria-checked={on}
        aria-label="Require the name and company match check"
        disabled={busy}
        onClick={() => run("set_match_check", { on: !on })}
      />
      {err ? <span className="err"> {err}</span> : null}
    </>
  );
}
