"use client";
import { useAct } from "./act";
import { Tip } from "./bits";

/** Replies: Automatic (saving a reply sends it on LinkedIn) or Manual (a saved reply waits and you send it yourself). You always write the words. */
export default function ReplyModeToggle({ auto }: { auto: boolean }) {
  const { run, err, busy } = useAct();
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <span className="sub" style={{ margin: 0 }}>Replies: <b>{auto ? "Automatic" : "Manual"}</b></span>
      <Tip text="Automatic: the moment you save a reply, the machine sends it on LinkedIn. Manual: a saved reply waits and is not sent; you send it yourself. You always write the words." />
      <button className={"toggle" + (auto ? " on" : "")} role="switch" aria-checked={auto} aria-label="Send saved replies automatically" disabled={busy} onClick={() => run("set_limits", { replies_on: !auto })} />
      {err ? <span className="err">{err}</span> : null}
    </span>
  );
}
