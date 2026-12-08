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

beforeEach(async () => { await resetForTests(); });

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
