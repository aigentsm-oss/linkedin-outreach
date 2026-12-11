"use client";
import { useAct } from "./act";

/** Follow-ups: manual (owner approves each one) or automatic (machine approves them). */
export default function FollowupModeToggle({ mode }: { mode: "manual" | "auto" }) {
  const { run, err, busy } = useAct();
  const auto = mode === "auto";
  return (
    <>
      <button
        className={"toggle" + (auto ? " on" : "")}
        role="switch"
        aria-checked={auto}
        aria-label="Send follow-ups automatically"
        disabled={busy}
        onClick={() => run("set_followup_mode", { mode: auto ? "manual" : "auto" })}
      />
      {err ? <span className="err"> {err}</span> : null}
    </>
  );
}
