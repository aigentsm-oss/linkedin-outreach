# Run guide

How to run, test and check the fleet. Work happens on the `dev` branch. Nothing here touches `main`, and the
live database is never used by the local demo.

## See the dashboard on localhost with sample data

```powershell
scripts\local-demo.cmd
```

First run seeds a throwaway database (`.local-demo.pglite`, git-ignored) with 5 sample senders, cards, accounts,
prospects, drafts and one reply, then starts the dashboard at `http://127.0.0.1:3100`. Use `127.0.0.1`, not
`localhost` (on Windows `localhost` can hang). The login password is printed by the script and is a local test
value. Delete the `.local-demo.pglite` folder to start over.

The script forces `DATABASE_URL` to the local folder, so it ignores the live database in `dashboard/.env.local`.
`scripts/seed-demo.mjs` refuses to run unless `DATABASE_URL` starts with `pglite:`.

## See the dashboard on a read-only copy of your real data

```powershell
$env:SOURCE_DATABASE_URL = "<live connection string>"
$env:DATABASE_URL = "pglite:./.real-copy.pglite"
node scripts\pull-real-data.mjs
```

This copies your real profiles, people, posts and events into a local folder, then you start the dashboard against
it (`DATABASE_URL` set to the same `pglite:` folder, `next dev -H 127.0.0.1 -p 3100`). The live database is only
read, inside a read-only transaction that is rolled back, and the script refuses to write anywhere but a local
`pglite:` folder. The copy is git-ignored and stays on this PC. Start the server with `-H 127.0.0.1` so only this
PC can open it. Tables that are new in this build (accounts, replies) start empty in the copy.

## Run the tests

```powershell
cd dashboard
npm test
```

Runs every test in `tests/` against an in-process Postgres. No database or login is needed.

## Run the real dashboard against the live database

```powershell
scripts\start-dashboard.cmd
```

Uses `dashboard/.env.local`. Only do this when you mean to look at live data.

## Install the fleet skills into Claude Code

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-skills.ps1
```

Installs every `li-fleet-*` skill: onboard, scan, find, pool, run, outreach, followup, inbox, posts, report, orchestrate, review.

## Five browser profiles (one per sender)

Each sender works in their own persistent browser, so five logins never mix. With the Playwright MCP, add one server per sender in
your Claude Code MCP settings, each with its own folder (the folders are git-ignored under `.fleet-work/`):

```json
{ "mcpServers": {
  "playwright-asha": { "command": "npx", "args": ["@playwright/mcp@latest", "--user-data-dir", "D:/Sam/linkedin-fleet/.fleet-work/browser/asha"] },
  "playwright-tom":  { "command": "npx", "args": ["@playwright/mcp@latest", "--user-data-dir", "D:/Sam/linkedin-fleet/.fleet-work/browser/tom"] }
} }
```

Sign in to LinkedIn (and BNI) once, by hand, in each window. The session stays in that folder. No password is typed by Claude or stored.
When a session expires, the Team page shows "Sign in needed" and you sign in again. Firecrawl (optional) reads public pages only.

## Team, pool and owner controls (localhost)

- **Team** page: the lead agent, the review agent and one card per sender with its last run and sign-in state.
- **People** page: Add people to the pool from a CSV (BNI roster export, search results, any sheet). Anyone already in the pool is skipped.
- **Settings**, Owner controls: new people a day, searches a day, pool warning level, replies on/off, invites (1 to 20) and posts a week per profile, and the per-sender switch for reading BNI Connect (off by default, with daily caps).

## What to check on each page (localhost)

| Page | Check |
| --- | --- |
| Dashboard | 11 KPI cards, one funnel per sender |
| Notifications | reply box, accepted, sign-in needed, card waiting |
| Connect accounts | 5 sender cards, LinkedIn and BNI status, Strategy card link |
| Strategy card | edit, Save draft, Approve |
| Insights and advice | by country, industry and source, advice per sender, theme chips |
| Build progress | phases and item states |

## Before live use (not tested on real LinkedIn yet)

1. Approve one sender's strategy card.
2. Press Connect for that sender and let the watcher verify the account.
3. Watch the first outreach run. The task `fleet-outreach-hourly` acts only for the signed-in sender, only after
   the card is approved and the score is 70 or more.
