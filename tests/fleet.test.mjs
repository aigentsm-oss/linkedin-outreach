// Run: cd dashboard && npm test     (uses in-process Postgres, no database needed)
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { resetForTests, query } from "../dashboard/lib/db.mjs";
import { fleetAction as F, uiAction as U, normUrl, overlapCheck, FleetError } from "../dashboard/lib/fleet.mjs";

const GOOD = 85;
const reject = async (p, re) => assert.rejects(p, (e) => e instanceof FleetError && re.test(e.message), `expected FleetError ${re}`);

async function mkProfile(slug, name, themes, score = 80) {
  await F("profile_upsert", { slug, name, themes });
  await F("audit_record", { slug, score });
}
async function load(n, company = (i) => `Co${i}`) {
  const rows = Array.from({ length: n }, (_, i) => ({ url: `https://www.linkedin.com/in/person-${i}/`, name: `Person ${i}`, company: company(i), hook: "wrote a post" }));
  return F("import_prospects", { rows, source: "test.csv" });
}

beforeEach(async () => { await resetForTests(); await U("set_limits", { new_per_day_max: 5 }); }); // older tests expect exactly 5 a day; the random 5 to 8 range has its own test

test("URL normalisation collapses every variant of the same profile", () => {
  const v = ["https://www.linkedin.com/in/Jane-Doe/", "http://linkedin.com/in/jane-doe?utm=1", "https://uk.linkedin.com/in/jane-doe/#x", "linkedin.com/in/jane-doe"];
  assert.equal(new Set(v.map(normUrl)).size, 1);
  assert.equal(normUrl("https://linkedin.com/company/acme"), null);
  assert.equal(normUrl("not a url"), null);
});

test("import dedupes inside the file and against the database", async () => {
  const a = await F("import_prospects", { rows: [{ url: "linkedin.com/in/a" }, { url: "https://www.linkedin.com/in/A/" }, { url: "bad" }] });
  assert.deepEqual([a.inserted, a.duplicates_in_file, a.invalid_urls], [1, 1, 1]);
  const b = await F("import_prospects", { rows: [{ url: "linkedin.com/in/a?x=1" }, { url: "linkedin.com/in/b" }] });
  assert.deepEqual([b.inserted, b.already_in_database], [1, 1]);
});

test("outreach is locked until the profile is audited above the threshold", async () => {
  await F("profile_upsert", { slug: "a", name: "A", themes: ["x"] });
  await load(3);
  await reject(F("claim", { slug: "a", n: 3 }), /locked/);
  await F("audit_record", { slug: "a", score: 60 });
  await reject(F("claim", { slug: "a", n: 3 }), /locked/);
  await F("audit_record", { slug: "a", score: 74 });
  assert.equal((await F("claim", { slug: "a", n: 3 })).claimed.length, 3);
});

test("five profiles claiming at once never share a prospect", async () => {
  for (const s of "abcde") await mkProfile(s, s.toUpperCase(), [`t-${s}`]);
  await load(100);
  const results = await Promise.all("abcde".split("").flatMap((s) => [F("claim", { slug: s, n: 10 }), F("claim", { slug: s, n: 10 })]));
  const ids = results.flatMap((r) => r.claimed.map((p) => p.id));
  assert.equal(ids.length, new Set(ids).size, "a prospect was handed to two claimers");
  assert.deepEqual(Object.values(await overlapCheck()), [0, 0, 0]);
});

test("one company belongs to one profile", async () => {
  await mkProfile("a", "A", ["x"]); await mkProfile("b", "B", ["y"]);
  await F("import_prospects", { rows: [{ url: "linkedin.com/in/p1", company: "Acme Inc." }, { url: "linkedin.com/in/p2", company: "ACME, LLC" }, { url: "linkedin.com/in/p3", company: "Other" }] });
  const a = await F("claim", { slug: "a", n: 1 });
  assert.equal(a.claimed[0].company, "Acme Inc.");
  const b = await F("claim", { slug: "b", n: 5 });
  assert.deepEqual(b.claimed.map((p) => p.company), ["Other"], "B must not receive anyone from A's company");
});

test("drafts: database-only, owner-only, quality gates", async () => {
  await mkProfile("a", "A", ["x"]); await mkProfile("b", "B", ["y"]);
  await load(4);
  const [p1, p2] = (await F("claim", { slug: "a", n: 2 })).claimed; // p2 is reused below for the 62-score and dm1 cases
  const ok = { slug: "a", prospect_id: p1.id, kind: "invite", body: "Saw your post on pricing. I run ops at a small studio. Would like to follow along.", humanizer_score: GOOD };
  await reject(F("queue_draft", { ...ok, prospect_id: 99999 }), /database only/);
  await reject(F("queue_draft", { ...ok, slug: "b" }), /another profile/);
  await reject(F("queue_draft", { ...ok, body: "x".repeat(201) }), /limit is 200/);
  await reject(F("queue_draft", { ...ok, body: "Hello {{name}}" }), /placeholder/);
  await reject(F("queue_draft", { ...ok, body: "Great — really" }), /em dash/);
  await reject(F("queue_draft", { ...ok, humanizer_score: 55 }), /below the 60/);
  assert.equal((await F("queue_draft", { ...ok, prospect_id: p2.id, humanizer_score: 62 })).queued, true, "a clean short message (max 62) must be accepted");
  await reject(F("queue_draft", { ...ok, humanizer_score: undefined }), /required/);
  const q = await F("queue_draft", ok);
  assert.equal(q.queued, true);
  const again = await F("queue_draft", ok);
  assert.equal(again.duplicate, true, "re-queue must be idempotent");
  await reject(F("queue_draft", { ...ok, prospect_id: p2.id, kind: "dm1" }), /accepted/);
});

test("daily invite cap stops extra invites, claim respects it, and the cap is clamped to 20", async () => {
  await mkProfile("a", "A", ["x"]);
  await F("profile_upsert", { slug: "a", name: "A", daily_invite_cap: 3 });
  await load(10);
  const c = await F("claim", { slug: "a", n: 10 });
  assert.equal(c.claimed.length, 3, "claim must be capped by remaining invites");
  for (const p of c.claimed) await F("queue_draft", { slug: "a", prospect_id: p.id, kind: "invite", body: "Quick hello from a peer.", humanizer_score: GOOD });
  await reject(F("claim", { slug: "a", n: 5 }), /cap reached/);
  await F("profile_upsert", { slug: "a", name: "A", daily_invite_cap: 500 });
  assert.equal((await query("SELECT daily_invite_cap AS c FROM profiles"))[0].c, 20);
});

test("approval lives only in the human door", async () => {
  await reject(F("approve", { entity: "draft", id: 1 }), /unknown action/);
  await reject(F("mark_sent", { entity: "draft", id: 1 }), /unknown action/);
  await reject(F("mark_posted", { id: 1 }), /unknown action/);
});

test("full sequence: approve, send, accept, dm1, follow-ups on +4 and +10 days, reply stops everything", async () => {
  await mkProfile("a", "A", ["x"]);
  await load(2);
  const [p] = (await F("claim", { slug: "a", n: 1 })).claimed;
  const mk = (kind) => F("queue_draft", { slug: "a", prospect_id: p.id, kind, body: `msg ${kind} here`, humanizer_score: GOOD });
  const inv = await mk("invite");
  await reject(U("mark_sent", { entity: "draft", id: inv.draft_id }), /approved/);
  await U("approve", { entity: "draft", id: inv.draft_id });
  await U("mark_sent", { entity: "draft", id: inv.draft_id });
  await U("mark_connected", { prospect_id: p.id });
  assert.equal((await F("due_followups", { slug: "a" })).due[0].next_kind, "dm1");
  const dm = await mk("dm1");
  await U("approve", { entity: "draft", id: dm.draft_id });
  await U("mark_sent", { entity: "draft", id: dm.draft_id });
  assert.equal((await F("due_followups", { slug: "a" })).due.length, 0, "nothing is due on day 0");
  await reject(mk("fu1"), /not due/);
  await query("UPDATE drafts SET sent_at = now() - interval '5 days' WHERE kind='dm1'");
  assert.equal((await F("due_followups", { slug: "a" })).due[0].next_kind, "fu1");
  const f1 = await mk("fu1");
  await U("approve", { entity: "draft", id: f1.draft_id });
  await U("mark_sent", { entity: "draft", id: f1.draft_id });
  await reject(mk("fu2"), /not due/);
  await query("UPDATE drafts SET sent_at = now() - interval '11 days' WHERE kind='dm1'");
  const f2 = await mk("fu2");
  await F("record_reply", { prospect_id: p.id });
  assert.equal((await query("SELECT approval FROM drafts WHERE id=$1", [f2.draft_id]))[0].approval, "rejected", "reply must cancel the pending follow-up");
  await reject(U("approve", { entity: "draft", id: f2.draft_id }), /already rejected|replied/);
  await reject(mk("fu2"), /replied/);
});

test("posts: owned themes, no cross-profile theme/similarity/slot collisions, placeholders blocked", async () => {
  await mkProfile("a", "Alice A", ["pricing", "hiring"]); await mkProfile("b", "Bob B", ["ops", "hiring"]);
  const body = "We cut proposal time from five hours to twenty minutes.\n\nThe fix was one template and a weekend.\nEvery client call since then starts from that page.";
  const post = { slug: "a", theme: "pricing", post_type: "proof", body, humanizer_score: GOOD, slot_at: "2030-01-07T13:15:00Z" };
  await reject(F("queue_post", { ...post, humanizer_score: 62 }), /below the 70/);
  await reject(F("queue_post", { ...post, theme: "crypto" }), /not owned/);
  await reject(F("queue_post", { ...post, body: "I made {{your number}} last year." }), /placeholder/);
  assert.equal((await F("queue_post", post)).queued, true);
  await reject(F("queue_post", { ...post }), /near-repeat/);
  await reject(F("queue_post", { ...post, slug: "b", theme: "ops" }), /too similar/);
  const other = "Hiring taught me one rule about interviews that nobody puts in the job ad.\nWe now pay candidates for a ninety minute task.";
  await reject(F("queue_post", { slug: "b", theme: "ops", post_type: "opinion", body: other, humanizer_score: GOOD, slot_at: "2030-01-07T13:30:00Z" }), /clashes/);
  assert.equal((await F("queue_post", { slug: "b", theme: "ops", post_type: "opinion", body: other, humanizer_score: GOOD, slot_at: "2030-01-07T15:00:00Z" })).queued, true);
  await F("queue_post", { slug: "a", theme: "hiring", post_type: "teach", body: "Hiring is a pipeline problem and most teams treat it as a vibes problem.", humanizer_score: GOOD });
  await reject(F("queue_post", { slug: "b", theme: "hiring", post_type: "teach", body: "Entirely different words about recruiting funnels and offers.", humanizer_score: GOOD }), /used by 'a'/);
});

test("fleet profiles do not comment on each other", async () => {
  await mkProfile("a", "Alice A", ["x"]); await mkProfile("b", "Bob B", ["y"]);
  await reject(F("queue_engagement", { slug: "a", kind: "comment", target_author: "bob b", body: "Good point on the pricing change.", humanizer_score: GOOD }), /another fleet profile/);
  assert.equal((await F("queue_engagement", { slug: "a", kind: "comment", target_author: "Someone Else", body: "Good point on the pricing change.", humanizer_score: GOOD })).queued, true);
});

test("auto-publish keeps the human gate: only approved posts are listed and recordable", async () => {
  await mkProfile("a", "Alice A", ["pricing"]); await mkProfile("b", "Bob B", ["ops"]);
  const body = "We cut proposal time from 5 hours to 20 minutes.\n\nThe fix was 1 template and a weekend.\nEvery client call since then starts from that page.\n\nWhat do you still rebuild every time?";
  const q = await F("queue_post", { slug: "a", theme: "pricing", post_type: "proof", body, humanizer_score: GOOD });
  assert.deepEqual((await F("approved_posts", { slug: "a" })).posts, [], "a pending post must not be listed for publishing");
  await reject(F("record_posted", { slug: "a", post_id: q.post_id, post_url: "https://www.linkedin.com/posts/x" }), /approved in the dashboard/);
  await reject(F("approve", { entity: "post", id: q.post_id }), /unknown action/); // the token door cannot approve
  await U("approve", { entity: "post", id: q.post_id });                          // only the human door can
  const listed = (await F("approved_posts", { slug: "a" })).posts;
  assert.equal(listed.length, 1);
  assert.equal(listed[0].id, q.post_id);
  assert.deepEqual((await F("approved_posts", { slug: "b" })).posts, [], "another profile must not see it");
  await reject(F("record_posted", { slug: "b", post_id: q.post_id }), /another profile/);
  await reject(F("record_posted", { slug: "a", post_id: q.post_id, post_url: "javascript:alert(1)" }), /linkedin\.com/);
  assert.equal((await F("record_posted", { slug: "a", post_id: q.post_id, post_url: "https://www.linkedin.com/posts/alice_demo" })).recorded, true);
  assert.deepEqual((await F("approved_posts", { slug: "a" })).posts, [], "a posted item must not be offered twice");
  await reject(F("record_posted", { slug: "a", post_id: q.post_id }), /approved in the dashboard/);
});

test("find_prospect only searches the asking profile's own prospects", async () => {
  await mkProfile("a", "A", ["x"]); await mkProfile("b", "B", ["y"]);
  await F("import_prospects", { rows: [{ url: "linkedin.com/in/meera-shah", name: "Meera Shah", company: "Brightlane" }, { url: "linkedin.com/in/sam-paul", name: "Sam Paul", company: "Paulson" }] });
  await F("claim", { slug: "a", n: 1 });
  assert.equal((await F("find_prospect", { slug: "a", q: "meera" })).matches.length, 1);
  assert.equal((await F("find_prospect", { slug: "b", q: "meera" })).matches.length, 0, "b must not see a's prospects");
  await reject(F("find_prospect", { slug: "a", q: "m" }), /at least 2/);
  assert.equal((await F("find_prospect", { slug: "a", q: "%" .repeat(1) + "me" })).matches.length, 1, "wildcards are stripped, not interpreted");
});

test("expired claims return to the pool so an interrupted session strands nobody", async () => {
  await mkProfile("a", "A", ["x"]); await mkProfile("b", "B", ["y"]);
  await load(2, () => "");
  const first = await F("claim", { slug: "a", n: 2 });
  assert.equal(first.claimed.length, 2);
  assert.equal((await F("claim", { slug: "b", n: 2 })).claimed.length, 0, "live lease holds the prospects");
  await query("UPDATE prospects SET claim_expires_at = now() - interval '1 minute'");
  assert.equal((await F("claim", { slug: "b", n: 2 })).claimed.length, 2, "expired lease is released");
});

test("connected accounts: owner requests, worker confirms, no passwords, one row per sender per provider", async () => {
  const { accountsOverview } = await import("../dashboard/lib/fleet.mjs");
  await mkProfile("a", "A", ["x"]); await mkProfile("b", "B", ["y"]);
  let rows = await accountsOverview();
  assert.deepEqual(rows.map((r) => [r.slug, r.linkedin.status, r.bni.status]), [["a", "not_connected", "not_connected"], ["b", "not_connected", "not_connected"]]);

  await reject(U("connect_account", { slug: "a", provider: "twitter" }), /provider/);
  await reject(U("connect_account", { slug: "a", provider: "linkedin", account_url: "https://example.com/x" }), /LinkedIn profile link/);
  await U("connect_account", { slug: "a", provider: "linkedin", account_url: "https://www.linkedin.com/in/a-person/" });
  await U("connect_account", { slug: "a", provider: "linkedin", account_url: "https://www.linkedin.com/in/a-person/" });
  rows = await accountsOverview();
  assert.equal(rows[0].linkedin.status, "pending");
  assert.equal(rows[1].linkedin.status, "not_connected", "another sender is untouched");
  assert.equal((await query("SELECT count(*)::int AS n FROM connected_accounts"))[0].n, 1, "re-requesting does not duplicate the row");

  await reject(F("account_status", { slug: "a", provider: "linkedin", status: "pending" }), /status must be/);
  await F("account_status", { slug: "a", provider: "linkedin", status: "needs_signin", note: "wrong account open" });
  assert.equal((await accountsOverview())[0].linkedin.status, "needs_signin");
  await F("account_status", { slug: "a", provider: "linkedin", status: "connected" });
  assert.equal((await accountsOverview())[0].linkedin.status, "connected");

  await U("connect_account", { slug: "b", provider: "bni", account_url: "https://bniconnect.example/profile/1" });
  const b = (await accountsOverview())[1];
  assert.equal(b.bni_member, true);
  await U("disconnect_account", { slug: "a", provider: "linkedin" });
  assert.equal((await accountsOverview())[0].linkedin.status, "not_connected");
});

test("search discovery: approved card, on-strategy and hooked only, per-sender pool, match check before any follow", async () => {
  const { namesMatch } = await import("../dashboard/lib/fleet.mjs");
  assert.ok(namesMatch("Dr. Anita Rao", "Anita Rao"));
  assert.ok(namesMatch("Rao Anita", "Anita Rao"));
  assert.ok(namesMatch("José García", "Jose Garcia"));
  assert.ok(!namesMatch("Anita Rao", "Anita Rai"));
  assert.ok(!namesMatch("Anita", "Anita Rao"), "a single first name is never enough");

  await mkProfile("a", "A", ["x"]); await mkProfile("b", "B", ["y"]);
  const voice = "Short sentences. Opens with a number. Never says synergy. Writes like a person explaining to a friend.";
  const strategy = { sells: "AI automation", network: ["Marketing"], wants: ["Clinics"], gap_categories: ["Healthcare", "Logistics"], angle_map: { Healthcare: "Cuts front-desk admin", Logistics: "Automates dispatch updates" } };
  const row = (n, extra = {}) => ({ url: `https://www.linkedin.com/in/found-${n}/`, name: `Found Person${n}`, company: "Acme Clinic", role: "Manager", hook: "Posted about patient no-shows last week", country: "UK", industry: "Healthcare", ...extra });

  await reject(F("find_candidates", { slug: "a", rows: [row(1)] }), /strategy card first/);
  await F("card_save", { slug: "a", voice, strategy });
  await reject(F("find_candidates", { slug: "a", rows: [row(1)] }), /strategy card first/);
  await U("card_approve", { slug: "a" });

  const r = await F("find_candidates", { slug: "a", search: "clinic managers UK", rows: [row(1), row(2), row(3, { hook: "" }), row(4, { industry: "Mining" }), row(5, { url: "nope" }), row(1)] });
  assert.deepEqual([r.read, r.added, r.already_known, r.skipped_no_hook, r.skipped_off_strategy, r.invalid_urls], [6, 2, 1, 1, 1, 1]);
  assert.equal((await query("SELECT country, industry, source FROM prospects ORDER BY id LIMIT 1"))[0].country, "UK");

  assert.equal((await F("claim", { slug: "b", n: 5 })).claimed.length, 0, "people found for A are never handed to B");
  const mine = (await F("claim", { slug: "a", n: 5 })).claimed;
  assert.equal(mine.length, 2);

  await reject(F("verify_match", { slug: "a", prospect_id: mine[0].id }), /seen_name/);
  await reject(F("verify_match", { slug: "a", prospect_id: mine[0].id, seen_name: mine[0].name }), /seen_company/);
  await reject(F("record_outreach", { slug: "a", prospect_id: mine[0].id, event: "followed" }), /verify the match first/);
  const bad = await F("verify_match", { slug: "a", prospect_id: mine[1].id, seen_name: "Somebody Else", seen_company: "Acme Clinic" });
  assert.equal(bad.ok, false);
  assert.equal((await query("SELECT status, match_status FROM prospects WHERE id=$1", [mine[1].id]))[0].status, "stopped", "a wrong person is stopped for good");
  const good = await F("verify_match", { slug: "a", prospect_id: mine[0].id, seen_name: "Found Person1 ", seen_company: "Acme Clinic Ltd" });
  assert.equal(good.ok, true);
  assert.equal((await F("record_outreach", { slug: "a", prospect_id: mine[0].id, event: "followed" })).ok, true);

  const big = Array.from({ length: 30 }, (_, i) => row(100 + i, { hook: "" }));
  assert.equal((await F("find_candidates", { slug: "a", rows: big })).read_left_today, 0, "25 profiles read per sender per day");
  await reject(F("find_candidates", { slug: "a", rows: [row(200)] }), /daily search cap/);
});

test("daily 5 mixes categories, first message carries the industry angle, send times are staggered in local business hours", async () => {
  await mkProfile("a", "A", ["x"]);
  const voice = "Short sentences. Opens with a number. Never says synergy. Writes like a person explaining to a friend.";
  const strategy = { sells: "AI automation", network: ["Marketing"], wants: ["Clinics"], gap_categories: ["Healthcare", "Logistics"], angle_map: { Healthcare: "Cuts appointment paperwork", Logistics: "Automates dispatch updates" } };
  await reject(F("claim_daily", { slug: "a" }), /strategy card first/);
  await F("card_save", { slug: "a", voice, strategy }); await U("card_approve", { slug: "a" });
  const row = (n, industry) => ({ url: `https://www.linkedin.com/in/d-${industry}-${n}/`, name: `Dee ${industry}${n}`, company: `Co ${industry} ${n}`, hook: "Posted about operations this week", country: "UK", industry });
  await F("find_candidates", { slug: "a", rows: [0, 1, 2, 3].flatMap((n) => [row(n, "Healthcare"), row(n, "Logistics")]) });

  const day = await F("claim_daily", { slug: "a" });
  assert.equal(day.claimed.length, 5);
  assert.ok(day.by_industry.Healthcare >= 2 && day.by_industry.Logistics >= 2, `mix was ${JSON.stringify(day.by_industry)}`);
  await reject(F("claim_daily", { slug: "a" }), /already claimed/);

  const pick = (ind) => day.claimed.filter((x) => x.industry === ind);
  const hc = pick("Healthcare")[0];
  await reject(F("queue_draft", { slug: "a", prospect_id: hc.id, kind: "invite", body: "Hi, I would like to connect and share ideas about growth.", humanizer_score: GOOD }), /carry the Healthcare angle/);
  const bodies = { Healthcare: "I help clinics cut appointment paperwork. Your post on operations caught my eye.", Logistics: "I help teams with dispatch updates. Your post on operations caught my eye." };
  const ids = [];
  for (const x of [pick("Healthcare")[0], pick("Healthcare")[1], pick("Logistics")[0]]) {
    const q = await F("queue_draft", { slug: "a", prospect_id: x.id, kind: "invite", body: bodies[x.industry], humanizer_score: GOOD });
    assert.equal(q.queued, true);
    await U("approve", { entity: "draft", id: q.draft_id });
    ids.push(q.draft_id);
  }
  assert.equal((await query("SELECT angle_category FROM drafts WHERE id=$1", [ids[0]]))[0].angle_category, "Healthcare");

  const s = await F("assign_send_times", { slug: "a", seed: 7 });
  assert.equal(s.assigned.length, 3);
  assert.deepEqual(s.unplaced, []);
  const times = s.assigned.map((x) => new Date(x.send_at).getTime()).sort((p, q) => p - q);
  for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= 7 * 60000, "senders' sends must be at least 7 minutes apart");
  for (const t of times) {
    assert.ok(t > Date.now());
    const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", hourCycle: "h23" }).format(new Date(t)));
    assert.ok(h >= 9 && h <= 17, `send hour ${h} is outside London business hours`);
  }
  const before = await F("due_to_send", { slug: "a" });
  assert.deepEqual([before.due.length, before.waiting], [0, 3]);
  await query("UPDATE drafts SET send_at = now() - interval '1 minute' WHERE id=$1", [ids[0]]);
  assert.deepEqual((await F("due_to_send", { slug: "a" })).due.map((d) => d.draft_id), [ids[0]]);
});

test("replies: the owner writes, only the dashboard door can save text, the worker sends once, failures come back", async () => {
  const { notifications, notificationCount } = await import("../dashboard/lib/fleet.mjs");
  await mkProfile("a", "A", ["x"]); await mkProfile("b", "B", ["y"]);
  await load(2, () => "");
  const [p1, p2] = (await F("claim", { slug: "a", n: 2 })).claimed;

  await F("record_reply", { prospect_id: p1.id, note: "replied", inbound: "Sounds interesting, tell me more" });
  await F("record_reply", { prospect_id: p1.id, note: "replied again", inbound: "Actually, can you send details?" });
  let rows = await query("SELECT id, status, inbound_text FROM replies WHERE prospect_id=$1", [p1.id]);
  assert.equal(rows.length, 1, "a second message does not open a second box while the first is unanswered");
  assert.equal(rows[0].inbound_text, "Actually, can you send details?");
  assert.equal((await query("SELECT status FROM prospects WHERE id=$1", [p1.id]))[0].status, "replied");
  const id = rows[0].id;

  await reject(F("reply_save", { id, body: "hi" }), /unknown action/);
  await reject(U("reply_save", { id, body: "   " }), /Write your reply/);
  await reject(U("reply_save", { id, body: "Hi {{name}}" }), /placeholder/);
  assert.equal((await F("due_replies", { slug: "a" })).due.length, 0, "nothing is sent before the owner saves");
  assert.ok((await notifications()).some((n) => n.kind === "reply_waiting"));
  assert.ok((await notificationCount()) >= 1);

  await U("reply_save", { id, body: "Happy to. Here are the details." });
  assert.deepEqual((await F("due_replies", { slug: "a" })).due.map((d) => [d.id, d.body]), [[id, "Happy to. Here are the details."]]);
  assert.equal((await F("due_replies", { slug: "b" })).due.length, 0, "another sender sees nothing");
  await reject(F("reply_sent", { slug: "b", id }), /another profile/);

  await F("reply_sent", { slug: "a", id });
  await reject(F("reply_sent", { slug: "a", id }), /not ready/);
  await reject(U("reply_save", { id, body: "Edit after send" }), /already sent/);
  assert.equal((await F("due_replies", { slug: "a" })).due.length, 0, "a reply is sent once");

  await F("record_reply", { prospect_id: p2.id, inbound: "Not now, thanks" });
  const id2 = (await query("SELECT id FROM replies WHERE prospect_id=$1", [p2.id]))[0].id;
  await U("reply_save", { id: id2, body: "Understood, thanks for letting me know." });
  await F("reply_failed", { slug: "a", id: id2, note: "wrong conversation open" });
  assert.equal((await query("SELECT status FROM replies WHERE id=$1", [id2]))[0].status, "failed");
  assert.ok((await notifications()).some((n) => n.kind === "reply_failed" && /wrong conversation/.test(n.text)));
  await U("reply_save", { id: id2, body: "Understood, thanks for letting me know." });
  assert.equal((await F("due_replies", { slug: "a" })).due.length, 1, "owner can save again to retry");
  await F("reply_failed", { slug: "a", id: id2, note: "again" });
  await U("reply_dismiss", { id: id2 });
  assert.equal((await query("SELECT status FROM replies WHERE id=$1", [id2]))[0].status, "dismissed");
});

test("advice: score gaps, reach from own posts only, theme suggestions skip owned and taken", async () => {
  const { scoreAdvice, reachAdvice, suggestThemes, THEME_PACK } = await import("../dashboard/lib/advice.mjs");
  const parts = [{ key: "headline", label: "Headline", max: 12, tip: "t1" }, { key: "featured", label: "Featured", max: 8, tip: "t2" }, { key: "photo", label: "Photo", max: 6, tip: "t3" }, { key: "banner", label: "Banner", max: 6, tip: "t4" }];
  const a = scoreAdvice({ headline: "12/12", featured: "2/8", photo: "6/6" }, parts, 60);
  assert.deepEqual(a.gaps.map((g) => [g.key, g.gain, g.checked]), [["featured", 6, true], ["banner", 6, false]]);
  assert.equal(a.needed, 10);
  assert.equal(a.unlocked, false);
  assert.equal(scoreAdvice({}, parts, 82).unlocked, true);

  const post = (type, hook, imp, len = 900) => ({ post_type: type, hook_id: hook, body: "x".repeat(len), metrics: { impressions: imp } });
  assert.equal(reachAdvice([post("story", 1, 100)]).enough, false);
  const r = reachAdvice([post("story", 1, 900), post("story", 1, 700), post("teach", 2, 200), post("teach", 2, 300), post("teach", 2, 100)]);
  assert.equal(r.enough, true);
  assert.deepEqual(r.repeat.map((x) => [x.dimension, x.value]).slice(0, 2), [["Post type", "story"], ["Hook", "#1"]]);

  const mine = THEME_PACK.slice(0, 2), theirs = [THEME_PACK[2].toUpperCase()];
  const s = suggestThemes(mine, theirs);
  assert.ok(!s.includes(THEME_PACK[0]) && !s.includes(THEME_PACK[1]) && !s.includes(THEME_PACK[2]));
  assert.equal(s.length, 4);
});

test("today: plain-language briefing, the line, and one sentence per profile", async () => {
  const { stations, senderStatus, needsList, briefing } = await import("../dashboard/lib/today.mjs");
  const t = { claimed: 5, matched: 4, invited: 3, connected: 2, messaged: 0, replied: 1, meetings: 0, replies_waiting: 1, claimed_today: 5 };
  const line = stations(t);
  assert.deepEqual(line.map((s) => s.label), ["Picked", "Checked", "Asked", "Said yes", "Talking", "Replied", "Meeting"]);
  assert.deepEqual(line.map((s) => s.lit), [true, true, true, true, false, true, false]);

  const base = { name: "A", accounts_connected: 1, score: 80, unlock: 70, card_status: "approved", replies_waiting: 0 };
  assert.equal(senderStatus({ ...base, accounts_connected: 0 }).tone, "bad");
  assert.match(senderStatus({ ...base, score: 60 }).text, /60 of 70 points/);
  assert.match(senderStatus({ ...base, card_status: "draft" }).text, /check the plan/);
  assert.match(senderStatus({ ...base, replies_waiting: 2 }).text, /2 replies are waiting/);
  assert.deepEqual(senderStatus(base), { tone: "ok", text: "Working. Nothing needed from you." });

  const notes = [{ kind: "reply_waiting", text: "Meera replied to A.", preview: "Tell me more", href: "/lead/1" }, { kind: "signin_needed", text: "V: sign in", href: "/connect" }, { kind: "accepted", text: "x", href: "/lead/2" }];
  const n = needsList(notes, 2);
  assert.deepEqual(n.map((x) => x.title), ["Someone replied", "2 things to check and approve", "Sign in again"]);
  const b = briefing({ totals: t, senders: [base, { ...base, name: "V", accounts_connected: 0 }], notes, waiting: 2 });
  assert.equal(b.headline, "3 things need you today.");
  assert.ok(b.items.some((i) => /1 person has replied/.test(i.text)));
  assert.ok(b.items.some((i) => /V is not ready/.test(i.text)));
  assert.ok(b.items.some((i) => i.good && /2 people have said yes/.test(i.text)));
  assert.equal(briefing({ totals: { claimed_today: 0, connected: 0, meetings: 0, replies_waiting: 0 }, senders: [], notes: [], waiting: 0 }).headline, "All clear. Nothing needs you today.");
});

test("sidebar data: profiles with counts", async () => {
  const { sidebarData } = await import("../dashboard/lib/fleet.mjs");
  await mkProfile("a", "A", ["x"]); await mkProfile("b", "B", ["y"]);
  await load(2, () => "");
  const [p1] = (await F("claim", { slug: "a", n: 2 })).claimed;
  await F("record_reply", { prospect_id: p1.id, inbound: "Hello" });
  const s = await sidebarData();
  assert.deepEqual(s.profiles.map((p) => [p.slug, p.replies_waiting, p.accounts_connected]), [["a", 1, 0], ["b", 0, 0]]);
  assert.equal(s.replies_waiting, 1);
});

test("people and conversations lists", async () => {
  const { peopleList, conversations } = await import("../dashboard/lib/fleet.mjs");
  await mkProfile("a", "A", ["x"]);
  await load(3, () => "");
  const before = await peopleList();
  assert.deepEqual([before.length, before[0].profile, before[0].status], [3, null, "new"], "people nobody picked yet are listed with no profile");
  const got = (await F("claim", { slug: "a", n: 3 })).claimed;
  const after = await peopleList();
  assert.deepEqual([after.length, after.every((p) => p.profile === "A")], [3, true]);
  assert.equal((await conversations()).length, 0, "picked people are not conversations yet");
  await F("record_reply", { prospect_id: got[1].id, inbound: "Tell me more" });
  const c = await conversations();
  assert.deepEqual([c.length, c[0].id, c[0].needs_reply, c[0].last_in, c[0].profile], [1, got[1].id, 1, "Tell me more", "A"]);
});

test("theme_add: owned by one sender only, at most 4", async () => {
  await mkProfile("a", "A", ["lead generation basics"]); await mkProfile("b", "B", ["y"]);
  await reject(U("theme_add", { slug: "b", theme: "Lead Generation Basics" }), /already owned by 'a'/);
  await reject(U("theme_add", { slug: "b", theme: "y" }), /3 to 60/);
  await U("theme_add", { slug: "b", theme: "follow-up sequences" });
  await reject(U("theme_add", { slug: "b", theme: "follow-up sequences" }), /already owns/);
  await U("theme_add", { slug: "b", theme: "measuring what works" }); await U("theme_add", { slug: "b", theme: "organic versus paid" });
  await reject(U("theme_add", { slug: "b", theme: "marketing automation" }), /at most 4/);
});

test("five senders end to end: nobody shares a prospect, sends are spaced across senders, KPIs add up", async () => {
  const { kpis, notifications } = await import("../dashboard/lib/fleet.mjs");
  const voice = "Short sentences. Opens with a number. Never says synergy. Writes like a person explaining to a friend.";
  const strategy = { sells: "AI automation", network: ["Marketing"], wants: ["Clinics"], gap_categories: ["Healthcare", "Logistics"], angle_map: { Healthcare: "Cuts appointment paperwork", Logistics: "Automates dispatch updates" } };
  const slugs = ["a", "b", "c", "d", "e"];
  for (const s of slugs) {
    await mkProfile(s, s.toUpperCase(), [`theme-${s}`]);
    await F("card_save", { slug: s, voice, strategy }); await U("card_approve", { slug: s });
    const rows = [0, 1, 2, 3, 4, 5].flatMap((n) => ["Healthcare", "Logistics"].map((industry) => ({ url: `https://www.linkedin.com/in/e2e-${s}-${industry}-${n}/`, name: `Pat ${s}${industry}${n}`, company: `Co ${s} ${industry} ${n}`, hook: "Posted about operations this week", country: "UK", industry })));
    await F("find_candidates", { slug: s, rows });
  }
  const days = await Promise.all(slugs.map((s) => F("claim_daily", { slug: s })));
  const ids = days.flatMap((d) => d.claimed.map((p) => p.id));
  assert.equal(ids.length, 25, "5 senders x 5 people");
  assert.equal(new Set(ids).size, 25, "no prospect was handed to two senders");
  assert.deepEqual(Object.values(await overlapCheck()), [0, 0, 0]);
  for (const [i, s] of slugs.entries()) {
    const found = await query("SELECT count(*)::int AS n FROM prospects WHERE id = ANY($1::int[]) AND found_for_profile_id=$2", [days[i].claimed.map((p) => p.id), (await query("SELECT id FROM profiles WHERE slug=$1", [s]))[0].id]);
    assert.equal(found[0].n, 5, `${s} received only people found for ${s}`);
  }

  const bodies = { Healthcare: "I help clinics cut appointment paperwork. Your post on operations caught my eye.", Logistics: "I help teams with dispatch updates. Your post on operations caught my eye." };
  let wrong = null;
  for (const [i, s] of slugs.entries()) {
    for (const [k, p] of days[i].claimed.entries()) {
      if (s === "a" && k === 0) { wrong = p; await F("verify_match", { slug: s, prospect_id: p.id, seen_name: "Not The Person", seen_company: p.company }); continue; }
      assert.equal((await F("verify_match", { slug: s, prospect_id: p.id, seen_name: p.name, seen_company: p.company })).ok, true);
      const q = await F("queue_draft", { slug: s, prospect_id: p.id, kind: "invite", body: bodies[p.industry], humanizer_score: GOOD });
      await U("approve", { entity: "draft", id: q.draft_id });
    }
  }
  assert.equal((await query("SELECT status FROM prospects WHERE id=$1", [wrong.id]))[0].status, "stopped");

  for (const s of slugs) await F("assign_send_times", { slug: s, seed: s.charCodeAt(0) });
  const times = (await query("SELECT send_at FROM drafts WHERE send_at IS NOT NULL")).map((r) => new Date(r.send_at).getTime()).sort((x, y) => x - y);
  assert.equal(times.length, 24);
  for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= 7 * 60000, "two senders sent within 7 minutes of each other");

  const bIds = days[1].claimed.slice(0, 3).map((p) => p.id);
  for (const id of bIds) await F("record_outreach", { slug: "b", prospect_id: id, event: "invite_sent" });
  await U("mark_connected", { prospect_id: bIds[0] }); await U("mark_connected", { prospect_id: bIds[1] });
  await F("record_reply", { prospect_id: bIds[0], inbound: "Interested, tell me more" });

  const k = await kpis();
  assert.deepEqual([k.totals.senders, k.totals.claimed, k.totals.matched, k.totals.mismatched], [5, 25, 24, 1]);
  assert.deepEqual([k.totals.invited, k.totals.connected, k.totals.replied, k.totals.replies_waiting], [3, 2, 1, 1]);
  assert.deepEqual([k.totals.match_rate, k.totals.accept_rate, k.totals.reply_rate], [96, 67, 50]);
  assert.deepEqual([k.by_country[0].label, k.by_country[0].people], ["UK", 25]);
  assert.deepEqual(k.by_industry.map((x) => x.label).sort(), ["Healthcare", "Logistics"]);
  assert.equal(k.senders.find((x) => x.slug === "b").invited, 3);
  assert.ok((await notifications()).some((n) => n.kind === "reply_waiting"));
});

test("strategy card: worker drafts, owner edits and approves, every gap category needs an angle, approved card is protected", async () => {
  const { getCard, cleanStrategy } = await import("../dashboard/lib/fleet.mjs");
  await mkProfile("a", "A", ["x"]);
  await U("connect_account", { slug: "a", provider: "linkedin", account_url: "https://www.linkedin.com/in/a-person/" });
  assert.deepEqual((await F("pending_connections")).pending.map((r) => [r.slug, r.provider]), [["a", "linkedin"]]);

  const voice = "Short sentences. Opens with a number. Never says synergy. Writes like a person explaining to a friend.";
  await reject(F("card_save", { slug: "a", voice: "too short", strategy: {} }), /voice card/);
  await reject(F("card_save", { slug: "a", voice, strategy: { sells: "{{fill}}" } }), /placeholder/);

  const strategy = { sells: "AI automation for small teams", network: "Marketing, Finance", wants: ["Clinics", "Logistics"], gap_categories: ["Healthcare", "Logistics"], angle_map: { Healthcare: "Cuts front-desk admin" } };
  const saved = await F("card_save", { slug: "a", voice, strategy });
  assert.equal(saved.card_status, "draft");
  assert.deepEqual(saved.problems, ["gap category 'Logistics' has no angle"]);
  assert.deepEqual(cleanStrategy(strategy).network, ["Marketing", "Finance"], "comma text becomes a list");

  await reject(U("card_approve", { slug: "a" }), /no angle/);
  await U("card_update", { slug: "a", voice, strategy: { ...strategy, angle_map: { Healthcare: "Cuts front-desk admin", Logistics: "Automates dispatch updates" } } });
  assert.deepEqual((await getCard("a")).problems, []);
  await U("card_approve", { slug: "a" });
  assert.equal((await getCard("a")).card_status, "approved");

  await reject(F("card_save", { slug: "a", voice, strategy }), /already approved/);
  await U("card_update", { slug: "a", voice, strategy: { ...strategy, angle_map: { Healthcare: "x", Logistics: "y" } } });
  assert.equal((await getCard("a")).card_status, "draft", "an owner edit sends the card back to draft");
});

test("account URL normalization and notification routes", async () => {
  const { cleanLinkedinProfileUrl, notifications, accountsOverview } = await import("../dashboard/lib/fleet.mjs");
  assert.equal(cleanLinkedinProfileUrl("linkedin.com/in/victor-doom/"), "https://www.linkedin.com/in/victor-doom");
  assert.equal(cleanLinkedinProfileUrl("http://in.linkedin.com/in/victor-doom?trk=1"), "https://www.linkedin.com/in/victor-doom");
  assert.equal(cleanLinkedinProfileUrl("https://www.linkedin.com/in/"), "");
  assert.equal(cleanLinkedinProfileUrl("https://www.linkedin.com/company/acme"), "");

  await mkProfile("v", "Victor", ["x"]);
  await reject(U("connect_account", { slug: "v", provider: "linkedin", account_url: "" }), /LinkedIn profile link/);
  await U("connect_account", { slug: "v", provider: "linkedin", account_url: "linkedin.com/in/victor-doom/" });
  const ov = await accountsOverview();
  assert.equal(ov[0].linkedin_url, "https://www.linkedin.com/in/victor-doom");
  assert.equal(ov[0].linkedin.status, "pending");

  await F("account_status", { slug: "v", provider: "linkedin", status: "needs_signin", note: "sign in" });
  const voice = "Short sentences. Opens with a number. Never says synergy. Writes like a person explaining to a friend.";
  await F("card_save", { slug: "v", voice, strategy: { sells: "AI", wants: ["Clinics"], gap_categories: ["Healthcare"], angle_map: { Healthcare: "Cuts admin" } } });
  const notes = await notifications();
  assert.equal(notes.find((n) => n.kind === "signin_needed").href, "/accounts");
  assert.equal(notes.find((n) => n.kind === "card_draft").href, "/profiles/v");

  await reject(F("confirm_account", { slug: "v", provider: "linkedin" }), /unknown action/);
  await U("onboard_profile", { name: "Subhajit Test", linkedin_url: "linkedin.com/in/subhajit-test/", sells: "AI tools", audience: "Small clinics" });
  const card = await (await import("../dashboard/lib/fleet.mjs")).getCard("subhajit");
  assert.equal(card.strategy.sells, "AI tools");
  assert.deepEqual(card.strategy.wants, ["Small clinics"]);

  await U("connect_account", { slug: "subhajit", provider: "linkedin" });
  await U("confirm_account", { slug: "subhajit", provider: "linkedin" });
  const after = (await accountsOverview()).find((x) => x.slug === "subhajit");
  assert.equal(after.linkedin.status, "connected");
  assert.equal((await query("SELECT onboarding FROM profiles WHERE slug='subhajit'"))[0].onboarding, "requested",
    "a profile that has never been scanned joins the onboarding queue as soon as its account is connected");
  await U("confirm_account", { slug: "v", provider: "linkedin" });
  assert.equal((await query("SELECT onboarding FROM profiles WHERE slug='v'"))[0].onboarding, "active",
    "an already-scanned profile is not sent back through onboarding");
});

test("follow-ups are manual by default and the owner can switch them to automatic", async () => {
  const { followupMode } = await import("../dashboard/lib/fleet.mjs");
  assert.equal(await followupMode(), "manual");
  assert.equal((await U("set_followup_mode", { mode: "auto" })).followup_mode, "auto");
  assert.equal(await followupMode(), "auto");
  await U("set_followup_mode", { mode: "manual" });
  assert.equal(await followupMode(), "manual");
});

test("the right-person check is on by default and the owner can switch it off", async () => {
  const { matchCheckOn } = await import("../dashboard/lib/fleet.mjs");
  assert.equal(await matchCheckOn(), true);
  await mkProfile("a", "A", ["x"]);
  await load(1);
  const [p] = (await F("claim", { slug: "a", n: 1 })).claimed;
  await reject(F("record_outreach", { slug: "a", prospect_id: p.id, event: "followed" }), /verify the match first/);
  assert.equal((await U("set_match_check", { on: false })).match_check, "off");
  assert.equal(await matchCheckOn(), false);
  assert.equal((await F("record_outreach", { slug: "a", prospect_id: p.id, event: "followed" })).ok, true);
  await U("set_match_check", { on: true });
  assert.equal(await matchCheckOn(), true);
});

test("the owner can delete a profile only after typing its name", async () => {
  await mkProfile("gone", "Gone Person", ["x"]);
  await load(3);
  const [claimed] = (await F("claim", { slug: "gone", n: 1 })).claimed;
  await U("connect_account", { slug: "gone", provider: "linkedin", account_url: "linkedin.com/in/gone-person" });

  await reject(U("delete_profile", { slug: "gone", confirm: "nope" }), /type 'gone'/);
  assert.equal((await query("SELECT count(*)::int AS n FROM profiles"))[0].n, 1, "a wrong confirmation deletes nothing");

  const out = await U("delete_profile", { slug: "gone", confirm: "GONE" });
  assert.equal(out.deleted, "gone");
  assert.equal((await query("SELECT count(*)::int AS n FROM profiles"))[0].n, 0);
  assert.equal((await query("SELECT count(*)::int AS n FROM prospects WHERE id=$1", [claimed.id]))[0].n, 0, "the deleted profile's people go with it");
  assert.equal((await query("SELECT count(*)::int AS n FROM prospects"))[0].n, 2, "unclaimed people stay in the shared pool");
  assert.equal((await query("SELECT count(*)::int AS n FROM connected_accounts"))[0].n, 0);
});
test("pool import: one person once, no-link people wait for a LinkedIn match, then can be picked", async () => {
  await mkProfile("a", "A", ["x"]);
  const roster = [
    { name: "Asha Rao", company: "Brightside Marketing", category: "Digital marketing", country: "India" },
    { name: "Asha Rao", company: "Brightside Marketing Pvt Ltd" },
    { name: "Tom Lee", company: "Leadly", url: "https://www.linkedin.com/in/tom-lee/", industry: "Lead generation" },
    { name: "", company: "No name" },
  ];
  const r = await U("pool_import", { rows: roster, source: "bni_roster", label: "t1" });
  assert.deepEqual([r.added, r.duplicates, r.invalid, r.need_linkedin_match], [2, 1, 1, 1]);
  assert.equal((await U("pool_import", { rows: roster, source: "bni_roster" })).added, 0, "a second import adds nobody");

  assert.deepEqual((await F("claim", { slug: "a", n: 5 })).claimed.map((p) => p.name), ["Tom Lee"], "a person without a link is never handed out");
  const [asha] = (await F("pool_check", { slug: "a" })).to_link;
  assert.equal(asha.name, "Asha Rao");
  await reject(F("pool_link", { slug: "a", prospect_id: asha.id, url: "not a link" }), /LinkedIn profile link/);
  assert.equal((await F("pool_link", { slug: "a", prospect_id: asha.id, url: "linkedin.com/in/asha-rao" })).duplicate, false);
  assert.equal((await F("claim", { slug: "a", n: 5 })).claimed.map((p) => p.name).includes("Asha Rao"), true);
});

test("reading BNI Connect is off by default, metered per day, and the owner switches it per sender", async () => {
  await mkProfile("a", "A", ["x"]);
  const row = { name: "Ravi K", company: "Growthly", country: "UK" };
  await reject(F("pool_add", { slug: "a", source: "bni_search", rows: [row] }), /off for 'a'/);
  await reject(F("bni_budget", { slug: "a", kind: "open" }), /off for 'a'/);
  await reject(F("pool_add", { slug: "a", source: "bni_roster", rows: [row] }), /source must be/);

  await U("set_bni_read", { slug: "a", on: true });
  await U("set_limits", { bni_open_cap: 2 });
  assert.equal((await F("bni_budget", { slug: "a", kind: "open", n: 5 })).granted, 2);
  await reject(F("bni_budget", { slug: "a", kind: "open" }), /cap reached/);
  assert.equal((await F("pool_check", { slug: "a" })).bni_open_left, 0);
  assert.equal((await F("pool_add", { slug: "a", source: "bni_search", rows: [row, row] })).added, 1);
});

test("owner limits are held inside safe ranges, replies can be turned off, invites never pass 20", async () => {
  await mkProfile("a", "A", ["x"]);
  await reject(U("set_limits", { new_per_day: 99 }), /between 1 and 20/);
  await reject(U("set_profile_limits", { slug: "a", daily_invite_cap: 21, weekly_post_target: 4 }), /safe LinkedIn maximum/);
  await U("set_profile_limits", { slug: "a", daily_invite_cap: 12, weekly_post_target: 6 });
  assert.deepEqual(Object.values((await query("SELECT daily_invite_cap, weekly_post_target FROM profiles WHERE slug='a'"))[0]), [12, 6]);

  const { ownerLimits } = await import("../dashboard/lib/fleet.mjs");
  assert.deepEqual([(await ownerLimits()).new_per_day, (await ownerLimits()).replies_on], [5, true]);
  await U("set_limits", { new_per_day: 3, replies_on: false });
  assert.deepEqual([(await ownerLimits()).new_per_day, (await ownerLimits()).replies_on], [3, false]);
  assert.equal((await F("due_replies", { slug: "a" })).replies_off, true);
});

test("team: workers report runs, the Team page shows each sender's state, the pool warns when low", async () => {
  const { teamStatus, notifications } = await import("../dashboard/lib/fleet.mjs");
  await mkProfile("a", "A", ["x"]); await mkProfile("b", "B", ["y"]);
  await reject(F("report_run", { slug: "a", task: "scan", status: "great" }), /status must be/);
  await F("report_run", { slug: "a", task: "scan", status: "ok", counts: { read: 4 } });
  await F("report_run", { agent: "orchestrator", task: "start", status: "ok", counts: { started: 2 } });
  await F("report_run", { agent: "review", task: "daily", status: "failed", error: "b has no report" });

  let t = await teamStatus();
  const state = (s) => t.workers.find((w) => w.slug === s).state;
  assert.equal(state("a"), "waiting", "a sender whose card is not approved is waiting, not ok");
  assert.equal(t.orchestrator.counts.started, 2);
  assert.equal(t.review.status, "failed");

  await query("UPDATE profiles SET card_status='approved'");
  t = await teamStatus();
  assert.deepEqual([state("a"), state("b")], ["ok", "idle"]);
  await U("connect_account", { slug: "b", provider: "linkedin", account_url: "linkedin.com/in/b" });
  await F("account_status", { slug: "b", provider: "linkedin", status: "needs_signin" });
  await F("report_run", { slug: "a", task: "find", status: "failed", error: "search page changed" });
  t = await teamStatus();
  assert.deepEqual([state("a"), state("b")], ["failed", "needs_signin"]);

  await U("pool_import", { rows: [{ name: "P Q", company: "Z", url: "linkedin.com/in/pq" }], source: "bni_roster" });
  assert.equal(t.pool.low_mark, 60);
  const n = await notifications(50);
  assert.ok(n.some((x) => x.kind === "pool_low"), "low pool raises a notification");
  assert.ok(n.some((x) => x.kind === "roster_needed"), "few BNI people left asks for a roster");
});

test("profile settings: the score needed to start can be lowered per profile; workspace owner name and city are saved", async () => {
  const { workspaceInfo, ownerProfiles } = await import("../dashboard/lib/fleet.mjs");
  await F("profile_upsert", { slug: "a", name: "A", themes: ["x"] });
  await F("audit_record", { slug: "a", score: 60 });
  await load(2);
  await reject(F("claim", { slug: "a", n: 1 }), /locked/);
  await reject(U("set_profile_limits", { slug: "a", daily_invite_cap: 10, weekly_post_target: 4, outreach_unlock: 101 }), /between 0 and 100/);
  await U("set_profile_limits", { slug: "a", daily_invite_cap: 10, weekly_post_target: 4, outreach_unlock: 55 });
  assert.equal((await ownerProfiles())[0].outreach_unlock, 55);
  assert.equal((await F("claim", { slug: "a", n: 1 })).claimed.length, 1, "a score above the lowered gate now unlocks outreach");
  await U("set_profile_limits", { slug: "a", daily_invite_cap: 8, weekly_post_target: 4 });
  assert.equal((await ownerProfiles())[0].outreach_unlock, 55, "leaving the score out keeps it");

  assert.deepEqual(await workspaceInfo(), { name: "", city: "" });
  await U("set_workspace", { name: "  Subhajit ", city: "Kolkata" });
  assert.deepEqual(await workspaceInfo(), { name: "Subhajit", city: "Kolkata" });
});

test("browser profiles: one separate folder and one server per sender, bad names refused", async () => {
  const { buildServers } = await import("../scripts/browser-profiles.mjs");
  const s = buildServers("C:\\repo", ["Asha", "tom-2"]);
  assert.deepEqual(Object.keys(s), ["playwright-asha", "playwright-tom-2"]);
  assert.equal(s["playwright-asha"].args.at(-1), "C:/repo/.fleet-work/browser/asha");
  assert.notEqual(s["playwright-asha"].args.at(-1), s["playwright-tom-2"].args.at(-1));
  assert.throws(() => buildServers("C:\\repo", ["../evil"]), /bad profile name/);
});

test("connect watcher: signed-in pages are detected, login pages are not; each profile has its own port", async () => {
  const { signedIn, portFor } = await import("../scripts/connect-watch.mjs");
  assert.equal(signedIn("linkedin", ["https://www.linkedin.com/feed/"]), true);
  assert.equal(signedIn("linkedin", ["https://www.linkedin.com/login", "chrome://newtab/"]), false);
  assert.equal(signedIn("linkedin", ["https://www.linkedin.com/checkpoint/lg/login-submit"]), false);
  assert.equal(signedIn("bni", ["https://www.bniconnectglobal.com/web/secure/login"]), false);
  assert.equal(signedIn("bni", ["https://www.bniconnectglobal.com/web/secure/networkHome"]), true);
  assert.notEqual(portFor("victor"), portFor("baisampayan"));
});

test("scan queue: connected accounts without a card are listed; a BNI sign-in after a draft asks for one more read", async () => {
  const { scanCommand } = await import("../scripts/connect-watch.mjs");
  await F("profile_upsert", { slug: "a", name: "A", themes: ["x"] });
  assert.deepEqual((await F("scan_queue")).scan, [], "nothing connected, nothing to scan");
  await F("account_status", { slug: "a", provider: "linkedin", status: "connected" });
  assert.deepEqual((await F("scan_queue")).scan.map((s) => s.slug), ["a"]);
  await F("card_save", { slug: "a", voice: "Short sentences. Plain words. Starts with a question. Never says synergy.", strategy: { sells: "x", gap_categories: ["Legal"], angle_map: { Legal: "Contracts take time." } } });
  assert.deepEqual((await F("scan_queue")).scan, [], "a draft card needs no new scan");
  await F("account_status", { slug: "a", provider: "bni", status: "connected" });
  assert.deepEqual((await F("scan_queue")).scan.map((s) => s.slug), ["a"], "BNI connected after the draft: read once more");
  await F("card_save", { slug: "a", voice: "Short sentences. Plain words. Starts with a question. Never says synergy.", strategy: { sells: "x", gap_categories: ["Legal"], angle_map: { Legal: "Contracts take time." } } });
  assert.deepEqual((await F("scan_queue")).scan, []);
  const c = scanCommand("a", "http://127.0.0.1:3000", "tok", 9400);
  assert.ok(c.args.includes("--strict-mcp-config") && c.args.join(" ").includes("--cdp-endpoint"), "attaches to the profile's own window only");
  assert.equal(c.env.FLEET_TOKEN, "tok");
});

test("connect watcher: a leftover login of another person is not marked Connected", async () => {
  const { sameAccount } = await import("../scripts/connect-watch.mjs");
  const victor = "https://www.linkedin.com/in/victor-doom-123/";
  assert.equal(sameAccount(victor, "Victor Doom", { url: "https://www.linkedin.com/in/victor-doom-123/", title: "x" }), true, "same address");
  assert.equal(sameAccount(victor, "Victor Doom", { url: "https://www.linkedin.com/in/ACoAABxyz/", title: "(2) Victor Doom | LinkedIn" }), true, "title carries the name");
  assert.equal(sameAccount(victor, "Victor Doom", { url: "https://www.linkedin.com/in/baisampayan-dey/", title: "Baisampayan Dey | LinkedIn" }), false, "a different person");
  assert.equal(sameAccount(victor, "Victor", { url: "https://www.linkedin.com/in/ACoAAB/", title: "Victor Smith | LinkedIn" }), false, "one word is not enough to match by title");
});

test("connect watcher: a clearly different person is reset automatically, a partial match is not; sign-out pages are recognised", async () => {
  const { clearlyDifferent, signedOutPage } = await import("../scripts/connect-watch.mjs");
  const v = "https://www.linkedin.com/in/victor-doom-123/";
  assert.equal(clearlyDifferent(v, "Victor Doom", { url: "https://www.linkedin.com/in/baisampayan-dey/", title: "Baisampayan Dey | LinkedIn" }), true);
  assert.equal(clearlyDifferent(v, "Victor Doom", { url: "https://www.linkedin.com/in/ACoAAB/", title: "Victor Smith | LinkedIn" }), false, "shares the word Victor: the owner decides");
  assert.equal(clearlyDifferent(v, "Victor Doom", { url: "https://www.linkedin.com/in/ACoAAB/", title: "" }), false, "an empty title proves nothing");
  assert.equal(clearlyDifferent(v, "Victor Doom", { url: v, title: "Victor Doom | LinkedIn" }), false, "the right person");
  assert.equal(signedOutPage("https://www.linkedin.com/login"), true);
  assert.equal(signedOutPage("https://www.linkedin.com/uas/login?x=1"), true);
  assert.equal(signedOutPage("https://www.linkedin.com/feed/"), false);
  const { accounts } = await F("connected_accounts");
  assert.ok(Array.isArray(accounts));
});

test("score queue: only after the voice card is approved, and only until a score exists", async () => {
  await F("profile_upsert", { slug: "sq", name: "SQ", themes: ["x"] });
  await F("account_status", { slug: "sq", provider: "linkedin", status: "connected" });
  assert.ok(!(await F("score_queue")).score.some((s) => s.slug === "sq"), "no card yet: nothing to score");
  await F("card_save", { slug: "sq", voice: "Short sentences. Plain words. Starts with a question. Never says synergy.", strategy: { sells: "x", network: ["Law"], wants: ["Clients"], gap_categories: ["Legal"], angle_map: { Legal: "Contracts take time." } } });
  assert.ok(!(await F("score_queue")).score.some((s) => s.slug === "sq"), "draft card: still waiting for the owner");
  await U("card_approve", { slug: "sq" });
  assert.ok((await F("score_queue")).score.some((s) => s.slug === "sq"), "approved card, no score: score it");
  await F("audit_record", { slug: "sq", score: 55, breakdown: {} });
  assert.ok(!(await F("score_queue")).score.some((s) => s.slug === "sq"), "scored: done");
});

test("pause switch: a paused profile is skipped by every watcher queue, and comes back when switched on", async () => {
  const { ownerProfiles } = await import("../dashboard/lib/fleet.mjs");
  await F("profile_upsert", { slug: "pz", name: "PZ", themes: ["x"] });
  await U("connect_account", { slug: "pz", provider: "linkedin", account_url: "https://www.linkedin.com/in/pz-person/" });
  const inPending = async () => (await F("pending_connections")).pending.some((r) => r.slug === "pz");
  assert.equal(await inPending(), true);
  await U("set_profile_active", { slug: "pz", active: false });
  assert.equal(await inPending(), false, "paused: no sign-in window");
  assert.equal((await ownerProfiles()).find((p) => p.slug === "pz").active, false);
  await F("account_status", { slug: "pz", provider: "linkedin", status: "connected" });
  assert.ok(!(await F("scan_queue")).scan.some((s) => s.slug === "pz"), "paused: no scan");
  assert.ok(!(await F("connected_accounts")).accounts.some((s) => s.slug === "pz"), "paused: no sign-out check");
  await U("set_profile_active", { slug: "pz", active: true });
  assert.ok((await F("scan_queue")).scan.some((s) => s.slug === "pz"), "on again: scanned");
  await U("set_profile_active", { slug: "pz", active: false });
  await reject(F("claim", { slug: "pz", n: 1 }), /paused/);
  await reject(F("queue_post", { slug: "pz" }), /paused/);
  await reject(F("due_followups", { slug: "pz" }), /paused/);
  await F("profile_get", { slug: "pz" }); // reading the profile still works
});

test("regenerate: owner asks, watcher queue lists it, the new text replaces the pending one, approved items are left alone", async () => {
  const { pendingQueue } = await import("../dashboard/lib/fleet.mjs");
  await mkProfile("rg", "RG", ["x"]);
  await load(2);
  const [p1] = (await F("claim", { slug: "rg", n: 1 })).claimed;
  await F("queue_draft", { slug: "rg", prospect_id: p1.id, kind: "invite", body: "Saw your post on pricing. Would like to follow along.", humanizer_score: GOOD });
  const item = (await pendingQueue()).find((x) => x.entity === "draft");
  assert.equal(item.regen, false);
  await U("regenerate", { entity: "draft", id: item.id, note: "shorter" });
  assert.equal((await pendingQueue()).find((x) => x.entity === "draft").regen, true, "shows as rewriting");
  const q = (await F("regen_queue")).regen;
  assert.equal(q.length, 1);
  assert.equal(q[0].note, "shorter");
  await reject(F("regen_apply", { entity: "draft", id: item.id, text: "hello {{name}}" }), /placeholder/);
  await reject(F("regen_apply", { entity: "draft", id: item.id, text: "x".repeat(301) }), /300/);
  await F("regen_apply", { entity: "draft", id: item.id, text: "loved your pricing post. following along." });
  const after = (await pendingQueue()).find((x) => x.entity === "draft");
  assert.equal(after.body, "loved your pricing post. following along.");
  assert.equal(after.regen, false);
  assert.equal((await F("regen_queue")).regen.length, 0, "request cleared");
  await U("approve", { entity: "draft", id: item.id });
  await reject(U("regenerate", { entity: "draft", id: item.id }), /already approved/);
});

test("image bank: each profile has its own pictures; a picture is used once; nobody can use another profile's", async () => {
  const { profileImages, imageData } = await import("../dashboard/lib/fleet.mjs");
  await mkProfile("ia", "IA", ["x"]); await mkProfile("ib", "IB", ["y"]);
  const png = (n) => Buffer.from(`fake-png-${n}`).toString("base64");
  const a1 = await U("image_upload", { slug: "ia", name: "one.png", mime: "image/png", data: png(1) });
  await U("image_upload", { slug: "ia", name: "two.png", mime: "image/png", data: png(2) });
  await reject(U("image_upload", { slug: "ia", name: "dup.png", mime: "image/png", data: png(1) }), /already in the bank/);
  await reject(U("image_upload", { slug: "ia", name: "x.gif", mime: "image/gif", data: png(3) }), /PNG, JPG or WEBP/);
  await reject(U("image_upload", { slug: "ia", name: "big.png", mime: "image/png", data: Buffer.alloc(3 * 1024 * 1024 + 1).toString("base64") }), /3 MB/);
  await U("image_upload", { slug: "ib", name: "same.png", mime: "image/png", data: png(1) }); // same picture is fine in another profile's bank
  assert.equal((await profileImages("ia")).length, 2);
  assert.equal((await profileImages("ib")).length, 1);
  assert.equal(Buffer.from((await imageData(a1.id)).data).toString(), "fake-png-1");

  const pick = await F("image_pick", { slug: "ia" });
  assert.equal(pick.image.id, a1.id);
  assert.equal(pick.left, 2); // free pictures in this profile's bank, counting the one just picked
  assert.equal(Buffer.from(pick.image.data, "base64").toString(), "fake-png-1");

  await F("queue_post", { slug: "ia", theme: "x", post_type: "proof", body: "A real post about something that happened this week at the studio, with a number: 12.", humanizer_score: GOOD });
  await F("queue_post", { slug: "ib", theme: "y", post_type: "proof", body: "Another profile writes about a completely different thing: a pricing change and what it cost.", humanizer_score: GOOD });
  const postA = (await query("SELECT id FROM posts WHERE profile_id=(SELECT id FROM profiles WHERE slug='ia')"))[0].id;
  const postB = (await query("SELECT id FROM posts WHERE profile_id=(SELECT id FROM profiles WHERE slug='ib')"))[0].id;
  await reject(F("image_use", { slug: "ib", id: a1.id, post_id: postB }), /not in this profile's bank/);
  await reject(F("image_use", { slug: "ia", id: a1.id, post_id: postB }), /not this profile's/);
  await F("image_use", { slug: "ia", id: a1.id, post_id: postA });
  await reject(F("image_use", { slug: "ia", id: a1.id, post_id: postA }), /already used/);
  assert.notEqual((await F("image_pick", { slug: "ia" })).image.id, a1.id, "a used picture is never picked again");
  assert.equal((await F("image_pick", { slug: "ib" })).image.name, "same.png");
  await U("delete_profile", { slug: "ia", confirm: "ia" });
  assert.equal((await query("SELECT count(*)::int AS n FROM profile_images WHERE profile_id IN (SELECT id FROM profiles WHERE slug='ia')"))[0].n, 0);
});

test("scheduler, picture matching, made pictures, notifications, score again", async () => {
  const { notifications } = await import("../dashboard/lib/fleet.mjs");
  await F("profile_upsert", { slug: "sc", name: "SC", themes: ["x", "y", "z"] });
  await F("account_status", { slug: "sc", provider: "linkedin", status: "connected" });
  await F("card_save", { slug: "sc", voice: "Short sentences. Plain words. Starts with a question. Never says synergy.", strategy: { sells: "x", network: ["Law"], wants: ["Clients"], gap_categories: ["Legal"], angle_map: { Legal: "Contracts take time." } } });
  await U("card_approve", { slug: "sc" });
  const wants = async () => (await F("post_queue")).post.find((s) => s.slug === "sc");
  assert.equal((await wants()).need, 4, "no score yet: it still posts (posting runs at any score), up to its own weekly target");
  await query("INSERT INTO settings (key,value) VALUES ('post_week_max','2') ON CONFLICT (key) DO UPDATE SET value='2'");
  await F("audit_record", { slug: "sc", score: 80, breakdown: {} });
  assert.equal((await wants()).need, 2, "the owner cap of 2 a week holds the target of 4 down");
  const body = (n) => `Post number ${n}: a client asked why quotes take a week, and the honest answer cost us a deal worth ${n}0k.`;
  await F("queue_post", { slug: "sc", theme: "x", post_type: "proof", body: body(1), humanizer_score: GOOD });
  assert.equal((await wants()).need, 1);
  await F("queue_post", { slug: "sc", theme: "y", post_type: "opinion", body: "A different view entirely: discounts teach buyers to wait, and we stopped giving them in March.", humanizer_score: GOOD });
  assert.equal(await wants(), undefined, "two this week: done");

  const png = (n) => Buffer.from(`pic-${n}`).toString("base64");
  const i1 = await U("image_upload", { slug: "sc", name: "team.png", mime: "image/png", data: png(1) });
  assert.deepEqual((await F("image_study_queue")).study.find((s) => s.slug === "sc").ids, [i1.id]);
  assert.equal(Buffer.from((await F("image_get", { slug: "sc", id: i1.id })).data, "base64").toString(), "pic-1");
  await F("image_note", { slug: "sc", id: i1.id, note: "Team at a client site, warm, suits a story post." });
  assert.equal((await F("image_study_queue")).study.find((s) => s.slug === "sc"), undefined, "described: not studied again");
  assert.equal((await F("image_bank", { slug: "sc" })).free[0].note.startsWith("Team at"), true);
  const [post1, post2] = (await query("SELECT id FROM posts ORDER BY id")).map((r) => r.id);
  await F("image_assign", { slug: "sc", post_id: post1, image_id: i1.id });
  await reject(F("image_assign", { slug: "sc", post_id: post2, image_id: i1.id }), /already taken/);
  assert.equal((await F("image_pick", { slug: "sc", post_id: post1 })).image.id, i1.id, "the reserved one comes back for its post");
  assert.equal((await F("image_pick", { slug: "sc", post_id: post2 })).image, null, "not for another post");

  await F("image_add_generated", { slug: "sc", post_id: post2, name: "made.png", data: png(9) });
  assert.equal((await F("image_pick", { slug: "sc", post_id: post2 })).image.name, "made.png");
  const n = await notifications(50);
  assert.ok(n.some((x) => x.kind === "image_generated"), "owner is told a picture was made");
  assert.ok(n.some((x) => x.kind === "images_low"), "bank is low");

  await U("rescore", { slug: "sc" });
  assert.ok((await F("score_queue")).score.some((s) => s.slug === "sc"), "check again: scored once more");
  await F("audit_record", { slug: "sc", score: 85, breakdown: {} });
  assert.ok(!(await F("score_queue")).score.some((s) => s.slug === "sc"), "done: not queued again");
});

test("lowercase style: messages and comments follow the dashboard setting, posts and replies are untouched", async () => {
  const { lowerStyle, ownerLimits } = await import("../dashboard/lib/fleet.mjs");
  assert.equal(lowerStyle("Hello Anna. I saw your post on Pricing. It was great!"), "hello Anna. i saw your post on Pricing. it was great!");
  assert.equal(lowerStyle("NASA and ABC stay.\nThanks, I'm in Pune."), "NASA and ABC stay.\nthanks, i'm in Pune.");
  assert.equal((await ownerLimits()).style_lowercase, true, "on by default");
  await mkProfile("lc", "LC", ["x"]); await load(2);
  const [p1] = (await F("claim", { slug: "lc", n: 1 })).claimed;
  await F("queue_draft", { slug: "lc", prospect_id: p1.id, kind: "invite", body: "Saw your post on pricing. I run ops at a small studio. Would like to follow along.", humanizer_score: GOOD });
  const body = async () => (await query("SELECT body FROM drafts ORDER BY id DESC LIMIT 1"))[0].body;
  assert.equal(await body(), "saw your post on pricing. i run ops at a small studio. would like to follow along.");
  await U("set_limits", { style_lowercase: false });
  await F("queue_post", { slug: "lc", theme: "x", post_type: "proof", body: "A Post keeps its capitals. I wrote it myself last Tuesday, and it cost us 12k.", humanizer_score: GOOD });
  assert.ok((await query("SELECT body FROM posts"))[0].body.startsWith("A Post"), "posts are never changed");
});

test("daily share is random between the two numbers, fixed for the day; the pool refills a reader at 20 left of 100 (cap 80)", async () => {
  await U("set_limits", { new_per_day: 5, new_per_day_max: 8 });
  const seen = new Set();
  for (const s of ["d1", "d2", "d3", "d4", "d5", "d6"]) {
    await mkProfile(s, s.toUpperCase(), ["x"]);
    await F("card_save", { slug: s, voice: "Short sentences. Plain words. Starts with a question. Never says synergy.", strategy: { sells: "x", network: ["Law"], wants: ["Clients"], gap_categories: ["Legal"], angle_map: { Legal: "Contracts take time." } } });
    await U("card_approve", { slug: s });
  }
  await load(80, (i) => `Co${i}`);
  await query("UPDATE prospects SET industry='Legal'");
  for (const s of ["d1", "d2", "d3", "d4", "d5", "d6"]) {
    const r = await F("claim_daily", { slug: s });
    assert.ok(r.wanted >= 5 && r.wanted <= 8, `${s} got ${r.wanted}`);
    seen.add(r.wanted);
  }
  assert.ok(seen.size > 1, "not everybody gets the same number");

  // pool: 80 people were loaded, about 40 are claimed, so more than 20 remain: no refill yet
  assert.equal((await F("pool_queue")).pool.length, 0);
  await query("UPDATE prospects SET owner_profile_id=(SELECT id FROM profiles LIMIT 1), status='claimed' WHERE status='new' AND id IN (SELECT id FROM prospects WHERE status='new' ORDER BY id LIMIT 100)");
  for (const s of ["d1", "d2"]) await F("account_status", { slug: s, provider: "linkedin", status: "connected" });
  const q1 = (await F("pool_queue")).pool;
  assert.equal(q1.length, 1);
  assert.equal(q1[0].bni, false, "no BNI reader: LinkedIn search tops it up");
  await U("set_bni_read", { slug: "d2", on: true });
  const q2 = (await F("pool_queue")).pool;
  assert.equal(q2[0].slug, "d2");
  assert.equal(q2[0].bni, true, "the BNI reader does the refill");
  assert.equal(q2[0].want, 100);
});

test("meeting spotting: a link or a request to meet in a prospect's message becomes a notification for that profile", async () => {
  const { meetingSignal, notifications } = await import("../dashboard/lib/fleet.mjs");
  assert.deepEqual(meetingSignal("Sure, here you go https://meet.google.com/abc-defg-hij see you"), { kind: "link", link: "https://meet.google.com/abc-defg-hij" });
  assert.equal(meetingSignal("book me on https://calendly.com/ana/30min").kind, "link");
  assert.equal(meetingSignal("https://zoom.us/j/12345").kind, "link");
  assert.equal(meetingSignal("Let's have a quick call tomorrow?").kind, "ask");
  assert.equal(meetingSignal("can we schedule a meeting next week").kind, "ask");
  assert.equal(meetingSignal("Thanks for the connection, great post on pricing."), null);
  assert.equal(meetingSignal("meet.google.com is blocked at work"), null, "a bare mention is not a link");

  await mkProfile("mt", "MT", ["x"]); await load(2);
  const [p1] = (await F("claim", { slug: "mt", n: 1 })).claimed;
  await F("record_reply", { prospect_id: p1.id, inbound: "Happy to chat, here is my link https://calendly.com/ana/30min" });
  const n = (await notifications(50)).find((x) => x.kind === "meeting_proposed");
  assert.ok(n && /meeting link/.test(n.text) && n.text.includes("calendly.com/ana/30min"));
});

test("google calendar: sealed token, signed state, book meeting puts a Meet on that profile's calendar and returns the line to send", async () => {
  process.env.SESSION_SECRET ||= "test-secret-0000000000000000000001";
  process.env.GOOGLE_CLIENT_ID = "id"; process.env.GOOGLE_CLIENT_SECRET = "sec";
  const g = await import("../dashboard/lib/gcal.mjs");
  const { gcalSave, gcalStatus } = await import("../dashboard/lib/fleet.mjs");
  assert.equal(g.open(g.seal("abc")), "abc");
  assert.notEqual(g.seal("abc"), g.seal("abc"), "fresh iv every time");
  const st = g.signState("pawan");
  assert.equal(g.checkState(st), "pawan");
  assert.equal(g.checkState(st.replace(/.$/, (c) => (c === "A" ? "B" : "A"))), null, "tampered state refused");
  assert.equal(g.checkState(st, Date.now() + 11 * 60_000), null, "state expires after 10 minutes");
  assert.ok(g.authUrl("https://x.test/api/google/callback", "pawan").includes("access_type=offline"));

  await mkProfile("gc", "GC", ["x"]); await load(2);
  const [p1] = (await F("claim", { slug: "gc", n: 1 })).claimed;
  await assert.rejects(() => U("book_meeting", { prospect_id: p1.id, start: "2099-01-05T10:00" }), /connect Google Calendar/);
  assert.deepEqual(await gcalStatus("gc"), { configured: true, connected: false, email: "", pending: false });
  await gcalSave("gc", "refresh-123", "owner@example.com");
  assert.deepEqual(await gcalStatus("gc"), { configured: true, connected: true, email: "owner@example.com", pending: false });
  const raw = (await query("SELECT value FROM settings WHERE key='gcal:gc'"))[0].value;
  assert.ok(!raw.includes("refresh-123"), "token is not stored in plain text");

  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push([String(url), init?.body && String(init.body)]);
    if (String(url).includes("oauth2.googleapis.com")) return new Response(JSON.stringify({ access_token: "at" }), { status: 200 });
    return new Response(JSON.stringify({ hangoutLink: "https://meet.google.com/aaa-bbbb-ccc", htmlLink: "https://calendar.google.com/e/1", id: "e1" }), { status: 200 });
  };
  try {
    await assert.rejects(() => U("book_meeting", { prospect_id: p1.id, start: "2001-01-05T10:00" }), /future/);
    const r = await U("book_meeting", { prospect_id: p1.id, start: "2099-01-05T10:00", minutes: 30 });
    assert.equal(r.link, "https://meet.google.com/aaa-bbbb-ccc");
    assert.ok(r.text.includes("https://meet.google.com/aaa-bbbb-ccc"));
    const ev = calls.find((c) => c[0].includes("/calendars/primary/events"));
    assert.ok(ev, "event created on the primary calendar");
    assert.ok(!JSON.parse(ev[1]).attendees, "prospect is not invited by email");
  } finally { globalThis.fetch = realFetch; }
  await U("gcal_disconnect", { slug: "gc" });
  assert.equal((await gcalStatus("gc")).connected, false);
});

test("house rules: default text, owner can replace it, blank resets, worker door and profile context both carry it", async () => {
  const { DEFAULT_RULES } = await import("../dashboard/lib/fleet.mjs");
  assert.equal((await F("house_rules", {})).rules, DEFAULT_RULES);
  await U("set_house_rules", { rules: DEFAULT_RULES + "Always sign off with the first name only." });
  assert.ok((await F("house_rules", {})).rules.endsWith("first name only."));
  await mkProfile("hr", "HR", ["x"]);
  assert.ok((await F("profile_get", { slug: "hr" })).rules.includes("first name only"), "skills read it through context");
  await U("set_house_rules", { rules: "   " });
  assert.equal((await F("house_rules", {})).rules, DEFAULT_RULES, "blank goes back to the default");
});

test("apply: an approved headline goes to the watcher and marking it done asks for a new score; the pool waits for the outreach score, posting does not", async () => {
  await mkProfile("ap", "AP", ["x"], 55);
  await query("UPDATE profiles SET card_status='approved' WHERE slug='ap'");
  await U("connect_account", { slug: "ap", provider: "linkedin", account_url: "https://www.linkedin.com/in/ap-person/" });
  await F("account_status", { slug: "ap", provider: "linkedin", status: "connected" });
  await load(5);
  assert.deepEqual((await F("pool_queue", {})).pool, [], "score 55 is under 70: no pool refill yet");
  assert.ok((await F("post_queue", {})).post.some((x) => x.slug === "ap"), "but it posts");
  await F("audit_record", { slug: "ap", score: 55, versions: [{ section: "headline", before: "x", after: "Helps Pune firms win more clients", humanizer_score: 75 }] });
  const v = (await query("SELECT id FROM profile_versions"))[0].id;
  assert.deepEqual((await F("apply_queue", {})).apply, [], "not approved yet: nothing to apply");
  await U("approve", { entity: "profile_version", id: v });
  const q = (await F("apply_queue", {})).apply;
  assert.equal(q[0].slug, "ap"); assert.equal(q[0].items[0].text, "Helps Pune firms win more clients");
  await reject(F("version_applied", { slug: "ap", id: 99999 }), /approved rewrite/);
  await F("version_applied", { slug: "ap", id: v });
  assert.deepEqual((await F("apply_queue", {})).apply, []);
  assert.ok((await F("score_queue", {})).score.some((x) => x.slug === "ap"), "applied and still under 70: score again");
  await F("audit_record", { slug: "ap", score: 80 });
  assert.equal((await F("pool_queue", {})).pool[0]?.slug, "ap", "at 70 or more it fills the pool");
});

test("no themes: no post job, and an alert asks the owner for themes", async () => {
  const { notifications } = await import("../dashboard/lib/fleet.mjs");
  await mkProfile("nt", "NT", []);
  await query("UPDATE profiles SET card_status='approved' WHERE slug='nt'");
  await F("account_status", { slug: "nt", provider: "linkedin", status: "connected" });
  assert.ok(!(await F("post_queue", {})).post.some((x) => x.slug === "nt"));
  assert.ok((await notifications(50)).some((n) => n.kind === "themes_needed" && /NT/.test(n.text)));
  await U("theme_add", { slug: "nt", theme: "eCommerce profit" });
  assert.ok((await F("post_queue", {})).post.some((x) => x.slug === "nt"));
  assert.ok(!(await notifications(50)).some((n) => n.kind === "themes_needed"));
});

test("google sign-in: the owner asks, the watcher gets a signed link in the profile window, saving clears the ask", async () => {
  process.env.GOOGLE_CLIENT_ID = "id"; process.env.GOOGLE_CLIENT_SECRET = "sec";
  const { gcalSave, gcalStatus } = await import("../dashboard/lib/fleet.mjs");
  await mkProfile("gg", "GG", ["x"]);
  assert.equal((await gcalStatus("gg")).pending, false);
  await U("gcal_connect", { slug: "gg" });
  await F("gcal_closed", { slug: "gg" }); // the watcher saw the Google tab closed
  assert.equal((await gcalStatus("gg")).pending, false);
  assert.ok(!(await F("pending_connections", {})).pending.some((c) => c.provider === "google"));
  await U("gcal_connect", { slug: "gg" });
  assert.equal((await gcalStatus("gg")).pending, true);
  const ask1 = (await F("pending_connections", {})).pending.find((c) => c.provider === "google").ask;
  await new Promise((r) => setTimeout(r, 5));
  await U("gcal_connect", { slug: "gg" }); // window closed: a second click is a new ask, so the watcher opens another window
  assert.notEqual((await F("pending_connections", {})).pending.find((c) => c.provider === "google").ask, ask1);
  await U("gcal_cancel", { slug: "gg" });
  assert.equal((await gcalStatus("gg")).pending, false);
  await U("gcal_connect", { slug: "gg" });
  assert.ok((await F("pending_connections", {})).pending.some((c) => c.slug === "gg" && c.provider === "google"));
  const { url } = await F("gcal_link", { slug: "gg", origin: "https://orbit.example" });
  assert.ok(url.startsWith("https://accounts.google.com/") && url.includes(encodeURIComponent("https://orbit.example/api/google/callback")));
  await assert.rejects(() => F("gcal_link", { slug: "gg", origin: "javascript:alert(1)" }), /dashboard address/);
  await gcalSave("gg", "refresh", "gg@example.com");
  const st = await gcalStatus("gg");
  assert.equal(st.pending, false); assert.equal(st.connected, true);
});

test("reply writer: off by default; draft waits for the owner; auto sends, except a no or a meeting ask; machine text is checked like the owner's", async () => {
  await mkProfile("rw", "RW", ["x"]); await load(4);
  const got = (await F("claim", { slug: "rw", n: 3 })).claimed;
  const say = (p, t) => F("record_reply", { prospect_id: p.id, inbound: t });
  await say(got[0], "Sounds good, what does it cost?");
  assert.deepEqual((await F("reply_draft_queue", {})).reply_draft, [], "off: nothing is queued");
  await assert.rejects(() => F("reply_draft", { slug: "rw", id: 1, body: "hi" }), /writer is off/);

  await U("set_limits", { reply_writer: "draft" });
  const q = (await F("reply_draft_queue", {})).reply_draft;
  assert.equal(q.length, 1); assert.equal(q[0].inbound_text, "Sounds good, what does it cost?");
  await assert.rejects(() => F("reply_draft", { slug: "rw", id: q[0].id, body: "  " }), /Write your reply/);
  await assert.rejects(() => F("reply_draft", { slug: "rw", id: q[0].id, body: "Hi {{name}}" }), /placeholder/);
  assert.equal((await F("reply_draft", { slug: "rw", id: q[0].id, body: "it depends on scope. want a quick call?" })).status, "awaiting_human");
  assert.equal((await F("reply_draft_queue", {})).reply_draft.length, 0, "drafted: not queued again");
  assert.equal((await F("due_replies", { slug: "rw" })).due.length, 0, "draft mode never sends by itself");
  await U("reply_save", { id: q[0].id, body: "it depends on scope. want a quick call?" });
  assert.equal((await F("due_replies", { slug: "rw" })).due.length, 1, "after the owner saves, it is ready");

  await U("set_limits", { reply_writer: "auto" });
  await say(got[1], "Yes please, send me the details");
  const a = (await F("reply_draft_queue", {})).reply_draft.find((r) => r.prospect_id === got[1].id);
  assert.equal((await F("reply_draft", { slug: "rw", id: a.id, body: "sure, sending them over now." })).status, "ready");
  await say(got[2], "Not interested, please stop messaging me");
  const n = (await F("reply_draft_queue", {})).reply_draft.find((r) => r.prospect_id === got[2].id);
  assert.equal((await F("reply_draft", { slug: "rw", id: n.id, body: "understood, thanks for telling me." })).status, "awaiting_human", "a no always waits for the owner");
  await assert.rejects(() => U("set_limits", { reply_writer: "sometimes" }), /off, draft or auto/);
});

test("publish: an approved post is handed to the watcher once its profile is connected; after it posts, the next one waits", async () => {
  await mkProfile("pu", "PU", ["pricing"]);
  const body = "We cut proposal time from 5 hours to 20 minutes.\n\nThe fix was 1 template and a weekend.\nEvery client call since then starts from that page.\n\nWhat do you still rebuild every time?";
  const q = await F("queue_post", { slug: "pu", theme: "pricing", post_type: "proof", body, humanizer_score: GOOD });
  await F("account_status", { slug: "pu", provider: "linkedin", status: "connected" });
  assert.deepEqual((await F("publish_queue", {})).publish, [], "not approved: nothing to publish");
  await U("approve", { entity: "post", id: q.post_id });
  assert.equal((await F("publish_queue", {})).publish[0].slug, "pu");
  await F("record_posted", { slug: "pu", post_id: q.post_id, post_url: "https://www.linkedin.com/posts/pu_demo" });
  assert.deepEqual((await F("publish_queue", {})).publish, [], "posted: nothing left to publish");
});
