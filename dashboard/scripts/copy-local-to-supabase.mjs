// One-off: copy every row from the local PGlite folder into a hosted Postgres (DATABASE_URL).
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
const SRC = process.env.SRC_DIR, DST = process.env.DATABASE_URL;
const local = new PGlite(SRC);
const u = new URL(DST); u.searchParams.delete("sslmode");
const pool = new pg.Pool({ connectionString: u.toString(), max: 1, ssl: { rejectUnauthorized: false } });
const order = ["profiles","profile_audits","profile_versions","prospects","company_owners","drafts","posts","engagements","events","settings"];
for (const t of order) {
  const rows = (await local.query(`SELECT * FROM ${t}`)).rows;
  const types = Object.fromEntries((await pool.query("SELECT column_name, data_type FROM information_schema.columns WHERE table_name=$1", [t])).rows.map(r => [r.column_name, r.data_type]));
  await pool.query(`DELETE FROM ${t}`);
  for (const r of rows) {
    const cols = Object.keys(r);
    const vals = cols.map(c => (types[c] === "jsonb" || types[c] === "json") && r[c] !== null ? JSON.stringify(r[c]) : r[c]);
    await pool.query(`INSERT INTO ${t} (${cols.join(",")}) VALUES (${cols.map((_, i) => "$" + (i + 1)).join(",")})`, vals);
  }
  if (types.id === "integer") await pool.query(`SELECT setval(pg_get_serial_sequence('${t}','id'), COALESCE((SELECT max(id) FROM ${t}),0)+1, false)`);
  console.log(t, rows.length);
}
await pool.end(); await local.close();
