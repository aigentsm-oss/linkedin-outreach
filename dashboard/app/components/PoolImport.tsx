"use client";
import { useState } from "react";
import { useAct } from "./act";

// shortcut: handles plain CSV only (quoted commas ok, no Excel files), export the sheet as CSV first. Upgrade if XLSX upload is wanted.
function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  if (!head) return [];
  const key = head.map((h) => h.trim().toLowerCase().replace(/[^a-z]+/g, "_").replace(/^_|_$/g, ""));
  const alias: Record<string, string> = { full_name: "name", member: "name", member_name: "name", company_name: "company", business: "company", linkedin: "url", linkedin_url: "url", profile_url: "url", linkedin_profile: "url", title: "role", job_title: "role", location: "country", city: "country", profession: "category", classification: "category", industry_category: "category" };
  return body.map((r) => Object.fromEntries(key.map((k, i) => [alias[k] || k, (r[i] || "").trim()])));
}

/** Add people to the shared pool from a CSV the owner exported (BNI roster, search results, any sheet). */
export default function PoolImport() {
  const { run, err, busy, setErr } = useAct();
  const [source, setSource] = useState("bni_roster");
  const [label, setLabel] = useState("");
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [fileName, setFileName] = useState("");
  const [done, setDone] = useState<any>(null);

  async function pick(f?: File) {
    setDone(null); setErr("");
    if (!f) return;
    setFileName(f.name);
    setRows(parseCsv(await f.text()));
  }
  async function send() {
    const j = await run("pool_import", { rows, source, label: label || fileName });
    if (j) { setDone(j); setRows([]); setFileName(""); }
  }

  return (
    <div className="card" style={{ marginBottom: 15 }}>
      <div className="cardtitle">Add people to the pool</div>
      <p className="desc">Export your list as a CSV (BNI chapter roster, search results, or any sheet) with columns like name, company, LinkedIn link, category, country. Anyone already in the pool is skipped.</p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginTop: 8 }}>
        <select className="field" style={{ width: 200 }} value={source} onChange={(e) => setSource(e.target.value)} aria-label="Where this list came from">
          <option value="bni_roster">BNI roster export</option>
          <option value="keyword_search">Search results (Firecrawl, LinkedIn)</option>
          <option value="other">Another sheet</option>
        </select>
        <input className="field" style={{ width: 180 }} placeholder="Batch name (optional)" value={label} onChange={(e) => setLabel(e.target.value)} />
        <input type="file" accept=".csv,text/csv" onChange={(e) => pick(e.target.files?.[0])} aria-label="Choose the CSV file" />
        <button className="btn primary" disabled={busy || !rows.length} onClick={send}>{busy ? "Adding…" : rows.length ? `Add ${rows.length} people` : "Choose a file first"}</button>
      </div>
      {err ? <div className="err">{err}</div> : null}
      {done ? (
        <p className="desc" style={{ marginTop: 10 }}>
          Added <b>{done.added}</b>. Skipped {done.duplicates} already in the pool{done.invalid ? `, ${done.invalid} rows had no usable name or link` : ""}.
          {done.need_linkedin_match ? ` ${done.need_linkedin_match} have no LinkedIn link yet: the machine will find their profile and compare name, company and place before anything is sent.` : ""}
        </p>
      ) : null}
    </div>
  );
}
