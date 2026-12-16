// Google Calendar, one calendar per profile. The profile's owner signs in with their own Google account once
// ("Connect Google Calendar"); we keep only a refresh token, encrypted, and use it to put meetings on THAT calendar.
// Scope is calendar.events only. The prospect never gets an invite by email: the Meet link goes to them in a LinkedIn message the owner sends.
import { createCipheriv, createDecipheriv, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export const SCOPE = "openid email https://www.googleapis.com/auth/calendar.events";

const secret = () => {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error("SESSION_SECRET is not set");
  return s;
};
const key = () => scryptSync(secret(), "gcal-token", 32);

export const configured = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

/** AES-256-GCM, so a copy of the database alone does not give anyone calendar access. */
export function seal(text) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(String(text), "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64")).join(".");
}
export function open(sealed) {
  const [iv, tag, enc] = String(sealed).split(".").map((s) => Buffer.from(s, "base64"));
  const d = createDecipheriv("aes-256-gcm", key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}

/** The state value that goes to Google and comes back: which profile, signed, valid for 10 minutes. */
export function signState(slug, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ slug, at: now })).toString("base64url");
  return `${body}.${createHmac("sha256", secret()).update(body).digest("base64url")}`;
}
export function checkState(state, now = Date.now()) {
  const [body, sig] = String(state || "").split(".");
  if (!body || !sig) return null;
  const want = createHmac("sha256", secret()).update(body).digest("base64url");
  if (sig.length !== want.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  const { slug, at } = JSON.parse(Buffer.from(body, "base64url").toString());
  return now - at < 10 * 60_000 ? slug : null;
}

export function authUrl(redirectUri, slug) {
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: redirectUri, response_type: "code", scope: SCOPE,
    access_type: "offline", prompt: "consent", state: signState(slug),
  }).toString();
  return u.toString();
}

async function post(url, params) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(params) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error_description || j.error || `Google said ${r.status}`);
  return j;
}

/** Trade the one-time code for a refresh token and the Google account's email. */
export async function exchange(code, redirectUri) {
  const j = await post("https://oauth2.googleapis.com/token", { code, client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, redirect_uri: redirectUri, grant_type: "authorization_code" });
  if (!j.refresh_token) throw new Error("Google did not give a long-lived sign-in. Remove this app at myaccount.google.com/permissions and connect again.");
  let email = "";
  try { email = JSON.parse(Buffer.from(j.id_token.split(".")[1], "base64url").toString()).email || ""; } catch {}
  return { refresh_token: j.refresh_token, email };
}

export async function accessToken(refreshToken) {
  return (await post("https://oauth2.googleapis.com/token", { refresh_token: refreshToken, client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, grant_type: "refresh_token" })).access_token;
}

/** Puts a meeting with a Google Meet link on the owner's own primary calendar. No attendees: Google emails nobody but the owner. */
export async function createMeet(refreshToken, { title, description, startIso, minutes, timeZone }) {
  const token = await accessToken(refreshToken);
  const end = new Date(new Date(startIso).getTime() + minutes * 60_000).toISOString();
  const r = await fetch("https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      summary: title, description,
      start: { dateTime: startIso, timeZone }, end: { dateTime: end, timeZone },
      reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 30 }, { method: "email", minutes: 60 }] },
      conferenceData: { createRequest: { requestId: randomBytes(8).toString("hex"), conferenceSolutionKey: { type: "hangoutsMeet" } } },
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || `Google Calendar said ${r.status}`);
  const link = j.hangoutLink || j.conferenceData?.entryPoints?.find((e) => e.entryPointType === "video")?.uri || "";
  if (!link) throw new Error("The meeting was created but Google gave no Meet link");
  return { link, eventUrl: j.htmlLink || "", id: j.id };
}
