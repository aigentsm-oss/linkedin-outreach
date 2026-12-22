---
name: li-fleet-onboard
description: >-
  Set up the LinkedIn fleet and onboard each profile: ask for the outreach
  database, load it, then for every profile collect its voice, score and rewrite
  its LinkedIn profile, and unlock outreach. Use first, and whenever a new
  profile is added. Use when the user says "set up the fleet", "onboard a
  profile", "add another LinkedIn profile", "here is my database", "import my
  list", or "optimise this profile before outreach".
---

> **Before you write anything:** run `python fleet/fleet.py rules` and follow the house rules it prints. They are the owner's master instructions (edited in the dashboard, Settings) and beat anything below that conflicts with them.

# li-fleet-onboard

The fleet runs 5 or more LinkedIn profiles at once from one database. This skill
is the front door. It asks for the outreach database, then walks each profile
through voice, profile optimisation and unlock. Nothing is sent or posted by
any fleet skill: Claude drafts, the human approves in the dashboard, the human
sends.

The core skills (`li-profile`, `li-post`, `li-dm`, `li-human` and the rest) are
reused here (`li-human` is v2: same scripts and scoring, extended guide and lexicon). This skill only decides who they run for and
where the results go.

## Roles in this project (read first)

Roles are decided by **data, never by a person's name**. Read the sender entries in
`~/.claude/linkedin/outreach.json` (and the profile in the fleet) and apply these rules:

- **A fleet profile is a sender**: a LinkedIn account that Claude optimises and that
  sends outreach. Onboarding is **one sender at a time**.
- **The BNI account holder** is the sender with `bni_connect_owner: true` (channel
  `bni+linkedin`). Their own LinkedIn profile is what gets onboarded first. The BNI
  "fellow member" hook is valid only for a sender who is a BNI member.
- **A LinkedIn-only sender** has `channel: linkedin` or `bni_member: false`. Never claim
  BNI membership, a chapter or a one-to-one for them, and never use the BNI Connect
  account (it belongs to the holder).
- **A test bed** is a sender with `status: testing`. It is the profile used to try the
  optimisation step (read, score, rewrite headline and About, apply, verify). Edits there
  are authorised; do the same step on the other senders only when asked.
- **The outreach targets are different people, 5 per run, found through BNI**: names the
  user gives from BNI Connect (maximum 5 per run), or the public-LinkedIn BNI-members
  search in `li-bni-lookup`. They are prospects, not senders. Never bulk-copy BNI Connect
  or open its member directory.
- **Testing phase:** while senders are marked `status: testing`, the user is using their
  own LinkedIn accounts. Treat every edit as real, keep the limits strict, and use the
  built-in browser, never Chrome.
- If a sender has no entry in `outreach.json`, ask the user which role it has instead of
  guessing.

## Fleet rules (every `li-fleet-*` skill follows these)

1. **One profile at a time, by slug.** Every command carries `--slug`. Never
   touch another profile's prospects, posts or voice.
2. **The core skills read `~/.claude/linkedin/` for voice and history. In the
   fleet they must not.** Run `python fleet/fleet.py context --slug <slug>`,
   then read `.fleet-work/<slug>/voice.md` and `recent-posts.md` wherever a core
   skill says to read `voice.md` or `log.md`. Never read or write the global
   folder. The database is the log.
3. **Claude never sends, messages, connects or comments on other people's posts.**
   Outreach, comments and replies are drafts that are queued; the human approves them
   in the dashboard and sends them by hand. That is what keeps five accounts alive.
   **Two exceptions, both only with the user signed in as that profile in the
   built-in browser:** (a) step 2c: Claude reads the profile's own page once and edits
   only its **headline and About**; (b) `/li-fleet-posts` step 10: Claude **publishes
   posts the human approved in the dashboard**, one per run, no per-day limit,
   plus that post's own first comment. No scraping of other people's pages, no
   searches, no other fields, and never an invite, message or connection request.
4. **If `fleet.py` returns an error, report it and stop that item.** The server
   enforces the rules (ownership, caps, themes, humanizer floor). Do not look
   for a way around a refusal.
5. **Secrets stay out of chat.** `FLEET_API_URL` and `FLEET_TOKEN` are
   environment variables. If they are missing, tell the user which two
   variables to set and where they come from (`README.md`). Never ask them
   to paste the token here.
6. Nothing is invented: no metrics, clients, mutual connections or outcomes. A
   needed number that is not known becomes a question to the user.
7. **Hard rule: every profile is optimised before anything else, including a brand
   new, blank or dummy one.** A blank profile is never skipped, never "waits for
   facts", and never goes to outreach unscored. Write the headline and About from
   whatever is honestly known (the account's name, location, stated role, the
   offer the user named) with no invented results, apply them, and score. Missing
   proof lowers the score and is listed as a to-do; it is not a reason to stop.
   Outreach stays locked until the score is at least `outreach_unlock`.
8. **Message style: mostly lowercase (owner's rule, every profile).** Connection
   notes, first messages, follow-ups and comments are written in lowercase, with
   one or two capitalised words or sentences at most. This overrides "match the
   writer's casing" in `li-dm`. Posts keep normal capitalisation, with an
   occasional capital for emphasis. Spelling stays correct: never add deliberate
   misspellings. The owner writes every reply to a prospect; the machine never does.

## Step 0: check the connection

```bash
python fleet/fleet.py ping
```

Expect `"ok": true` and three zero overlap counters. If it fails, fix that first
(see rule 5). If the database is empty, say so: this is a fresh fleet.

## Step 1: ask for the outreach database

Ask this once, plainly, before anything else:

> Please give me your outreach database: the file path to a CSV or Excel file.
> Every person who may ever be contacted must be in it. Anyone outside it will
> never be messaged. It needs a LinkedIn profile URL column. Name, company, job
> title and a "hook" column (the specific reason to reach out to that person,
> like a post they wrote) make the messages much better. Do you have one?

- **CSV:** use it directly.
- **XLSX:** convert the first sheet to CSV first (the `xlsx` skill, or ask the
  user to export CSV). Do not guess at merged cells; show the columns found.
- Import:

  ```bash
  python fleet/fleet.py import-csv "<path>" --source "<short list name>"
  ```

- Read the result back honestly: received, inserted, duplicates in the file,
  already in the database, invalid URLs. Show which columns were mapped to URL,
  name, company, role and hook, and list any columns that were kept as extra
  data.
- **No hook column?** Say what that means: `/li-fleet-run` skips anyone without a
  specific reason to reach out, because `li-dm` forbids a message with no reason.
  Offer to re-export with a hook column. Import ignores people already loaded, so
  hooks should be right the first time.
- More files can be imported later. The same person in two files is stored once.

## Step 2: onboard each profile

Run this loop for every profile, one at a time. Ask how many profiles and their
names up front, then do them in order.

### 2a. Identity (one batched question)

- Full name as it appears on LinkedIn, and a short slug (`asha`, `ravi`).
- What this person sells, and to whom (be specific).
- **3 or 4 themes they want to be known for.** These are owned by this profile
  alone. Posts may only use them, and no other profile may post the same theme
  within 14 days. If `profile_upsert` returns a warning that another profile
  owns a theme, resolve it now: change one of the two.
- Timezone of their audience (for posting slots).
- Optional: daily invite cap (default and maximum 20), weekly post target
  (default 4).

```bash
python fleet/fleet.py raw profile_upsert --file <payload.json>
```

Payload: `{"slug","name","sells","audience","themes":[...],"timezone"}`.

### 2b. Voice

Use the core `templates/voice.md`. Ask for **three of this person's own past
posts** and write their `voice.md` from those (as the core README says). If they
have no posts yet, fill the template from a short interview and flag that the
voice is thin. Save it:

```bash
python fleet/fleet.py voice-set --slug <slug> --name "<Full Name>" --file voice.md
```

Never reuse one profile's voice for another. Five voices must not sound alike.

### 2c. Optimise the profile

This step runs by itself once the user has signed in. It reads this profile's own
page, scores it, rewrites the headline and About, applies them, and re-scores.
Use the **built-in browser** (the `mcp__Claude_Browser__*` tools), never Chrome.
The user running `/li-fleet-onboard` is the authorisation for the headline and About
edits below, and for nothing else.

**A. Get into the right account.** Ask the user to sign in to LinkedIn as this
profile in the built-in browser (Claude cannot type passwords or codes; a Google
sign-in popup must be closed before pages can be read). Then open
`linkedin.com/in/me/` and confirm all three: the name matches this profile, the
page has an "Edit intro" control, and the URL slug is the one for this profile. If
it is any other account, **stop and say so**. Never edit while signed in as
someone else, and never use an account listed under `accounts_not_to_use`.

**B. Read it once, read-only, and write everything down.** From that one signed-in
view capture the whole profile, not just the parts being rewritten: top card
(headline, location, followers, banner, photo, custom URL), About, Featured (the
items), Activity (`/recent-activity/all/`: every post, comment and repost with its
age, and whether he wrote any of it himself), Experience, Projects, Education,
Licenses and certifications, Skills (`/details/skills/`), Languages, Interests, and
whether recommendations exist. Scroll the page so lazy sections load, and read with
`get_page_text` and small `javascript_exec` reads of `main section` text; click
nothing. If a fact in the user's notes disagrees with the page, **the page wins**:
dates ending in the past (for example a degree that ended) must not be written as
current.

**Save a snapshot** before scoring: `~/.claude/linkedin/profile-<slug>/snapshot-<date>.md`
and a copy at `.fleet-work/<slug>/snapshot.md`. Put in it what was seen, the live
headline and About, the activity pattern, and a "facts to resolve" list for anything
that disagrees (for example two different numbers for the same thing). Later skills
read this file; they must not ask the user for anything it already contains.

**Then write the voice.** Build `voice.md` from the snapshot and save it with
`fleet.py voice-set`. If the person has authored posts, write the voice from them. If
there are none (activity is only reposts), build it from the About, roles, projects and
what they repost, mark it `STATUS: THIN` at the top, state that the "What I sound like"
part is inferred, and list in "Proof I can use" only facts verified on the page. Also
propose 3 or 4 themes from the snapshot for the user to confirm; do not save themes
the user has not confirmed.

**C. Score and rewrite.**
1. Run the core `li-profile` skill: score out of 100 against
   `skills/li-profile/rubric.json`. Score **all 12 parts**: open the top card (screenshot
   the banner and photo), Featured, Experience, Skills, Recommendations and Activity first.
   A part that is empty on the page scores 0 and says so. Never leave a part out of the
   breakdown: a missing part counts as 0 and drags a good profile down unfairly.
2. Write rewrites for **headline**, **about**, **experience** (the current role's description only)
   and **banner** (one line of up to 90 characters, the offer plus how to reach them), fix-first. The goal of
   every one: a stranger in the profile's `audience` understands in seconds what this person can do for
   them and wants to connect. The profile's `sells` and `audience` set the direction, even when the page
   still describes an older job or field: lead with the current offer and use older work only as proof.
   If the page lacks a new company or role the owner mentions, say so and ask; never add a position,
   employer or job title. Put ideas for Featured, Skills, photo, recommendations and contact in the
   breakdown notes (the owner does those by hand). Use facts from the page
   (projects, tools, real numbers). Never invent a number or claim. If a needed
   number is unknown, drop the line; never leave a `{{placeholder}}`.
3. Run every rewrite through `li-human`. `fleet.py score` runs the real detector.
   Headlines can score at most 62; the About needs 70 or more. Fix the weakest
   check (usually sentence-length variety) and re-score.
4. Record the score and the rewrites in the fleet:

   ```bash
   python fleet/fleet.py raw audit_record --file <payload.json>
   ```

   Payload: `{"slug","score","breakdown":{...},"versions":[{"section","before","after","humanizer_score"}]}`.
   Every version needs a real `humanizer_score`.

**D. Apply the approved rewrites (headline, About, current experience description, banner: the only fields Claude edits).**
Apply only the items you were given. For **experience**: open the current role's edit dialog, change the
Description only (never title, employer, dates or location), make sure "Notify network" is OFF, type,
read back, save. For **banner**: in a new blank browser tab sized 1584x396, draw the approved line with
`browser_evaluate` (large plain type on a dark solid background, kept clear of the lower left where the
photo sits), screenshot it to `.fleet-work/<slug>/banner.png`, save a screenshot of the old banner first, then upload the new one through the profile's banner edit control and check it shows.
1. **Back up first:** save the current headline and About to
   `~/.claude/linkedin/profile-<slug>/backup-*-before-<date>.txt`.
2. Headline: open `linkedin.com/in/<slug>/edit/intro/`. The Headline field is a
   `contenteditable` textbox (`aria-label="Headline"`). Select its contents, type the
   new text, then **read it back and require an exact match** before saving.
3. About: get the real edit link from the page (`a[aria-label="Edit about"]`, an
   `/edit/forms/summary/new/` URL; `/edit/about/` redirects and does nothing). The About
   box is a `contenteditable` textbox (`aria-label="About"`). **Select all, press
   Backspace, confirm it is empty, then type.** Typing over a selection has been seen to
   append instead of replace. After typing, compare with whitespace collapsed
   (the editor shows each list line as its own paragraph) and require identical words
   and the expected length before saving. If it does not match, do not save: clear and
   retype.
4. Click Save. The dialog grows when text wraps, so **take a screenshot and aim at the
   Save button's actual position**; a stale position can hit another field (the
   Country box opened once). Confirm the editor closed.
5. **Read the live profile page back** and check the saved headline and About.
6. Touch nothing else: not the name fields, location, Featured, photo, job titles,
   employers, dates, skills, "Open to work", or the notify-network option. Do not click
   any prompt that would announce the change to the user's network.

**E. Re-score and report.** Record the new score with `audit_record`. Show: the score
table, what was applied, what is still missing, and the backup file names. Say what
the remaining points need that a rewrite cannot create (weekly posting, a current-role
line, a custom URL, Featured items, endorsed skills, recommendations).

**Outreach stays locked until the score reaches the unlock threshold (default 70).**
The server refuses claims and outreach drafts below it. Posting is not locked. A
profile that is not ready should post and improve first, not message strangers.

**One LinkedIn login at a time.** The built-in browser holds one account. For several
profiles, finish one fully, then ask the user to sign in as the next.

### 2d. Optional first content

Offer to run `/li-fleet-posts` for this profile now so the first week is
waiting in the dashboard.

## Step 3: show the user where things are

End with a short summary and the next commands:

```
FLEET READY
database:   <n> people loaded from <list>  (<d> duplicates dropped, <i> invalid)
profiles:   asha 78 unlocked · ravi 64 LOCKED (needs 70) · ...
next:       /li-fleet-run <slug>        outreach batch (unlocked profiles only)
            /li-fleet-posts <slug>      this week's posts and comments
            approve everything at <dashboard URL>/approvals
```

## Never

- Never import a list the user did not give you, and never add people from
  anywhere else (a web search, a scrape, a guess). The database is the user's.
- Never message, connect with or comment on anyone outside the database.
- Never lower the unlock threshold or the invite cap to get a profile moving.
- Never copy one profile's themes, voice or drafts to another.
