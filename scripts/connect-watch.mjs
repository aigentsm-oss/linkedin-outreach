// Watches the dashboard for "Connect" clicks. For each one it opens a visible Chrome window that belongs to that
// profile only (.fleet-work/browser/<slug>), lets the owner sign in by hand, and marks the account Connected by itself
// once the window shows a signed-in page. No password is typed, read or stored here.
// Usage: node scripts/connect-watch.mjs http://127.0.0.1:3000   (the address your dashboard runs at; leave it running, Ctrl+C to stop)
//        node scripts/connect-watch.mjs                         (uses FLEET_API_URL from .env.fleet)
import { existsSync, readFileSync, mkdirSync, renameSync } from "node:fs";
import { spawn } from "node:child_process";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(import.meta.url), "..", "..");
const FRESH = process.argv.includes("--fresh"); // put it after the address: node scripts/connect-watch.mjs <address> --fresh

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

const norm = (s) => String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const inSlug = (u) => (String(u || "").match(/linkedin\.com\/in\/([^/?#]+)/i) || [])[1]?.toLowerCase() || "";

/** Is the signed-in window the person this profile is for? Same /in/<name> address, or every word of the profile name in the page title.
 *  got is { url, title } of the window's own profile page (LinkedIn's /in/me/ goes to whoever is signed in). Pure, so it can be tested. */
export function sameAccount(expectedUrl, expectedName, got) {
  const want = inSlug(expectedUrl), have = inSlug(got.url);
  if (want && have && want === have) return true;
  const words = norm(expectedName).split(" ").filter(Boolean), title = " " + norm(got.title) + " ";
  return words.length >= 2 && words.every((w) => title.includes(" " + w + " "));
}

/** Clearly somebody else: the addresses differ and the page title shares no word with the profile name.
 *  Only then is the window reset on its own; a partial match (a short name, a nickname) is left for the owner to decide. */
export function clearlyDifferent(expectedUrl, expectedName, got) {
  if (sameAccount(expectedUrl, expectedName, got)) return false;
  const want = new Set(norm(expectedName).split(" ").filter((w) => w.length > 1));
  const title = norm(String(got.title || "").replace(/\|\s*linkedin.*$/i, "")).split(" ").filter((w) => w.length > 1);
  return title.length > 0 && !title.some((w) => want.has(w)) && inSlug(got.url) !== inSlug(expectedUrl);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Closes that profile's Chrome through its own debug port, then moves its folder aside (kept, not deleted) so the next window starts signed out. */
async function resetProfileBrowser(slug, port) {
  try {
    const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
    const ws = new WebSocket(v.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    ws.send(JSON.stringify({ id: 1, method: "Browser.close" }));
  } catch { /* the window may already be closed */ }
  const dir = join(ROOT, ".fleet-work", "browser", slug), aside = join(ROOT, ".fleet-work", "browser-old", `${slug}-${Date.now()}`);
  if (!existsSync(dir)) return true;
  for (let i = 0; i < 8; i++) {
    await sleep(1500);
    try { mkdirSync(join(ROOT, ".fleet-work", "browser-old"), { recursive: true }); renameSync(dir, aside); return true; } catch { /* Chrome still closing */ }
  }
  return false;
}

/** Opens LinkedIn's own-profile address in a spare tab of the window, reads where it lands, closes the tab. null if it could not tell. */
async function whoAmI(port) {
  try {
    const t = await (await fetch(`http://127.0.0.1:${port}/json/new?https://www.linkedin.com/in/me/`, { method: "PUT" })).json();
    let got = null;
    for (let i = 0; i < 10 && !got; i++) {
      await new Promise((r) => setTimeout(r, 1200));
      const tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.id === t.id);
      if (tab && inSlug(tab.url) && inSlug(tab.url) !== "me") got = { url: tab.url, title: tab.title };
    }
    await fetch(`http://127.0.0.1:${port}/json/close/${t.id}`).catch(() => {});
    return got;
  } catch { return null; }
}

export const signedOutPage = (raw) => /linkedin\.com\/(login|uas\/|checkpoint|authwall)/i.test(String(raw));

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
export function scanCommand(slug, base, token, port, kind = "scan") {
  const mcp = JSON.stringify({ mcpServers: { browser: process.platform === "win32"
    ? { command: "cmd", args: ["/c", "npx", "@playwright/mcp@latest", "--cdp-endpoint", `http://127.0.0.1:${port}`] }
    : { command: "npx", args: ["@playwright/mcp@latest", "--cdp-endpoint", `http://127.0.0.1:${port}`] } } });
  const prompt = kind === "score"
    ? `Read skills/li-fleet-onboard/SKILL.md, part C only (Score and rewrite), for the profile with slug "${slug}". ` +
      `Its voice card is already approved: read it with python fleet/fleet.py context ${slug}. The account is already connected and its Chrome window is open: use the mcp__browser__ tools. ` +
      `Score with li-profile, write the headline and About rewrites in that voice, record them with fleet.py raw audit_record, then stop. ` +
      `Do NOT apply anything to LinkedIn: the owner approves the rewrites on the Approvals page first. ` +
      `Run shell commands from the current folder as plain "python ..." with no cd and no chaining. Write temporary files only under .fleet-work/.`
    : `Read skills/li-fleet-scan/SKILL.md and follow it for the profile with slug "${slug}" only. ` +
    `The account is already connected and its Chrome window is open: use the mcp__browser__ tools, skip step 1 and step 8. ` +
    `Read BNI only if that profile has a BNI link and its BNI account is connected. Save the draft card with fleet.py card_save, then stop. ` +
    `Run shell commands from the current folder as plain "python ..." with no cd and no chaining. Write temporary files only under .fleet-work/.`;
  return { args: ["-p", prompt, "--model", process.env.SCAN_MODEL || "haiku", "--mcp-config", mcp, "--strict-mcp-config",
    "--allowedTools", "mcp__browser", "Read", "Write", "Bash(python:*)", "Bash(python3:*)", "Bash(py:*)", "Bash(echo:*)", "--permission-mode", "dontAsk"],
    env: { ...process.env, FLEET_API_URL: base, FLEET_TOKEN: token } };
}

function runScan(s, env, base, kind = "scan") {
  const { args, env: childEnv } = scanCommand(s.slug, base, env.FLEET_TOKEN, portFor(s.slug), kind);
  return new Promise((done) => {
    const p = spawn("claude", args, { cwd: ROOT, env: childEnv, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d));
    p.on("error", () => done(false));
    p.on("close", async (code) => {
      // Success is what the dashboard says, not what the agent says: a draft card must exist now.
      let ok = false;
      try { const r = await fetch(base + "/api/fleet", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + env.FLEET_TOKEN }, body: JSON.stringify({ action: kind + "_queue" }) }); const j = await r.json(); ok = code === 0 && !(j[kind] || []).some((x) => x.slug === s.slug); } catch {}
      if (!ok) console.error(out.slice(-700)); // the agent's last words: why a scan did not finish
      done(ok);
      if (/not logged in/i.test(out)) console.error("The scan agent (Claude Code) is not signed in. In this terminal run:  claude  then type  /login  and finish in the browser. The scan retries by itself.");
    });
  });
}

/** Rewrites one item the owner asked to regenerate. Text only: no browser. The model defaults to Sonnet; set REGEN_MODEL to change it. */
export function regenCommand(job, base, token) {
  const kind = job.entity === "profile_version"
    ? `a LinkedIn ${job.label} rewrite (headline: 220 characters at most; about: under 1,400 characters). Normal capitalisation.`
    : job.entity === "post"
      ? `a LinkedIn ${job.label} post, 900 to 1,300 characters unless it was shorter. Normal capitalisation, an occasional capital for emphasis is fine.`
      : `a ${job.label === "invite" ? "connection note of 300 characters at most" : "LinkedIn message"} (${job.entity === "engagement" ? "a comment on someone else's post" : "to a prospect"}). Write it mostly in lowercase, with at most one or two capitalised words or sentences. Short, plain, one ask.`;
  const file = `.fleet-work/regen-${job.entity}-${job.id}.json`;
  const prompt = `Rewrite this text for the profile with slug "${job.slug}". It is ${kind}\n` +
    `Read this person's approved voice with: python fleet/fleet.py context ${job.slug}. Keep every real fact in the old text, invent none, no em dashes, no hype words. Write a clearly different version, not a light edit.\n` +
    (job.note ? `The owner asked for this change: ${job.note}\n` : "") +
    `OLD TEXT:\n${job.text}\n\n` +
    `Write JSON {"entity":"${job.entity}","id":${job.id},"text":"<the new text>"} to ${file}, then run: python fleet/fleet.py raw regen_apply --file ${file}\n` +
    `If it replies with an error, fix the text and run it again. Run shell commands from the current folder as plain "python ..." with no cd and no chaining. Then stop.`;
  return { args: ["-p", prompt, "--model", process.env.REGEN_MODEL || "sonnet", "--allowedTools", "Read", "Write", "Bash(python:*)", "Bash(python3:*)", "Bash(py:*)", "Bash(echo:*)", "--permission-mode", "dontAsk"],
    env: { ...process.env, FLEET_API_URL: base, FLEET_TOKEN: token } };
}

function runRegen(job, env, base) {
  const { args, env: childEnv } = regenCommand(job, base, env.FLEET_TOKEN);
  return new Promise((done) => {
    const p = spawn("claude", args, { cwd: ROOT, env: childEnv, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d));
    p.on("error", () => done(false));
    p.on("close", async (code) => {
      // Success is what the dashboard says: the request is gone from the queue once the new text was saved.
      let ok = false;
      try { const r = await fetch(base + "/api/fleet", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + env.FLEET_TOKEN }, body: JSON.stringify({ action: "regen_queue" }) }); const j = await r.json(); ok = code === 0 && !(j.regen || []).some((x) => x.entity === job.entity && x.id === job.id); } catch {}
      if (!ok) console.error(out.slice(-500));
      done(ok);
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
  const cooldown = new Map(); // "scan:slug" or "score:slug" -> time before which a failed scan is not retried
  let scanning = "", round = 0;
  const wiped = new Set(); // slugs whose browser was already reset in this run
  console.log("Watching for Connect clicks on", base, "(Ctrl+C to stop)");
  for (;;) {
    try {
      const { pending } = await api("pending_connections");
      for (const c of pending) {
        const key = c.slug + "|" + c.provider, port = portFor(c.slug);
        if (!open.has(key)) {
          // --fresh: a new Connect with no window open starts from a clean folder, so no old Google or LinkedIn login is offered.
          if (FRESH && !(await tabs(port))) await resetProfileBrowser(c.slug, port);
          const dir = join(ROOT, ".fleet-work", "browser", c.slug);
          mkdirSync(dir, { recursive: true });
          const url = c.provider === "linkedin" ? "https://www.linkedin.com/login" : (c.account_url || "https://www.bniconnectglobal.com");
          spawn(chrome, [`--user-data-dir=${dir}`, `--remote-debugging-port=${port}`, "--no-first-run", "--new-window", url], { detached: true, stdio: "ignore" }).unref();
          open.set(key, Date.now());
          console.log(`Opened a window for ${c.name} (${c.provider}). Sign in there.`);
        }
        const urls = await tabs(port);
        if (urls && signedIn(c.provider, urls)) {
          // Never trust "somebody is signed in": an old login can sit in this profile's folder. Check it is the right person.
          if (c.provider === "linkedin") {
            const who = await whoAmI(port);
            if (!who) continue; // could not tell this time; look again on the next round
            if (!sameAccount(c.account_url || c.linkedin_url, c.name, who)) {
              if (clearlyDifferent(c.account_url || c.linkedin_url, c.name, who) && !wiped.has(c.slug)) {
                wiped.add(c.slug); // once per run, so a wrong guess can never loop
                console.log(`WRONG ACCOUNT for ${c.name}: the window was signed in as ${inSlug(who.url)}. Resetting this profile's browser (old copy kept in .fleet-work/browser-old) and opening a fresh sign-in window.`);
                if (await resetProfileBrowser(c.slug, port)) { open.delete(key); continue; }
              }
              await api("account_status", { slug: c.slug, provider: "linkedin", status: "needs_signin", note: `This window is signed in as ${inSlug(who.url)}, not ${c.name}. Sign out in the window, sign in as the right person, then click Connect again.` });
              open.delete(key);
              console.log(`WRONG ACCOUNT for ${c.name}: the window is signed in as ${inSlug(who.url)}. Not connected. Sign out there and sign in as ${c.name}.`);
              continue;
            }
          }
          await api("account_status", { slug: c.slug, provider: c.provider, status: "connected", note: "Detected signed in as the right person" });
          open.delete(key);
          console.log(`Connected: ${c.name} (${c.provider})`);
        } else if (Date.now() - open.get(key) > 15 * 60_000) {
          open.delete(key); // gave up waiting; the dashboard still says pending, a new click starts again
        }
      }
      for (const k of [...open.keys()]) if (!pending.some((c) => c.slug + "|" + c.provider === k)) open.delete(k);

      // Every minute: a connected LinkedIn window that now shows a sign-in page was signed out. Say so on the dashboard.
      if (round++ % 15 === 0) {
        // an older deployed server may not know this action yet; skip the check then
        const { accounts = [] } = await api("connected_accounts").catch(() => ({}));
        for (const a of accounts.filter((x) => x.provider === "linkedin")) {
          const urls = await tabs(portFor(a.slug));
          if (urls && urls.length && !signedIn("linkedin", urls) && urls.some(signedOutPage)) {
            await api("account_status", { slug: a.slug, provider: "linkedin", status: "needs_signin", note: "Signed out in this profile's window. Click Connect to sign in again." });
            console.log(`Signed out: ${a.name} (linkedin). Marked Sign in needed.`);
          }
        }
      }

      // One job at a time. First the scan (voice + strategy card draft). After the owner approves a card, the profile score and rewrites.
      if (!scanning) {
        // The owner is waiting on a Regenerate click, so those go first. An older server may not know this action yet.
        const { regen = [] } = await api("regen_queue").catch(() => ({}));
        const rj = regen.find((j) => !(cooldown.get(`regen:${j.entity}:${j.id}`) > Date.now()));
        if (rj) {
          const key = `regen:${rj.entity}:${rj.id}`;
          scanning = key;
          console.log(`Rewriting ${rj.entity} ${rj.id} for ${rj.name} ...`);
          runRegen(rj, env, base).then((ok) => {
            console.log(ok ? `New version saved for ${rj.name}.` : `Rewrite did not finish for ${rj.name}; will retry in 2 minutes.`);
            if (!ok) cooldown.set(key, Date.now() + 2 * 60_000);
            scanning = "";
          });
        }
      }
      if (!scanning) {
        const { scan } = await api("scan_queue");
        const { score = [] } = await api("score_queue").catch(() => ({})); // an older server may not know this yet
        const jobs = [...scan.map((x) => ({ x, kind: "scan" })), ...score.map((x) => ({ x, kind: "score" }))];
        const job = jobs.find((j) => !(cooldown.get(j.kind + ":" + j.x.slug) > Date.now()));
        if (job) {
          const { x, kind } = job, key = kind + ":" + x.slug;
          scanning = key;
          console.log(kind === "scan" ? `Scanning ${x.name} ...` : `Scoring ${x.name} (approved voice card) ...`);
          runScan(x, env, base, kind).then((ok) => {
            console.log(ok ? (kind === "scan" ? `Scan finished for ${x.name}. The draft card is on the dashboard.` : `Score saved for ${x.name}. Rewrites wait on the Approvals page.`) : `${kind === "scan" ? "Scan" : "Score"} did not finish for ${x.name}; will retry in 10 minutes.`);
            if (!ok) cooldown.set(key, Date.now() + 10 * 60_000);
            scanning = "";
          });
        }
      }
    } catch (e) { console.error("Watch error:", e.message); }
    await new Promise((r) => setTimeout(r, 4000));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
