"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

/** Owner switch: while ON, what Claude queues is approved automatically after all server checks pass. */
export default function AutoApprove({ on }: { on: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function flip() {
    setBusy(true);
    await fetch("/api/ui", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "set_auto_approve", on: !on }) });
    router.refresh();
    setBusy(false);
  }
  return (
    <div className={"callout " + (on ? "ok" : "warn")}>
      <div className="calloutnum">{on ? "ON" : "OFF"}</div>
      <div className="grow">
        <div className="calloutTitle">{on ? "The machine approves its own work" : "Everything waits for your OK"}</div>
        <div className="muted">{on ? "Its posts and messages go out after its safety checks pass: no repeats, no blanks, daily limits kept. Replies to people are always yours to write. Turn this off any time." : "Turn this on and the machine approves its own posts and messages after its safety checks. Replies to people stay yours to write."}</div>
      </div>
      <button className={"btn big " + (on ? "" : "primary")} disabled={busy} onClick={flip}>{on ? "Turn off" : "Turn on"}</button>
    </div>
  );
}
