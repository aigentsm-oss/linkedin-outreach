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

Each sender works in their own persistent browser, so five logins never mix. One command makes the folders (git-ignored under
`.fleet-work/browser/`) and adds a `playwright-<slug>` server for each to `.mcp.json` (also git-ignored, it holds local paths):

```powershell
node scripts/browser-profiles.mjs asha tom priya
```

### Sign-in windows that connect by themselves

Leave this running in a terminal while you connect profiles (use the address your dashboard runs at):

```powershell
node scripts/connect-watch.mjs http://127.0.0.1:3000
```

When you click **Connect** on the Accounts page, it opens a Chrome window that belongs to that profile only
(`.fleet-work/browser/<slug>`). Sign in there. As soon as the window shows a signed-in page, the account turns **Connected**
by itself. If the profile is already signed in, it connects in a few seconds. It never types or stores a password.
LinkedIn is detected from its signed-in pages; BNI counts any BNI page that is not a login page, so check the result.

Use the profile names as shown on the dashboard. Restart Claude Code and approve the new servers. The first run of each server opens a
visible Chrome window: sign in to LinkedIn (and BNI) once, by hand, in each window. Run one sender at a time at first. The session stays in that folder. No password is typed by Claude or stored.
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

### The scan starts by itself

When a LinkedIn account turns **Connected**, the same watcher starts a headless Claude (Haiku by default, `SCAN_MODEL` changes it)
that reads that profile's own pages through that profile's own Chrome window and saves a **draft** voice card and strategy card.
You approve the card on the profile page. When BNI is connected later, it reads the BNI page once more and refreshes the draft.
It needs the `claude` command and Node on this machine. If a scan fails it retries after 10 minutes and prints the end of the error.

### Always start a sign-in clean (`--fresh`)

```powershell
node scripts/connect-watch.mjs https://<your-address>.vercel.app --fresh
```

With `--fresh`, every new **Connect** on a profile with no open window first moves that profile's old browser folder to
`.fleet-work/browser-old/`, so no earlier Google or LinkedIn login is offered. The cost: pressing **Check again** on a profile
whose window is closed signs it out, so you sign in again. Without `--fresh`, a wrong person is still caught after sign-in
and the window is reset once.

### Order of the automatic jobs

1. **Scan** (after Connect): reads the sender's own LinkedIn (and BNI) and saves a **draft** voice card and strategy card.
2. You review and **approve** the card on the dashboard.
3. **Score** (after approval): the watcher scores the profile out of 100 with `li-profile` and writes headline and About
   rewrites in the approved voice. The rewrites wait on the **Approvals** page. Nothing is changed on LinkedIn until you approve.
