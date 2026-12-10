// Copies your REAL data from the live database into a local throwaway database, so the dashboard can be shown with
// real profiles, BNI details and prospects. It only READS the live database (read-only transaction, always rolled back).
// The target must be a local pglite folder. The copy stays on this PC and is git-ignored (*.pglite).
//
//   $env:SOURCE_DATABASE_URL = "<live connection string>"   (never printed by this script)
//   $env:DATABASE_URL = "pglite:./.real-copy.pglite"
//   node scripts/pull-real-data.mjs
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const die = (m) => { console.error(m); process.exit(1); };
const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = process.env.SOURCE_DATABASE_URL;
if (!SRC) die("Set SOURCE_DATABASE_URL to the live connection string first.");
if (!String(process.env.DATABASE_URL || "").startsWith("pglite:")) die("Refusing to run: DATABASE_URL must be a local pglite: folder. This script only writes locally.");
if (SRC.startsWith("pglite:")) die("SOURCE_DATABASE_URL must be the live Postgres, not a local folder.");

const pg = createRequire(path.join(here, "..", "dashboard", "package.json"))("pg");
const { query, migrate } = await import("../dashboard/lib/db.mjs");
await migrate();

const u = new URL(SRC);
u.searchParams.delete("sslmode");
const local = ["localhost", "127.0.0.1"].includes(u.hostname);
const pool = new pg.Pool({ connectionString: u.toString(), max: 1, ssl: local ? false : { rejectUnauthorized: false } });
const client = await pool.connect();

// Parents before children so foreign keys hold.
const TABLES = ["profiles", "company_owners", "prospects", "profile_audits", "profile_versions", "drafts", "posts", "engagements", "events", "profile_stats", "settings"];

const arr = (a) => "{" + a.map((x) => '"' + String(x).replace(/(["\\])/g, "\\$1") + '"').join(",") + "}";
const conv = (v, type) => {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString();
  if (type === "json" || type === "jsonb") return JSON.stringify(v);
  if (type === "ARRAY") return arr(v);
  return v;
};

try {
  for (const t of TABLES) {
    await client.query("BEGIN READ ONLY");
    let rows = [];
    try { rows = (await client.query(`SELECT * FROM ${t}`)).rows; }
    catch (e) { console.log(`${t}: not in the live database yet (${e.code || "error"})`); await client.query("ROLLBACK"); continue; }
    await client.query("ROLLBACK");
    const cols = await query("SELECT column_name, data_type FROM information_schema.columns WHERE table_schema='public' AND table_name=$1", [t]);
    const types = Object.fromEntries(cols.map((c) => [c.column_name, c.data_type]));
    let n = 0;
    for (const r of rows) {
      const keys = Object.keys(r).filter((k) => k in types);
      await query(`INSERT INTO ${t} (${keys.join(",")}) VALUES (${keys.map((_, i) => "$" + (i + 1)).join(",")}) ON CONFLICT DO NOTHING`, keys.map((k) => conv(r[k], types[k])));
      n++;
    }
    if ("id" in types && n) await query(`SELECT setval(pg_get_serial_sequence('${t}','id'), (SELECT max(id) FROM ${t}))`);
    console.log(`${t}: ${n} rows copied`);
  }
  console.log("Done. Nothing was written to the live database.");
} finally {
  client.release();
  await pool.end();
}
