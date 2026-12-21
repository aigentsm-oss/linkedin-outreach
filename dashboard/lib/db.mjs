// One query function for the whole app.
//   DATABASE_URL=postgres://...   -> Supabase or any Postgres via pg (Neon hosts use Neon's HTTP driver)
//   DATABASE_URL unset or "pglite:" -> in-process Postgres (local dev and tests)
import { SCHEMA } from "./schema.mjs";

// Next.js can bundle each route separately; keep one connection per process.
const G = (globalThis.__fleetDb ||= { q: null, migrated: false });

function statements(sql) {
  return sql
    .split(/;\s*\n/)
    .map((s) => s.trim())
    .filter((s) => s.split("\n").some((l) => l.trim() && !l.trim().startsWith("--")));
}

// Several queries can arrive at once on a cold start (a page and its layout). Without this guard each one opened its own
// database on the same folder, and the second one aborted inside PGlite's initdb. Everyone now waits for one connection.
async function connect() {
  if (G.q) return G.q;
  return (G.connecting ||= open().catch((e) => { G.connecting = null; throw e; }));
}

async function open() {
  if (G.q) return G.q;
  const url = process.env.DATABASE_URL;
  if (url && !url.startsWith("pglite:")) {
    if (/\.neon\.tech/.test(url)) {
      const { neon } = await import("@neondatabase/serverless");
      const sql = neon(url);
      G.q = async (text, params = []) => await sql.query(text, params);
    } else {
      // Supabase and any other Postgres: standard driver. On Vercel use Supabase's
      // transaction pooler string (port 6543); a few connections per instance let one page's queries run side by side.
      const pg = (await import("pg")).default;
      const u = new URL(url);
      u.searchParams.delete("sslmode"); // pg would read sslmode=require as verify-full; set ssl explicitly below
      const ca = process.env.DATABASE_CA;
      const local = ["localhost", "127.0.0.1"].includes(u.hostname);
      const pool = new pg.Pool({
        connectionString: u.toString(),
        max: Number(process.env.DATABASE_POOL_MAX) || 10, // a page and its layout ask about 40 things at once; 4 connections made them queue in rounds, each round a full trip to the database
        idleTimeoutMillis: 60000, // a new connection costs several trips (TCP, TLS, login): keep warm ones for a minute
        // DATABASE_CA (PEM) turns on full certificate verification. Without it the link is encrypted
        // but the server certificate is not verified: set DATABASE_CA for production.
        ssl: local ? false : ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false },
      });
      G.q = async (text, params = []) => (await pool.query(text, params)).rows;
    }
  } else {
    const { PGlite } = await import("@electric-sql/pglite");
    const dir = url ? url.slice("pglite:".length) : "";
    const db = dir ? new PGlite(dir) : new PGlite();
    G.q = async (text, params = []) => (await db.query(text, params)).rows;
  }
  return G.q;
}

export async function migrate() {
  const q = await connect();
  for (const s of statements(SCHEMA)) await q(s);
  G.migrated = true;
}

// Identical SELECTs that are in flight at the same moment share one round trip (a page and its layout both read the same profile and switches).
// Each caller gets its own copy of the rows, and the entry goes away the moment the answer arrives, so nothing is ever served stale.
const flying = new Map();

export async function query(text, params = []) {
  if (/^\s*select\b/i.test(text)) {
    const key = text + "\u0000" + JSON.stringify(params);
    let p = flying.get(key);
    if (!p) { p = run(text, params).finally(() => flying.delete(key)); flying.set(key, p); }
    return (await p).map((r) => ({ ...r }));
  }
  return run(text, params);
}

async function run(text, params) {
  const q = await connect();
  // Local engines migrate lazily. On a hosted database, run `npm run migrate` at deploy time:
  // concurrent cold starts racing CREATE TABLE is not something to leave to chance.
  const local = !process.env.DATABASE_URL || process.env.DATABASE_URL.startsWith("pglite:");
  if (local && !G.migrated) await (G.migrating ||= migrate().finally(() => { G.migrating = null; }));
  return q(text, params);
}

/** Test helper: drop everything and start clean. */
export async function resetForTests() {
  const q = await connect();
  await q("DROP SCHEMA public CASCADE");
  await q("CREATE SCHEMA public");
  G.migrated = false;
  await migrate();
}
