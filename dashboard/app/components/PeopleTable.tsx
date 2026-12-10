"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Avatar, StatusPill, PERSON_STATUS, fmtDate } from "./bits";

export type PersonRow = { id: number; name: string; role: string; company: string; country: string; industry: string; status: string; profile: string | null; last_at: string | null; meeting_at: string | null };
const WAITING = "Not picked yet";

/** Search and filter the people list in the browser. */
export default function PeopleTable({ rows, profiles }: { rows: PersonRow[]; profiles: string[] }) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [who, setWho] = useState("");
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter((r) => (!who || (r.profile || WAITING) === who) && (!status || r.status === status) && (!s || [r.name, r.role, r.company, r.country, r.industry].join(" ").toLowerCase().includes(s)));
  }, [rows, q, status, who]);
  return (
    <>
      {profiles.length > 1 && (
        <div className="profilebox">
          <div><b>Profile</b><div className="desc">Choose whose people you want to see.</div></div>
          <div className="switch">
            <button className={who === "" ? "on" : ""} onClick={() => setWho("")}>Everyone</button>
            {profiles.map((p) => <button key={p} className={who === p ? "on" : ""} onClick={() => setWho(p)}>{p}</button>)}
          </div>
        </div>
      )}
      <div className="card">
        <div className="toolbar">
          <input className="field search" placeholder="Search name, role, company or country" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people" />
          <select className="field" style={{ width: "auto" }} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
            <option value="">All statuses</option>
            {Object.entries(PERSON_STATUS).map(([k, v]) => <option key={k} value={k}>{v.text}</option>)}
          </select>
          <span className="sub">{shown.length} of {rows.length}</span>
        </div>
        <div className="tablewrap">
          <table className="table">
            <thead><tr><th>PERSON</th><th>PROFILE</th><th>FIELD</th><th>STATUS</th><th>LAST ACTIVITY</th><th /></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id}>
                  <td><div className="personcell"><Avatar name={r.name} small /><div><b>{r.name || "Unnamed"}</b><div className="sub">{[r.role, r.company].filter(Boolean).join(" at ") || "No details"}</div></div></div></td>
                  <td>{r.profile || <span className="muted">{WAITING}</span>}</td>
                  <td>{[r.industry, r.country].filter(Boolean).join(", ") || "Not set"}</td>
                  <td><StatusPill status={r.status} />{r.meeting_at ? <> <span className="pill amber">Meeting</span></> : null}</td>
                  <td suppressHydrationWarning>{fmtDate(r.last_at)}</td>
                  <td><Link className="btn" href={`/inbox?lead=${r.id}`}>View</Link></td>
                </tr>
              ))}
              {shown.length === 0 && <tr><td colSpan={6} className="empty">No people match. People appear here once a profile is ready to reach out.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
