"use client";
import { useState } from "react";
import { callUi } from "./act";

/** Book a Google Meet on this profile's own calendar for this person. You get the line to send on LinkedIn; nothing is sent from here. */
export default function BookMeeting({ leadId }: { leadId: number }) {
  const [start, setStart] = useState("");
  const [minutes, setMinutes] = useState(30);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<{ text: string; event_url: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function book() {
    setBusy(true); setErr(""); setDone(null);
    try { setDone(await callUi("book_meeting", { prospect_id: leadId, start, minutes })); }
    catch (e: any) { setErr(e.message); }
    setBusy(false);
  }

  return (
    <div className="composer" style={{ marginTop: 10 }}>
      <div className="sub" style={{ marginBottom: 8 }}>Book a meeting (Google Meet on this profile&apos;s calendar, in this profile&apos;s time zone)</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <input className="field" style={{ width: "auto" }} type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} aria-label="Meeting date and time" />
        <select className="field" style={{ width: "auto" }} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} aria-label="Length">
          {[15, 30, 45, 60].map((m) => <option key={m} value={m}>{m} minutes</option>)}
        </select>
        <button className="btn primary" disabled={busy || !start} onClick={book}>{busy ? "Booking…" : "Book meeting"}</button>
      </div>
      {err ? <div className="err">{err}</div> : null}
      {done ? (
        <div style={{ marginTop: 10 }}>
          <div className="sub">Booked. Paste this into your reply on LinkedIn (the prospect is not emailed):</div>
          <textarea className="field" rows={2} readOnly value={done.text} aria-label="Message with the meeting link" />
          <div className="toolbar" style={{ margin: "6px 0 0" }}>
            <button className="btn" onClick={async () => { try { await navigator.clipboard.writeText(done.text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch {} }}>{copied ? "Copied" : "Copy the message"}</button>
            {done.event_url ? <a className="btn" href={done.event_url} target="_blank" rel="noreferrer noopener">Open in Google Calendar</a> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
