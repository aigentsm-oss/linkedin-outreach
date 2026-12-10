// Build progress for the /progress page. Edited by hand as work lands: an item is only "tested" when its tests pass.
// state: todo | building | tested | live
export const DEADLINE = "2026-12-17";

export const PHASES = [
  {
    id: 1, title: "Multi-sender base",
    items: [
      { text: "connected_accounts table (LinkedIn and BNI per sender)", state: "tested" },
      { text: "Connect page: sender grid, connect and disconnect, no passwords", state: "tested" },
      { text: "Worker reports account status (account_status action)", state: "tested" },
      { text: "Progress page", state: "tested" },
    ],
  },
  {
    id: 2, title: "Connect scan: voice card and strategy card",
    items: [
      { text: "Scan skill li-fleet-scan and hourly connect watcher (needs a live run with your signed-in browser)", state: "building" },
      { text: "Voice card and strategy card storage, worker draft, owner approve, approved card protected", state: "tested" },
      { text: "Card edit screen (/card/<sender>)", state: "tested" },
    ],
  },
  {
    id: 3, title: "LinkedIn search discovery",
    items: [
      { text: "li-fleet-find skill: search from the sender's strategy card (needs a live run in your signed-in browser)", state: "building" },
      { text: "Server side of discovery: approved card, hook and on-strategy only, 25 reads a day, per-sender pool", state: "tested" },
      { text: "Name and company match check before any follow or connection request", state: "tested" },
      { text: "country, industry, match columns on prospects", state: "tested" },
    ],
  },
  {
    id: 4, title: "Daily 5 per sender and domain-aware messages",
    items: [
      { text: "Daily batch of 5 with category mix", state: "tested" },
      { text: "Staggered random send times across senders (local business hours, 7 minutes apart)", state: "tested" },
      { text: "First message must use the prospect's industry angle", state: "tested" },
      { text: "li-fleet-outreach skill and weekday outreach task (needs a live run in your signed-in browser)", state: "building" },
    ],
  },
  {
    id: 5, title: "Reply box and notifications",
    items: [
      { text: "replies table and reply box (you write, Save queues it, only the dashboard can save text)", state: "tested" },
      { text: "Worker sends your saved reply once, to that person only; failures come back to you", state: "tested" },
      { text: "Notifications panel and sidebar count", state: "tested" },
      { text: "Worker step that sends replies in LinkedIn messaging (needs a live run in your signed-in browser)", state: "building" },
    ],
  },
  {
    id: 6, title: "Marketing, score advice and KPIs",
    items: [
      { text: "Score advice per sender (next 3 fixes and the points each adds)", state: "tested" },
      { text: "Post reach advice from each sender's own measured posts", state: "tested" },
      { text: "Digital-marketing and lead-generation theme packs, one owner per theme", state: "tested" },
      { text: "KPI cards, per-sender funnels, results by country, industry and source (opened on localhost with demo data)", state: "tested" },
    ],
  },
  {
    id: 7, title: "Test, docs and file layout",
    items: [
      { text: "All 5 senders tested end to end on the server side (22 tests)", state: "tested" },
      { text: "docs/ and scripts/ folders, files moved, README updated", state: "tested" },
      { text: "Local demo with sample data (scripts/local-demo.cmd)", state: "tested" },
      { text: "First live run on real LinkedIn pages (scan, search, send, reply send)", state: "todo" },
    ],
  },
];

export const WEIGHT = { todo: 0, building: 0.4, tested: 0.9, live: 1 };

export function phaseProgress(p) {
  if (!p.items.length) return 0;
  return Math.round((p.items.reduce((a, i) => a + WEIGHT[i.state], 0) / p.items.length) * 100);
}
