// Watches the dashboard for "Connect" clicks. For each one it opens a visible Chrome window that belongs to that
// profile only (.fleet-work/browser/<slug>), lets the owner sign in by hand, and marks the account Connected by itself
// once the window shows a signed-in page. No password is typed, read or stored here.
// Usage: node scripts/connect-watch.mjs http://127.0.0.1:3000   (the address your dashboard runs at; leave it running, Ctrl+C to stop)
//        node scripts/connect-watch.mjs                         (uses FLEET_API_URL from .env.fleet)
import { existsSync, readFileSync, mkdirSync } from "node:fs";
import { spawn } from "node:child_process";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(import.meta.url), "..", "..");

/** Is one of the open tab URLs a signed-in page for this provider? Pure, so it can be tested. */
export function signedIn(provider, urls) {
  return urls.some((raw) => {
    let u;
    try { u = new URL(raw); } catch { return false; }
    const p = u.pathname.toLowerCase();
    if (provider === "linkedin") return /(^|\.)linkedin\.com$/.test(u.hostname) && /^\/(feed|in|mynetwork|messaging|notifications|jobs|search|company|sales)(\/|$)/.test(p);
    // shortcut: BNI has no fixed signed-in page, so any BNI page that is not a login or sign-up page counts; tighten if it misfires.
    return /bni/.test(u.hostname) && !/login|sign-?in|sign-?up|register|forgot|password|auth/.test(p + u.search.toLowerCase());
  });
}

/** One fixed debug port per profile so a second click reuses the same window. */
export const portFor = (slug) => 9300 + ([...slug].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 600, 7));

/** Settings come from the environment, then .env.fleet. With a local address as the first argument, the token comes
 *  from the dashboard's own dashboard/.env.local, because a local dashboard checks its own token. */
function loadEnv() {
  const env = { ...process.env };
  const arg = process.argv[2];
  const local = arg && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(arg);
  if (local || /^https:\/\/[^/\s]+\/?$/.test(arg || "")) env.FLEET_API_URL = arg; // a deployed address works too: the watcher always runs on this PC
  for (const f of local ? ["dashboard/.env.local", ".env.fleet"] : [".env.fleet"]) {
    const p = join(ROOT, f);
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, "utf8").replace(/^﻿/, "").split(/\r?\n/)) {
      const m = line.match(/^\s*(FLEET_API_URL|FLEET_TOKEN)\s*=\s*(.*?)\s*$/);
      if (m && !env[m[1]]) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
  return env;
}

const chromePath = () => [process.env["ProgramFiles"], process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA]
  .filter(Boolean).map((b) => join(b, "Google", "Chrome", "Application", "chrome.exe")).find(existsSync);

/** Runs the li-fleet-scan skill for one profile in a headless Claude, attached to that profile's own signed-in Chrome
 *  window (same debug port the sign-in used). The model defaults to Haiku; set SCAN_MODEL to change it.
 *  The agent may only drive that browser and call fleet.py; it never types a password. */
export function scanCommand(slug, base, token, port) {
  const mcp = JSON.stringify({ mcpServers: { browser: process.platform === "win32"
    ? { command: "cmd", args: ["/c", "npx", "@playwright/mcp@latest", "--cdp-endpoint", `http://127.0.0.1:${port}`] }
    : { command: "npx", args: ["@playwright/mcp@latest", "--cdp-endpoint", `http://127.0.0.1:${port}`] } } });
  const prompt = `Read skills/li-fleet-scan/SKILL.md and follow it for the profile with slug "${slug}" only. ` +
    `The account is already connected and its Chrome window is open: use the mcp__browser__ tools, skip step 1 and step 8. ` +
    `Read BNI only if that profile has a BNI link and its BNI account is connected. Save the draft card with fleet.py card_save, then stop.`;
  return { args: ["-p", prompt, "--model", process.env.SCAN_MODEL || "haiku", "--mcp-config", mcp, "--strict-mcp-config",
    "--allowedTools", "mcp__browser", "Read", "Write", "Bash(python fleet/fleet.py:*)", "Bash(echo:*)", "--permission-mode", "dontAsk"],
    env: { ...process.env, FLEET_API_URL: base, FLEET_TOKEN: token } };
}

function runScan(s, env, base, _chrome) {
  const { args, env: childEnv } = scanCommand(s.slug, base, env.FLEET_TOKEN, portFor(s.slug));
  return new Promise((done) => {
    const p = spawn("claude", args, { cwd: ROOT, env: childEnv, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d));
    p.on("error", () => done(false));
    p.on("close", async (code) => {
      // Success is what the dashboard says, not what the agent says: a draft card must exist now.
      try { const r = await fetch(base + "/api/fleet", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + env.FLEET_TOKEN }, body: JSON.stringify({ action: "scan_queue" }) }); const j = await r.json(); done(code === 0 && !(j.scan || []).some((x) => x.slug === s.slug)); }
      catch { done(false); }
      if (code !== 0) console.error(out.slice(-600));
    });
  });
}

async function main() {
  const env = loadEnv();
  const base = (env.FLEET_API_URL || "").replace(/\/$/, "");
  if (!base || !env.FLEET_TOKEN) { console.error("Set FLEET_API_URL and FLEET_TOKEN (or fill .env.fleet)."); process.exit(1); }
  const chrome = chromePath();
  if (!chrome) { console.error("Google Chrome was not found."); process.exit(1); }
  const api = async (action, body = {}) => {
    const r = await fetch(base + "/api/fleet", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + env.FLEET_TOKEN }, body: JSON.stringify({ action, ...body }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
    return j;
  };
  const tabs = async (port) => { try { return (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((t) => t.type === "page").map((t) => t.url); } catch { return null; } };
  const open = new Map(); // "slug|provider" -> started at
  const cooldown = new Map(); // slug -> time before which a failed scan is not retried
  let scanning = "";
  console.log("Watching for Connect clicks on", base, "(Ctrl+C to stop)");
  for (;;) {
    try {
      const { pending } = await api("pending_connections");
      for (const c of pending) {
        const key = c.slug + "|" + c.provider, port = portFor(c.slug);
        if (!open.has(key)) {
          const dir = join(ROOT, ".fleet-work", "browser", c.slug);
          mkdirSync(dir, { recursive: true });
          const url = c.provider === "linkedin" ? "https://www.linkedin.com/login" : (c.account_url || "https://www.bniconnectglobal.com");
          spawn(chrome, [`--user-data-dir=${dir}`, `--remote-debugging-port=${port}`, "--no-first-run", "--new-window", url], { detached: true, stdio: "ignore" }).unref();
          open.set(key, Date.now());
          console.log(`Opened a window for ${c.name} (${c.provider}). Sign in there.`);
        }
        const urls = await tabs(port);
        if (urls && signedIn(c.provider, urls)) {
          await api("account_status", { slug: c.slug, provider: c.provider, status: "connected", note: "Detected signed in" });
          open.delete(key);
          console.log(`Connected: ${c.name} (${c.provider})`);
        } else if (Date.now() - open.get(key) > 15 * 60_000) {
          open.delete(key); // gave up waiting; the dashboard still says pending, a new click starts again
        }
      }
      for (const k of [...open.keys()]) if (!pending.some((c) => c.slug + "|" + c.provider === k)) open.delete(k);

      // Connected accounts get their own pages read (voice card + strategy card draft), one profile at a time.
      if (!scanning) {
        const { scan } = await api("scan_queue");
        const next = scan.find((s) => !(cooldown.get(s.slug) > Date.now()));
        if (next) {
          scanning = next.slug;
          console.log(`Scanning ${next.name} ...`);
          runScan(next, env, base, chrome).then((ok) => {
            console.log(ok ? `Scan finished for ${next.name}. The draft card is on the dashboard.` : `Scan did not finish for ${next.name}; will retry in 10 minutes.`);
            if (!ok) cooldown.set(next.slug, Date.now() + 10 * 60_000);
            scanning = "";
          });
        }
      }
    } catch (e) { console.error("Watch error:", e.message); }
    await new Promise((r) => setTimeout(r, 4000));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
