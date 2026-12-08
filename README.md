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

**Claude drafts. You approve in the dashboard. You send and post by hand.**
Nothing here touches LinkedIn programmatically. That is deliberate: automating
LinkedIn violates its User Agreement, and with five accounts one bad pattern
would put all five at risk.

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

- `cd dashboard && npm test` runs 13 tests against an in-process Postgres
  (PGlite): URL dedupe, ownership, company rule, locks, caps, sequence timing,
  reply handling, post collision rules, prospect lookup, and the claim lease.
- The full stack was also driven over real HTTP locally: CSV import, both auth
  doors, pages, the humanizer floor, metrics and a reply stopping a sequence.
- **Not yet run against a real Supabase database or a deployed Vercel project.** The
  Supabase path (the `pg` driver, SSL handling, the pooler) has only been loaded,
  not exercised against a live database. The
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
skills/li-fleet-*/      the six fleet skills
fleet/fleet.py          the only client Claude uses (stdlib only)
db/schema.sql           Postgres schema
dashboard/              Next.js app for Vercel (API + UI)
tests/fleet.test.mjs    guard tests
templates/voice.md      core voice template, one filled copy per profile in the database
```

## Changelog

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
