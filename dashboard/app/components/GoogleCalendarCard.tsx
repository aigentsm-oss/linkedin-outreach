"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAct } from "./act";
import { Pill } from "./bits";
import { askConfirm } from "./dialog";

type Status = { configured: boolean; connected: boolean; email: string; pending: boolean };

/** One Google Calendar per profile: the profile's owner signs in with their own Google account once. Meetings are booked on that calendar only. */
export default function GoogleCalendarCard({ slug, name, status }: { slug: string; name: string; status: Status }) {
  const { run, err, busy } = useAct();
  const router = useRouter();
  // While the sign-in window is open, look again every few seconds so the card turns to Connected by itself.
  const [slow, setSlow] = useState(false); // no window after 15 seconds: offer the same-browser link
  useEffect(() => {
    if (!status.pending) { setSlow(false); return; }
    const t = setInterval(() => router.refresh(), 2000), s = setTimeout(() => setSlow(true), 15000);
    return () => { clearInterval(t); clearTimeout(s); };
  }, [status.pending, router]);
  return (
    <div className="card" style={{ marginTop: 15 }}>
      <div className="cardtitle">Google Calendar for {name} <Pill tone={status.connected ? "green" : ""}>{status.connected ? "Connected" : "Not connected"}</Pill></div>
      <div className="sub" style={{ marginBottom: 10 }}>
        {status.connected
          ? `Meetings booked for ${name} go on ${status.email || "their Google"} calendar, with a Google Meet link. ${name} gets Google's own reminders. The link goes to the prospect in a LinkedIn message that you send. Other profiles cannot see this calendar.`
          : `${name} signs in with their own Google account once. After that, "Book meeting" in a conversation puts the call on their calendar with a Google Meet link.`}
      </div>
      {!status.configured ? <div className="err">Google is not set up on the server yet (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET).</div> : null}
      {status.pending ? <div className="sub" style={{ marginBottom: 10 }}>A Google window for {name} opens on its own. Sign in there and allow the calendar: this turns to Connected by itself. Close the window to cancel.{slow ? <> No window? <a href={`/api/google/start?slug=${slug}`}>Sign in in this browser instead</a>.</> : null}</div> : null}
      <div className="toolbar" style={{ margin: 0 }}>
        {status.configured ? <button className="btn primary" disabled={busy || status.pending} onClick={() => run("gcal_connect", { slug })}>{status.pending ? "Waiting for Google sign-in..." : status.connected ? "Connect a different Google account" : "Connect Google Calendar"}</button> : null}
        {status.connected ? <button className="btn" disabled={busy} onClick={async () => { if (await askConfirm(`Disconnect ${name}'s Google Calendar?`, "Meetings already booked stay on the calendar.", "Disconnect", true)) run("gcal_disconnect", { slug }); }}>Disconnect</button> : null}
      </div>
      {err ? <div className="err">{err}</div> : null}
    </div>
  );
}
