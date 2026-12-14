// One persistent browser per sender, so five LinkedIn/BNI logins never mix.
// Usage: node scripts/browser-profiles.mjs asha tom priya     (slugs as shown on the dashboard)
// Makes .fleet-work/browser/<slug> and adds a `playwright-<slug>` server to .mcp.json (other servers are kept).
// Nobody types a password here: the first run of each server opens a visible window and the owner signs in by hand.
import { mkdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** The MCP entry for every slug. Pure, so it can be tested without touching the disk. */
export function buildServers(root, slugs) {
  const out = {};
  for (const raw of slugs) {
    const slug = String(raw).trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(slug)) throw new Error(`bad profile name '${raw}': use letters, numbers and dashes`);
    out[`playwright-${slug}`] = { command: "npx", args: ["@playwright/mcp@latest", "--user-data-dir", join(root, ".fleet-work", "browser", slug).replace(/\\/g, "/")] };
  }
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const slugs = process.argv.slice(2);
  if (!slugs.length) { console.error("Give the profile names, for example: node scripts/browser-profiles.mjs asha tom"); process.exit(1); }
  const root = resolve(fileURLToPath(import.meta.url), "..", "..");
  const servers = buildServers(root, slugs);
  for (const name of Object.keys(servers)) mkdirSync(servers[name].args[2], { recursive: true });
  const file = join(root, ".mcp.json");
  const cfg = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  cfg.mcpServers = { ...(cfg.mcpServers || {}), ...servers };
  writeFileSync(file, JSON.stringify(cfg, null, 2) + "\n");
  console.log(`Ready: ${Object.keys(servers).join(", ")}\nRestart Claude Code and approve the new servers. The first run of each opens a window: sign in to LinkedIn (and BNI) by hand, once.`);
}
