// The typo engine inside the real message workflow: owner switch, eligible workflows only, safeguards intact.
// Run: cd dashboard && npm test
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { resetForTests, query } from "../dashboard/lib/db.mjs";
import { fleetAction as F, uiAction as U, typoed, typoSettings, FleetError } from "../dashboard/lib/fleet.mjs";
import { tokenOk, sessionOk, sessionValue } from "../dashboard/lib/auth.mjs";

const GOOD = 85;
const reject = (p, re) => assert.rejects(p, (e) => e instanceof FleetError && re.test(e.message), `expected FleetError ${re}`);
// Long enough, with long words, so one mistake every 20 words has somewhere to land.
const LONG = "saw your recent post about onboarding customers through better documentation and wondered how your support team handles questions after purchase, because we help small studios organise their knowledge base without hiring anyone extra, and would enjoy hearing about your experience.";
const NOTE = "saw your recent post about onboarding customers through better documentation, wondered how your support team handles questions after purchase, would enjoy hearing about your experience";
assert.ok(NOTE.length < 200);
const root = new URL("../", import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, root), "utf8");
const FACTS = /\S*[\d@/:#]\S*|\{\{[^}]*\}\}/g;

async function setup() {
  await F("profile_upsert", { slug: "a", name: "Asha Rao", themes: ["x"] });
  await F("audit_record", { slug: "a", score: 80 });
  await F("import_prospects", { rows: [1, 2, 3, 4].map((i) => ({ url: `https://www.linkedin.com/in/person-${i}/`, name: `Person ${i}`, company: `Co${i}`, hook: "wrote a post" })) });
  return (await F("claim", { slug: "a", n: 4 })).claimed;
}
const lastDraft = async () => (await query("SELECT * FROM drafts ORDER BY id DESC LIMIT 1"))[0];
const allOn = () => U("set_typos", { on: true, invite: true, dm1: true, followup: true, every: 20 });

beforeEach(async () => { await resetForTests(); await U("set_limits", { new_per_day_max: 5 }); });

test("default is OFF: nothing is changed and no typo record is kept", async () => {
  assert.deepEqual(await typoSettings(), { on: false, invite: false, dm1: false, followup: false, every: 40 });
  const [p1] = await setup();
  await F("queue_draft", { slug: "a", prospect_id: p1.id, kind: "invite", body: NOTE, humanizer_score: GOOD });
  const d = await lastDraft();
  assert.equal(d.body, NOTE);
  assert.equal(d.typo_changes, null);
  assert.equal(d.body_original, null);
});

test("only the owner door can change it: the worker door has no such action, bad values are refused, changes are logged", async () => {
  await reject(F("set_typos", { on: true }), /unknown action/);
  await reject(F("set_limits", { typo_on: true }), /unknown action/);
  assert.equal((await typoSettings()).on, false, "the worker door left it off");
  await reject(U("set_typos", { on: "yes" }), /true or false/);
  await reject(U("set_typos", { every: 25 }), /one of 20, 30, 40, 50, 60, 70/);
  await U("set_typos", { on: true, dm1: true, every: 60 });
  assert.deepEqual(await typoSettings(), { on: true, invite: false, dm1: true, followup: false, every: 60 });
  const ev = await query("SELECT detail FROM events WHERE kind='typo_setting_changed'");
  assert.equal(ev.length, 1);
  assert.equal(ev[0].detail.after.on, true);
  await U("set_typos", { on: true }); // no change, no new audit row
  assert.equal((await query("SELECT 1 FROM events WHERE kind='typo_setting_changed'")).length, 1);
});

test("the two doors are separate credentials: the worker token is not a dashboard session", () => {
  process.env.FLEET_TOKEN = "t".repeat(32); process.env.SESSION_SECRET = "s".repeat(32); process.env.DASHBOARD_PASSWORD = "p".repeat(16);
  assert.equal(tokenOk("Bearer " + "t".repeat(32)), true);
  assert.equal(sessionOk("t".repeat(32)), false, "the bearer token is not a session cookie");
  assert.equal(sessionOk(sessionValue()), true);
  assert.equal(sessionOk(undefined), false);
  const ui = read("dashboard/app/api/ui/route.ts"), fleet = read("dashboard/app/api/fleet/route.ts");
  assert.match(ui, /sessionOk\(/); assert.match(ui, /uiAction\(/);
  assert.doesNotMatch(fleet, /uiAction/, "the worker route never reaches owner actions");
});

test("global switch OFF leaves every message unchanged even if workflow switches are on", async () => {
  await U("set_typos", { invite: true, dm1: true, followup: true, every: 20 });
  for (const kind of ["invite", "dm1", "fu1", "fu2"]) assert.equal((await typoed(LONG, kind, { id: 1, name: "Person 1", company: "Co1" }, { name: "Asha Rao" })).body, LONG);
});

test("enabled: only the workflows the owner ticked, and only connection notes, first messages and follow-ups exist as workflows", async () => {
  await U("set_typos", { on: true, invite: true, every: 20 });
  const pro = { id: 3, name: "Person 3", company: "Co3" }, me = { name: "Asha Rao" };
  const hit = async (kind) => (await typoed(kind === "invite" ? NOTE : LONG, kind, pro, me)).changes.length > 0;
  assert.equal(await hit("invite"), true);
  for (const kind of ["dm1", "fu1", "fu2", "reply", "post", "comment", "headline", "about"]) assert.equal(await hit(kind), false, `${kind} stays clean`);
  await U("set_typos", { dm1: true, followup: true });
  assert.equal(await hit("dm1"), true);
  assert.equal(await hit("fu1"), true);
  assert.equal(await hit("fu2"), true);
  for (const kind of ["reply", "post", "comment", "headline", "about", "opt_out"]) assert.equal(await hit(kind), false, `${kind} still stays clean`);
});

test("real queue: a first message gets typos, is saved pending with original and change list, and never goes out by itself", async () => {
  const [p1] = await setup();
  await allOn();
  await U("set_limits", { style_lowercase: false });
  await query("UPDATE prospects SET status='connected' WHERE id=$1", [p1.id]);
  const r = await F("queue_draft", { slug: "a", prospect_id: p1.id, kind: "dm1", body: LONG, humanizer_score: GOOD });
  assert.equal(r.queued, true);
  const d = await lastDraft();
  assert.notEqual(d.body, LONG);
  assert.equal(d.body_original, LONG);
  assert.ok(d.typo_changes.length >= 1);
  assert.equal(d.approval, "pending");
  assert.equal(d.sent_at, null);
  assert.equal((await F("due_to_send", { slug: "a" })).due?.length ?? 0, 0, "nothing reaches the sender before approval");
  const q = await (await import("../dashboard/lib/fleet.mjs")).pendingQueue();
  assert.equal(q.find((x) => x.entity === "draft" && x.id === d.id).body, d.body, "the reviewer sees the final text");
  assert.ok(q.find((x) => x.entity === "draft" && x.id === d.id).typo_changes.length >= 1);
});

test("a message with typos follows the approval mode: Automatic approves it, Manual waits for the owner", async () => {
  const [p1, p2] = await setup();
  await U("set_limits", { style_lowercase: false });
  await allOn();
  await U("set_auto_approve", { on: false });
  await F("queue_draft", { slug: "a", prospect_id: p1.id, kind: "invite", body: NOTE, humanizer_score: GOOD });
  let d = await lastDraft();
  assert.ok(d.typo_changes?.length >= 1, "the engine changed this one");
  assert.equal(d.approval, "pending", "Manual: the owner approves by hand");
  assert.equal(d.approved_at, null);
  await U("set_auto_approve", { on: true });
  const r = await F("queue_draft", { slug: "a", prospect_id: p2.id, kind: "invite", body: NOTE, humanizer_score: GOOD });
  d = await lastDraft();
  assert.ok(d.typo_changes?.length >= 1);
  assert.equal(r.auto_approved, true);
  assert.equal(d.approval, "approved", "Automatic: approved like any other message");
  assert.equal((await query("SELECT count(*)::int AS n FROM drafts WHERE sent_at IS NOT NULL"))[0].n, 0, "the engine never marks anything sent");
});

test("the worker door can neither change nor read the typo settings", async () => {
  await U("set_typos", { on: true, invite: true });
  for (const a of ["set_typos", "typo_settings", "typos"]) await reject(F(a, {}), /unknown action/);
  assert.doesNotMatch(JSON.stringify(await F("team_status", {})), /typo/i);
  assert.doesNotMatch(JSON.stringify(await F("house_rules", {})).replace(/typo engine[^"]*/i, ""), /"typos"/);
});

test("replies, posts and comments are not changed even with everything on", async () => {
  const [p1] = await setup();
  await allOn();
  await U("set_limits", { style_lowercase: false, reply_writer: "draft" });
  await F("queue_post", { slug: "a", theme: "x", post_type: "proof", body: LONG + " " + LONG, humanizer_score: GOOD });
  assert.equal((await query("SELECT body FROM posts"))[0].body, LONG + " " + LONG);
  await F("queue_engagement", { slug: "a", kind: "comment", target_author: "Someone", target_ref: "x", body: LONG, humanizer_score: GOOD });
  assert.equal((await query("SELECT body FROM engagements"))[0].body, LONG);
  await F("record_reply", { prospect_id: p1.id, inbound: "Sounds interesting, tell me more about the documentation approach" });
  const rid = (await query("SELECT id FROM replies"))[0].id;
  await F("reply_draft", { slug: "a", id: rid, body: LONG });
  assert.equal((await query("SELECT body FROM replies WHERE id=$1", [rid]))[0].body, LONG);
  await U("reply_save", { id: rid, body: LONG });
  assert.equal((await query("SELECT body FROM replies WHERE id=$1", [rid]))[0].body, LONG);
});

test("protected text survives every seed: names, company, URLs, emails, numbers, handles; word count and first letters stay", async () => {
  await allOn();
  const text = "hello Dana, " + LONG + " you can reach Asha Rao at asha@studio.example or https://studio.example/docs_v2 on 2026-03-04, call +91 98765 43210, @asha_rao, ticket #4471, Acme Holdings agreed.";
  let changed = 0;
  for (let id = 1; id <= 60; id++) {
    const r = await typoed(text, "dm1", { id, name: "Dana Smith", company: "Acme Holdings" }, { name: "Asha Rao" });
    assert.deepEqual(r.body.match(FACTS), text.match(FACTS), `facts intact (prospect ${id})`);
    for (const w of ["hello Dana,", "Asha Rao", "Acme Holdings"]) assert.ok(r.body.includes(w), `${w} intact (prospect ${id})`);
    const a = text.split(/\s+/), b = r.body.split(/\s+/);
    assert.equal(a.length, b.length);
    a.forEach((w, i) => { if (w !== b[i]) { assert.equal(w[0], b[i][0], `${w} -> ${b[i]}`); assert.ok(Math.abs(w.length - b[i].length) <= 1); } });
    if (r.changes.length) changed++;
  }
  assert.ok(changed > 20, "the engine does run on a long message");
});

test("messages that say no, ask to stop, or involve price, legal terms or payment are never changed", async () => {
  await allOn();
  const pro = { id: 5, name: "Person 5", company: "Co5" };
  for (const t of [
    LONG + " Please unsubscribe me, I am not interested in documentation services.",
    LONG + " The pricing is $500 a month under the signed agreement terms.",
    LONG + " Please remove me from your list and stop contacting me about documentation.",
    LONG + " Our contract covers payment of the invoice for the knowledge base.",
  ]) assert.equal((await typoed(t, "invite", pro, { name: "Asha" })).body, t);
});

test("a connection note never grows past the 200-character limit", async () => {
  await allOn();
  const note = "saw your recent post about onboarding customers through better documentation, would enjoy following along, hello there friend, regards";
  for (let id = 1; id <= 80; id++) { const r = await typoed(note.padEnd(199, "x").slice(0, 150) + " documentation documentation", "invite", { id, name: "P", company: "C" }, { name: "A" }); assert.ok(r.body.length <= 200); }
});

test("existing safeguards still hold with the engine on: placeholders, invite cap, reply stops the sequence, other profile's prospect", async () => {
  const [p1, p2] = await setup();
  await allOn();
  await reject(F("queue_draft", { slug: "a", prospect_id: p1.id, kind: "invite", body: "Hi {{name}}, " + LONG.slice(0, 120), humanizer_score: GOOD }), /placeholder/);
  await reject(F("queue_draft", { slug: "a", prospect_id: p1.id, kind: "invite", body: LONG, humanizer_score: GOOD }), /200/);
  await reject(F("queue_draft", { slug: "a", prospect_id: p1.id, kind: "invite", body: "bad — dash " + LONG.slice(0, 100), humanizer_score: GOOD }), /em dash/);
  await F("profile_upsert", { slug: "b", name: "Bea", themes: ["y"] }); await F("audit_record", { slug: "b", score: 80 });
  await reject(F("queue_draft", { slug: "b", prospect_id: p1.id, kind: "invite", body: LONG.slice(0, 150), humanizer_score: GOOD }), /another profile/);
  await F("record_reply", { prospect_id: p2.id, inbound: "yes please" });
  await reject(F("queue_draft", { slug: "a", prospect_id: p2.id, kind: "invite", body: LONG.slice(0, 150), humanizer_score: GOOD }), /no further messages/);
});

test("the engine itself cannot send, save or reach the network", () => {
  const src = read("dashboard/lib/mistake.mjs");
  assert.doesNotMatch(src, /fetch\(|import .*db\.mjs|query\(|child_process|node:fs|node:http|XMLHttpRequest/);
  const fleet = read("dashboard/lib/fleet.mjs");
  const fn = fleet.slice(fleet.indexOf("export async function typoed"), fleet.indexOf("// ---------- house rules"));
  assert.doesNotMatch(fn, /UPDATE |INSERT |setApproval|markSent|setSetting/, "typoed() only returns a string");
});
