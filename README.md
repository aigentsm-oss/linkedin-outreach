# LinkedIn fleet

Run 5 or more LinkedIn profiles at once from one outreach database, with no
overlap, an approval dashboard on Vercel, and all instructions managed from
Claude Code.

It is built on top of the eleven `li-*` skills from
[linkedin-agent-skill](https://github.com/Jakeschincariol/linkedin-agent-skill)
(MIT, Jake Schincariol). **Ten of those skills are unchanged.** `li-human` is
v2: the scripts and scoring are the original, and the lexicon and guide add
structural tells, voice-sample matching, a no-invention rule and a list of cases
to leave alone. The fleet adds a
database, a dashboard, a small client, and six `li-fleet-*` skills that decide
which profile a core skill runs for and where its output goes.

**Claude drafts and, while the owner's Auto-approve switch is on, its posts, comments and drafts are
approved automatically after every server check passes. You still send outreach (invites, messages,
follow-ups) by hand.** Claude does touch LinkedIn in two narrow, owner-authorised ways, both through the
owner's own signed-in browser: it edits only a profile's headline and About, and it publishes posts that
were approved. It never sends invites, messages or connection requests, never comments on other people's
posts and never types passwords. Automating LinkedIn is against its User Agreement, so these limits are
what keeps the accounts safe.

**Multi-sender mode (2026-12-10, on the `dev` branch, not on `main`).** At the owner's request, the
`li-fleet-outreach` skill may send connection requests and messages for the sender who is signed in, but only
after the strategy card is approved, the score is at the unlock line, and the person's name and company were
verified on their real profile. Replies to prospects are always written by the owner in the dashboard; Claude
only sends what the owner saved. See [docs/architecture.md](docs/architecture.md) and
[docs/run-guide.md](docs/run-guide.md). This mode has not been run on real LinkedIn pages yet.

## How it fits together

```
Claude Code (any account, one session per profile)
   skills + instructions live in this git repo
        |  python fleet/fleet.py  (FLEET_API_URL + FLEET_TOKEN)
        v
Vercel: Next.js API  --->  Postgres (Supabase)   <---  Dashboard (you, password login)
   /api/fleet  queue only                           approve, reject, mark sent/posted
   /api/ui     approvals only
```

Two doors, two credentials. Claude's token can queue drafts but **cannot
approve, send or post**; the server returns 404 for those actions. Approvals
exist only behind your dashboard login.

## What is enforced (by the server, not by a prompt)

| Requirement | Mechanism |
| --- | --- |
| Outreach goes only to your database | `drafts.prospect_id` is a foreign key; no row, no draft |
| No person is contacted by two profiles | `UNIQUE(url_norm)` after URL normalisation, plus an atomic claim (`FOR UPDATE SKIP LOCKED`) |
| No company split across profiles | primary-key arbitration in `company_owners` |
| An interrupted session strands nobody | 30-minute claim leases that expire back into the pool |
| One invite, DM, +4 and +10 follow-up per person, ever | `UNIQUE(prospect_id, kind)` and clock checks |
| A reply stops everything | `record_reply` cancels every unsent draft for that person |
| 20 invites a day per profile (core `li-dm` limit) | cap clamped to 20, counted server-side |
| Profile optimised before outreach | claims refused below the unlock score (default 70) |
| Posts differ across profiles | owned themes, 14-day theme lock, similarity check, 30-minute slot spread |
| Profiles do not boost each other | comments on another fleet profile are refused |
| No fabricated numbers | unfilled `{{placeholder}}`, em dashes and invisible characters are refused |
| Humanized text | scored by the real `detect.py`: 70 for posts and profile rewrites, 60 for short messages (scored on invisible characters and stock words only) |

The dashboard shows an **overlap check** that must always read 0.

## Live deployment (current)

| Piece | Where |
| --- | --- |
| Dashboard and API | A new Vercel project, created at the next deployment (the old project and address are retired) |
| Database | Supabase Postgres (transaction pooler, port 6543) |
| Code | private GitHub repo `linkedin-fleet` |
| Claude client | `fleet/fleet.py`, reads `.env.fleet` (live URL and token, git-ignored) |
| Scheduled work | Claude Code scheduled tasks on the owner's PC (see below) |

Notes from the first live run:
- Use `127.0.0.1`, not `localhost`, for the local dashboard on Windows: `localhost` hangs.
- Vercel blocks a deploy whose git commit author email is not linked to the Vercel account. Either add the
  email in Vercel, or deploy from a copy of `dashboard/` without `.git` (what was done). Exclude `.env*`,
  `node_modules`, `.next` and any `*.pglite` folder from that copy.
- Local development still works with `DATABASE_URL=pglite:<folder>`. `dashboard/scripts/copy-local-to-supabase.mjs`
  copies a local PGlite database into a hosted one (one-off).
- Secrets live only in git-ignored files (`.env.fleet`, `dashboard/.env.local`, `dashboard/.env.vercel`,
  `dashboard/.env.supabase`) and in Vercel's environment variables.

## Approvals and autonomy

- **Auto-approve** is a switch at the top of the dashboard home page. Only the signed-in owner can flip it
  (Claude's token cannot). While ON, everything Claude queues (posts, comments, outreach drafts) is
  approved on arrival, after the humanizer score, duplicate, similarity, limit and placeholder checks pass.
  Turn it OFF and everything waits for a click on the Needs your OK page. Items queued while it was OFF stay
  pending and need one click.
- **Not automated, by design:** sending invites, DMs and follow-ups. Approved drafts appear on Ready to go
  out and the owner sends them by hand and clicks "I sent it".
- **Posting** is done by scheduled tasks that publish the front approved post from the owner's signed-in
  browser, verify it is live, and record it. Never an unapproved post, never twice.
- Outreach stays locked until a profile scores 70 or more. When it does, the extra daily posts stop and only
  the evening post continues.

## Scheduled tasks (Claude Code, on the owner's PC)

They run only while the Claude app is open and the PC is awake. Recurring tasks can start up to ~15 minutes
late. Models: Haiku for publishing, Sonnet for drafting and scoring.

| Task | When (IST) | Model |
| --- | --- | --- |
| `victor-post-daily-0930` | 09:30 daily, skipped once outreach unlocks | Haiku |
| `victor-post-daily-1900` | 19:00 daily | Haiku |
| `victor-draft-daily-2100` | 21:00 daily: write and queue the next free day's 2 posts | Sonnet |
| `victor-rescore-daily-1015`, `-1945` | 10:15 and 19:45 daily: read-only re-score | Sonnet |
| `fleet-onboarding-watcher` | hourly: set up profiles added on the dashboard | Sonnet |
| `fleet-connect-watcher` | hourly: verify accounts you pressed Connect on, scan them, draft the strategy card | Sonnet |
| `fleet-outreach-hourly` | weekdays 09:10 to 17:10: outreach for the signed-in sender, gated on an approved card and score | Sonnet |

## Dashboard pages

The dashboard was rebuilt on 2026-12-10 (on the `dev` branch) from the owner's reference file: a collapsible
sidebar with Workspace and Manage groups, a top bar with a notification bell, and plain-language screens.

- **Overview** (`/`): greeting, four metric cards, today's progress bars, "Needs you", recent conversations and
  the status of each profile.
- **People** (`/people`): everyone the profiles picked, with search, a status filter and a profile switch.
- **Conversations** (`/inbox`): conversations on the left, the thread on the right, and a box where you write
  your reply. The machine only sends what you save. Buttons record what happened (said yes, followed, meeting, stop).
- **Approvals** (`/approvals`): what waits for you (approve or do not use) and what is approved and ready to send.
- **Follow-ups** (`/followups`): messages that are due next, per profile.
- **Performance** (`/performance`): rates, a picked-to-meeting funnel, results by industry, country and source,
  and per profile the next profile fixes, post advice and theme suggestions.
- **Profiles** (`/profiles`, `/profiles/<slug>`): one card per profile, Add profile, and for each the voice and
  plan editor, profile strength and recent posts.
- **Accounts** (`/accounts`): how connecting works, and Connect, Check again or Disconnect for LinkedIn and BNI.
- **Settings** (`/settings`): the auto-approve switch and the rules that are always on.
- **Sign in** (`/login`).

The sidebar has real icons, live badges (replies waiting on Conversations, items waiting on Approvals), a "Your
profiles" list with a status dot for each profile, an auto-approve chip, a collapse button, and a slide-in menu on
phones. People shows everyone in the database, including people no profile has picked yet.

The API (`/api/fleet`, `/api/ui`, `/api/login`), the database and the tests are unchanged.

## Setup

1. **Database (Supabase).** Create a Supabase project. In **Project Settings, Database,
   Connection string**, copy the **Transaction pooler** string (port 6543) for
   `DATABASE_URL`. It is what serverless hosting like Vercel needs. For production,
   also paste Supabase's CA certificate (Database settings, SSL) into `DATABASE_CA` so
   the connection is fully verified. The tables are created with row-level security
   and no policies, so Supabase's public API cannot read them; do not add policies.
   (Neon also works: a `*.neon.tech` URL uses Neon's HTTP driver automatically.)
2. **Secrets.** Generate three random values (32+ characters each):
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
   Use one each for `FLEET_TOKEN`, `SESSION_SECRET`, and pick a long
   `DASHBOARD_PASSWORD` (12+ characters).
3. **Vercel.** Import this repo, set **Root Directory** to `dashboard`, and add
   these environment variables: `DATABASE_URL`, `FLEET_TOKEN`,
   `DASHBOARD_PASSWORD`, `SESSION_SECRET`.
4. **Create the tables, once, before the first use:**
   ```bash
   cd dashboard
   npm install
   DATABASE_URL="postgres://..." npm run migrate
   ```
   Re-running is safe (the schema is idempotent). Run it again after pulling a
   schema change.
5. **Deploy**, then open the URL and sign in with the dashboard password.
6. **Claude Code side.** Install the plugin (or copy `skills/` into
   `~/.claude/skills/`) and set two environment variables on the machine:
   ```
   FLEET_API_URL = https://your-dashboard.vercel.app
   FLEET_TOKEN   = <the same token as in Vercel>
   ```
   Never paste the token into a chat. Python 3 is needed for `fleet/fleet.py`
   and the humanizer; there are no other dependencies.
7. Run `/li-fleet-onboard`. It asks for your database, then onboards each
   profile.

## Roles

Roles come from the sender settings in `~/.claude/linkedin/outreach.json`, never from names:

- A fleet profile is a **sender**: a LinkedIn account that is optimised and sends outreach.
  Onboarding is one sender at a time.
- The **BNI account holder** (`bni_connect_owner: true`) is the first sender, and their own
  LinkedIn profile is onboarded first.
- A **LinkedIn-only sender** (`bni_member: false`) never claims BNI membership.
- A sender with `status: testing` is the **test bed** for profile optimisation.
- The people being reached are **5 different LinkedIn profiles per run, found through BNI**
  (people named from BNI Connect, or the public-LinkedIn BNI-members search). They are
  prospects, not senders, and BNI Connect is never bulk-copied.

## Daily use

| Command | What it does |
| --- | --- |
| `/li-fleet-onboard` | Ask for the database, import it, then per profile: voice, `li-profile` score and rewrite, unlock |
| `/li-fleet-run <slug>` | Claim a batch, write invite notes with `li-dm`, humanize, queue |
| `/li-fleet-followup <slug>` | Write what is due: first DM after accept, +4 day, +10 day |
| `/li-fleet-posts <slug>` | Plan the week (`li-plan`), write posts (`li-post`), queue comments and replies, record metrics |
| `/li-fleet-inbox <slug>` | Triage pasted messages, stop sequences for replies, draft replies |
| `/li-fleet-report` | Fleet status and how to resume |

Run one session per profile for true parallelism. In the dashboard: **Approvals**
(approve or reject), **To send** (copy, send by hand, click "I sent it"), and
each profile page (score history, posting database, funnel, "Accepted /
Replied / Stop" buttons). Progress numbers count what you marked as done.

## Switching Claude accounts

State is in the database and instructions are in git, so nothing is tied to an
account. On the new account: clone the repo (or reinstall the plugin), set
`FLEET_API_URL` and `FLEET_TOKEN`, and run `/li-fleet-report`. Interrupted
claims have already expired back into the pool, and every write is safe to
repeat. The dashboard keeps running throughout.

What does stop: **drafting only happens while a Claude Code session is running.**
If no account is signed in, no new drafts appear, but approvals, due dates and
all data are untouched.

## Verification, and what is not verified

- `cd dashboard && npm test` runs 22 tests against an in-process Postgres
  (PGlite): URL dedupe, ownership, company rule, locks, caps, sequence timing,
  reply handling, post collision rules, prospect lookup, the claim lease, connected
  accounts, strategy cards, search discovery and the match check, the daily 5 and
  staggered send times, the owner-written reply box, advice, themes, and a five-sender
  end-to-end run (no shared prospect, sends 7 minutes apart, KPIs add up).
- The new pages were opened on localhost with demo data (`scripts\local-demo.cmd`). Search, verify and sending
  have not run against real LinkedIn pages.
- The full stack was also driven over real HTTP locally: CSV import, both auth
  doors, pages, the humanizer floor, metrics and a reply stopping a sequence.
- **Run live since 2026-12-08** against Supabase and Vercel for one profile. Parallel claim contention
  is still untested at scale. The
  concurrency test uses a single-connection engine, so it proves the claim
  logic but not true parallel contention; `SKIP LOCKED` and the primary-key
  arbitration are the mechanisms meant to hold under it. Run a few simultaneous
  `claim` calls against your real database before relying on it.
- Login throttling is per serverless instance (best effort), and the session
  cookie cannot be revoked server-side; rotate `SESSION_SECRET` to sign everyone
  out. Use a long dashboard password.

## Layout

```
skills/li-*/            the eleven core skills (li-human is v2, the rest unchanged)
skills/li-fleet-*/      the fleet skills (onboard, scan, find, run, outreach, followup, inbox, posts, report)
fleet/fleet.py          the only client Claude uses (stdlib only)
db/schema.sql           Postgres schema
dashboard/              Next.js app for Vercel (API + UI)
tests/fleet.test.mjs    guard tests
docs/                   run guide, architecture, automation forecast
scripts/                start-dashboard.cmd, install-skills.ps1, local-demo.cmd, seed-demo.mjs, pull-real-data.mjs
templates/voice.md      core voice template, one filled copy per profile in the database
```

## Changelog

### 2026-12-14 (dev branch)

Team, shared pool and owner controls. All on `dev`; `main` is untouched. Not yet tested against real LinkedIn or BNI pages.
- **Team page** (`/team`): lead agent, review agent and one card per sender (state, last run, LinkedIn and BNI session). New table `agent_reports`; worker actions `report_run` and `team_status`.
- **Shared pool:** import a CSV on the People page (`pool_import`). One person once, by LinkedIn link or by name and company. People with no link wait (`nourl:` key) until a worker links a matched profile (`pool_link`) and are never handed out before that. Warning when the pool runs low, and a request for a fresh BNI roster when BNI people run low.
- **Owner controls** in Settings: new people a day (1 to 20), searches a day, pool warning level, replies on/off, invites a day per profile (1 to 20) and posts a week per profile.
- **Reading BNI Connect:** off by default and switched on per sender by the owner. Metered per day by the server (`bni_budget`), and rows are added with `pool_add`.
- **Skills:** new `li-fleet-pool`, `li-fleet-orchestrate`, `li-fleet-review`. The accounts page says "Waiting for Claude to pick this up" while a connection is pending.
- Passwords are still never typed by Claude or stored; each sender signs in by hand once in their own browser profile.
- **Renamed** the dashboard from "Fleet Control" to **Orbit**.
- **Replies: Manual or Automatic**, one switch on Conversations and Settings. Automatic sends a reply on LinkedIn the moment you save it; Manual keeps it waiting. You always write the words.
- **Per-profile settings** on each profile's page: requests a day (1 to 20), posts a week, the score needed to start (lowerable), and the BNI Connect reading switch. Settings keeps the workspace-wide items and an owner name and city.
- **Accounts** page is compact, with `?` hover tips instead of four large cards.
- 34 tests pass.

### 2026-12-10 (dev branch)

Multi-sender build, phases 1 to 7. All of it is on the `dev` branch; `main` is untouched. 22 tests pass.

**Phase 1: connected accounts**
- New table `connected_accounts`: LinkedIn and BNI status per sender (not connected, pending, connected, sign-in
  needed). No passwords are stored.
- New page Connect accounts (`/connect`): one card per sender, Connect, Check again and Disconnect.
- Worker action `account_status` reports what it saw in the owner's signed-in browser.
- New page Build progress (`/progress`), fed by `dashboard/lib/progress.mjs`.

**Phase 2: voice card and strategy card**
- `profiles.strategy` and `profiles.card_status` (none, draft, approved). The card holds what the sender sells,
  their network, who they want, gap categories and one angle per category.
- The worker saves a draft (`card_save`); only the owner approves it. An approved card cannot be overwritten by
  the worker. Any owner edit sends it back to draft.
- New page Strategy card (`/card/<sender>`) to edit and approve.
- New skill `li-fleet-scan` and task `fleet-connect-watcher`: verify the account, read the sender's own pages,
  draft the card.

**Phase 3: search discovery and the match check**
- New skill `li-fleet-find`: searches LinkedIn from the approved card, in any country. `find_candidates` keeps only
  people with a real hook and an on-strategy industry, at most 25 profiles read per sender per day.
- `prospects` gained `country`, `industry`, `match_status`, `match_note` and `found_for_profile_id`. A person
  found for one sender is never handed to another.
- `verify_match` compares the name and company seen on the real profile with what is held. A mismatch stops that
  person for good. Follow and connection request are refused until the match is verified.

**Phase 4: daily 5, staggered sends, industry angle**
- `claim_daily`: 5 people per sender per day, spread over the card's gap categories.
- The invite note and first message must carry the industry angle from the card (`drafts.angle_category`).
- `assign_send_times` and `due_to_send`: a random time in the person's local 09:30 to 17:30, at least 7 minutes
  from every other draft of any sender (`drafts.send_at`).
- New skill `li-fleet-outreach` and task `fleet-outreach-hourly` (weekdays). It acts only for the signed-in sender,
  after the card is approved and the score is at the unlock line.

**Phase 5: replies and notifications**
- New table `replies`. When a prospect replies, a reply box opens on the lead page and on Notifications.
- Only the signed-in dashboard can save reply text. The worker sends each saved reply once, to that person only
  (`due_replies`, `reply_sent`, `reply_failed`); a failed send comes back to the owner.
- New page Notifications (`/notifications`) and a count in the sidebar: replies waiting, failed sends, accepted
  requests, sign-ins needed, stopped runs, cards waiting.
- `li-fleet-inbox` no longer drafts replies. `fleet.py reply` gained `--text`.

**Phase 6: KPIs, advice, themes**
- Home page: 11 KPI cards and one funnel per sender, from picked for outreach to meeting set (`kpis()`).
- New page Insights and advice (`/insights`): results by country, industry and source; per sender the next score
  fixes, post reach advice from their own posts only, and theme suggestions for digital marketing and lead
  generation. A theme belongs to one sender and a sender owns at most 4 (`theme_add`).

**Phase 7: tests, docs, layout**
- Tests grew from 14 to 22, including a five-sender end-to-end run.
- New `docs/` (run guide, architecture, automation forecast).
- `start-dashboard.cmd` and `fleet/install-skills.ps1` moved into `scripts/`. New `scripts/local-demo.cmd` and
  `scripts/seed-demo.mjs` run the dashboard on `http://127.0.0.1:3100` with sample data in a throwaway local
  database. The seed refuses to run against anything but a local `pglite:` database.
- Schema fix: the `prospects` column additions now follow the `CREATE TABLE`.

**Dashboard redesign (plain language, for non-technical users)**
- New look: navy sidebar with a marked current page, teal accents, light and dark modes, no gradients.
- New home page "Today": a one-sentence headline of what needs you, a short briefing, a "What needs you" list,
  "the line" (seven stations from Picked to Meeting with counts), one card per profile with a plain status,
  "This week", and the Auto-approve switch reworded.
- New sidebar words: Today, Needs you, Check and approve, Conversations, Results and advice, Connect accounts,
  Add a profile, Ready to send, What the machine did. Developer pages (Build progress) sit under "Behind the scenes".
- New `dashboard/lib/today.mjs` (briefing, stations, one-sentence profile status) with a test (23 tests now).
- Every old screen was rebuilt from scratch in the new design, with the same actions underneath: Check and approve,
  Ready to send, Conversations (people grouped by how far each conversation has got), a person page with a progress
  line and the reply box, the profile page (strength, next fixes, people, posts), What the machine did, Add a
  profile, and the sign-in page.
- Removed the old components (`Item`, `OutreachActions`, `OutreachOverview`, `OutreachCharts`, `Spark`,
  `OnboardForm`, `ui`, `FleetKpis`) and the old static preview page `docs/dashboard-preview.html`.
- New small components: `ReviewCard`, `SendCard`, `PersonActions`, `AddProfileForm`, `bits`, `act`, `SideNav`.

**Not verified:** scan, search, verify, send and reply-send have never run on real LinkedIn pages. The Claude
browser holds one LinkedIn account at a time, so the outreach task works for whoever is signed in.

### 2026-12-08

- Went live: Supabase database, Vercel dashboard, private GitHub repo. `.env.fleet` points at the live site.
- Auto-approve switch (owner-only) and a `settings` table. Server checks still run first.
- New pages: Add profile, Activity. Home page metrics and a profile score chart.
- New fleet actions: `record_event`, `pending_onboarding`, `onboarding_done`. New profile columns:
  `linkedin_url`, `bni_member`, `bni_url`, `chapter`, `onboarding`.
- Scheduled tasks for publishing, drafting, re-scoring and onboarding, with a Haiku/Sonnet model split.
- Dashboard is one URL with a left sidebar (Dashboard, Outreach inbox, Needs your OK, Ready to go out, Activity,
  Add profile, Profiles, and a "Connections & follows" dropdown). Home now shows outreach KPIs, the sends vs
  replies chart, account health and the funnel next to posts and reach. `/lead/<id>` shows one person: status
  badges, timeline, messages, replies and a plain-language next step. Outreach: follow, connect, reply and
  meeting (with date) are marked by hand from the Update status menu.
- Known issue: if one publish run misses a post, the next run publishes the oldest one and the queue stays one
  behind until a free run. Backlog is visible as approved posts with past slots.

### 2026-12-04

- `li-human` v2. `detect.py`, `humanize.py` and the scoring are unchanged, so the humanizer floors (70 for
  posts and profile rewrites, 60 for short messages) mean what they did.
- `slop.json` goes from 11 to 22 structural tells, all flag-only: split and "it's not X, it's Y" contrasts,
  "not merely X but Y", closers like "that's the real win", staged candor, arguing with no one, "turns out"
  reveals, chatbot residue, markdown bold, stacked hedges.
- New `li-human` guide: match the writer's voice sample first, a ranked rewrite table for each tell, a no-invention
  rule (no made-up memories, scenes or placeholders), a list of cases to leave alone, and a counted check
  before output. Drafts are never sent to outside detectors.
- Short messages are scored on invisible characters and stock words only, so a structural tell in an invite,
  DM, comment or reply never lowers its score. For those, fix every `humanize.py --report` flag by hand.
- Added `tests/samples/ai-post.txt` and `ai-post.v2.txt` for before and after scoring. On that one sample:
  raw 32.7, auto-fix only 69.0, v2 rewrite 77.6. It is a demonstration on one draft, not a benchmark.
- README, `plugin.json` and `li-fleet-onboard` now say `li-human` is v2 and the other ten core skills are
  unchanged.

### 2026-12-03

- Hard rule in `li-fleet-onboard`: every profile is optimised before anything else, including a brand new,
  blank or dummy one. Missing proof lowers the score and becomes a to-do; it never skips optimisation.
- Posts: the humanizer cleaner (`humanize.py --report`) is required on every post, comment and reply.
- Daily publishing: a scheduled task publishes one human-approved post per profile per day, then the profile
  is re-scored to see whether outreach has unlocked (score at least 70).
- A test profile was onboarded from a blank account, with its headline and About applied and four posts queued.

### 2026-12-02

- Plain-language dashboard, short-message humanizer scoring, role-based skills, automatic publishing of
  approved posts, Supabase support with row-level security, skill installer and launcher.

## License

MIT. Based on linkedin-agent-skill by Jake Schincariol.
