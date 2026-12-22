// Fleet rules. Every guard that keeps five profiles from colliding lives here,
// behind one API, so no skill and no UI can route around it.
//
//   fleetAction(action, body)  - what Claude Code may do (bearer token). It can
//                                queue drafts but can NEVER approve, send or post.
//   uiAction(action, body)     - what the signed-in human may do. Approvals live here only.
import { createHash } from "node:crypto";
import { query } from "./db.mjs";
import * as gcal from "./gcal.mjs";
import { mistake, EVERY } from "./mistake.mjs";

export class FleetError extends Error {
  constructor(message, code = 400) {
    super(message);
    this.code = code;
  }
}

const DAY = 86400000;
const PASS = 70;  // li-human PASS, required for long text (posts, profile rewrites)
// detect.py fixes burstiness, specificity and voice at 50 for texts it calls "too short to judge",
// so a clean short message tops out at 62. Short messages (invite, DM, comment) need 60: a clean
// fingerprint and no slop, since either one drags a short text well under it.
const SHORT = 60;
const BAD_CHARS = /[\u2014\u200B-\u200F\u2060\uFEFF\u00AD\u202F\u00A0]/;
const arrLit = (a) => "{" + a.map((t) => '"' + String(t).replace(/(["\\])/g, "\\$1") + '"').join(",") + "}";

// ---------- normalisation ----------

export function cleanLinkedinProfileUrl(raw) {
  let u = String(raw || "").trim();
  if (!u) return "";
  if (!/^https?:\/\//i.test(u) && /^(www\.|[a-z]{2}\.)?linkedin\.com\/in\//i.test(u)) u = "https://" + u;
  u = u.replace(/^http:\/\//i, "https://");
  const m = u.match(/^https:\/\/(?:www\.|[a-z]{2}\.)?linkedin\.com\/in\/([A-Za-z0-9%_-]+)\/?(?:[?#].*)?$/i);
  return m ? `https://www.linkedin.com/in/${m[1]}` : "";
}

export function normUrl(raw) {
  let u = String(raw || "").trim().toLowerCase();
  if (!u) return null;
  u = u.replace(/^https?:\/\//, "").replace(/^(www\.|[a-z]{2}\.)?linkedin\.com/, "linkedin.com");
  u = u.split(/[?#]/)[0].replace(/\/+$/, "");
  const m = u.match(/^linkedin\.com\/in\/([^/]+)/);
  if (!m) return null;
  let slug = m[1];
  try { slug = decodeURIComponent(slug); } catch {}
  return `linkedin.com/in/${slug}`;
}

export function normCompany(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\b(inc|llc|ltd|limited|pvt|private|corp|corporation|co|gmbh|llp|plc)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const words = (t) => String(t).toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(Boolean);
export function shingles(text, n = 4) {
  const w = words(text), out = new Set();
  for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(" "));
  return out;
}
export function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

// ---------- shared helpers ----------

async function log(profile_id, kind, detail = {}) {
  await query("INSERT INTO events (profile_id, kind, detail) VALUES ($1,$2,$3::jsonb)", [profile_id, kind, JSON.stringify(detail)]);
}

export async function getProfile(slug) {
  const r = await query("SELECT * FROM profiles WHERE slug=$1", [String(slug || "")]);
  if (!r.length) throw new FleetError(`unknown profile '${slug}'. Run li-fleet-onboard first.`, 404);
  return r[0];
}

function requireLive(p) {
  if (p.score == null || p.score < p.outreach_unlock)
    throw new FleetError(
      `outreach locked for '${p.slug}': profile score ${p.score ?? "not audited"} is below ${p.outreach_unlock}. Optimise the profile first.`,
      403
    );
}

function checkText(body, score, what, floor = SHORT) {
  if (!body || !String(body).trim()) throw new FleetError(`${what}: empty body`, 422);
  if (String(body).includes("{{")) throw new FleetError(`${what}: unfilled {{placeholder}}. Fill it with a real value or cut the line.`, 422);
  if (BAD_CHARS.test(body)) throw new FleetError(`${what}: contains em dash or invisible characters. Run li-human first.`, 422);
  if (typeof score !== "number" || Number.isNaN(score)) throw new FleetError(`${what}: humanizer_score required (run li-human)`, 422);
  if (score < floor) throw new FleetError(`${what}: humanizer score ${score} is below the ${floor} required. Rewrite and re-score.`, 422);
}

// ---------- profiles ----------

async function profileUpsert(b) {
  if (!b.slug || !b.name) throw new FleetError("slug and name required");
  const themes = Array.isArray(b.themes) ? b.themes.map(String) : null;
  const n = (v) => (v === undefined ? null : v);
  const cap = b.daily_invite_cap == null ? null : Math.min(20, Math.max(1, b.daily_invite_cap | 0)); // core li-dm hard limit
  const rows = await query(
    `INSERT INTO profiles (slug,name,sells,audience,themes,timezone,voice,outreach_unlock,daily_invite_cap,weekly_post_target)
     VALUES ($1,$2,COALESCE($3,''),COALESCE($4,''),COALESCE($5::text[],'{}'),COALESCE($6,'UTC'),COALESCE($7,''),COALESCE($8,70),COALESCE($9,20),COALESCE($10,4))
     ON CONFLICT (slug) DO UPDATE SET
       name=EXCLUDED.name,
       sells=COALESCE($3,profiles.sells), audience=COALESCE($4,profiles.audience),
       themes=COALESCE($5::text[],profiles.themes), timezone=COALESCE($6,profiles.timezone),
       voice=COALESCE($7,profiles.voice), outreach_unlock=COALESCE($8,profiles.outreach_unlock),
       daily_invite_cap=COALESCE($9,profiles.daily_invite_cap), weekly_post_target=COALESCE($10,profiles.weekly_post_target)
     RETURNING *`,
    [b.slug, b.name, n(b.sells), n(b.audience), themes ? arrLit(themes) : null, n(b.timezone), n(b.voice), n(b.outreach_unlock), cap, n(b.weekly_post_target)]
  );
  const p = rows[0];
  const warnings = [];
  if (themes) {
    const others = await query("SELECT slug, themes FROM profiles WHERE slug<>$1", [p.slug]);
    const mine = new Set(themes.map((t) => t.toLowerCase().trim()));
    for (const o of others)
      for (const t of o.themes || []) if (mine.has(String(t).toLowerCase().trim())) warnings.push(`theme '${t}' is also owned by '${o.slug}'`);
  }
  await log(p.id, "profile_upsert", { slug: p.slug });
  return { profile: { slug: p.slug, name: p.name, themes: p.themes, score: p.score, outreach_unlock: p.outreach_unlock }, warnings };
}

async function auditRecord(b) {
  const p = await getProfile(b.slug);
  const score = Number(b.score);
  if (!Number.isFinite(score) || score < 0 || score > 100) throw new FleetError("score must be 0-100");
  await query("INSERT INTO profile_audits (profile_id, score, breakdown) VALUES ($1,$2,$3::jsonb)", [p.id, score, JSON.stringify(b.breakdown || {})]);
  await query("UPDATE profiles SET score=$2 WHERE id=$1", [p.id, score]);
  await query("DELETE FROM settings WHERE key=$1", [`score_redo:${p.slug}`]); // a "check again" request is done
  let queued = 0;
  for (const v of b.versions || []) {
    if (!v.section || !v.after) continue;
    // A real li-human score is required (no default). Long text (About, experience) needs PASS;
    // short text (headline, banner line) cannot score above 62 so it needs the short-message floor.
    checkText(v.after, v.humanizer_score, `profile rewrite '${v.section}'`, String(v.after).length > 400 ? PASS : SHORT);
    await query("INSERT INTO profile_versions (profile_id, section, before_text, after_text) VALUES ($1,$2,$3,$4)", [p.id, v.section, v.before || "", v.after]);
    queued++;
  }
  await log(p.id, "audit", { score, queued });
  return { score, unlocked: score >= p.outreach_unlock, unlock_at: p.outreach_unlock, rewrites_queued: queued };
}

// ---------- outreach database ----------

async function importProspects(b) {
  const rows = Array.isArray(b.rows) ? b.rows : [];
  const seen = new Set(), clean = [], invalid = [];
  let dupInFile = 0;
  for (const r of rows) {
    const url_norm = normUrl(r.url);
    if (!url_norm) { invalid.push(r.url || "(blank)"); continue; }
    if (seen.has(url_norm)) { dupInFile++; continue; }
    seen.add(url_norm);
    clean.push({ ...r, url_norm });
  }
  let inserted = 0;
  for (let i = 0; i < clean.length; i += 200) {
    const chunk = clean.slice(i, i + 200), params = [], ph = [];
    chunk.forEach((r, k) => {
      const o = k * 9;
      ph.push(`($${o + 1},$${o + 2},$${o + 3},$${o + 4},$${o + 5},$${o + 6},$${o + 7},$${o + 8}::jsonb,$${o + 9})`);
      const { url, name, company, role, hook, url_norm, ...extra } = r;
      params.push(url_norm, String(url), name || "", company || "", normCompany(company), role || "", hook || "", JSON.stringify(extra), b.source || "");
    });
    const res = await query(
      `INSERT INTO prospects (url_norm,url,name,company,company_norm,role,hook,extra,source) VALUES ${ph.join(",")}
       ON CONFLICT (url_norm) DO NOTHING RETURNING id`,
      params
    );
    inserted += res.length;
  }
  await log(null, "import", { inserted, source: b.source });
  return { received: rows.length, inserted, already_in_database: clean.length - inserted, duplicates_in_file: dupInFile, invalid_urls: invalid.length, invalid_sample: invalid.slice(0, 5) };
}

async function invitesToday(profile_id) {
  const r = await query(
    "SELECT count(*)::int AS n FROM drafts WHERE profile_id=$1 AND kind='invite' AND approval<>'rejected' AND created_at >= date_trunc('day', now())",
    [profile_id]
  );
  return r[0].n;
}

async function claim(b) {
  const p = await getProfile(b.slug);
  requireLive(p);
  await query("UPDATE prospects SET owner_profile_id=NULL, status='new', claim_expires_at=NULL WHERE status='claimed' AND claim_expires_at < now()");
  const live = await query("SELECT count(*)::int AS n FROM prospects WHERE owner_profile_id=$1 AND status='claimed'", [p.id]);
  const remaining = p.daily_invite_cap - (await invitesToday(p.id)) - live[0].n;
  if (remaining <= 0) throw new FleetError(`daily invite cap reached for '${p.slug}' (${p.daily_invite_cap})`, 429);
  const n = Math.max(1, Math.min(25, remaining, Number(b.n) || 10));
  const got = await query(
    `UPDATE prospects SET owner_profile_id=$1, status='claimed', claim_expires_at=now()+interval '30 minutes'
     WHERE id IN (
       SELECT x.id FROM prospects x
       WHERE x.status='new' AND x.owner_profile_id IS NULL
         AND (x.found_for_profile_id IS NULL OR x.found_for_profile_id=$1)
         AND x.url_norm NOT LIKE 'nourl:%'
         AND ($3::text IS NULL OR lower(x.industry)=lower($3::text))
         AND NOT EXISTS (SELECT 1 FROM company_owners c WHERE c.company_norm<>'' AND c.company_norm=x.company_norm AND c.profile_id<>$1)
       ORDER BY x.id LIMIT $2 FOR UPDATE SKIP LOCKED)
     RETURNING id, url, name, company, company_norm, role, hook, extra, industry, country`,
    [p.id, n, b.industry ? String(b.industry) : null]
  );
  // Company arbitration: the primary key decides who owns a company if two profiles raced.
  const keep = [], lost = [];
  for (const r of got) {
    if (!r.company_norm) { keep.push(r); continue; }
    await query("INSERT INTO company_owners (company_norm, profile_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [r.company_norm, p.id]);
    const w = await query("SELECT profile_id FROM company_owners WHERE company_norm=$1", [r.company_norm]);
    (w[0].profile_id === p.id ? keep : lost).push(r);
  }
  if (lost.length)
    await query("UPDATE prospects SET owner_profile_id=NULL, status='new', claim_expires_at=NULL WHERE id = ANY($1::int[])", [lost.map((r) => r.id)]);
  await log(p.id, "claim", { n: keep.length });
  return { claimed: keep.map(({ company_norm, ...r }) => r), lease_minutes: 30, invites_left_today: remaining - keep.length };
}

async function queueDraft(b) {
  const p = await getProfile(b.slug);
  requireLive(p);
  if (!["invite", "dm1", "fu1", "fu2"].includes(b.kind)) throw new FleetError("kind must be invite|dm1|fu1|fu2");
  checkText(b.body, b.humanizer_score, b.kind);
  if (b.kind === "invite" && b.body.length > 200) throw new FleetError(`invite note is ${b.body.length} chars, limit is 200`, 422);
  const pr = await query("SELECT * FROM prospects WHERE id=$1", [Number(b.prospect_id) || 0]);
  if (!pr.length) throw new FleetError("prospect is not in your database. Outreach goes to the database only.", 404);
  const pro = pr[0];
  b.body = await styled(b.body);
  if (pro.owner_profile_id !== p.id) throw new FleetError(`prospect belongs to another profile (or is unclaimed). '${p.slug}' may not contact them.`, 409);
  if (["replied", "stopped", "closed"].includes(pro.status)) throw new FleetError(`prospect is ${pro.status}: no further messages`, 409);

  // First contact (invite note and first message) must carry the sender's angle for this person's industry.
  let angle_category = null;
  if ((b.kind === "invite" || b.kind === "dm1") && pro.industry) {
    const st = cleanStrategy(p.strategy || {});
    const cat = Object.keys(st.angle_map).find((k) => k.toLowerCase() === String(pro.industry).toLowerCase());
    if (cat) {
      const text = String(b.body).toLowerCase();
      const words = (st.angle_map[cat].toLowerCase().match(/[a-z]{6,}/g) || []);
      if (!text.includes(cat.toLowerCase()) && !words.some((w) => text.includes(w)))
        throw new FleetError(`first message must carry the ${cat} angle ("${st.angle_map[cat]}"). Name the ${cat} problem in your own words.`, 422);
      angle_category = cat;
    }
  }

  let due = new Date();
  if (b.kind === "invite") {
    if ((await invitesToday(p.id)) >= p.daily_invite_cap) throw new FleetError(`daily invite cap reached (${p.daily_invite_cap})`, 429);
  } else {
    const prior = await query("SELECT kind, sent_at FROM drafts WHERE prospect_id=$1 AND sent_at IS NOT NULL", [pro.id]);
    const sent = Object.fromEntries(prior.map((r) => [r.kind, new Date(r.sent_at)]));
    if (b.kind === "dm1" && pro.status !== "connected") throw new FleetError("dm1 needs the invite accepted (mark the prospect connected in the dashboard)", 409);
    if (b.kind === "fu1" || b.kind === "fu2") {
      if (!sent.dm1) throw new FleetError("follow-ups need dm1 sent first", 409);
      if (b.kind === "fu2" && !sent.fu1) throw new FleetError("fu2 needs fu1 sent first", 409);
      due = new Date(sent.dm1.getTime() + (b.kind === "fu1" ? 4 : 10) * DAY);
      if (due.getTime() > Date.now()) throw new FleetError(`${b.kind} is not due until ${due.toISOString()}`, 409);
    }
  }
  // Last step before saving: the typo engine, only if the owner switched it on for this kind of message. The result then follows the normal approval mode.
  const typo = await typoed(b.body, b.kind, pro, p);
  const ins = await query(
    `INSERT INTO drafts (profile_id,prospect_id,kind,body,humanizer_score,due_at,idem_key,angle_category,body_original,typo_changes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb) ON CONFLICT DO NOTHING RETURNING id`,
    [p.id, pro.id, b.kind, typo.body, b.humanizer_score, due.toISOString(), b.idem_key || null, angle_category, typo.changes.length ? b.body : null, typo.changes.length ? JSON.stringify(typo.changes) : null]
  );
  if (!ins.length) {
    const ex = await query("SELECT id, approval FROM drafts WHERE prospect_id=$1 AND kind=$2", [pro.id, b.kind]);
    return { queued: false, duplicate: true, draft_id: ex[0]?.id, approval: ex[0]?.approval };
  }
  if (b.kind === "invite") await query("UPDATE prospects SET status='drafted', claim_expires_at=NULL WHERE id=$1", [pro.id]);
  await log(p.id, "draft", { kind: b.kind, prospect_id: pro.id });
  // Follow-ups obey their own switch (manual by default); everything else uses Auto-approve.
  const isFollowup = b.kind === "fu1" || b.kind === "fu2";
  // A message with typos follows the same approval mode as any other: Automatic approves it, Manual waits for the owner.
  const auto = isFollowup ? (await followupMode()) === "auto" : await autoApproveOn();
  if (auto) {
    await setApproval({ entity: "draft", id: ins[0].id }, "approved");
    return { queued: true, draft_id: ins[0].id, approval: "approved", auto_approved: true };
  }
  return { queued: true, draft_id: ins[0].id, approval: "pending" };
}

async function dueFollowups(b) {
  const p = await getProfile(b.slug);
  const rows = await query(
    `SELECT pr.id AS prospect_id, pr.name, pr.company, pr.role, pr.url, 'dm1' AS next_kind, i.sent_at AS due_at, i.body AS last_message
       FROM prospects pr JOIN drafts i ON i.prospect_id=pr.id AND i.kind='invite' AND i.sent_at IS NOT NULL
      WHERE pr.owner_profile_id=$1 AND pr.status='connected'
        AND NOT EXISTS (SELECT 1 FROM drafts d WHERE d.prospect_id=pr.id AND d.kind='dm1')
     UNION ALL
     SELECT pr.id, pr.name, pr.company, pr.role, pr.url, 'fu1', m.sent_at + interval '4 days', m.body
       FROM prospects pr JOIN drafts m ON m.prospect_id=pr.id AND m.kind='dm1' AND m.sent_at IS NOT NULL
      WHERE pr.owner_profile_id=$1 AND pr.status='messaged' AND now() >= m.sent_at + interval '4 days'
        AND NOT EXISTS (SELECT 1 FROM drafts d WHERE d.prospect_id=pr.id AND d.kind='fu1')
     UNION ALL
     SELECT pr.id, pr.name, pr.company, pr.role, pr.url, 'fu2', m.sent_at + interval '10 days', f.body
       FROM prospects pr JOIN drafts m ON m.prospect_id=pr.id AND m.kind='dm1' AND m.sent_at IS NOT NULL
       JOIN drafts f ON f.prospect_id=pr.id AND f.kind='fu1' AND f.sent_at IS NOT NULL
      WHERE pr.owner_profile_id=$1 AND pr.status='messaged' AND now() >= m.sent_at + interval '10 days'
        AND NOT EXISTS (SELECT 1 FROM drafts d WHERE d.prospect_id=pr.id AND d.kind='fu2')
     ORDER BY due_at`,
    [p.id]
  );
  return { due: rows };
}

async function stopProspect(prospect_id, status, why) {
  await query("UPDATE prospects SET status=$2, replied_at = CASE WHEN $2='replied' THEN COALESCE(replied_at, now()) ELSE replied_at END WHERE id=$1", [prospect_id, status]);
  await query("UPDATE drafts SET approval='rejected', reject_reason=$2 WHERE prospect_id=$1 AND sent_at IS NULL AND approval<>'rejected'", [prospect_id, why]);
}

const MEET_LINK = /https?:\/\/(?:[\w-]+\.)?(?:meet\.google\.com|zoom\.us|teams\.microsoft\.com|teams\.live\.com|calendly\.com|cal\.com|whereby\.com|webex\.com|savvycal\.com|tidycal\.com)\/[^\s)>"']+/i;
const MEET_ASK = [/\b(let'?s|can we|shall we|would you like to|do you want to|want to|happy to|free for|available for)\b.{0,40}\b(call|meet|meeting|chat|catch up|zoom|coffee|demo)\b/i, /\b(schedule|book|set up|arrange)\b.{0,30}\b(call|meeting|slot|time|demo)\b/i];

/** Does a prospect's message carry a meeting link, or ask to meet? Pure. Returns null, or {kind: "link"|"ask", link}. */
export function meetingSignal(text) {
  const t = String(text || "");
  const link = (t.match(MEET_LINK) || [])[0];
  if (link) return { kind: "link", link };
  return MEET_ASK.some((re) => re.test(t)) ? { kind: "ask", link: "" } : null;
}

async function recordReply(b) {
  let id = Number(b.prospect_id) || 0;
  if (!id && b.url) {
    const r = await query("SELECT id FROM prospects WHERE url_norm=$1", [normUrl(b.url)]);
    id = r[0]?.id || 0;
  }
  const pr = await query("SELECT id, owner_profile_id FROM prospects WHERE id=$1", [id]);
  if (!pr.length) throw new FleetError("prospect not found", 404);
  await stopProspect(id, "replied", "prospect replied: sequence stopped");
  await log(pr[0].owner_profile_id, "reply", { prospect_id: id, note: b.note || "" });
  // Open a reply to answer: the owner writes it, or the reply writer does when the owner turned it on (see replyDraft).
  const inbound = String(b.inbound || b.note || "").slice(0, 2000);
  const meet = meetingSignal(inbound);
  if (meet && pr[0].owner_profile_id) await log(pr[0].owner_profile_id, "meeting_proposed", { prospect_id: id, kind: meet.kind, link: meet.link });
  if (pr[0].owner_profile_id) {
    const open = await query("SELECT id, status FROM replies WHERE prospect_id=$1 AND status IN ('awaiting_human','ready') ORDER BY id DESC LIMIT 1", [id]);
    if (!open.length) await query("INSERT INTO replies (prospect_id, profile_id, inbound_text) VALUES ($1,$2,$3)", [id, pr[0].owner_profile_id, inbound]);
    else if (open[0].status === "awaiting_human" && b.inbound) await query("UPDATE replies SET inbound_text=$2, body=NULL WHERE id=$1", [open[0].id, inbound]); // a newer message: any machine draft is out of date
  }
  return { stopped: true, prospect_id: id };
}

// ---------- posting database ----------

// Owner switch, flipped only from the signed-in dashboard (never by Claude's token).
// While ON, content Claude queues is approved automatically AFTER every server check has passed.
// Sending outreach is still done by hand; this only skips the approval click.
export async function autoApproveOn() {
  const r = await query("SELECT value FROM settings WHERE key='auto_approve'");
  return r.length > 0 && r[0].value === "on";
}

// Follow-ups (fu1/fu2) are manual by default: the owner sends the request, then
// approves each follow-up. The owner can switch them to automatic in Settings.
export async function followupMode() {
  const r = await query("SELECT value FROM settings WHERE key='followup_mode'");
  return r.length > 0 && r[0].value === "auto" ? "auto" : "manual";
}

// The name/company match check is on by default; the owner may switch it off in Settings.
export async function matchCheckOn() {
  const r = await query("SELECT value FROM settings WHERE key='match_check'");
  return !(r.length > 0 && r[0].value === "off");
}

async function queuePost(b) {
  const p = await getProfile(b.slug);
  checkText(b.body, b.humanizer_score, "post", PASS);
  if (b.body.length > 3000) throw new FleetError(`post is ${b.body.length} chars, LinkedIn limit is 3000`, 422);
  const type = String(b.post_type || "");
  if (!["proof", "opinion", "teach", "story", "offer", "carousel"].includes(type)) throw new FleetError("post_type must be proof|opinion|teach|story|offer|carousel");
  const theme_norm = String(b.theme || "").toLowerCase().trim();
  if (!theme_norm) throw new FleetError("theme required");
  if (!(p.themes || []).some((t) => String(t).toLowerCase().trim() === theme_norm))
    throw new FleetError(`theme '${b.theme}' is not owned by '${p.slug}' (owns: ${(p.themes || []).join(", ") || "none"})`, 422);
  const first_line = String(b.body).split("\n")[0].trim();
  const sh = shingles(b.body), fw = new Set(words(first_line));

  const others = await query(
    `SELECT po.profile_id, pf.slug, po.body, po.first_line, po.theme_norm, po.slot_at, po.created_at
       FROM posts po JOIN profiles pf ON pf.id=po.profile_id
      WHERE po.status<>'rejected' AND po.created_at > now() - interval '30 days'`
  );
  const slot = b.slot_at ? new Date(b.slot_at) : null;
  for (const o of others) {
    const mine = o.profile_id === p.id;
    const age = Date.now() - new Date(o.created_at).getTime();
    if (mine) {
      if (age < 14 * DAY && jaccard(sh, shingles(o.body)) >= 0.5) throw new FleetError("this is a near-repeat of your own post from the last 14 days", 409);
      continue;
    }
    if (age < 14 * DAY && o.theme_norm === theme_norm) throw new FleetError(`theme '${b.theme}' was used by '${o.slug}' in the last 14 days`, 409);
    if (jaccard(sh, shingles(o.body)) >= 0.3) throw new FleetError(`too similar to a post by '${o.slug}' in the last 30 days`, 409);
    if (age < 14 * DAY && jaccard(fw, new Set(words(o.first_line))) >= 0.6) throw new FleetError(`opening line too close to '${o.slug}' post`, 409);
    if (slot && o.slot_at && Math.abs(new Date(o.slot_at).getTime() - slot.getTime()) < 30 * 60000)
      throw new FleetError(`slot clashes with '${o.slug}' (within 30 minutes). Pick another.`, 409);
  }
  const r = await query(
    `INSERT INTO posts (profile_id,theme,theme_norm,post_type,hook_id,body,first_line,first_comment,humanizer_score,slot_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
    [p.id, b.theme, theme_norm, type, b.hook_id ?? null, b.body, first_line, b.first_comment || "", b.humanizer_score, slot ? slot.toISOString() : null]
  );
  await log(p.id, "post", { id: r[0].id, theme: b.theme });
  if (await autoApproveOn()) {
    await setApproval({ entity: "post", id: r[0].id }, "approved");
    await log(p.id, "auto_approved", { entity: "post", id: r[0].id });
    return { queued: true, post_id: r[0].id, status: "approved", auto_approved: true };
  }
  return { queued: true, post_id: r[0].id, status: "pending" };
}

async function queueEngagement(b) {
  const p = await getProfile(b.slug);
  if (!["comment", "reply"].includes(b.kind)) throw new FleetError("kind must be comment|reply");
  checkText(b.body, b.humanizer_score, b.kind);
  if (b.kind === "comment" && b.target_author) {
    const t = await query("SELECT slug FROM profiles WHERE lower(name)=lower($1)", [String(b.target_author).trim()]);
    if (t.length) throw new FleetError(`'${b.target_author}' is another fleet profile. Fleet profiles do not comment on each other (it reads as an engagement pod).`, 409);
  }
  const r = await query(
    "INSERT INTO engagements (profile_id,kind,target_author,target_ref,body,humanizer_score) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
    [p.id, b.kind, b.target_author || "", b.target_ref || "", await styled(b.body), b.humanizer_score]
  );
  if (await autoApproveOn()) {
    await setApproval({ entity: "engagement", id: r[0].id }, "approved");
    return { queued: true, engagement_id: r[0].id, auto_approved: true };
  }
  return { queued: true, engagement_id: r[0].id };
}

async function recordMetrics(b) {
  const r = await query("SELECT id, status, profile_id FROM posts WHERE id=$1", [Number(b.post_id) || 0]);
  if (!r.length) throw new FleetError("post not found", 404);
  if (!["posted", "measured"].includes(r[0].status)) throw new FleetError("metrics only apply to posted posts", 409);
  await query("UPDATE posts SET metrics = metrics || $2::jsonb, status='measured' WHERE id=$1", [r[0].id, JSON.stringify(b.metrics || {})]);
  return { recorded: true };
}

// Automatic publishing keeps the human gate: only posts the human APPROVED in the dashboard are ever
// listed here, and only an approved post can be recorded as posted. Approval itself is not reachable from this door.
async function approvedPosts(b) {
  const p = await getProfile(b.slug);
  const rows = await query(
    `SELECT id, theme, post_type, body, first_comment, slot_at FROM posts
      WHERE profile_id=$1 AND status='approved' ORDER BY slot_at NULLS LAST, id`,
    [p.id]
  );
  return { posts: rows };
}

async function recordPosted(b) {
  const p = await getProfile(b.slug);
  const r = await query("SELECT id, status, profile_id FROM posts WHERE id=$1", [Number(b.post_id) || 0]);
  if (!r.length) throw new FleetError("post not found", 404);
  if (r[0].profile_id !== p.id) throw new FleetError("that post belongs to another profile", 409);
  if (r[0].status !== "approved") throw new FleetError("only posts approved in the dashboard can be recorded as posted", 409);
  const url = String(b.post_url || "").trim();
  if (url && !/^https:\/\/(www\.)?linkedin\.com\//i.test(url)) throw new FleetError("post_url must be a linkedin.com link", 422);
  await query("UPDATE posts SET status='posted', posted_at=now(), post_url=$2 WHERE id=$1", [r[0].id, url || null]);
  await log(p.id, "posted", { post_id: r[0].id, auto: true });
  return { recorded: true, post_id: r[0].id };
}

// ---------- reads ----------

export async function overview() {
  return query(`
    SELECT p.slug, p.name, p.onboarding, p.linkedin_url, p.score, p.outreach_unlock, p.daily_invite_cap, p.weekly_post_target,
      (SELECT count(*)::int FROM prospects x WHERE x.owner_profile_id=p.id) AS prospects,
      (SELECT count(*)::int FROM drafts d WHERE d.profile_id=p.id AND d.approval='pending') AS drafts_pending,
      (SELECT count(*)::int FROM drafts d WHERE d.profile_id=p.id AND d.approval='approved' AND d.sent_at IS NULL) AS drafts_to_send,
      (SELECT count(*)::int FROM drafts d WHERE d.profile_id=p.id AND d.sent_at IS NOT NULL) AS drafts_sent,
      (SELECT count(*)::int FROM drafts d WHERE d.profile_id=p.id AND d.kind='invite' AND d.approval<>'rejected' AND d.created_at >= date_trunc('day', now())) AS invites_today,
      (SELECT count(*)::int FROM prospects x WHERE x.owner_profile_id=p.id AND x.status='replied') AS replies,
      (SELECT count(*)::int FROM posts q WHERE q.profile_id=p.id AND q.status='pending') AS posts_pending,
      (SELECT count(*)::int FROM posts q WHERE q.profile_id=p.id AND q.status='approved') AS posts_to_publish,
      (SELECT count(*)::int FROM posts q WHERE q.profile_id=p.id AND q.status IN ('posted','measured')) AS posts_published,
      (SELECT count(*)::int FROM profile_versions v WHERE v.profile_id=p.id AND v.approval='pending') AS rewrites_pending
    FROM profiles p ORDER BY p.slug`);
}

export async function overlapCheck() {
  // Must always be zero. Shown on the dashboard so a violation is visible, not silent.
  const a = await query("SELECT count(*)::int AS n FROM (SELECT prospect_id FROM drafts GROUP BY prospect_id HAVING count(DISTINCT profile_id) > 1) t");
  const b = await query("SELECT count(*)::int AS n FROM drafts d JOIN prospects p ON p.id=d.prospect_id WHERE p.owner_profile_id IS DISTINCT FROM d.profile_id");
  const c = await query("SELECT count(*)::int AS n FROM (SELECT company_norm FROM prospects WHERE company_norm<>'' AND owner_profile_id IS NOT NULL AND status<>'claimed' GROUP BY company_norm HAVING count(DISTINCT owner_profile_id) > 1) t");
  return { prospects_with_multiple_profiles: a[0].n, drafts_by_non_owner: b[0].n, companies_split_across_profiles: c[0].n };
}

export async function pendingQueue() {
  const drafts = await query(`SELECT 'draft' AS entity, d.id, pf.slug, d.kind AS label, d.body, d.humanizer_score AS score, pr.name AS who, pr.company, pr.url, d.created_at, NULL::timestamptz AS slot_at, d.body_original, d.typo_changes
      FROM drafts d JOIN profiles pf ON pf.id=d.profile_id JOIN prospects pr ON pr.id=d.prospect_id WHERE d.approval='pending'`);
  const posts = await query(`SELECT 'post' AS entity, q.id, pf.slug, q.post_type || ' / ' || q.theme AS label, q.body, q.humanizer_score AS score, '' AS who, '' AS company, '' AS url, q.created_at, q.slot_at
      FROM posts q JOIN profiles pf ON pf.id=q.profile_id WHERE q.status='pending'`);
  const eng = await query(`SELECT 'engagement' AS entity, e.id, pf.slug, e.kind AS label, e.body, e.humanizer_score AS score, e.target_author AS who, '' AS company, e.target_ref AS url, e.created_at, NULL::timestamptz AS slot_at
      FROM engagements e JOIN profiles pf ON pf.id=e.profile_id WHERE e.approval='pending'`);
  const vers = await query(`SELECT 'profile_version' AS entity, v.id, pf.slug, 'profile: ' || v.section AS label, v.after_text AS body, NULL::numeric AS score, '' AS who, '' AS company, '' AS url, v.created_at, NULL::timestamptz AS slot_at
      FROM profile_versions v JOIN profiles pf ON pf.id=v.profile_id WHERE v.approval='pending'`);
  const asking = await regenKeys();
  return [...vers, ...posts, ...drafts, ...eng].map((x) => ({ ...x, regen: asking.has(`${x.entity}:${x.id}`) })).sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
}

export async function toDoQueue() {
  // Approved by the human, waiting for the human to send/post/apply by hand.
  const drafts = await query(`SELECT 'draft' AS entity, d.id, pf.slug, d.kind AS label, d.body, pr.name AS who, pr.url, NULL::text AS first_comment, d.body_original, d.typo_changes
      FROM drafts d JOIN profiles pf ON pf.id=d.profile_id JOIN prospects pr ON pr.id=d.prospect_id WHERE d.approval='approved' AND d.sent_at IS NULL ORDER BY d.approved_at`);
  const posts = await query(`SELECT 'post' AS entity, q.id, pf.slug, q.post_type || ' / ' || q.theme AS label, q.body, '' AS who, '' AS url, q.first_comment
      FROM posts q JOIN profiles pf ON pf.id=q.profile_id WHERE q.status='approved' ORDER BY q.slot_at NULLS LAST`);
  const eng = await query(`SELECT 'engagement' AS entity, e.id, pf.slug, e.kind AS label, e.body, e.target_author AS who, e.target_ref AS url, NULL::text AS first_comment
      FROM engagements e JOIN profiles pf ON pf.id=e.profile_id WHERE e.approval='approved' AND e.sent_at IS NULL`);
  const vers = await query(`SELECT 'profile_version' AS entity, v.id, pf.slug, 'profile: ' || v.section AS label, v.after_text AS body, '' AS who, '' AS url, NULL::text AS first_comment
      FROM profile_versions v JOIN profiles pf ON pf.id=v.profile_id WHERE v.approval='approved' AND v.applied_at IS NULL`);
  return [...vers, ...posts, ...drafts, ...eng];
}

export async function profileDetail(slug) {
  const p = await getProfile(slug);
  const audits = await query("SELECT score, breakdown, created_at FROM profile_audits WHERE profile_id=$1 ORDER BY created_at", [p.id]);
  const posts = await query("SELECT id, theme, post_type, status, first_line, slot_at, posted_at, post_url, humanizer_score, metrics FROM posts WHERE profile_id=$1 ORDER BY created_at DESC LIMIT 50", [p.id]);
  const funnel = await query("SELECT status, count(*)::int AS n FROM prospects WHERE owner_profile_id=$1 GROUP BY status", [p.id]);
  const recent = await query("SELECT kind, detail, at FROM events WHERE profile_id=$1 ORDER BY at DESC LIMIT 15", [p.id]);
  const prospects = await query(
    "SELECT id, name, company, url, status FROM prospects WHERE owner_profile_id=$1 AND status IN ('invited','connected','messaged') ORDER BY id LIMIT 100",
    [p.id]
  );
  return { profile: p, audits, posts, funnel, recent, prospects };
}

async function status(b) {
  const o = await overview();
  const rows = b.slug ? o.filter((r) => r.slug === b.slug) : o;
  if (b.slug && !rows.length) throw new FleetError(`unknown profile '${b.slug}'`, 404);
  const mine = b.slug ? await query(
    `SELECT pr.id AS prospect_id, pr.name, pr.status, pr.claim_expires_at FROM prospects pr JOIN profiles p ON p.id=pr.owner_profile_id
      WHERE p.slug=$1 AND pr.status IN ('claimed','drafted') ORDER BY pr.id LIMIT 50`, [b.slug]) : [];
  return { profiles: rows, open_prospects: mine, overlap: await overlapCheck() };
}

async function findProspect(b) {
  // Look up one profile's own prospects by name, company or URL (for matching a pasted reply to a person).
  const p = await getProfile(b.slug);
  const q = String(b.q || "").toLowerCase().replace(/[%_\\]/g, "").trim();
  if (q.length < 2) throw new FleetError("give at least 2 characters to search");
  const rows = await query(
    `SELECT id, name, company, role, status, url FROM prospects
      WHERE owner_profile_id=$1 AND (lower(name) LIKE $2 OR lower(company) LIKE $2 OR url_norm LIKE $2)
      ORDER BY id LIMIT 10`,
    [p.id, `%${q}%`]
  );
  return { matches: rows };
}

async function getProfileAction(b) {
  const p = await getProfile(b.slug);
  const recent = await query("SELECT theme, first_line, post_type, status FROM posts WHERE profile_id=$1 ORDER BY created_at DESC LIMIT 20", [p.id]);
  return { profile: p, recent_posts: recent, rules: await houseRules() };
}

// ---------- typo engine: owner switch, off by default, only for connection notes, first messages and follow-ups ----------

// message kind -> the owner's per-workflow switch. Replies, posts, profile text and comments are not in this map, so they can never be touched.
const TYPO_FLOW = { invite: "invite", dm1: "dm1", fu1: "followup", fu2: "followup" };
const TYPO_KEYS = { on: "typo_on", invite: "typo_invite", dm1: "typo_dm1", followup: "typo_followup", every: "typo_every" };

/** Global switch plus one switch per workflow. Everything is off until the owner turns it on; "every" is words per mistake (20 to 70). */
export async function typoSettings() {
  const v = Object.fromEntries((await query("SELECT key, value FROM settings WHERE key LIKE 'typo\\_%'")).map((r) => [r.key, r.value]));
  const every = parseInt(v.typo_every, 10);
  return { on: v.typo_on === "on", invite: v.typo_invite === "on", dm1: v.typo_dm1 === "on", followup: v.typo_followup === "on", every: EVERY.includes(every) ? every : 40 };
}

// Messages that need factual or legal precision, or that stop contact, are never changed.
const TYPO_NEVER = /\b(not interested|no thanks|no thank you|unsubscribe|opt[- ]?out|stop (messaging|contacting|emailing)|remove me|leave me alone|don'?t contact|legal|contract|agreement|terms|gdpr|privacy|invoice|payment|refund|price|pricing|quote|fee|fees)\b|[$€£%]/i;

const FACTS = /\S*[\d@/:#]\S*|\{\{[^}]*\}\}/g; // numbers, links, emails, handles, tags and placeholders: must come out exactly as they went in

/**
 * Apply the typo engine to one message. Returns the text unchanged (changes: []) unless the global switch AND this workflow's
 * switch are on. Never throws, never saves, never sends: it only returns a string the caller then queues under the normal approval mode.
 * Names (prospect, company, sender) are passed as protected words; the result is dropped if any fact, placeholder or length limit would break.
 */
export async function typoed(text, kind, pro, p) {
  const none = { body: String(text), changes: [] };
  const flow = TYPO_FLOW[kind];
  if (!flow) return none;
  const s = await typoSettings();
  if (!s.on || !s[flow] || TYPO_NEVER.test(text)) return none;
  const keep = [pro?.name, pro?.company, p?.name].filter(Boolean).flatMap((x) => String(x).split(/[\s,.&()-]+/)).filter(Boolean);
  let r;
  try { r = mistake(text, { every: s.every, keep, seed: ((Number(pro?.id) || 0) * 31 + kind.charCodeAt(0) * 7 + kind.length) >>> 0 }); } catch { return none; }
  const same = (a, b) => JSON.stringify(a.match(FACTS) || []) === JSON.stringify(b.match(FACTS) || []);
  const bad = !r.changes.length || !same(text, r.modified) || BAD_CHARS.test(r.modified) || r.modified.split(/\s+/).length !== String(text).split(/\s+/).length
    || (kind === "invite" && r.modified.length > 200);
  return bad ? none : { body: r.modified, changes: r.changes };
}

// ---------- house rules: one text every writing skill reads first ----------

export const DEFAULT_RULES = `HOUSE RULES. Read these before you write anything. They beat any instruction in a skill that conflicts with them.

1. Connection notes, first messages, follow-ups and comments: write in lowercase. Start each sentence lowercase and write the word i as i. Names, companies and acronyms in the middle of a sentence keep their capitals. (The dashboard also applies this when the lowercase setting is on.)
2. Posts and profile text (headline, about): normal capitalisation.
3. Replies to a prospect: answer what they actually said, in plain words, short, in this profile's voice. Do not invent facts, prices or promises. Do not agree a meeting time (say you will send a link). If they say no or ask to stop, do not push.
4. No em dashes, no hype words, no invented facts. Keep every real fact.
5. Never add typos or misspellings on purpose. If the owner turned the typo engine on, the dashboard adds a few to some messages after you write them, and the owner sees the result on the approval card.

OWNER RULES (add your own below this line):
`;

/** The owner's house rules text. Unset or blank means the default above. */
export async function houseRules() {
  const r = await query("SELECT value FROM settings WHERE key='house_rules'");
  return r.length && r[0].value.trim() ? r[0].value : DEFAULT_RULES;
}

// ---------- the two doors ----------

async function recordEvent(b) {
  const kind = String(b.kind || "").slice(0, 40);
  if (!/^[a-z_]+$/.test(kind)) throw new FleetError("kind must be lowercase letters and underscores");
  const p = b.slug ? await getProfile(b.slug) : null;
  await log(p ? p.id : null, kind, { note: String(b.note || "").slice(0, 400), ok: b.ok !== false });
  return { recorded: true };
}

async function pendingOnboarding() {
  return { profiles: await query("SELECT slug,name,linkedin_url,bni_member,bni_url,chapter,sells,audience FROM profiles WHERE onboarding='requested' ORDER BY id") };
}

async function onboardingDone(b) {
  const p = await getProfile(b.slug);
  await query("UPDATE profiles SET onboarding='active' WHERE id=$1", [p.id]);
  await log(p.id, "onboarded", {});
  return { ok: true };
}

async function recordStats(b) {
  const p = await getProfile(b.slug);
  const n = (v) => (v === undefined || v === null || v === "" || Number.isNaN(Number(v)) ? null : Math.max(0, Math.round(Number(v))));
  await query("INSERT INTO profile_stats (profile_id, profile_views, post_impressions, search_appearances, followers) VALUES ($1,$2,$3,$4,$5)",
    [p.id, n(b.profile_views), n(b.post_impressions), n(b.search_appearances), n(b.followers)]);
  await log(p.id, "stats", { note: `views ${n(b.profile_views) ?? "-"}, impressions ${n(b.post_impressions) ?? "-"}, searches ${n(b.search_appearances) ?? "-"}` });
  return { recorded: true };
}

/** Autonomous outreach reporting: the profile's own task records what it did on LinkedIn. Only for the owner profile, only when live (score unlocked), only for approved drafts. */
async function recordOutreach(b) {
  const p = await getProfile(b.slug);
  requireLive(p);
  const id = Number(b.prospect_id) || 0;
  const pr = await query("SELECT * FROM prospects WHERE id=$1", [id]);
  if (!pr.length) throw new FleetError("prospect not found", 404);
  if (pr[0].owner_profile_id !== p.id) throw new FleetError("prospect belongs to another profile (or is unclaimed)", 409);
  const ev = String(b.event || "");
  // No follow or connection request until the real profile was checked against the name and company we hold.
  if ((ev === "followed" || ev === "invite_sent") && (await matchCheckOn()) && pr[0].match_status !== "matched")
    throw new FleetError("verify the match first: run verify_match with the name and company seen on the real profile", 409);
  if (ev === "followed") {
    await query("UPDATE prospects SET followed_at=COALESCE(followed_at, now()) WHERE id=$1", [id]);
  } else if (["invite_sent", "dm1_sent", "fu1_sent", "fu2_sent"].includes(ev)) {
    const kind = ev.replace("_sent", "").replace("invite", "invite");
    const d = await query("SELECT id FROM drafts WHERE prospect_id=$1 AND kind=$2 AND approval='approved' AND sent_at IS NULL ORDER BY id LIMIT 1", [id, kind]);
    if (!d.length) throw new FleetError(`no approved unsent ${kind} draft for this person`, 409);
    await markSent({ entity: "draft", id: d[0].id });
  } else if (ev === "connected") {
    const r = await query("UPDATE prospects SET status='connected', connected_at=COALESCE(connected_at, now()) WHERE id=$1 AND status='invited' RETURNING id", [id]);
    if (!r.length) throw new FleetError("prospect must be 'invited' first", 409);
  } else if (ev === "meeting") {
    const when = b.at ? new Date(b.at) : null;
    if (!when || Number.isNaN(when.getTime())) throw new FleetError("meeting needs a valid 'at' time", 422);
    await query("UPDATE prospects SET meeting_at=$2 WHERE id=$1", [id, when.toISOString()]);
  } else throw new FleetError("event must be followed|invite_sent|connected|dm1_sent|fu1_sent|fu2_sent|meeting");
  await log(p.id, "outreach", { prospect_id: id, event: ev, note: `${pr[0].name}: ${ev}` });
  return { ok: true, event: ev };
}

const PROVIDERS = ["linkedin", "bni"];
const ACCOUNT_STATUS = ["not_connected", "pending", "connected", "needs_signin"];

/** The worker reports what it saw in the owner's signed-in browser. It never receives or stores a password. */
async function accountStatus(b) {
  const p = await getProfile(b.slug);
  const provider = String(b.provider || "");
  if (!PROVIDERS.includes(provider)) throw new FleetError("provider must be linkedin|bni", 422);
  const status = String(b.status || "");
  if (!ACCOUNT_STATUS.includes(status) || status === "pending") throw new FleetError("status must be connected|needs_signin|not_connected", 422);
  await query(
    `INSERT INTO connected_accounts (profile_id,provider,status,note,last_checked_at) VALUES ($1,$2,$3,$4,now())
     ON CONFLICT (profile_id,provider) DO UPDATE SET status=$3, note=$4, last_checked_at=now()`,
    [p.id, provider, status, String(b.note || "").slice(0, 300)]
  );
  await log(p.id, "account_status", { provider, status });
  // A BNI sign-in after the first scan asks for one more read, so the draft card can use the BNI page too.
  if (provider === "bni" && status === "connected") await setSetting("scan_bni:" + p.slug, "1");
  return { ok: true, provider, status };
}

/** Accounts the dashboard shows as connected, so the watcher can notice when one is signed out. */
async function connectedAccounts() {
  const off = await pausedSlugs();
  return { accounts: (await query("SELECT p.slug, p.name, a.provider FROM connected_accounts a JOIN profiles p ON p.id=a.profile_id WHERE a.status='connected' ORDER BY p.id")).filter((r) => !off.has(r.slug)) };
}

/** Senders whose own pages still need reading: connected, and no card yet (or a draft that has not seen their BNI page). */
async function scanQueue() {
  const rows = await query(
    `SELECT p.slug, p.name, p.linkedin_url, p.bni_url, p.card_status,
            bool_or(a.provider='linkedin' AND a.status='connected') AS linkedin_ok,
            bool_or(a.provider='bni' AND a.status='connected') AS bni_ok
       FROM profiles p JOIN connected_accounts a ON a.profile_id=p.id
      WHERE p.card_status IN ('none','draft') GROUP BY p.id ORDER BY p.id`
  );
  const again = new Set((await query("SELECT key FROM settings WHERE key LIKE 'scan_bni:%' AND value='1'")).map((r) => r.key.slice(9)));
  const off = await pausedSlugs();
  return { scan: rows.filter((r) => !off.has(r.slug) && r.linkedin_ok && (r.card_status === "none" || (r.bni_ok && again.has(r.slug)))) };
}

/** Senders whose voice card the owner approved and whose profile has no score yet: the score and the rewrites come after the approval. */
async function scoreQueue() {
  const rows = await query(
    `SELECT p.slug, p.name, p.linkedin_url FROM profiles p
      WHERE p.card_status='approved'
        AND (p.score IS NULL OR EXISTS (SELECT 1 FROM settings s WHERE s.key='score_redo:' || p.slug AND s.value='1'))
        AND EXISTS (SELECT 1 FROM connected_accounts a WHERE a.profile_id=p.id AND a.provider='linkedin' AND a.status='connected')
      ORDER BY p.id`
  );
  const off = await pausedSlugs();
  return { score: rows.filter((r) => !off.has(r.slug)) };
}

/**
 * Posts the owner approved whose slot has come (or that have no slot), one per profile, for connected, active senders.
 * A profile that posted in the last 4 hours waits, so approved posts go out spread over the day and not in a burst. The watcher publishes them.
 */
async function publishQueue() {
  const off = await pausedSlugs();
  const rows = await query(
    `SELECT DISTINCT ON (p.id) p.slug, p.name, q.id AS post_id
       FROM posts q JOIN profiles p ON p.id=q.profile_id
       JOIN connected_accounts a ON a.profile_id=p.id AND a.provider='linkedin' AND a.status='connected'
      WHERE q.status='approved' AND (q.slot_at IS NULL OR q.slot_at <= now())
        AND NOT EXISTS (SELECT 1 FROM posts z WHERE z.profile_id=p.id AND z.status IN ('posted','measured') AND z.posted_at > now() - interval '4 hours')
      ORDER BY p.id, q.slot_at NULLS FIRST, q.id`);
  return { publish: rows.filter((r) => !off.has(r.slug)) };
}

const APPLIES = "^(headline|about|experience|banner)"; // sections the machine can put on LinkedIn itself

/** Rewrites the owner approved and nobody applied yet, for connected, active senders. The watcher puts them on LinkedIn. */
async function applyQueue() {
  const off = await pausedSlugs();
  const rows = await query(
    `SELECT p.slug, p.name, v.id, v.section, v.after_text AS text FROM profile_versions v JOIN profiles p ON p.id=v.profile_id
       JOIN connected_accounts a ON a.profile_id=p.id AND a.provider='linkedin' AND a.status='connected'
      WHERE v.approval='approved' AND v.applied_at IS NULL AND lower(v.section) ~ $1 ORDER BY v.id`, [APPLIES]);
  const by = new Map();
  for (const r of rows.filter((x) => !off.has(x.slug))) (by.get(r.slug) || by.set(r.slug, { slug: r.slug, name: r.name, items: [] }).get(r.slug)).items.push({ id: r.id, section: r.section, text: r.text });
  return { apply: [...by.values()] };
}

/** Worker door: the agent put one approved rewrite on LinkedIn and read it back. When none are left and the score is still under the outreach score, ask for a fresh score. */
async function versionApplied(b) {
  const p = await getProfile(b.slug);
  const r = await query("UPDATE profile_versions SET applied_at=now() WHERE id=$1 AND profile_id=$2 AND approval='approved' RETURNING id", [Number(b.id) || 0, p.id]);
  if (!r.length) throw new FleetError("only an approved rewrite of this profile can be marked applied", 409);
  await log(p.id, "profile_applied", { version_id: r[0].id });
  const left = await query("SELECT 1 FROM profile_versions WHERE profile_id=$1 AND approval='approved' AND applied_at IS NULL AND lower(section) ~ $2 LIMIT 1", [p.id, APPLIES]);
  if (!left.length && (p.score == null || p.score < p.outreach_unlock)) await setSetting(`score_redo:${p.slug}`, "1");
  return { ok: true };
}

/**
 * The pool refill job. When few people are left (pool_target minus pool_cap, 20 by default), one connected profile fills the pool again:
 * the BNI reader (a profile with Read BNI Connect on, normally Pawan) reads BNI; when BNI gives nothing more, the same run tops up from LinkedIn search.
 * Connection requests and follow-ups only ever happen on LinkedIn. Returns at most one job.
 */
async function poolQueue() {
  const target = await numSetting("pool_target", 100, 10, 1000), cap = await numSetting("pool_cap", 80, 5, 1000);
  const stats = await poolStats();
  if (stats.ready > Math.max(0, target - cap)) return { pool: [] };
  // One refill run per 6 hours, remembered here, so restarting the watcher does not start another one.
  const recent = await query("SELECT 1 FROM agent_reports WHERE task='pool' AND at > now() - interval '6 hours' LIMIT 1");
  if (recent.length) return { pool: [] };
  const off = await pausedSlugs();
  const live = (await query(
    `SELECT p.slug, p.name FROM profiles p JOIN connected_accounts a ON a.profile_id=p.id AND a.provider='linkedin' AND a.status='connected'
      WHERE p.card_status='approved' AND p.score IS NOT NULL AND p.score >= p.outreach_unlock ORDER BY p.id`)).filter((r) => !off.has(r.slug));
  let pick = null; // only a profile at or above the outreach score fills the pool: below it, the profile posts and rebuilds first
  for (const r of live) if (!pick && (await bniReadOn(r.slug))) pick = { ...r, bni: true };
  if (!pick && live[0]) pick = { ...live[0], bni: false };
  return { pool: pick ? [{ slug: pick.slug, name: pick.name, ready: stats.ready, want: target - stats.ready, bni: pick.bni }] : [] };
}

/** One row per sender with both providers, so the Connect page can show every sender at once (5 now, more later). */
export async function accountsOverview() {
  const profiles = await query("SELECT id, slug, name, linkedin_url, bni_member, bni_url, chapter, score, outreach_unlock, card_status FROM profiles ORDER BY id");
  const acc = await query("SELECT * FROM connected_accounts");
  const off = await pausedSlugs();
  return profiles.map((p) => {
    const by = (prov) => acc.find((a) => a.profile_id === p.id && a.provider === prov) || { status: "not_connected", note: "", account_url: null, last_checked_at: null };
    return { ...p, active: !off.has(p.slug), linkedin: by("linkedin"), bni: by("bni") };
  });
}

// ---------- voice card and strategy card (written by the connect scan, approved by the owner) ----------

const list = (v, max = 12, len = 60) =>
  (Array.isArray(v) ? v : String(v || "").split(/[,\n]/)).map((x) => String(x).trim().slice(0, len)).filter(Boolean).slice(0, max);

export function cleanStrategy(s = {}) {
  const angle_map = {};
  for (const [k, v] of Object.entries(s.angle_map && typeof s.angle_map === "object" ? s.angle_map : {}).slice(0, 20)) {
    const key = String(k).trim().slice(0, 60), val = String(v || "").trim().slice(0, 240);
    if (key && val) angle_map[key] = val;
  }
  const out = {
    sells: String(s.sells || "").trim().slice(0, 300),
    network: list(s.network),
    wants: list(s.wants),
    gap_categories: list(s.gap_categories),
    angle_map,
  };
  if (JSON.stringify(out).includes("{{")) throw new FleetError("strategy card has an unfilled {{placeholder}}", 422);
  return out;
}

function cardProblems(voice, st) {
  const bad = [];
  if (String(voice || "").trim().length < 40) bad.push("voice card is empty or too short");
  if (!st.sells) bad.push("'sells' is empty");
  if (!st.wants.length) bad.push("'wants' is empty");
  if (!st.gap_categories.length) bad.push("no gap categories");
  for (const c of st.gap_categories) if (!st.angle_map[c]) bad.push(`gap category '${c}' has no angle`);
  return bad;
}

export async function getCard(slug) {
  const p = await getProfile(slug);
  const raw = p.strategy || {};
  const st = cleanStrategy({
    ...raw,
    sells: raw.sells || p.sells || "",
    wants: Array.isArray(raw.wants) && raw.wants.length ? raw.wants : p.audience ? [p.audience] : [],
  });
  return { slug: p.slug, name: p.name, voice: p.voice || "", strategy: st, card_status: p.card_status, problems: cardProblems(p.voice, st) };
}

/** Worker door: writes a DRAFT card after reading the sender's own LinkedIn and BNI profile. It cannot overwrite an approved card. */
async function cardSave(b) {
  const p = await getProfile(b.slug);
  if (p.card_status === "approved") throw new FleetError("the owner already approved this card. The owner edits it in the dashboard.", 409);
  const voice = String(b.voice || "").trim();
  if (voice.length < 40) throw new FleetError("voice card is empty or too short", 422);
  if (BAD_CHARS.test(voice)) throw new FleetError("voice card contains em dash or invisible characters", 422);
  const st = cleanStrategy(b.strategy || {});
  await query("UPDATE profiles SET voice=$2, strategy=$3::jsonb, card_status='draft' WHERE id=$1", [p.id, voice, JSON.stringify(st)]);
  await log(p.id, "card_drafted", { categories: st.gap_categories.length });
  await setSetting("scan_bni:" + p.slug, "0");
  return { ok: true, card_status: "draft", problems: cardProblems(voice, st) };
}

/** Connections the owner asked for that the worker has not checked yet. */
/** Slugs the owner switched off. The watcher skips them; the profile and its data stay. Stored as settings 'profile_off:<slug>'='1'. */
async function pausedSlugs() {
  return new Set((await query("SELECT key FROM settings WHERE key LIKE 'profile_off:%' AND value='1'")).map((r) => r.key.slice("profile_off:".length)));
}

/**
 * Regenerate: the owner asks for a fresh version of an item still waiting for approval.
 * The request is a setting 'regen:<entity>:<id>' = {note, at}. The watcher rewrites the text and the request is deleted.
 */
const REGEN = { draft: ["drafts", "body", "approval"], post: ["posts", "body", "status"], engagement: ["engagements", "body", "approval"], profile_version: ["profile_versions", "after_text", "approval"] };

async function regenRequest(b) {
  const m = REGEN[b.entity];
  if (!m) throw new FleetError("bad entity");
  const id = Number(b.id) || 0;
  const r = await query(`SELECT ${m[2]} AS st FROM ${m[0]} WHERE id=$1`, [id]);
  if (!r.length) throw new FleetError("not found", 404);
  if (r[0].st !== "pending") throw new FleetError(`already ${r[0].st}`, 409);
  await setSetting(`regen:${b.entity}:${id}`, JSON.stringify({ note: String(b.note || "").slice(0, 300), at: new Date().toISOString() }));
  return { ok: true };
}

async function regenKeys() {
  return new Set((await query("SELECT key FROM settings WHERE key LIKE 'regen:%'")).map((r) => r.key.slice(6)));
}

/** Requests the watcher should rewrite now. Requests for items that are no longer pending, or whose profile is paused, are dropped or skipped. */
async function regenQueue() {
  const off = await pausedSlugs();
  const out = [];
  for (const s of await query("SELECT key, value FROM settings WHERE key LIKE 'regen:%'")) {
    const [entity, idText] = s.key.slice(6).split(":");
    const m = REGEN[entity], id = Number(idText);
    const r = m ? await query(`SELECT t.${m[1]} AS text, t.${m[2]} AS st, pf.slug, pf.name${entity === "profile_version" ? ", t.section AS label" : entity === "post" ? ", t.post_type AS label" : ", t.kind AS label"} FROM ${m[0]} t JOIN profiles pf ON pf.id=t.profile_id WHERE t.id=$1`, [id]) : [];
    if (!r.length || r[0].st !== "pending") { await query("DELETE FROM settings WHERE key=$1", [s.key]); continue; }
    if (off.has(r[0].slug)) continue;
    let note = ""; try { note = JSON.parse(s.value).note || ""; } catch {}
    out.push({ entity, id, slug: r[0].slug, name: r[0].name, label: r[0].label, text: r[0].text, note });
  }
  return { regen: out };
}

/** The watcher's rewrite lands here. Only an item still waiting for approval can change. */
async function regenApply(b) {
  const m = REGEN[b.entity];
  if (!m) throw new FleetError("bad entity");
  const id = Number(b.id) || 0;
  const text = String(b.text || "").trim();
  if (text.length < 2 || text.length > 3000) throw new FleetError("text must be 2 to 3000 characters", 422);
  if (text.includes("{{")) throw new FleetError("unfilled {{placeholder}}", 422);
  const r = await query(`SELECT ${m[2]} AS st${b.entity === "draft" ? ", kind" : ""} FROM ${m[0]} WHERE id=$1`, [id]);
  if (!r.length) throw new FleetError("not found", 404);
  if (r[0].st !== "pending") throw new FleetError(`already ${r[0].st}`, 409);
  if (b.entity === "draft" && r[0].kind === "invite" && text.length > 300) throw new FleetError("a connection note is 300 characters at most", 422);
  if (b.entity === "post") await query("UPDATE posts SET body=$2, first_line=$3, humanizer_score=NULL WHERE id=$1", [id, text, text.split("\n")[0].slice(0, 200)]);
  else if (b.entity === "draft") {
    const d = (await query("SELECT d.kind, d.profile_id, d.prospect_id FROM drafts d WHERE d.id=$1", [id]))[0];
    const [pro, p] = [(await query("SELECT * FROM prospects WHERE id=$1", [d.prospect_id]))[0], (await query("SELECT * FROM profiles WHERE id=$1", [d.profile_id]))[0]];
    const plain = await styled(text), t = await typoed(plain, d.kind, pro, p);
    await query("UPDATE drafts SET body=$2, humanizer_score=NULL, body_original=$3, typo_changes=$4::jsonb WHERE id=$1", [id, t.body, t.changes.length ? plain : null, t.changes.length ? JSON.stringify(t.changes) : null]);
  }
  else if (b.entity === "engagement") await query("UPDATE engagements SET body=$2, humanizer_score=NULL WHERE id=$1", [id, await styled(text)]);
  else await query("UPDATE profile_versions SET after_text=$2 WHERE id=$1", [id, text]);
  await query("DELETE FROM settings WHERE key=$1", [`regen:${b.entity}:${id}`]);
  return { ok: true };
}

/**
 * Image bank. Every picture belongs to one profile and is only ever listed, picked or used for that profile.
 * Upload and delete are the owner's. The worker may pick an unused picture for a post and mark it used (once).
 * Stored in the database (3 MB each, 200 per profile), so no extra storage plan is needed yet.
 */
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const IMAGE_MAX = 3 * 1024 * 1024, IMAGE_PER_PROFILE = 200;

async function imageUpload(b) {
  const p = await getProfile(b.slug);
  const mime = String(b.mime || "");
  if (!IMAGE_TYPES.has(mime)) throw new FleetError("only PNG, JPG or WEBP pictures", 422);
  const data = Buffer.from(String(b.data || ""), "base64");
  if (!data.length) throw new FleetError("empty picture", 422);
  if (data.length > IMAGE_MAX) throw new FleetError("picture is over 3 MB: make it smaller", 422);
  const n = (await query("SELECT count(*)::int AS n FROM profile_images WHERE profile_id=$1", [p.id]))[0].n;
  if (n >= IMAGE_PER_PROFILE) throw new FleetError(`this profile already has ${IMAGE_PER_PROFILE} pictures`, 409);
  const sha = createHash("sha256").update(data).digest("hex");
  if ((await query("SELECT 1 FROM profile_images WHERE profile_id=$1 AND sha=$2", [p.id, sha])).length) throw new FleetError("this picture is already in the bank", 409);
  const r = await query("INSERT INTO profile_images (profile_id,name,mime,bytes,sha,data) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id", [p.id, String(b.name || "").slice(0, 120), mime, data.length, sha, data]);
  return { ok: true, id: r[0].id };
}

async function imageDelete(b) {
  const r = await query("DELETE FROM profile_images WHERE id=$1 RETURNING id", [Number(b.id) || 0]);
  if (!r.length) throw new FleetError("not found", 404);
  return { ok: true };
}

/** The bank of one profile, without the picture bytes. Returns null when the table does not exist yet (database not updated). */
export async function profileImages(slug) {
  try {
    const p = await getProfile(slug);
    return await query("SELECT id, name, bytes, note, used_at, used_post_id FROM profile_images WHERE profile_id=$1 ORDER BY used_at NULLS FIRST, id", [p.id]);
  } catch (e) { if (e instanceof FleetError) throw e; return null; }
}

/** One picture's bytes for the dashboard. */
export async function imageData(id) {
  const r = await query("SELECT mime, data FROM profile_images WHERE id=$1", [Number(id) || 0]);
  return r.length ? r[0] : null;
}

/** The picture for a post, from this profile's bank only: the one reserved for that post, else the oldest free one. null = none: the owner must be told. */
async function imagePick(b) {
  const p = await getProfile(b.slug);
  const post = Number(b.post_id) || null;
  const r = await query("SELECT id, name, mime, data FROM profile_images WHERE profile_id=$1 AND used_at IS NULL AND (used_post_id IS NULL OR used_post_id=$2) ORDER BY (used_post_id IS NOT NULL) DESC, id LIMIT 1", [p.id, post]);
  const left = (await query("SELECT count(*)::int AS n FROM profile_images WHERE profile_id=$1 AND used_at IS NULL AND used_post_id IS NULL", [p.id]))[0].n;
  if (!r.length) return { image: null, left: 0 };
  return { image: { id: r[0].id, name: r[0].name, mime: r[0].mime, data: Buffer.from(r[0].data).toString("base64") }, left };
}

/** Pictures nobody has described yet, per profile. The watcher has the agent look at them and write a short note. */
async function imageStudyQueue() {
  const off = await pausedSlugs();
  const rows = await query("SELECT pf.slug, pf.name, array_agg(i.id ORDER BY i.id) AS ids FROM profile_images i JOIN profiles pf ON pf.id=i.profile_id WHERE i.note='' GROUP BY pf.slug, pf.name");
  return { study: rows.filter((r) => !off.has(r.slug)).map((r) => ({ slug: r.slug, name: r.name, ids: r.ids.slice(0, 8) })) };
}

async function ownImage(b) {
  const p = await getProfile(b.slug);
  const r = await query("SELECT id, name, mime, data FROM profile_images WHERE id=$1 AND profile_id=$2", [Number(b.id) || 0, p.id]);
  if (!r.length) throw new FleetError("that picture is not in this profile's bank", 403);
  return { p, img: r[0] };
}

async function imageGet(b) {
  const { img } = await ownImage(b);
  return { id: img.id, name: img.name, mime: img.mime, data: Buffer.from(img.data).toString("base64") };
}

async function imageNote(b) {
  const { img } = await ownImage(b);
  const note = String(b.note || "").trim().slice(0, 400);
  if (!note) throw new FleetError("note required", 422);
  await query("UPDATE profile_images SET note=$2 WHERE id=$1", [img.id, note]);
  return { ok: true };
}

/** What this profile can still use: free pictures with their notes (no bytes). The agent matches posts to these. */
async function imageBank(b) {
  const p = await getProfile(b.slug);
  const free = await query("SELECT id, name, note FROM profile_images WHERE profile_id=$1 AND used_at IS NULL AND used_post_id IS NULL ORDER BY id", [p.id]);
  return { free };
}

/** Reserve a free picture of this profile for one of this profile's posts. */
async function imageAssign(b) {
  const { p, img } = await ownImage({ slug: b.slug, id: b.image_id });
  const post = await query("SELECT id FROM posts WHERE id=$1 AND profile_id=$2", [Number(b.post_id) || 0, p.id]);
  if (!post.length) throw new FleetError("that post is not this profile's", 403);
  const r = await query("UPDATE profile_images SET used_post_id=$2 WHERE id=$1 AND used_at IS NULL AND used_post_id IS NULL RETURNING id", [img.id, post[0].id]);
  if (!r.length) throw new FleetError("that picture is already taken", 409);
  return { ok: true };
}

/** A picture the machine made (no fitting one in the bank). It goes in the same bank, reserved for the post, and the owner is told. */
async function imageAddGenerated(b) {
  const p = await getProfile(b.slug);
  const post = await query("SELECT id FROM posts WHERE id=$1 AND profile_id=$2", [Number(b.post_id) || 0, p.id]);
  if (!post.length) throw new FleetError("that post is not this profile's", 403);
  const data = Buffer.from(String(b.data || ""), "base64");
  if (!data.length || data.length > IMAGE_MAX) throw new FleetError("picture must be 1 byte to 3 MB", 422);
  const sha = createHash("sha256").update(data).digest("hex");
  const r = await query("INSERT INTO profile_images (profile_id,name,mime,bytes,sha,data,note,used_post_id) VALUES ($1,$2,'image/png',$3,$4,$5,$6,$7) ON CONFLICT (profile_id, sha) DO NOTHING RETURNING id",
    [p.id, String(b.name || "made-by-machine.png").slice(0, 120), data.length, sha, data, String(b.note || "Made by the machine, no fitting picture was in the bank").slice(0, 400), post[0].id]);
  if (r.length) await log(p.id, "image_generated", { image_id: r[0].id, post_id: post[0].id });
  return { ok: true, id: r.length ? r[0].id : null };
}

/**
 * Posting scheduler: profiles that are connected, have an approved card and are not paused (any score),
 * and have fewer posts this week than allowed. The allowance is the profile's weekly target, capped by the owner setting post_week_max (default 21, the most a profile may aim for).
 */
async function postQueue() {
  const off = await pausedSlugs();
  const max = await numSetting("post_week_max", 21, 0, 21); // was 2 by default: it silently held every profile to 2 posts a week whatever its own target said
  const rows = await query(
    `SELECT p.slug, p.name, p.weekly_post_target AS target,
            (SELECT count(*)::int FROM posts q WHERE q.profile_id=p.id AND q.status<>'rejected' AND q.created_at > now() - interval '7 days') AS recent
       FROM profiles p JOIN connected_accounts a ON a.profile_id=p.id AND a.provider='linkedin' AND a.status='connected'
      WHERE p.card_status='approved' AND COALESCE(cardinality(p.themes), 0) > 0`); // posting runs at any score; no themes yet = nothing to write about (an alert asks the owner to add some): below the outreach score a profile posts and rebuilds itself first
  return { post: rows.filter((r) => !off.has(r.slug)).map((r) => ({ slug: r.slug, name: r.name, need: Math.min(r.target, max) - r.recent })).filter((r) => r.need > 0) };
}

/** A picture goes on one post, once. A profile can only use its own pictures and its own posts. */
async function imageUse(b) {
  const p = await getProfile(b.slug);
  const img = await query("SELECT id, used_at FROM profile_images WHERE id=$1 AND profile_id=$2", [Number(b.id) || 0, p.id]);
  if (!img.length) throw new FleetError("that picture is not in this profile's bank", 403);
  if (img[0].used_at) throw new FleetError("that picture was already used", 409);
  const post = await query("SELECT id FROM posts WHERE id=$1 AND profile_id=$2", [Number(b.post_id) || 0, p.id]);
  if (!post.length) throw new FleetError("that post is not this profile's", 403);
  await query("UPDATE profile_images SET used_at=now(), used_post_id=$2 WHERE id=$1", [img[0].id, post[0].id]);
  return { ok: true };
}

/** Google Calendar, one per profile: the owner's own Google sign-in, kept encrypted as setting 'gcal:<slug>'. */
export async function gcalSave(slug, refreshToken, email) {
  const p = await getProfile(slug);
  await setSetting(`gcal:${p.slug}`, gcal.seal(JSON.stringify({ refresh_token: refreshToken, email })));
  await query("DELETE FROM settings WHERE key=$1", [`gcal_pending:${p.slug}`]);
  await log(p.id, "gcal_connected", { email });
}

/** The owner asked to connect Google for this profile: the watcher opens that profile's own browser window at Google's sign-in (setting 'gcal_pending:<slug>', valid 15 minutes). */
async function gcalRequest(slug) {
  const p = await getProfile(slug);
  if (!gcal.configured()) throw new FleetError("Google is not set up on the server yet (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET)", 409);
  // The value changes on every click, so the watcher knows a new window is wanted even when an old ask is still open.
  await setSetting(`gcal_pending:${p.slug}`, String(Date.now()));
  await log(p.id, "gcal_requested", {});
}

/** Worker door: the signed Google sign-in link for one profile. The origin is the dashboard's own address, where Google sends the answer back. */
async function gcalLink(b) {
  const p = await getProfile(b.slug);
  const origin = String(b.origin || "").replace(/\/$/, "");
  if (!/^https?:\/\/[^/\s]+$/.test(origin)) throw new FleetError("origin must be the dashboard address", 422);
  if (!gcal.configured()) throw new FleetError("Google is not set up on the server yet", 409);
  return { url: gcal.authUrl(`${origin}/api/google/callback`, p.slug) };
}

async function gcalRead(slug) {
  const r = await query("SELECT value FROM settings WHERE key=$1", [`gcal:${slug}`]);
  if (!r.length) return null;
  try { return JSON.parse(gcal.open(r[0].value)); } catch { return null; }
}

/** For the profile page: is Google set up on the server, and is this profile connected (and as which account)? */
export async function gcalStatus(slug) {
  const t = await gcalRead(slug);
  const w = await query("SELECT 1 FROM settings WHERE key=$1 AND set_at > now() - interval '15 minutes'", [`gcal_pending:${slug}`]);
  return { configured: gcal.configured(), connected: !!t, email: t?.email || "", pending: w.length > 0 };
}

/** Book a Google Meet on this profile's own calendar for a prospect, and give back the line to send them on LinkedIn. The owner sends it; nothing is sent here. */
async function bookMeeting(b) {
  const pr = await query("SELECT id, name, owner_profile_id FROM prospects WHERE id=$1", [Number(b.prospect_id) || 0]);
  if (!pr.length || !pr[0].owner_profile_id) throw new FleetError("prospect not found", 404);
  const p = (await query("SELECT * FROM profiles WHERE id=$1", [pr[0].owner_profile_id]))[0];
  const t = await gcalRead(p.slug);
  if (!t) throw new FleetError(`connect Google Calendar on ${p.name}'s profile page first`, 409);
  const m = String(b.start || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!m) throw new FleetError("pick a date and time", 422);
  const minutes = Number(b.minutes) || 30;
  if (minutes < 15 || minutes > 120) throw new FleetError("a meeting is 15 to 120 minutes", 422);
  const tz = validTz(p.timezone) ? p.timezone : "Asia/Kolkata";
  const startMs = localToUtc(+m[1], +m[2], +m[3], +m[4], +m[5], tz);
  if (startMs < Date.now()) throw new FleetError("pick a time in the future", 422);
  let made;
  try {
    made = await gcal.createMeet(t.refresh_token, { title: `Call with ${pr[0].name || "a prospect"} (${p.name})`, description: "Booked from Orbit. The Meet link was sent to the prospect in a LinkedIn message.", startIso: new Date(startMs).toISOString(), minutes, timeZone: tz });
  } catch (e) { throw new FleetError(`Google Calendar: ${e.message}`, 502); }
  await log(p.id, "meeting_booked", { prospect_id: pr[0].id, link: made.link, start: new Date(startMs).toISOString() });
  const when = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(startMs));
  return { ok: true, link: made.link, event_url: made.eventUrl, text: await styled(`Here is the link for our call on ${when} (${tz}): ${made.link}`) };
}

async function pendingConnections() {
  const off = await pausedSlugs();
  const pending = await query(
    `SELECT p.slug, p.name, a.provider, a.account_url, p.linkedin_url, p.bni_url, p.chapter, p.card_status
       FROM connected_accounts a JOIN profiles p ON p.id=a.profile_id WHERE a.status='pending' ORDER BY a.requested_at`
  );
  // Google sign-in asks (provider 'google') ride in the same list; the watcher opens the profile's browser at Google's page for them.
  const goog = await query(
    `SELECT p.slug, p.name, 'google' AS provider, s.value AS ask FROM settings s JOIN profiles p ON 'gcal_pending:' || p.slug = s.key
      WHERE s.set_at > now() - interval '15 minutes' ORDER BY s.set_at`);
  return { pending: [...pending, ...goog].filter((r) => !off.has(r.slug)) };
}

// ---------- discovery by LinkedIn search, and the match check ----------

const TITLES = new Set(["mr", "mrs", "ms", "dr", "prof", "ca", "cs", "er"]);
const nameTokens = (s) =>
  String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w && !TITLES.has(w));

/** Same person if the token sets are equal, or the shorter name (at least 2 tokens) sits inside the longer one. */
export function namesMatch(a, b) {
  const x = nameTokens(a), y = nameTokens(b);
  if (!x.length || !y.length) return false;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  if (short.length < 2) return short.length === long.length && short[0] === long[0];
  return short.every((t) => long.includes(t));
}

const companiesMatch = (a, b) => {
  const x = normCompany(a), y = normCompany(b);
  return !!x && !!y && (x === y || (Math.min(x.length, y.length) >= 4 && (x.includes(y) || y.includes(x))));
};


/** Worker door: people found by the sender's own LinkedIn searches. Needs an approved strategy card, an on-strategy industry and a real hook. */
async function findCandidates(b) {
  const p = await getProfile(b.slug);
  requireLive(p);
  if (p.card_status !== "approved") throw new FleetError(`approve ${p.slug}'s strategy card first (dashboard, Connect accounts)`, 403);
  const st = cleanStrategy(p.strategy || {});
  const allowed = new Set([...st.gap_categories, ...st.wants].map((x) => x.toLowerCase()));
  const used = await query("SELECT COALESCE(sum((detail->>'read')::int),0)::int AS n FROM events WHERE profile_id=$1 AND kind='find' AND at >= date_trunc('day', now())", [p.id]);
  const cap = await numSetting("search_cap", 25, 1, 100);
  const left = cap - used[0].n;
  if (left <= 0) throw new FleetError(`daily search cap reached for '${p.slug}' (${cap} profiles read)`, 429);
  const rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, left);
  const out = { read: rows.length, added: 0, already_known: 0, skipped_no_hook: 0, skipped_off_strategy: 0, invalid_urls: 0 };
  for (const r of rows) {
    const url_norm = normUrl(r.url);
    if (!url_norm) { out.invalid_urls++; continue; }
    if (String(r.hook || "").trim().length < 10) { out.skipped_no_hook++; continue; }
    if (!allowed.has(String(r.industry || "").trim().toLowerCase())) { out.skipped_off_strategy++; continue; }
    const ins = await query(
      `INSERT INTO prospects (url_norm,url,name,company,company_norm,role,hook,extra,source,country,industry,found_for_profile_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,'linkedin_search',$9,$10,$11) ON CONFLICT (url_norm) DO NOTHING RETURNING id`,
      [url_norm, String(r.url), String(r.name || "").slice(0, 120), String(r.company || "").slice(0, 120), normCompany(r.company), String(r.role || "").slice(0, 160),
       String(r.hook).trim().slice(0, 300), JSON.stringify({ search: String(b.search || "").slice(0, 200) }), String(r.country || "").slice(0, 60), String(r.industry).trim().slice(0, 60), p.id]
    );
    ins.length ? out.added++ : out.already_known++;
  }
  await log(p.id, "find", { read: rows.length, added: out.added, search: String(b.search || "").slice(0, 120) });
  return { ...out, read_left_today: left - rows.length };
}

/** The check before any follow or connection request: the name and company seen on the real profile must match what we hold. */
async function verifyMatch(b) {
  const p = await getProfile(b.slug);
  const id = Number(b.prospect_id) || 0;
  const pr = await query("SELECT * FROM prospects WHERE id=$1", [id]);
  if (!pr.length) throw new FleetError("prospect not found", 404);
  const x = pr[0];
  if (x.owner_profile_id !== p.id) throw new FleetError("prospect belongs to another profile (or is unclaimed)", 409);
  if (!String(b.seen_name || "").trim()) throw new FleetError("seen_name is required: the name shown on the real profile", 422);
  if (x.company && !String(b.seen_company || "").trim()) throw new FleetError("seen_company is required: we hold a company for this person, read it on the profile too", 422);
  const nameOk = namesMatch(x.name, b.seen_name);
  const coOk = !x.company || companiesMatch(x.company, b.seen_company);
  const ok = nameOk && coOk;
  const note = ok ? "name and company match" : `${nameOk ? "" : `name: held '${x.name}', seen '${b.seen_name}'. `}${coOk ? "" : `company: held '${x.company}', seen '${b.seen_company}'.`}`.trim();
  await query("UPDATE prospects SET match_status=$2, match_note=$3 WHERE id=$1", [x.id, ok ? "matched" : "mismatch", note]);
  if (!ok) await stopProspect(x.id, "stopped", "match check failed: wrong person");
  await log(p.id, "match", { prospect_id: x.id, ok });
  return { ok, match_status: ok ? "matched" : "mismatch", note };
}

// ---------- daily batch, staggered send times ----------


/** Today's batch for one sender: 5 people spread over the card's gap categories (start rotates daily), then any leftover. */
async function claimDaily(b) {
  const p = await getProfile(b.slug);
  requireLive(p);
  if (p.card_status !== "approved") throw new FleetError(`approve ${p.slug}'s strategy card first (dashboard, Connect accounts)`, 403);
  const cats = cleanStrategy(p.strategy || {}).gap_categories;
  if (!cats.length) throw new FleetError("the strategy card has no gap categories", 422);
  const used = await query("SELECT COALESCE(sum((detail->>'n')::int),0)::int AS n FROM events WHERE profile_id=$1 AND kind='claim' AND at >= date_trunc('day', now())", [p.id]);
  // Each profile gets its own random batch between new_per_day and new_per_day_max, fixed for the whole day.
  const lo = await numSetting("new_per_day", 5, 1, 20), hi = Math.max(lo, await numSetting("new_per_day_max", 8, 1, 20));
  const batch = lo + Math.floor(mulberry(p.id * 100003 + Math.floor(Date.now() / 86400000))() * (hi - lo + 1));
  const want = Math.min(batch - used[0].n, Number(b.n) || batch);
  if (want <= 0) throw new FleetError(`daily batch of ${batch} already claimed for '${p.slug}'`, 429);
  const day = Math.floor(Date.now() / 86400000);
  const order = cats.map((_, i) => cats[(i + day) % cats.length]);
  const per = Math.ceil(want / order.length);
  const got = [];
  const attempt = async (n, industry) => {
    try { got.push(...(await claim({ slug: p.slug, n, industry })).claimed); return true; }
    catch (e) { if (e instanceof FleetError && e.code === 429) return false; throw e; }
  };
  for (const c of order) {
    if (got.length >= want) break;
    if (!(await attempt(Math.min(per, want - got.length), c))) break;
  }
  if (got.length < want) await attempt(want - got.length, null);
  const by_industry = {};
  for (const r of got) by_industry[r.industry || "other"] = (by_industry[r.industry || "other"] || 0) + 1;
  return { claimed: got, by_industry, wanted: want, batch_left_today: batch - used[0].n - got.length };
}

const COUNTRY_TZ = {
  india: "Asia/Kolkata", in: "Asia/Kolkata", uk: "Europe/London", "united kingdom": "Europe/London", gb: "Europe/London",
  us: "America/New_York", usa: "America/New_York", "united states": "America/New_York", canada: "America/Toronto",
  uae: "Asia/Dubai", "united arab emirates": "Asia/Dubai", singapore: "Asia/Singapore", australia: "Australia/Sydney",
  germany: "Europe/Berlin", france: "Europe/Paris", netherlands: "Europe/Amsterdam", ireland: "Europe/Dublin",
};
const validTz = (tz) => { try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; } };

function tzParts(tz, date) {
  const o = {};
  for (const x of new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(date)) o[x.type] = +x.value;
  return o;
}
/** UTC milliseconds for a wall-clock time in a time zone. */
export function localToUtc(y, m, d, h, mi, tz) {
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const o = tzParts(tz, new Date(guess));
  return guess - (Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute, o.second) - guess);
}
const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const WINDOW_START_MIN = 9 * 60 + 30, WINDOW_LEN_MIN = 8 * 60, MIN_GAP_MS = 7 * 60000;

/** Gives every approved, unsent draft a random send time in its prospect's business hours (09:30 to 17:30 local), at least 7 minutes from any other draft of any sender. */
async function assignSendTimes(b) {
  const p = await getProfile(b.slug);
  const rows = await query(
    `SELECT d.id, pr.country FROM drafts d JOIN prospects pr ON pr.id=d.prospect_id
      WHERE d.profile_id=$1 AND d.approval='approved' AND d.sent_at IS NULL AND d.send_at IS NULL ORDER BY d.id`, [p.id]);
  const taken = (await query("SELECT send_at FROM drafts WHERE send_at IS NOT NULL AND send_at >= now() - interval '1 day'")).map((r) => new Date(r.send_at).getTime());
  const rng = b.seed != null ? mulberry(Number(b.seed) || 1) : Math.random;
  const now = Date.now(), out = [], unplaced = [];
  for (const r of rows) {
    let tz = COUNTRY_TZ[String(r.country || "").trim().toLowerCase()] || p.timezone || "UTC";
    if (!validTz(tz)) tz = "UTC";
    let placed = null;
    for (let day = 0; day < 3 && !placed; day++) {
      const o = tzParts(tz, new Date(now + day * 86400000));
      for (let t = 0; t < 60 && !placed; t++) {
        const min = WINDOW_START_MIN + Math.floor(rng() * WINDOW_LEN_MIN);
        const at = localToUtc(o.year, o.month, o.day, Math.floor(min / 60), min % 60, tz);
        if (at > now + 2 * 60000 && taken.every((x) => Math.abs(x - at) >= MIN_GAP_MS)) placed = at;
      }
    }
    if (!placed) { unplaced.push(r.id); continue; }
    taken.push(placed);
    await query("UPDATE drafts SET send_at=$2 WHERE id=$1", [r.id, new Date(placed).toISOString()]);
    out.push({ draft_id: r.id, send_at: new Date(placed).toISOString(), tz });
  }
  await log(p.id, "send_times", { assigned: out.length });
  return { assigned: out, unplaced };
}

/** What the worker may send right now for one sender: approved, unsent, send time reached, person verified. */
async function dueToSend(b) {
  const p = await getProfile(b.slug);
  const due = await query(
    `SELECT d.id AS draft_id, d.kind, d.body, d.send_at, pr.id AS prospect_id, pr.name, pr.url, pr.company, pr.match_status
       FROM drafts d JOIN prospects pr ON pr.id=d.prospect_id
      WHERE d.profile_id=$1 AND d.approval='approved' AND d.sent_at IS NULL AND d.send_at IS NOT NULL AND d.send_at <= now()
        AND pr.status NOT IN ('replied','stopped','closed')
      ORDER BY d.send_at`, [p.id]);
  const wait = await query("SELECT count(*)::int AS n FROM drafts WHERE profile_id=$1 AND approval='approved' AND sent_at IS NULL AND (send_at IS NULL OR send_at > now())", [p.id]);
  return { due, waiting: wait[0].n };
}

// ---------- replies: the owner writes, the worker sends ----------

/** What the worker may send now: replies the owner saved. Each is sent once, to that prospect only. */
async function dueReplies(b) {
  const p = await getProfile(b.slug);
  if (!(await repliesOn())) return { due: [], replies_off: true };
  return {
    due: await query(
      `SELECT r.id, r.body, r.inbound_text, pr.id AS prospect_id, pr.name, pr.url
         FROM replies r JOIN prospects pr ON pr.id=r.prospect_id
        WHERE r.profile_id=$1 AND r.status='ready' ORDER BY r.ready_at`, [p.id]),
  };
}

/** Reply writer (owner setting, default off): "draft" = the machine writes the answer and you read and send it; "auto" = it writes and the saved reply goes out by itself (when Replies is Automatic). */
export async function replyWriter() {
  const r = await query("SELECT value FROM settings WHERE key='reply_writer'");
  return r.length && ["draft", "auto"].includes(r[0].value) ? r[0].value : "off";
}

/** One check for every saved reply, written by the owner or by the machine. */
function checkReplyBody(raw) {
  const body = String(raw || "").trim();
  if (!body) throw new FleetError("Write your reply first", 422);
  if (body.length > 2000) throw new FleetError("Keep the reply under 2000 characters", 422);
  if (body.includes("{{")) throw new FleetError("The reply has an unfilled {{placeholder}}", 422);
  return body;
}

// A person who says no, or who is arranging a meeting, is never answered by the machine on its own.
const NOT_FOR_MACHINE = /\b(not interested|no thanks|no thank you|unsubscribe|stop (messaging|contacting|emailing)|remove me|leave me alone|don'?t contact)\b/i;

/** Replies waiting for a machine-written answer (only when the reply writer is on). The watcher starts one job per reply. */
async function replyDraftQueue() {
  if ((await replyWriter()) === "off") return { reply_draft: [] };
  const off = await pausedSlugs();
  const rows = await query(
    `SELECT r.id, r.inbound_text, pr.id AS prospect_id, pr.name, pr.company, p.slug, p.name AS sender
       FROM replies r JOIN prospects pr ON pr.id=r.prospect_id JOIN profiles p ON p.id=r.profile_id
      WHERE r.status='awaiting_human' AND r.body IS NULL AND length(trim(r.inbound_text)) > 0 ORDER BY r.created_at LIMIT 5`);
  return { reply_draft: rows.filter((r) => !off.has(r.slug)) };
}

/** The machine's answer to one reply. Draft mode, a "no", or a meeting ask: it waits for the owner. Auto mode otherwise: it is saved as ready. */
async function replyDraft(b) {
  const p = await getProfile(b.slug);
  const r = await query("SELECT * FROM replies WHERE id=$1", [Number(b.id) || 0]);
  if (!r.length) throw new FleetError("reply not found", 404);
  if (r[0].profile_id !== p.id) throw new FleetError("this reply belongs to another profile", 409);
  if (r[0].status !== "awaiting_human") throw new FleetError(`reply is ${r[0].status}, not waiting for an answer`, 409);
  const mode = await replyWriter();
  if (mode === "off") throw new FleetError("the reply writer is off", 409);
  const body = checkReplyBody(b.body);
  const send = mode === "auto" && !NOT_FOR_MACHINE.test(r[0].inbound_text) && !meetingSignal(r[0].inbound_text);
  if (send) await query("UPDATE replies SET body=$2, status='ready', ready_at=now() WHERE id=$1", [r[0].id, body]);
  else await query("UPDATE replies SET body=$2 WHERE id=$1", [r[0].id, body]);
  await log(p.id, "reply_drafted", { prospect_id: r[0].prospect_id, auto: send });
  return { ok: true, status: send ? "ready" : "awaiting_human" };
}

async function ownReadyReply(b) {
  const p = await getProfile(b.slug);
  const r = await query("SELECT * FROM replies WHERE id=$1", [Number(b.id) || 0]);
  if (!r.length) throw new FleetError("reply not found", 404);
  if (r[0].profile_id !== p.id) throw new FleetError("this reply belongs to another profile", 409);
  if (r[0].status !== "ready") throw new FleetError(`reply is ${r[0].status}, not ready to send`, 409);
  return { p, r: r[0] };
}

async function replySent(b) {
  const { p, r } = await ownReadyReply(b);
  await query("UPDATE replies SET status='sent', sent_at=now(), fail_note='' WHERE id=$1", [r.id]);
  await log(p.id, "reply_sent", { prospect_id: r.prospect_id });
  return { ok: true, status: "sent" };
}

async function replyFailed(b) {
  const { p, r } = await ownReadyReply(b);
  await query("UPDATE replies SET status='failed', fail_note=$2 WHERE id=$1", [r.id, String(b.note || "").slice(0, 300)]);
  await log(p.id, "reply_failed", { prospect_id: r.prospect_id, note: String(b.note || "").slice(0, 200) });
  return { ok: true, status: "failed" };
}

export async function replyRows(prospectId) {
  return query("SELECT id, inbound_text, body, status, fail_note, created_at, ready_at, sent_at FROM replies WHERE prospect_id=$1 ORDER BY id DESC", [Number(prospectId) || 0]);
}

// ---------- notifications: one list of what needs the owner ----------

const ACTIONABLE = new Set(["reply_waiting", "reply_failed", "signin_needed", "run_blocked", "card_draft", "pool_low", "roster_needed", "images_low", "meeting_proposed", "themes_needed"]);

export async function notifications(limit = 50) {
  const out = [];
  // Every query below starts at once (each is awaited where it is used), so the page waits for the slowest one, not the sum of all.
  const poolP = poolStats();
  const rep = query(
    `SELECT r.id, r.status, r.created_at AS at, r.inbound_text, r.fail_note, pr.id AS prospect_id, pr.name, p.name AS sender
       FROM replies r JOIN prospects pr ON pr.id=r.prospect_id JOIN profiles p ON p.id=r.profile_id
      WHERE r.status IN ('awaiting_human','failed') ORDER BY r.created_at DESC LIMIT 30`);
  const acc = query(
    `SELECT pr.id, pr.name, pr.connected_at AS at, p.name AS sender FROM prospects pr JOIN profiles p ON p.id=pr.owner_profile_id
      WHERE pr.connected_at >= now() - interval '3 days' ORDER BY pr.connected_at DESC LIMIT 20`);
  const sign = query(
    `SELECT p.name, a.provider, COALESCE(a.last_checked_at, a.requested_at, now()) AS at, a.note
       FROM connected_accounts a JOIN profiles p ON p.id=a.profile_id WHERE a.status='needs_signin'`);
  const blocked = query(
    `SELECT e.at, COALESCE(p.name,'') AS sender, e.detail->>'note' AS note FROM events e LEFT JOIN profiles p ON p.id=e.profile_id
      WHERE e.kind='outreach_blocked' AND e.at >= now() - interval '7 days' ORDER BY e.at DESC LIMIT 10`);
  const meets = query(
    `SELECT e.at, e.detail, pr.id AS prospect_id, pr.name, p.name AS sender FROM events e JOIN profiles p ON p.id=e.profile_id JOIN prospects pr ON pr.id=(e.detail->>'prospect_id')::int
      WHERE e.kind='meeting_proposed' AND e.at >= now() - interval '7 days' ORDER BY e.at DESC LIMIT 10`);
  const cards = query("SELECT slug, name FROM profiles WHERE card_status='draft' ORDER BY id");
  const bare = query("SELECT slug, name FROM profiles WHERE card_status='approved' AND COALESCE(cardinality(themes), 0) = 0 ORDER BY id");
  for (const r of await rep)
    out.push({ kind: r.status === "failed" ? "reply_failed" : "reply_waiting", at: r.at, href: `/inbox?lead=${r.prospect_id}`, reply_id: r.id,
      text: r.status === "failed" ? `Sending your reply to ${r.name || "a prospect"} failed: ${r.fail_note || "no reason given"}` : `${r.name || "A prospect"} replied to ${r.sender}. Your answer is waiting.`,
      preview: r.inbound_text });
  for (const a of await acc) out.push({ kind: "accepted", at: a.at, href: `/inbox?lead=${a.id}`, text: `${a.name || "Someone"} accepted ${a.sender}'s request.` });
  for (const s of await sign) out.push({ kind: "signin_needed", at: s.at, href: "/accounts", text: `${s.name}: sign in to ${s.provider === "bni" ? "BNI" : "LinkedIn"} in the Claude browser. ${s.note || ""}`.trim() });
  for (const e of await blocked) out.push({ kind: "run_blocked", at: e.at, href: "/", text: `Outreach stopped${e.sender ? ` for ${e.sender}` : ""}: ${e.note || "LinkedIn showed a warning"}` });
  for (const m of await meets)
    out.push({ kind: "meeting_proposed", at: m.at, href: `/inbox?lead=${m.prospect_id}`, text: m.detail.kind === "link" ? `${m.name || "A prospect"} sent ${m.sender} a meeting link: ${m.detail.link}` : `${m.name || "A prospect"} wants to meet ${m.sender}. Reply with a time.` });
  for (const c of await cards) out.push({ kind: "card_draft", at: new Date(), href: `/profiles/${c.slug}`, text: `${c.name}'s strategy card is a draft. Approve it to start outreach.` });
  const off0 = await pausedSlugs();
  for (const c of (await bare).filter((x) => !off0.has(x.slug))) out.push({ kind: "themes_needed", at: new Date(), href: "/performance", text: `${c.name} has no post themes yet, so no posts are written. Add 1 to 4 themes in Performance.` });
  // Picture bank: low or empty for a profile that posts, and pictures the machine made because none fitted.
  try {
    const off = await pausedSlugs();
    const low = await query("SELECT pf.slug, pf.name, (SELECT count(*)::int FROM profile_images i WHERE i.profile_id=pf.id AND i.used_at IS NULL AND i.used_post_id IS NULL) AS free FROM profiles pf WHERE pf.card_status='approved'");
    for (const l of low.filter((x) => x.free < 3 && !off.has(x.slug)))
      out.push({ kind: "images_low", at: new Date(), href: `/profiles/${l.slug}`, text: `${l.name}'s picture bank is ${l.free === 0 ? "empty" : "running low"} (${l.free} left). Add pictures so posts can carry one.` });
    const made = await query("SELECT e.at, p.slug, p.name FROM events e JOIN profiles p ON p.id=e.profile_id WHERE e.kind='image_generated' AND e.at >= now() - interval '3 days' ORDER BY e.at DESC LIMIT 10");
    for (const m of made) out.push({ kind: "image_generated", at: m.at, href: `/profiles/${m.slug}`, text: `A picture was made for ${m.name}'s post because none in the bank fitted. Add real pictures when you can.` });
  } catch {} // the picture table may not exist on an older database
  const pool = await poolP;
  if (pool.imported > 0 && pool.low) out.push({ kind: "pool_low", at: new Date(), href: "/team", text: `The pool is running low: ${pool.ready} people left${pool.days_left == null ? "" : ` (about ${pool.days_left} days)`}.` });
  if (pool.need_roster) out.push({ kind: "roster_needed", at: new Date(), href: "/people", text: "BNI people are running low. Import a fresh BNI roster." });
  out.sort((x, y) => new Date(y.at).getTime() - new Date(x.at).getTime());
  return out.slice(0, limit);
}

export async function notificationCount() {
  return (await notifications(100)).filter((n) => ACTIONABLE.has(n.kind)).length;
}

// ---------- owner limits ----------

/** A whole-number owner setting held inside [min, max]; the default applies until the owner sets one. */
async function numSetting(key, def, min, max) {
  const r = await query("SELECT value FROM settings WHERE key=$1", [key]);
  const n = r.length ? parseInt(r[0].value, 10) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
}
const setSetting = (key, value) =>
  query("INSERT INTO settings (key,value,set_at) VALUES ($1,$2,now()) ON CONFLICT (key) DO UPDATE SET value=$2, set_at=now()", [key, String(value)]);

export async function repliesOn() {
  const r = await query("SELECT value FROM settings WHERE key='replies'");
  return !(r.length > 0 && r[0].value === "off");
}

// key: [default, min, max]
// new_per_day..new_per_day_max: each profile's daily batch is a random whole number in that range (same all day).
// pool_target: refill the pool up to this many people. pool_cap: hand out this many of them; the rest (target minus cap) is the refill trigger.
const NUM_SETTINGS = { new_per_day: [5, 1, 20], new_per_day_max: [8, 1, 20], search_cap: [25, 1, 100], low_water_mark: [60, 5, 1000], bni_open_cap: [20, 1, 60], bni_search_cap: [10, 1, 30], pool_target: [100, 10, 1000], pool_cap: [80, 5, 1000] };

export async function ownerLimits() {
  const out = {};
  for (const [k, [def, min, max]] of Object.entries(NUM_SETTINGS)) out[k] = await numSetting(k, def, min, max);
  out.replies_on = await repliesOn();
  out.style_lowercase = await lowercaseOn();
  out.reply_writer = await replyWriter();
  return out;
}

/** Owner style setting (default on): connection notes, messages, follow-ups and comments are written in lowercase. Posts are not touched. */
export async function lowercaseOn() {
  const r = await query("SELECT value FROM settings WHERE key='style_lowercase'");
  return !(r.length > 0 && r[0].value === "off");
}

/** Lowercase the start of each sentence and the word I. Names and acronyms in the middle of a sentence keep their capitals, so the text is mostly lowercase. */
export function lowerStyle(text) {
  return String(text).replace(/(^|[.!?]["')\]]?\s+|\n\s*)([A-Z])(?=[a-z])/g, (m, a, c) => a + c.toLowerCase()).replace(/\bI\b/g, "i");
}
async function styled(text) { return (await lowercaseOn()) ? lowerStyle(text) : String(text); }

/** Reading BNI Connect is off until the owner switches it on for that sender. */
export async function bniReadOn(slug) {
  const r = await query("SELECT value FROM settings WHERE key=$1", [`bni_read:${slug}`]);
  return r.length > 0 && r[0].value === "on";
}

/** Who owns this workspace and where they are. Free text, shown on Settings. */
export async function workspaceInfo() {
  const v = Object.fromEntries((await query("SELECT key, value FROM settings WHERE key IN ('owner_name','owner_city')")).map((r) => [r.key, r.value]));
  return { name: v.owner_name || "", city: v.owner_city || "" };
}

/** Each sender with the limits the owner can change, for the Settings page. */
export async function ownerProfiles() {
  const rows = await query("SELECT slug, name, daily_invite_cap, weekly_post_target, outreach_unlock FROM profiles ORDER BY id");
  const on = new Set((await query("SELECT key FROM settings WHERE key LIKE 'bni_read:%' AND value='on'")).map((r) => r.key.slice("bni_read:".length)));
  const off = await pausedSlugs();
  return rows.map((r) => ({ ...r, bni_read: on.has(r.slug), active: !off.has(r.slug) }));
}

// ---------- the shared pool ----------

const BNI_SOURCES = ["bni_roster", "bni_connection", "bni_search"];
const POOL_SOURCES = [...BNI_SOURCES, "keyword_search", "other"];
const personKey = (name, companyNorm) => `${nameTokens(name).sort().join(" ")}|${companyNorm}`;

/** Counts for the Pool card, the low-water alert and the workers' refill check. */
export async function poolStats() {
  const low_mark = await numSetting("low_water_mark", 60, 5, 1000);
  const rows = await query(
    `SELECT source,
            count(*) FILTER (WHERE status='new' AND owner_profile_id IS NULL AND url_norm NOT LIKE 'nourl:%')::int AS ready,
            count(*) FILTER (WHERE status='new' AND owner_profile_id IS NULL AND url_norm LIKE 'nourl:%')::int AS unlinked,
            count(*) FILTER (WHERE batch_label<>'')::int AS imported,
            count(*)::int AS total
       FROM prospects GROUP BY source`);
  const sum = (f, only) => rows.filter((r) => !only || only.includes(r.source)).reduce((n, r) => n + r[f], 0);
  const ready = sum("ready"), total = sum("total"), unlinked = sum("unlinked");
  const senders = (await query("SELECT count(*)::int AS n FROM profiles WHERE card_status='approved'"))[0].n;
  const per_day = senders * (await numSetting("new_per_day", 5, 1, 20));
  const bni_ready = sum("ready", BNI_SOURCES), bni_total = sum("total", BNI_SOURCES);
  return {
    total, ready, unlinked, used: total - ready - unlinked, imported: sum("imported"), low_mark,
    low: ready < low_mark, days_left: per_day ? Math.floor(ready / per_day) : null,
    bni_ready, need_roster: bni_total > 0 && bni_ready < Math.ceil(low_mark / 2),
    by_source: Object.fromEntries(rows.map((r) => [r.source || "other", r.ready])),
  };
}

/** Adds people to the pool once. A person is the same person by LinkedIn link, or by name and company; nobody goes in twice. */
async function insertPool(rows, source, label) {
  const have = new Set((await query("SELECT name, company_norm FROM prospects")).map((r) => personKey(r.name, r.company_norm)));
  const out = { received: rows.length, added: 0, duplicates: 0, invalid: 0, need_linkedin_match: 0 };
  for (const r of rows) {
    const name = String(r.name || "").trim().slice(0, 120), company = String(r.company || "").trim().slice(0, 120), cn = normCompany(company);
    const url = String(r.url || "").trim(), linked = url ? normUrl(url) : null;
    if ((url && !linked) || (!linked && !name)) { out.invalid++; continue; }
    const key = personKey(name, cn);
    if (cn && name && have.has(key)) { out.duplicates++; continue; }
    const ins = await query(
      `INSERT INTO prospects (url_norm,url,name,company,company_norm,role,hook,extra,source,country,industry,batch_label)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12) ON CONFLICT (url_norm) DO NOTHING RETURNING id`,
      [linked || `nourl:${key}`, linked ? url : "", name, company, cn, String(r.role || "").slice(0, 160), String(r.hook || "").slice(0, 300),
       JSON.stringify({ category: String(r.category || "").slice(0, 80), chapter: String(r.chapter || "").slice(0, 80) }),
       source, String(r.country || "").slice(0, 60), String(r.industry || r.category || "").trim().slice(0, 60), label]
    );
    if (!ins.length) { out.duplicates++; continue; }
    have.add(key);
    out.added++;
    if (!linked) out.need_linkedin_match++;
  }
  await log(null, "pool_import", { source, added: out.added, label });
  return out;
}

/** Worker door: should this sender top the pool up, and may it read BNI Connect? */
async function poolCheck(b) {
  const p = await getProfile(b.slug);
  const today = await query("SELECT detail->>'kind' AS kind, COALESCE(sum((detail->>'n')::int),0)::int AS n FROM events WHERE profile_id=$1 AND kind='bni_read' AND at >= date_trunc('day', now()) GROUP BY 1", [p.id]);
  const used = (k) => today.find((r) => r.kind === k)?.n || 0;
  return {
    ...(await poolStats()),
    bni_read: await bniReadOn(p.slug),
    bni_open_left: (await numSetting("bni_open_cap", 20, 1, 60)) - used("open"),
    bni_search_left: (await numSetting("bni_search_cap", 10, 1, 30)) - used("search"),
    to_link: await query("SELECT id, name, company, country FROM prospects WHERE status='new' AND owner_profile_id IS NULL AND url_norm LIKE 'nourl:%' ORDER BY id LIMIT 10"),
  };
}

/** Worker door: BNI reading is metered here, so the caps hold however many runs there are. */
async function bniBudget(b) {
  const p = await getProfile(b.slug);
  if (!(await bniReadOn(p.slug))) throw new FleetError(`reading BNI Connect is off for '${p.slug}' (owner setting)`, 403);
  const kind = b.kind === "search" ? "search" : "open";
  const cap = await numSetting(kind === "search" ? "bni_search_cap" : "bni_open_cap", kind === "search" ? 10 : 20, 1, 60);
  const used = (await query("SELECT COALESCE(sum((detail->>'n')::int),0)::int AS n FROM events WHERE profile_id=$1 AND kind='bni_read' AND detail->>'kind'=$2 AND at >= date_trunc('day', now())", [p.id, kind]))[0].n;
  const granted = Math.min(cap - used, Math.max(1, Number(b.n) || 1));
  if (granted <= 0) throw new FleetError(`daily BNI ${kind} cap reached for '${p.slug}' (${cap})`, 429);
  await log(p.id, "bni_read", { kind, n: granted });
  return { granted, left_today: cap - used - granted };
}

/** Worker door: people read from BNI Connect (connections or search). Same dedupe as an import. */
async function poolAdd(b) {
  const p = await getProfile(b.slug);
  const source = String(b.source || "");
  if (![...BNI_SOURCES, "keyword_search"].includes(source) || source === "bni_roster") throw new FleetError("source must be bni_connection|bni_search|keyword_search", 422);
  if (BNI_SOURCES.includes(source) && !(await bniReadOn(p.slug))) throw new FleetError(`reading BNI Connect is off for '${p.slug}' (owner setting)`, 403);
  return insertPool((Array.isArray(b.rows) ? b.rows : []).slice(0, 50), source, `${p.slug} ${new Date().toISOString().slice(0, 10)}`);
}

/** Worker door: a pool person without a link gets their real LinkedIn profile after the name, company and place were compared. */
async function poolLink(b) {
  await getProfile(b.slug);
  const url_norm = normUrl(b.url);
  if (!url_norm) throw new FleetError("url must be a LinkedIn profile link", 422);
  const r = await query("SELECT id, url_norm FROM prospects WHERE id=$1", [Number(b.prospect_id) || 0]);
  if (!r.length) throw new FleetError("person not found", 404);
  if (!r[0].url_norm.startsWith("nourl:")) throw new FleetError("this person already has a LinkedIn link", 409);
  if ((await query("SELECT 1 FROM prospects WHERE url_norm=$1", [url_norm])).length) {
    await query("UPDATE prospects SET status='stopped', match_note='already in the database under their LinkedIn link' WHERE id=$1", [r[0].id]);
    return { ok: true, duplicate: true };
  }
  await query("UPDATE prospects SET url_norm=$2, url=$3 WHERE id=$1", [r[0].id, url_norm, String(b.url).trim()]);
  return { ok: true, duplicate: false };
}

// ---------- the agent team ----------

const REPORT_STATUS = ["ok", "failed", "needs_signin", "skipped"];

/** Every agent run ends here: a worker for one sender, or the orchestrator / review agent. */
async function reportRun(b) {
  const agent = ["worker", "orchestrator", "review"].includes(b.agent) ? b.agent : "worker";
  const status = String(b.status || "");
  if (!REPORT_STATUS.includes(status)) throw new FleetError("status must be ok|failed|needs_signin|skipped", 422);
  const p = agent === "worker" ? await getProfile(b.slug) : null;
  const counts = Object.fromEntries(Object.entries(b.counts && typeof b.counts === "object" ? b.counts : {}).slice(0, 12).map(([k, v]) => [String(k).slice(0, 30), Number(v) || 0]));
  await query("INSERT INTO agent_reports (profile_id,agent,task,status,counts,error) VALUES ($1,$2,$3,$4,$5::jsonb,$6)",
    [p ? p.id : null, agent, String(b.task || "").slice(0, 30), status, JSON.stringify(counts), String(b.error || "").slice(0, 300)]);
  return { ok: true };
}

const STALE_MS = 36 * 3600000;

/** The Team page: seven agents (orchestrator, five workers, review) and the pool. */
export async function teamStatus() {
  const profiles = await query("SELECT id, slug, name, card_status FROM profiles ORDER BY id");
  const last = await query("SELECT DISTINCT ON (profile_id, agent, task) profile_id, agent, task, status, counts, error, at FROM agent_reports ORDER BY profile_id, agent, task, at DESC");
  const acc = await query("SELECT profile_id, provider, status FROM connected_accounts");
  const newest = (rows) => rows.slice().sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  const workers = profiles.map((p) => {
    const tasks = newest(last.filter((r) => r.profile_id === p.id));
    const session = { linkedin: "not_connected", bni: "not_connected" };
    for (const a of acc.filter((x) => x.profile_id === p.id)) session[a.provider] = a.status;
    const top = tasks[0];
    const state = Object.values(session).includes("needs_signin") ? "needs_signin"
      : p.card_status !== "approved" ? "waiting"
      : !top ? "idle"
      : top.status === "failed" ? "failed"
      : Date.now() - new Date(top.at).getTime() > STALE_MS ? "stale" : "ok";
    return { slug: p.slug, name: p.name, state, session, last_at: top ? top.at : null, tasks };
  });
  const one = (agent) => newest(last.filter((r) => r.agent === agent))[0] || null;
  return { orchestrator: one("orchestrator"), review: one("review"), workers, pool: await poolStats(), limits: await ownerLimits() };
}

const FLEET = {
  team_status: teamStatus,
  report_run: reportRun,
  pool_check: poolCheck,
  pool_add: poolAdd,
  pool_link: poolLink,
  bni_budget: bniBudget,
  due_replies: dueReplies,
  reply_sent: replySent,
  reply_failed: replyFailed,
  claim_daily: claimDaily,
  assign_send_times: assignSendTimes,
  due_to_send: dueToSend,
  find_candidates: findCandidates,
  verify_match: verifyMatch,
  card_save: cardSave,
  pending_connections: pendingConnections,
  gcal_link: gcalLink,
  apply_queue: applyQueue,
  publish_queue: publishQueue,
  version_applied: versionApplied,
  // Worker door: the owner closed the Google sign-in tab, so the ask ends and the card goes back to "Connect".
  async gcal_closed(b) {
    const p = await getProfile(b.slug);
    await query("DELETE FROM settings WHERE key=$1", [`gcal_pending:${p.slug}`]);
    return { ok: true };
  },
  scan_queue: scanQueue,
  score_queue: scoreQueue,
  connected_accounts: connectedAccounts,
  account_status: accountStatus,
  record_outreach: recordOutreach,
  record_stats: recordStats,
  record_event: recordEvent,
  pending_onboarding: pendingOnboarding,
  onboarding_done: onboardingDone,
  profile_upsert: profileUpsert,
  profile_get: getProfileAction,
  house_rules: async () => ({ rules: await houseRules() }),
  audit_record: auditRecord,
  import_prospects: importProspects,
  claim,
  queue_draft: queueDraft,
  regen_queue: regenQueue,
  regen_apply: regenApply,
  image_pick: imagePick,
  image_use: imageUse,
  image_study_queue: imageStudyQueue,
  image_get: imageGet,
  image_note: imageNote,
  image_bank: imageBank,
  image_assign: imageAssign,
  image_add_generated: imageAddGenerated,
  post_queue: postQueue,
  pool_queue: poolQueue,
  reply_draft_queue: replyDraftQueue,
  reply_draft: replyDraft,
  due_followups: dueFollowups,
  record_reply: recordReply,
  queue_post: queuePost,
  queue_engagement: queueEngagement,
  record_metrics: recordMetrics,
  approved_posts: approvedPosts,
  record_posted: recordPosted,
  find_prospect: findProspect,
  status,
};

export async function fleetAction(action, body = {}) {
  const f = FLEET[action];
  if (!f) throw new FleetError(`unknown action '${action}'`, 404);
  // A paused profile does no work: no invites, first messages, follow-ups, replies, posts or comments. Profile, card, account and report actions stay open.
  if (PAUSED_BLOCKS.has(action) && body && body.slug && (await pausedSlugs()).has(body.slug)) {
    throw new FleetError(`profile '${body.slug}' is paused (switched off on the dashboard). Do no work for it until it is switched on.`, 409);
  }
  return f(body);
}

const PAUSED_BLOCKS = new Set([
  "due_replies", "reply_sent", "reply_failed", "reply_draft", "claim_daily", "assign_send_times", "due_to_send", "find_candidates", "verify_match",
  "record_outreach", "claim", "queue_draft", "due_followups", "record_reply", "queue_post", "queue_engagement", "approved_posts",
  "record_posted", "find_prospect", "import_prospects", "pool_check", "image_pick", "image_use",
  "image_get", "image_note", "image_bank", "image_assign", "image_add_generated",
]);

const APPROVABLE = {
  draft: { table: "drafts", col: "approval" },
  engagement: { table: "engagements", col: "approval" },
  profile_version: { table: "profile_versions", col: "approval" },
  post: { table: "posts", col: "status" },
};

async function setApproval(b, to) {
  const m = APPROVABLE[b.entity];
  if (!m) throw new FleetError("bad entity");
  const id = Number(b.id) || 0;
  const pend = m.col === "status" ? "pending" : "pending";
  const row = await query(`SELECT * FROM ${m.table} WHERE id=$1`, [id]);
  if (!row.length) throw new FleetError("not found", 404);
  const r = row[0];
  if (r[m.col] !== pend) throw new FleetError(`already ${r[m.col]}`, 409);
  const text = r.body ?? r.after_text;
  if (to === "approved" && String(text).includes("{{")) throw new FleetError("unfilled {{placeholder}}: fix before approving", 422);
  if (b.entity === "draft" && to === "approved") {
    const pr = await query("SELECT status FROM prospects WHERE id=$1", [r.prospect_id]);
    if (["replied", "stopped", "closed"].includes(pr[0].status)) throw new FleetError(`prospect is ${pr[0].status}`, 409);
  }
  const target = to === "approved" ? "approved" : "rejected";
  const sets = [`${m.col}=$2`];
  if (to === "approved" && "approved_at" in r) sets.push("approved_at=now()");
  if (to === "rejected" && "reject_reason" in r) sets.push("reject_reason=$3");
  await query(`UPDATE ${m.table} SET ${sets.join(", ")} WHERE id=$1`, to === "rejected" && "reject_reason" in r ? [id, target, b.reason || ""] : [id, target]);
  return { ok: true, [m.col]: target };
}

async function markSent(b) {
  const t = b.entity === "engagement" ? "engagements" : b.entity === "draft" ? "drafts" : null;
  if (!t) throw new FleetError("bad entity");
  const r = await query(`SELECT * FROM ${t} WHERE id=$1`, [Number(b.id) || 0]);
  if (!r.length) throw new FleetError("not found", 404);
  if (r[0].approval !== "approved") throw new FleetError("only approved items can be marked sent", 409);
  await query(`UPDATE ${t} SET sent_at=COALESCE(sent_at, now()) WHERE id=$1`, [r[0].id]);
  if (t === "drafts") {
    if (r[0].kind === "invite") await query("UPDATE prospects SET status='invited' WHERE id=$1 AND status IN ('drafted','claimed')", [r[0].prospect_id]);
    if (r[0].kind === "dm1") await query("UPDATE prospects SET status='messaged' WHERE id=$1 AND status='connected'", [r[0].prospect_id]);
  }
  return { ok: true };
}

/**
 * Owner-only: remove a sender and everything attached to it.
 * The caller must type the slug to confirm, so a stray click cannot wipe a profile.
 */
async function deleteProfile(b) {
  const p = await getProfile(b.slug);
  if (String(b.confirm || "").trim().toLowerCase() !== p.slug.toLowerCase())
    throw new FleetError(`type '${p.slug}' to confirm deleting this profile`, 422);
  await query("BEGIN");
  try {
    await query(`DELETE FROM replies WHERE profile_id=$1 OR prospect_id IN (SELECT id FROM prospects WHERE owner_profile_id=$1)`, [p.id]);
    await query("DELETE FROM engagements WHERE profile_id=$1", [p.id]);
    await query("DELETE FROM drafts WHERE profile_id=$1", [p.id]);
    await query("DELETE FROM profile_images WHERE profile_id=$1", [p.id]);
    await query("DELETE FROM posts WHERE profile_id=$1", [p.id]);
    await query("DELETE FROM profile_stats WHERE profile_id=$1", [p.id]);
    await query("DELETE FROM connected_accounts WHERE profile_id=$1", [p.id]);
    await query("DELETE FROM profile_versions WHERE profile_id=$1", [p.id]);
    await query("DELETE FROM profile_audits WHERE profile_id=$1", [p.id]);
    await query("DELETE FROM company_owners WHERE profile_id=$1", [p.id]);
    await query("DELETE FROM prospects WHERE owner_profile_id=$1", [p.id]);
    await query("UPDATE prospects SET found_for_profile_id=NULL WHERE found_for_profile_id=$1", [p.id]);
    await query("UPDATE events SET profile_id=NULL WHERE profile_id=$1", [p.id]);
    await query("DELETE FROM profiles WHERE id=$1", [p.id]);
    await query("COMMIT");
  } catch (e) {
    await query("ROLLBACK");
    throw e;
  }
  return { ok: true, deleted: p.slug };
}

const UI = {
  delete_profile: deleteProfile,
  // Owner limits. Each value is held inside its safe range; the LinkedIn invite ceiling stays 20.
  async set_limits(b) {
    for (const [k, [, min, max]] of Object.entries(NUM_SETTINGS)) {
      if (b[k] == null) continue;
      const n = parseInt(b[k], 10);
      if (!Number.isFinite(n) || n < min || n > max) throw new FleetError(`${k.replace(/_/g, " ")} must be between ${min} and ${max}`, 422);
      await setSetting(k, n);
    }
    if (b.replies_on != null) await setSetting("replies", b.replies_on ? "on" : "off");
    if (b.style_lowercase != null) await setSetting("style_lowercase", b.style_lowercase ? "on" : "off");
    if (b.reply_writer != null) {
      if (!["off", "draft", "auto"].includes(b.reply_writer)) throw new FleetError("reply writer must be off, draft or auto", 422);
      await setSetting("reply_writer", b.reply_writer);
    }
    return { ok: true, limits: await ownerLimits() };
  },
  // Typo engine. Owner door only (session cookie): the worker door has no such action. Every change is written to the events log.
  async set_typos(b) {
    const before = await typoSettings(), next = { ...before };
    for (const k of ["on", "invite", "dm1", "followup"]) if (b[k] != null) { if (typeof b[k] !== "boolean") throw new FleetError(`${k} must be true or false`, 422); next[k] = b[k]; }
    if (b.every != null) { const n = Number(b.every); if (!EVERY.includes(n)) throw new FleetError(`words per mistake must be one of ${EVERY.join(", ")}`, 422); next.every = n; }
    for (const [k, key] of Object.entries(TYPO_KEYS)) if (next[k] !== before[k]) await setSetting(key, k === "every" ? next[k] : next[k] ? "on" : "off");
    const changed = Object.keys(next).filter((k) => next[k] !== before[k]);
    if (changed.length) await log(null, "typo_setting_changed", { by: "owner", before, after: next });
    return { ok: true, typos: await typoSettings() };
  },
  // Blank text resets to the default rules.
  async set_house_rules(b) {
    const text = String(b.rules ?? "").slice(0, 8000);
    await setSetting("house_rules", text.trim() ? text : "");
    return { ok: true, rules: await houseRules() };
  },
  async set_profile_limits(b) {
    const p = await getProfile(b.slug);
    const cap = parseInt(b.daily_invite_cap, 10), wk = parseInt(b.weekly_post_target, 10);
    if (!Number.isFinite(cap) || cap < 1 || cap > 20) throw new FleetError("daily invites must be between 1 and 20 (20 is the safe LinkedIn maximum)", 422);
    if (!Number.isFinite(wk) || wk < 0 || wk > 21) throw new FleetError("weekly posts must be between 0 and 21", 422);
    const unlock = b.outreach_unlock == null ? p.outreach_unlock : parseInt(b.outreach_unlock, 10);
    if (!Number.isFinite(unlock) || unlock < 0 || unlock > 100) throw new FleetError("score needed to start must be between 0 and 100", 422);
    await query("UPDATE profiles SET daily_invite_cap=$2, weekly_post_target=$3, outreach_unlock=$4 WHERE id=$1", [p.id, cap, wk, unlock]);
    return { ok: true };
  },
  async set_workspace(b) {
    await setSetting("owner_name", String(b.name || "").trim().slice(0, 80));
    await setSetting("owner_city", String(b.city || "").trim().slice(0, 80));
    return { ok: true, ...(await workspaceInfo()) };
  },
  // Power switch: off = the watcher skips this profile (no sign-in window, scan, score or sign-out check). Nothing is deleted.
  regenerate: regenRequest,
  // "Check score again": the watcher scores this profile once more (every one of the 12 parts). The old score stays until the new one lands.
  async rescore(b) {
    const p = await getProfile(b.slug);
    await setSetting(`score_redo:${p.slug}`, "1");
    return { ok: true };
  },
  book_meeting: bookMeeting,
  async gcal_cancel(b) {
    const p = await getProfile(b.slug);
    await query("DELETE FROM settings WHERE key=$1", [`gcal_pending:${p.slug}`]);
    return { ok: true };
  },
  async gcal_connect(b) {
    await gcalRequest(b.slug);
    return { ok: true, status: "pending" };
  },
  async gcal_disconnect(b) {
    const p = await getProfile(b.slug);
    await query("DELETE FROM settings WHERE key=$1", [`gcal:${p.slug}`]);
    return { ok: true };
  },
  image_upload: imageUpload,
  image_delete: imageDelete,
  async set_profile_active(b) {
    const p = await getProfile(b.slug);
    await setSetting(`profile_off:${p.slug}`, b.active ? "0" : "1");
    return { ok: true, active: !!b.active };
  },
  async set_bni_read(b) {
    const p = await getProfile(b.slug);
    await setSetting(`bni_read:${p.slug}`, b.on ? "on" : "off");
    return { ok: true, bni_read: !!b.on };
  },
  // Rows come from a CSV the owner exported (BNI roster, Firecrawl search results, any sheet).
  async pool_import(b) {
    const source = POOL_SOURCES.includes(b.source) ? b.source : "other";
    const rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, 2000);
    if (!rows.length) throw new FleetError("The file has no rows to import", 422);
    return insertPool(rows, source, String(b.label || "").trim().slice(0, 60) || `import ${new Date().toISOString().slice(0, 10)}`);
  },
  async set_match_check(b) {
    const v = b.on ? "on" : "off";
    await query("INSERT INTO settings (key,value,set_at) VALUES ('match_check',$1,now()) ON CONFLICT (key) DO UPDATE SET value=$1, set_at=now()", [v]);
    return { ok: true, match_check: v };
  },
  async mark_followed(b) {
    const r = await query("UPDATE prospects SET followed_at=COALESCE(followed_at, now()) WHERE id=$1 RETURNING id", [Number(b.prospect_id) || 0]);
    if (!r.length) throw new FleetError("person not found", 404);
    return { ok: true };
  },
  async mark_meeting(b) {
    const when = b.at ? new Date(b.at) : null;
    if (b.at && Number.isNaN(when.getTime())) throw new FleetError("Pick a valid date and time", 422);
    const r = await query("UPDATE prospects SET meeting_at=$2 WHERE id=$1 RETURNING id", [Number(b.prospect_id) || 0, when ? when.toISOString() : null]);
    if (!r.length) throw new FleetError("person not found", 404);
    return { ok: true };
  },
  // The owner gives the LinkedIn profile and (optionally) the BNI details. No passwords are ever collected:
  // signing in stays in the owner's own browser. Claude's scheduled worker picks up 'requested' profiles.
  async onboard_profile(b) {
    const li = cleanLinkedinProfileUrl(b.linkedin_url);
    if (!li) throw new FleetError("Enter the LinkedIn profile link, like https://www.linkedin.com/in/your-name", 422);
    const name = String(b.name || "").trim();
    if (name.length < 2) throw new FleetError("Enter the name as it appears on LinkedIn", 422);
    const bniUrl = String(b.bni_url || "").trim();
    if (bniUrl && !/^https:\/\//i.test(bniUrl)) throw new FleetError("The BNI link must start with https://", 422);
    const slug = (b.slug ? String(b.slug) : name.split(/\s+/)[0]).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "profile";
    const exists = await query("SELECT id FROM profiles WHERE slug=$1 OR linkedin_url=$2", [slug, li]);
    if (exists.length) throw new FleetError("This profile is already in the fleet", 409);
    const r = await query(
      `INSERT INTO profiles (slug,name,sells,audience,timezone,linkedin_url,bni_member,bni_url,chapter,onboarding)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'requested') RETURNING id`,
      [slug, name, String(b.sells || "").slice(0, 300), String(b.audience || "").slice(0, 200), String(b.timezone || "Asia/Kolkata"), li, !!b.bni_member, bniUrl || null, String(b.chapter || "").slice(0, 80) || null]
    );
    await log(r[0].id, "onboard_requested", { slug, bni_member: !!b.bni_member });
    // "Connect Google account" ticked: LinkedIn and Google both open for sign-in in this profile's own window.
    if (b.connect_google) {
      await query("INSERT INTO connected_accounts (profile_id,provider,status,account_url,requested_at) VALUES ($1,'linkedin','pending',$2,now())", [r[0].id, li]);
      await gcalRequest(slug).catch(() => {}); // Google may not be set up on this server yet; the profile page says so
    }
    return { ok: true, slug };
  },
  // The owner asks to connect an account. This only records the request: the worker then checks, in the
  // owner's own signed-in browser, that the right account is open. Passwords are never collected.
  async connect_account(b) {
    const p = await getProfile(b.slug);
    const provider = String(b.provider || "");
    if (!PROVIDERS.includes(provider)) throw new FleetError("provider must be linkedin|bni", 422);
    const rawUrl = String(b.account_url ?? "").trim() || (provider === "linkedin" ? p.linkedin_url : p.bni_url) || "";
    const url = provider === "linkedin" ? cleanLinkedinProfileUrl(rawUrl) : rawUrl;
    if (provider === "linkedin" && !url) throw new FleetError("Enter the LinkedIn profile link, like https://www.linkedin.com/in/your-name", 422);
    if (provider === "bni" && url && !/^https:\/\//i.test(url)) throw new FleetError("The BNI link must start with https://", 422);
    await query(
      `INSERT INTO connected_accounts (profile_id,provider,status,account_url,requested_at) VALUES ($1,$2,'pending',$3,now())
       ON CONFLICT (profile_id,provider) DO UPDATE SET status='pending', account_url=$3, requested_at=now()`,
      [p.id, provider, url || null]
    );
    if (provider === "linkedin") await query("UPDATE profiles SET linkedin_url=$2 WHERE id=$1", [p.id, url]);
    if (provider === "bni") await query("UPDATE profiles SET bni_member=true, bni_url=COALESCE($2,bni_url) WHERE id=$1", [p.id, url || null]);
    await log(p.id, "connect_requested", { provider });
    return { ok: true, status: "pending" };
  },
  // Owner door: edit the card. Any edit sends it back to draft until the owner approves it again.
  async card_update(b) {
    const p = await getProfile(b.slug);
    const voice = String(b.voice ?? p.voice ?? "").trim();
    if (BAD_CHARS.test(voice)) throw new FleetError("voice card contains em dash or invisible characters", 422);
    const st = cleanStrategy(b.strategy || {});
    await query("UPDATE profiles SET voice=$2, strategy=$3::jsonb, card_status='draft' WHERE id=$1", [p.id, voice, JSON.stringify(st)]);
    await log(p.id, "card_edited", {});
    return { ok: true, card_status: "draft", problems: cardProblems(voice, st) };
  },
  async card_approve(b) {
    const p = await getProfile(b.slug);
    const bad = cardProblems(p.voice, cleanStrategy(p.strategy || {}));
    if (bad.length) throw new FleetError(`card is not complete: ${bad.join("; ")}`, 422);
    await query("UPDATE profiles SET card_status='approved' WHERE id=$1", [p.id]);
    await log(p.id, "card_approved", {});
    return { ok: true, card_status: "approved" };
  },
  // Owner door only: the reply text is written by the owner and nobody else. Save makes it ready; the worker sends it once.
  async reply_save(b) {
    const body = checkReplyBody(b.body);
    const r = await query("SELECT id, status FROM replies WHERE id=$1", [Number(b.id) || 0]);
    if (!r.length) throw new FleetError("reply not found", 404);
    if (!["awaiting_human", "ready", "failed"].includes(r[0].status)) throw new FleetError(`this reply is already ${r[0].status}`, 409);
    await query("UPDATE replies SET body=$2, status='ready', ready_at=now(), fail_note='' WHERE id=$1", [r[0].id, body]);
    return { ok: true, status: "ready" };
  },
  async reply_dismiss(b) {
    const r = await query("UPDATE replies SET status='dismissed' WHERE id=$1 AND status IN ('awaiting_human','failed') RETURNING id", [Number(b.id) || 0]);
    if (!r.length) throw new FleetError("only a reply that is waiting or failed can be dismissed", 409);
    return { ok: true, status: "dismissed" };
  },
  // Owner door: take a suggested theme. A theme is owned by one sender only, and a sender owns at most 4.
  async theme_add(b) {
    const p = await getProfile(b.slug);
    const theme = String(b.theme || "").trim();
    if (theme.length < 3 || theme.length > 60) throw new FleetError("A theme is 3 to 60 characters", 422);
    const mine = p.themes || [];
    if (mine.some((t) => t.toLowerCase() === theme.toLowerCase())) throw new FleetError("This sender already owns that theme", 409);
    if (mine.length >= 4) throw new FleetError("A sender owns at most 4 themes", 422);
    const clash = await query("SELECT slug FROM profiles WHERE slug<>$1 AND EXISTS (SELECT 1 FROM unnest(themes) t WHERE lower(t)=lower($2))", [p.slug, theme]);
    if (clash.length) throw new FleetError(`'${theme}' is already owned by '${clash[0].slug}'`, 409);
    await query("UPDATE profiles SET themes = array_append(themes, $2) WHERE id=$1", [p.id, theme]);
    await log(p.id, "theme_added", { theme });
    return { ok: true, themes: [...mine, theme] };
  },
  async disconnect_account(b) {
    const p = await getProfile(b.slug);
    if (!PROVIDERS.includes(String(b.provider))) throw new FleetError("provider must be linkedin|bni", 422);
    await query("UPDATE connected_accounts SET status='not_connected', note='' WHERE profile_id=$1 AND provider=$2", [p.id, b.provider]);
    await log(p.id, "account_disconnected", { provider: b.provider });
    return { ok: true };
  },
  async confirm_account(b) {
    const p = await getProfile(b.slug);
    const provider = String(b.provider || "");
    if (!PROVIDERS.includes(provider)) throw new FleetError("provider must be linkedin|bni", 422);
    const rawUrl = String(b.account_url ?? "").trim() || (provider === "linkedin" ? p.linkedin_url : p.bni_url) || "";
    const url = provider === "linkedin" ? cleanLinkedinProfileUrl(rawUrl) : rawUrl;
    if (provider === "linkedin" && !url) throw new FleetError("Enter the LinkedIn profile link, like https://www.linkedin.com/in/your-name", 422);
    if (provider === "bni" && url && !/^https:\/\//i.test(url)) throw new FleetError("The BNI link must start with https://", 422);
    await query(
      `INSERT INTO connected_accounts (profile_id,provider,status,account_url,note,last_checked_at)
       VALUES ($1,$2,'connected',$3,'Confirmed in dashboard',now())
       ON CONFLICT (profile_id,provider) DO UPDATE SET status='connected', account_url=COALESCE($3, connected_accounts.account_url), note='Confirmed in dashboard', last_checked_at=now()`,
      [p.id, provider, url || null]
    );
    // New profiles go straight into the onboarding queue the moment the account is connected,
    // so the worker starts the skills without the owner pressing anything else.
    if (provider === "linkedin") await query("UPDATE profiles SET linkedin_url=$2, onboarding=CASE WHEN score IS NULL THEN 'requested' ELSE onboarding END WHERE id=$1", [p.id, url]);
    if (provider === "bni") { await query("UPDATE profiles SET bni_member=true, bni_url=COALESCE($2,bni_url) WHERE id=$1", [p.id, url || null]); await setSetting("scan_bni:" + p.slug, "1"); }
    await log(p.id, "account_confirmed", { provider });
    return { ok: true, status: "connected" };
  },
  async set_auto_approve(b) {
    const v = b.on ? "on" : "off";
    await query("INSERT INTO settings (key,value,set_at) VALUES ('auto_approve',$1,now()) ON CONFLICT (key) DO UPDATE SET value=$1, set_at=now()", [v]);
    return { ok: true, auto_approve: v };
  },
  async set_followup_mode(b) {
    const mode = b.mode === "auto" ? "auto" : "manual";
    await query("INSERT INTO settings (key,value,set_at) VALUES ('followup_mode',$1,now()) ON CONFLICT (key) DO UPDATE SET value=$1, set_at=now()", [mode]);
    return { ok: true, followup_mode: mode };
  },
  approve: (b) => setApproval(b, "approved"),
  reject: (b) => setApproval(b, "rejected"),
  mark_sent: markSent,
  async mark_connected(b) {
    const r = await query("UPDATE prospects SET status='connected', connected_at=COALESCE(connected_at, now()) WHERE id=$1 AND status='invited' RETURNING id", [Number(b.prospect_id) || 0]);
    if (!r.length) throw new FleetError("prospect must be 'invited' first", 409);
    return { ok: true };
  },
  async mark_posted(b) {
    const url = String(b.post_url || "").trim();
    if (url && !/^https:\/\/(www\.)?linkedin\.com\//i.test(url)) throw new FleetError("post_url must be a linkedin.com link");
    const r = await query("UPDATE posts SET status='posted', posted_at=now(), post_url=$2 WHERE id=$1 AND status='approved' RETURNING id", [Number(b.id) || 0, url || null]);
    if (!r.length) throw new FleetError("only approved posts can be marked posted", 409);
    return { ok: true };
  },
  async mark_applied(b) {
    const r = await query("UPDATE profile_versions SET applied_at=now() WHERE id=$1 AND approval='approved' RETURNING id", [Number(b.id) || 0]);
    if (!r.length) throw new FleetError("only approved rewrites can be marked applied", 409);
    return { ok: true };
  },
  async mark_replied(b) { return recordReply({ prospect_id: b.prospect_id, note: "marked in dashboard" }); },
  async mark_stopped(b) {
    await stopProspect(Number(b.prospect_id) || 0, "stopped", "stopped by user");
    return { ok: true };
  },
};

export async function uiAction(action, body = {}) {
  const f = UI[action];
  if (!f) throw new FleetError(`unknown action '${action}'`, 404);
  return f(body);
}

// ---------- KPIs and advice (Phase 6) ----------

const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : null);

/** One row per sender plus totals and breakdowns. Counts come straight from the tables, nothing is estimated. */
export async function kpis() {
  const profiles = await query("SELECT id, slug, name, score, outreach_unlock, card_status FROM profiles ORDER BY id");
  const byPid = (rows) => new Map(rows.map((r) => [r.pid, r]));
  const pr = byPid(await query(
    `SELECT owner_profile_id AS pid, count(*)::int AS claimed,
            count(*) FILTER (WHERE match_status='matched')::int AS matched,
            count(*) FILTER (WHERE match_status='mismatch')::int AS mismatched,
            count(*) FILTER (WHERE connected_at IS NOT NULL)::int AS connected,
            count(*) FILTER (WHERE replied_at IS NOT NULL)::int AS replied,
            count(*) FILTER (WHERE meeting_at IS NOT NULL)::int AS meetings
       FROM prospects WHERE owner_profile_id IS NOT NULL GROUP BY 1`));
  const dr = byPid(await query(
    `SELECT profile_id AS pid,
            count(DISTINCT prospect_id) FILTER (WHERE kind='invite' AND sent_at IS NOT NULL)::int AS invited,
            count(DISTINCT prospect_id) FILTER (WHERE kind='dm1' AND sent_at IS NOT NULL)::int AS messaged
       FROM drafts GROUP BY 1`));
  const po = byPid(await query(
    `SELECT profile_id AS pid,
            count(*) FILTER (WHERE status IN ('posted','measured') AND posted_at >= now() - interval '7 days')::int AS posts_week,
            COALESCE(sum(NULLIF(metrics->>'impressions','')::numeric) FILTER (WHERE status IN ('posted','measured') AND posted_at >= now() - interval '7 days'),0)::int AS impressions_week
       FROM posts GROUP BY 1`));
  const rp = byPid(await query("SELECT profile_id AS pid, count(*)::int AS n FROM replies WHERE status IN ('awaiting_human','failed') GROUP BY 1"));
  const ac = byPid(await query("SELECT profile_id AS pid, count(*)::int AS n FROM connected_accounts WHERE status='connected' GROUP BY 1"));
  const cl = byPid(await query("SELECT profile_id AS pid, COALESCE(sum((detail->>'n')::int),0)::int AS n FROM events WHERE kind='claim' AND at >= date_trunc('day', now()) GROUP BY 1"));

  const senders = profiles.map((p) => {
    const a = pr.get(p.id) || {}, d = dr.get(p.id) || {}, w = po.get(p.id) || {};
    const s = {
      slug: p.slug, name: p.name, score: p.score, unlock: p.outreach_unlock, card_status: p.card_status,
      accounts_connected: ac.get(p.id)?.n || 0, claimed_today: cl.get(p.id)?.n || 0,
      claimed: a.claimed || 0, matched: a.matched || 0, mismatched: a.mismatched || 0,
      invited: d.invited || 0, connected: a.connected || 0, messaged: d.messaged || 0,
      replied: a.replied || 0, meetings: a.meetings || 0, replies_waiting: rp.get(p.id)?.n || 0,
      posts_week: w.posts_week || 0, impressions_week: w.impressions_week || 0,
    };
    s.match_rate = pct(s.matched, s.matched + s.mismatched);
    s.accept_rate = pct(s.connected, s.invited);
    s.reply_rate = pct(s.replied, s.connected);
    return s;
  });

  const sum = (k) => senders.reduce((x, s) => x + (s[k] || 0), 0);
  const totals = Object.fromEntries(["accounts_connected", "claimed_today", "claimed", "matched", "mismatched", "invited", "connected", "messaged", "replied", "meetings", "replies_waiting", "posts_week", "impressions_week"].map((k) => [k, sum(k)]));
  totals.senders = senders.length;
  totals.unlocked = senders.filter((s) => s.score != null && s.score >= s.unlock).length;
  totals.match_rate = pct(totals.matched, totals.matched + totals.mismatched);
  totals.accept_rate = pct(totals.connected, totals.invited);
  totals.reply_rate = pct(totals.replied, totals.connected);

  const group = (col) => query(
    `SELECT COALESCE(NULLIF(${col},''),'unknown') AS label, count(*)::int AS people,
            count(*) FILTER (WHERE connected_at IS NOT NULL)::int AS connected,
            count(*) FILTER (WHERE replied_at IS NOT NULL)::int AS replied,
            count(*) FILTER (WHERE meeting_at IS NOT NULL)::int AS meetings
       FROM prospects WHERE owner_profile_id IS NOT NULL GROUP BY 1 ORDER BY people DESC, label LIMIT 12`);
  return { senders, totals, by_country: await group("country"), by_industry: await group("industry"), by_source: await group("source") };
}

/** Raw inputs for one sender's advice. The pure functions in advice.mjs turn them into text. */
export async function adviceInputs(slug) {
  const p = await getProfile(slug);
  const audit = await query("SELECT score, breakdown FROM profile_audits WHERE profile_id=$1 ORDER BY created_at DESC, id DESC LIMIT 1", [p.id]);
  const posts = await query("SELECT post_type, hook_id, body, metrics FROM posts WHERE profile_id=$1 AND status='measured'", [p.id]);
  const others = await query("SELECT themes FROM profiles WHERE id<>$1", [p.id]);
  return {
    profile: { slug: p.slug, name: p.name, score: p.score, outreach_unlock: p.outreach_unlock, themes: p.themes || [] },
    breakdown: audit[0]?.breakdown || {},
    posts,
    taken: others.flatMap((o) => o.themes || []),
  };
}

// ---------- lists for the People and Conversations pages ----------

/** Everyone in the database, newest activity first. People no profile has picked yet have a null profile. */
export async function peopleList(limit = 500) {
  return query(
    `SELECT pr.id, pr.name, pr.role, pr.company, pr.country, pr.industry, pr.source, pr.status, pr.match_status,
            p.name AS profile, p.slug AS profile_slug,
            GREATEST(pr.created_at, pr.connected_at, pr.replied_at, pr.meeting_at) AS last_at, pr.meeting_at
       FROM prospects pr LEFT JOIN profiles p ON p.id = pr.owner_profile_id
      ORDER BY last_at DESC NULLS LAST, pr.id DESC LIMIT $1`, [limit]);
}

/** What the sidebar shows: each profile with one plain status, plus the counts for the badges. */
export async function sidebarData() {
  const profiles = await query(
    `SELECT p.slug, p.name, p.score, p.outreach_unlock AS unlock, p.card_status,
            (SELECT count(*) FROM connected_accounts a WHERE a.profile_id = p.id AND a.status = 'connected')::int AS accounts_connected,
            (SELECT count(*) FROM replies r WHERE r.profile_id = p.id AND r.status IN ('awaiting_human','failed'))::int AS replies_waiting
       FROM profiles p ORDER BY p.id`);
  const replies = profiles.reduce((n, p) => n + p.replies_waiting, 0);
  return { profiles, replies_waiting: replies };
}

/** One row per conversation: people who were asked, said yes, are talking or replied. People who need an answer come first. */
export async function conversations(limit = 100) {
  return query(
    `SELECT pr.id, pr.name, pr.role, pr.company, pr.status, p.name AS profile,
            (SELECT body FROM drafts d WHERE d.prospect_id = pr.id AND d.sent_at IS NOT NULL ORDER BY d.sent_at DESC LIMIT 1) AS last_out,
            (SELECT inbound_text FROM replies r WHERE r.prospect_id = pr.id ORDER BY r.id DESC LIMIT 1) AS last_in,
            (SELECT count(*) FROM replies r WHERE r.prospect_id = pr.id AND r.status IN ('awaiting_human','failed'))::int AS needs_reply
       FROM prospects pr JOIN profiles p ON p.id = pr.owner_profile_id
      WHERE pr.status IN ('invited','connected','messaged','replied')
      ORDER BY needs_reply DESC, pr.id DESC LIMIT $1`, [limit]);
}

export async function recentPosts() {
  return query(`SELECT q.id, p.name, p.slug, q.theme, q.status, q.slot_at, q.posted_at, q.post_url, left(q.body, 90) AS preview
                  FROM posts q JOIN profiles p ON p.id=q.profile_id
                 ORDER BY COALESCE(q.posted_at, q.slot_at, q.created_at) DESC LIMIT 8`);
}

export async function activityFeed(limit = 60) {
  return query(`SELECT e.id, e.kind, e.detail, e.at, p.name AS profile
                  FROM events e LEFT JOIN profiles p ON p.id=e.profile_id ORDER BY e.at DESC, e.id DESC LIMIT $1`, [limit]);
}

export async function metricsSummary() {
  const [t] = await query(`
    SELECT
      count(*) FILTER (WHERE status IN ('posted','measured'))::int AS live,
      count(*) FILTER (WHERE status='approved')::int AS scheduled,
      count(*) FILTER (WHERE status IN ('posted','measured') AND posted_at >= now() - interval '7 days')::int AS live_7d,
      COALESCE(round(avg(humanizer_score)::numeric,1),0) AS avg_human,
      COALESCE(sum((metrics->>'impressions')::numeric),0)::int AS impressions,
      COALESCE(sum((metrics->>'reactions')::numeric),0)::int AS reactions,
      COALESCE(sum((metrics->>'comments')::numeric),0)::int AS comments
    FROM posts`);
  const scores = await query(`SELECT p.slug, p.name, json_agg(a.score ORDER BY a.created_at) AS history
                                FROM profiles p JOIN profile_audits a ON a.profile_id=p.id GROUP BY p.slug, p.name`).catch(() => []);
  const [ev] = await query(`SELECT count(*) FILTER (WHERE at >= now() - interval '7 days')::int AS events_7d,
                                   count(*) FILTER (WHERE kind='auto_approved' AND at >= now() - interval '7 days')::int AS auto_7d FROM events`);
  const perDay = await query(`SELECT to_char(date_trunc('day', posted_at), 'DD Mon') AS day, count(*)::int AS n
                                FROM posts WHERE status IN ('posted','measured') AND posted_at >= now() - interval '7 days'
                               GROUP BY 1, date_trunc('day', posted_at) ORDER BY date_trunc('day', posted_at)`);
  return { ...t, scores, ...ev, perDay };
}

export async function statsHistory() {
  return query(`SELECT p.slug, p.name,
      json_agg(json_build_object('t', s.taken_at, 'views', s.profile_views, 'imp', s.post_impressions, 'search', s.search_appearances, 'followers', s.followers) ORDER BY s.taken_at) AS points
    FROM profiles p JOIN profile_stats s ON s.profile_id=p.id
   WHERE s.taken_at >= now() - interval '14 days' GROUP BY p.slug, p.name`);
}

export async function outreachBoard() {
  const rows = await query(`SELECT d.id, d.kind, d.body, d.approval, d.due_at, d.sent_at, d.created_at,
      pr.id AS prospect_id, pr.name AS who, pr.company, pr.role, pr.url, pr.status AS prospect_status, pr.followed_at, pr.meeting_at, p.name AS profile
    FROM drafts d JOIN prospects pr ON pr.id=d.prospect_id JOIN profiles p ON p.id=d.profile_id
   WHERE d.approval <> 'rejected' ORDER BY pr.id, d.created_at`);
  const funnel = await query("SELECT status, count(*)::int AS n FROM prospects WHERE owner_profile_id IS NOT NULL GROUP BY status");
  return { rows, funnel };
}

export async function outreachAnalytics(days = 14) {
  const d = [7, 14, 30].includes(days) ? days : 14;
  const daily = await query(`SELECT to_char(day, 'YYYY-MM-DD') AS day,
      COALESCE(sum(CASE WHEN kind='invite' THEN 1 ELSE 0 END),0)::int AS invites,
      COALESCE(sum(CASE WHEN kind<>'invite' THEN 1 ELSE 0 END),0)::int AS messages
    FROM (SELECT date_trunc('day', sent_at) AS day, kind FROM drafts WHERE sent_at >= now() - ($1 || ' days')::interval) x
    GROUP BY day ORDER BY day`, [String(d)]);
  const replyDaily = await query(`SELECT to_char(date_trunc('day', replied_at), 'YYYY-MM-DD') AS day, count(*)::int AS n
      FROM prospects WHERE replied_at >= now() - ($1 || ' days')::interval GROUP BY 1`, [String(d)]);
  const [cur] = await query(`SELECT
      (SELECT count(*)::int FROM drafts WHERE kind='invite' AND sent_at >= now() - interval '7 days') AS inv7,
      (SELECT count(*)::int FROM drafts WHERE kind='invite' AND sent_at >= now() - interval '14 days' AND sent_at < now() - interval '7 days') AS inv_prev,
      (SELECT count(*)::int FROM drafts WHERE kind<>'invite' AND sent_at >= now() - interval '7 days') AS msg7,
      (SELECT count(*)::int FROM drafts WHERE kind<>'invite' AND sent_at >= now() - interval '14 days' AND sent_at < now() - interval '7 days') AS msg_prev,
      (SELECT count(*)::int FROM prospects WHERE connected_at >= now() - interval '7 days') AS acc7,
      (SELECT count(*)::int FROM prospects WHERE connected_at >= now() - interval '14 days' AND connected_at < now() - interval '7 days') AS acc_prev,
      (SELECT count(*)::int FROM prospects WHERE replied_at >= now() - interval '7 days') AS rep7,
      (SELECT count(*)::int FROM prospects WHERE replied_at >= now() - interval '14 days' AND replied_at < now() - interval '7 days') AS rep_prev,
      (SELECT count(*)::int FROM drafts WHERE kind='invite' AND sent_at IS NOT NULL) AS invites,
      (SELECT count(*)::int FROM prospects WHERE status IN ('connected','messaged','replied')) AS accepted,
      (SELECT count(*)::int FROM drafts WHERE kind<>'invite' AND sent_at IS NOT NULL) AS messages,
      (SELECT count(DISTINCT prospect_id)::int FROM drafts WHERE kind='dm1' AND sent_at IS NOT NULL) AS dm1,
      (SELECT count(DISTINCT prospect_id)::int FROM drafts WHERE kind IN ('fu1','fu2') AND sent_at IS NOT NULL) AS fu,
      (SELECT count(*)::int FROM prospects WHERE status='replied') AS replies,
      (SELECT count(*)::int FROM prospects WHERE meeting_at IS NOT NULL) AS meetings,
      (SELECT COALESCE(sum(v),0)::int FROM (SELECT DISTINCT ON (profile_id) profile_views AS v FROM profile_stats ORDER BY profile_id, taken_at DESC) z) AS views`);
  const health = await query(`SELECT p.name, p.score, p.outreach_unlock, p.daily_invite_cap,
      (SELECT count(*)::int FROM drafts x WHERE x.profile_id=p.id AND x.kind='invite' AND x.approval<>'rejected' AND x.created_at >= date_trunc('day', now())) AS invites_today
      FROM profiles p ORDER BY p.id`);
  const leads = await query(`SELECT pr.id, pr.name, pr.company, pr.role, pr.url, pr.status, pr.followed_at, pr.meeting_at, pr.connected_at, pr.replied_at, p.name AS profile
      FROM prospects pr LEFT JOIN profiles p ON p.id=pr.owner_profile_id WHERE pr.owner_profile_id IS NOT NULL ORDER BY pr.id DESC LIMIT 200`);
  const msgs = await query(`SELECT prospect_id, kind, body, approval, sent_at, due_at, created_at FROM drafts WHERE approval<>'rejected' ORDER BY created_at`);
  const replies = await query(`SELECT (detail->>'prospect_id')::int AS prospect_id, detail->>'note' AS note, at FROM events WHERE kind='reply'`);
  return { days: d, daily, replyDaily, cur, health, leads, msgs, replies };
}

export async function navLeads() {
  return query(`SELECT pr.id, pr.name, pr.company, pr.status, pr.followed_at, pr.connected_at, pr.meeting_at, p.slug AS profile_slug, p.name AS profile
      FROM prospects pr JOIN profiles p ON p.id=pr.owner_profile_id
     WHERE pr.followed_at IS NOT NULL OR pr.status IN ('connected','messaged','replied') OR pr.meeting_at IS NOT NULL
     ORDER BY p.id, COALESCE(pr.connected_at, pr.followed_at, pr.created_at) DESC LIMIT 100`);
}

export async function leadDetail(id) {
  const pr = await query(`SELECT pr.*, p.name AS profile, p.slug AS profile_slug, p.sells FROM prospects pr LEFT JOIN profiles p ON p.id=pr.owner_profile_id WHERE pr.id=$1`, [Number(id) || 0]);
  if (!pr.length) throw new FleetError("not found", 404);
  const msgs = await query(`SELECT id, kind, body, approval, sent_at, due_at, created_at, humanizer_score FROM drafts WHERE prospect_id=$1 AND approval<>'rejected' ORDER BY created_at`, [pr[0].id]);
  const replies = await query(`SELECT detail->>'note' AS note, at FROM events WHERE kind='reply' AND (detail->>'prospect_id')::int=$1 ORDER BY at`, [pr[0].id]);
  return { lead: pr[0], msgs, replies };
}
