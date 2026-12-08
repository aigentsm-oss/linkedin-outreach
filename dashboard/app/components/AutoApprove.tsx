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
        <div className="calloutTitle">Auto-approve: {on ? "Claude's posts, comments and messages are approved as they are queued" : "everything waits for your click"}</div>
        <div className="muted">Every check still runs first (humanizer score, duplicates, limits, no placeholders). Sending connection notes and messages stays manual. Switch it off any time.</div>
      </div>
      <button className={"btn big " + (on ? "" : "primary")} disabled={busy} onClick={flip}>{on ? "Turn off" : "Turn on"}</button>
    </div>
  );
}
