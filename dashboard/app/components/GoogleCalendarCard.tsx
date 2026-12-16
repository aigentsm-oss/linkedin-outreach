"use client";
import { useAct } from "./act";
import { Pill } from "./bits";
import { askConfirm } from "./dialog";

type Status = { configured: boolean; connected: boolean; email: string };

/** One Google Calendar per profile: the profile's owner signs in with their own Google account once. Meetings are booked on that calendar only. */
export default function GoogleCalendarCard({ slug, name, status }: { slug: string; name: string; status: Status }) {
  const { run, err, busy } = useAct();
  return (
    <div className="card" style={{ marginTop: 15 }}>
      <div className="cardtitle">Google Calendar for {name} <Pill tone={status.connected ? "green" : ""}>{status.connected ? "Connected" : "Not connected"}</Pill></div>
      <div className="sub" style={{ marginBottom: 10 }}>
        {status.connected
          ? `Meetings booked for ${name} go on ${status.email || "their Google"} calendar, with a Google Meet link. ${name} gets Google's own reminders. The link goes to the prospect in a LinkedIn message that you send. Other profiles cannot see this calendar.`
          : `${name} signs in with their own Google account once. After that, "Book meeting" in a conversation puts the call on their calendar with a Google Meet link.`}
      </div>
      {!status.configured ? <div className="err">Google is not set up on the server yet (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET).</div> : null}
      <div className="toolbar" style={{ margin: 0 }}>
        {status.configured ? <a className="btn primary" href={`/api/google/start?slug=${slug}`}>{status.connected ? "Connect a different Google account" : "Connect Google Calendar"}</a> : null}
        {status.connected ? <button className="btn" disabled={busy} onClick={async () => { if (await askConfirm(`Disconnect ${name}'s Google Calendar?`, "Meetings already booked stay on the calendar.", "Disconnect", true)) run("gcal_disconnect", { slug }); }}>Disconnect</button> : null}
      </div>
      {err ? <div className="err">{err}</div> : null}
    </div>
  );
}
