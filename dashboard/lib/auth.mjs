// Two separate credentials, on purpose:
//   FLEET_TOKEN         Claude Code -> /api/fleet. Can queue drafts. Can never approve, send or post.
//   DASHBOARD_PASSWORD  the human   -> /api/login -> session cookie -> /api/ui. The only place approvals happen.
import crypto from "node:crypto";

export const COOKIE = "fleet_session";
const hmac = (key, msg) => crypto.createHmac("sha256", key).update(msg).digest();
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(a, b);

export function configProblems() {
  const p = [];
  if (!process.env.FLEET_TOKEN || process.env.FLEET_TOKEN.length < 24) p.push("FLEET_TOKEN missing or shorter than 24 chars");
  if (!process.env.DASHBOARD_PASSWORD || process.env.DASHBOARD_PASSWORD.length < 12) p.push("DASHBOARD_PASSWORD missing or shorter than 12 chars");
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 24) p.push("SESSION_SECRET missing or shorter than 24 chars");
  return p;
}

export function tokenOk(header) {
  const t = process.env.FLEET_TOKEN;
  if (!t || t.length < 24) return false;
  const m = /^Bearer (.+)$/.exec(header || "");
  if (!m) return false;
  return same(hmac("t", m[1]), hmac("t", t));
}

export function passwordOk(candidate) {
  const p = process.env.DASHBOARD_PASSWORD;
  if (!p || p.length < 12) return false;
  return same(hmac("p", String(candidate || "")), hmac("p", p));
}

export function sessionValue() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 24) return null;
  return hmac(s, "fleet-ui-v1").toString("hex");
}

export function sessionOk(cookieValue) {
  const v = sessionValue();
  if (!v || !cookieValue) return false;
  return same(Buffer.from(String(cookieValue)), Buffer.from(v));
}

// Best-effort brake on password guessing (per serverless instance; the password is
// long, so this is a second line of defence, not the first).
const fails = new Map();
export function loginAllowed(ip) {
  const now = Date.now(), e = fails.get(ip);
  return !(e && e.n >= 5 && now - e.t < 10 * 60000);
}
export function loginFailed(ip) {
  const now = Date.now(), e = fails.get(ip);
  fails.set(ip, e && now - e.t < 10 * 60000 ? { n: e.n + 1, t: e.t } : { n: 1, t: now });
}
