"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

/** Call the signed-in owner's door. Throws the server's plain message on failure. */
export async function callUi(action: string, payload: Record<string, unknown> = {}) {
  const r = await fetch("/api/ui", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, ...payload }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Something went wrong");
  return j;
}

/** One button's worth of state: run an action, refresh the page, show the error next to the button. */
export function useAct() {
  const router = useRouter();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(action: string, payload: Record<string, unknown> = {}) {
    setBusy(true); setErr("");
    try { const j = await callUi(action, payload); router.refresh(); setBusy(false); return j; }
    catch (e: any) { setErr(e.message); setBusy(false); }
  }
  return { run, err, busy, setBusy, setErr, router };
}
