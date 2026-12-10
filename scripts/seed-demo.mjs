// Local demo data: five senders with cards, accounts, prospects, drafts and one reply, so every dashboard page has something to show.
// It refuses to run against anything but a local pglite database, so it can never touch the live one.
//   $env:DATABASE_URL = "pglite:./.local-demo.pglite"; node scripts/seed-demo.mjs
if (!String(process.env.DATABASE_URL || "").startsWith("pglite:")) {
  console.error("Refusing to run: set DATABASE_URL=pglite:<folder> first. This script must never touch the live database.");
  process.exit(1);
}
const { fleetAction: F, uiAction: U } = await import("../dashboard/lib/fleet.mjs");

const voice = "Short sentences. Opens with a number. Explains the way you would to a friend. Never says synergy or leverage.";
const strategy = {
  sells: "AI automation for small teams", network: ["Marketing", "Finance", "Retail"], wants: ["Clinics", "Logistics firms"],
  gap_categories: ["Healthcare", "Logistics"], angle_map: { Healthcare: "Cuts appointment paperwork and no-shows", Logistics: "Automates dispatch updates" },
};
const bodies = { Healthcare: "I help clinics cut appointment paperwork. Your post on operations caught my eye.", Logistics: "I help teams with dispatch updates. Your post on operations caught my eye." };
const senders = [
  { slug: "subhajit", name: "Subhajit", score: 78, li: "connected", bni: "connected", card: "approved" },
  { slug: "hritik", name: "Hritik", score: 74, li: "connected", bni: "connected", card: "approved" },
  { slug: "koushik", name: "Koushik", score: 71, li: "connected", bni: "pending", card: "draft" },
  { slug: "vikram", name: "Vikram", score: 66, li: "needs_signin", bni: null, card: "none" },
  { slug: "sales-executive", name: "Sales executive", score: 80, li: "connected", bni: "connected", card: "approved" },
];
const breakdown = { headline: "9/12", about_open: "6/10", about_body: "7/10", featured: "2/8", banner: "3/6", photo: "6/6", recommendations: "0/8", skills: "4/6", activity: "5/10" };

for (const s of senders) {
  await F("profile_upsert", { slug: s.slug, name: s.name, sells: strategy.sells, audience: "Small business owners", timezone: "Asia/Kolkata", themes: s.slug === "subhajit" ? ["lead generation basics"] : [] });
  await F("audit_record", { slug: s.slug, score: s.score, breakdown });
  await U("connect_account", { slug: s.slug, provider: "linkedin", account_url: `https://www.linkedin.com/in/demo-${s.slug}/` });
  if (s.li !== "pending") await F("account_status", { slug: s.slug, provider: "linkedin", status: s.li, note: s.li === "needs_signin" ? "wrong account open" : "" });
  if (s.bni) {
    await U("connect_account", { slug: s.slug, provider: "bni", account_url: `https://example.com/bni/${s.slug}` });
    if (s.bni !== "pending") await F("account_status", { slug: s.slug, provider: "bni", status: s.bni });
  }
  if (s.card !== "none") await F("card_save", { slug: s.slug, voice, strategy });
  if (s.card === "approved") await U("card_approve", { slug: s.slug });
}

const countries = ["UK", "India", "UAE"];
let hritikIds = [];
for (const s of senders.filter((x) => x.card === "approved")) {
  const rows = [0, 1, 2, 3, 4, 5].flatMap((n) => ["Healthcare", "Logistics"].map((industry, k) => ({
    url: `https://www.linkedin.com/in/demo-${s.slug}-${industry.toLowerCase()}-${n}/`, name: `Demo ${industry} ${s.name} ${n}`, company: `Demo Co ${s.slug} ${industry} ${n}`,
    hook: "Posted about operations this week", country: countries[(n + k) % 3], industry,
  })));
  await F("find_candidates", { slug: s.slug, search: "demo search", rows });
  const day = await F("claim_daily", { slug: s.slug });
  for (const [i, p] of day.claimed.entries()) {
    const seen = s.slug === "subhajit" && i === 0 ? "Somebody Else" : p.name;
    const v = await F("verify_match", { slug: s.slug, prospect_id: p.id, seen_name: seen, seen_company: p.company });
    if (!v.ok) continue;
    const q = await F("queue_draft", { slug: s.slug, prospect_id: p.id, kind: "invite", body: bodies[p.industry], humanizer_score: 85 });
    await U("approve", { entity: "draft", id: q.draft_id });
    if (s.slug === "hritik") hritikIds.push(p.id);
  }
  await F("assign_send_times", { slug: s.slug });
}
for (const id of hritikIds.slice(0, 3)) await F("record_outreach", { slug: "hritik", prospect_id: id, event: "invite_sent" });
for (const id of hritikIds.slice(0, 2)) await U("mark_connected", { prospect_id: id });
if (hritikIds[0]) await F("record_reply", { prospect_id: hritikIds[0], note: "replied", inbound: "This sounds useful for our clinic's appointment reminders. Could you tell me more about how it works?" });

console.log("Demo data ready: 5 senders, cards, accounts, prospects, drafts, 1 reply waiting.");
