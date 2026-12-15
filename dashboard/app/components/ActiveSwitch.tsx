"use client";
import { useAct } from "./act";

/** Power switch for one profile. Off: the watcher skips it (no sign-in window, scan or score). Nothing is deleted. */
export default function ActiveSwitch({ slug, name, active }: { slug: string; name: string; active: boolean }) {
  const { run, busy } = useAct();
  return (
    <button
      className={"toggle" + (active ? " on" : "")}
      role="switch"
      aria-checked={active}
      aria-label={`${active ? "Pause" : "Activate"} ${name}`}
      title={active ? "Active. Click to pause this profile." : "Paused. The watcher skips this profile. Click to activate."}
      disabled={busy}
      onClick={() => run("set_profile_active", { slug, active: !active })}
    />
  );
}
