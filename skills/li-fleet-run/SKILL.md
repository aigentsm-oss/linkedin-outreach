---
name: li-fleet-run
description: >-
  Run one outreach batch for one profile from the shared database: claim
  prospects no other profile can touch, write the invite notes with li-dm in
  that profile's voice, humanize them and queue them for approval. Use when the
  user says "run outreach for <profile>", "draft invites for <slug>", "next
  batch", or "work the list". Safe to run for all profiles at the same time in
  separate sessions.
---

> **Before you write anything:** run `python fleet/fleet.py rules` and follow the house rules it prints. They are the owner's master instructions (edited in the dashboard, Settings) and beat anything below that conflicts with them.

# li-fleet-run

One invocation = one profile = one batch of invite notes. Run it for five
profiles in five sessions at once: the database guarantees no person is
claimed twice and no company is split between profiles.

Follow the fleet rules in `li-fleet-onboard` (slug on every command, per-profile
context, never approve or send, stop on server refusals, no secrets in chat).
The invite and message craft is the core `li-dm` skill, unchanged.

## Input

A profile slug, and optionally a batch size (default 10, maximum 25, and never
more than the profile's remaining invites today). If no slug is given, ask which
profile. Never choose one yourself.

**Who the people are.** The sender is the profile you are running. The people being reached
are **5 different LinkedIn profiles per run, found through BNI**, already in the fleet
database: names the user gave from BNI Connect (max 5 per run), or the public-LinkedIn
BNI-members search from `li-bni-lookup`. For a BNI-sourced list use a batch of **5**.
Decide the hook by the sender's role in `~/.claude/linkedin/outreach.json`, not by name:
the "fellow BNI member" hook is only for a sender with `bni_connect_owner: true` or
`bni_member` not false. A LinkedIn-only sender (`bni_member: false`) never claims BNI
membership. If the database is empty, stop and send the user to `li-bni-lookup` and
`/li-fleet-onboard` step 1; never add people from anywhere else.

## Steps

1. **Load the profile.**

   ```bash
   python fleet/fleet.py context --slug <slug>
   ```

   Read `.fleet-work/<slug>/voice.md`. If `voice_empty` is true, or the profile is
   below its unlock score, stop and send the user to `/li-fleet-onboard`.

2. **Claim a batch.**

   ```bash
   python fleet/fleet.py claim --slug <slug> --n 10
   ```

   You get people nobody else holds, on a 30-minute lease. If the session dies or
   the Claude account is switched, the lease expires and they return to the pool;
   nobody is stranded and nobody is double-assigned. A refusal here (locked, cap
   reached) is final for today: report it.

3. **For each person, check there is a real reason to reach out.** `li-dm` says a
   message with no specific reason is what everyone else sends. Use the person's
   `hook` field. If it is empty or generic ("fits our ICP", "founder"), **skip
   them** and list them in the summary; do not invent a hook, a mutual connection
   or something you "noticed". The user may ask you to find a public reason with a
   web search of the person's company; if so, use only what the search actually
   shows and say where it came from. Never open LinkedIn to look.

4. **Write the invite note** exactly as `li-dm` specifies: one specific reference
   to them, one line on who the profile is, no ask, **200 characters or fewer
   including spaces** (count them), in this profile's voice. Different profiles
   writing to different people must not share phrasing. Do not reuse a sentence
   you wrote for another person in this batch.

5. **Humanize it** with the core `li-human` skill, using the tools in
   `skills/li-human`: run `humanize.py`, then rewrite any structural flags by
   hand. Save the final text to
   `.fleet-work/<slug>/drafts/<prospect_id>-invite.txt` (plain text, no BOM).

6. **Queue it.**

   ```bash
   python fleet/fleet.py queue-draft --slug <slug> --prospect <id> --kind invite --file <path>
   ```

   `fleet.py` scores the text itself with the real `detect.py`; do not pass a score.
   The server refuses em dashes and invisible characters, unfilled
   `{{placeholders}}`, anything over 200 characters, a score under 60, a prospect
   owned by another profile, and anyone not in the database. On a refusal, fix the
   text and retry at most twice, then move on and report it. A reply of
   `"duplicate": true` means it was already queued: not an error.

7. **Report.**

   ```
   OUTREACH BATCH  ·  asha  ·  10 claimed
   queued for approval:   7
   skipped (no hook):     2   Karan Mehta, Divya Nair
   refused by server:     1   Sam Paul  (score 55, rewritten twice)
   invites left today:    13 / 20
   next: approve at <dashboard>/approvals, then send by hand from the To send page
   ```

## Never

- Never send, connect, message or open LinkedIn for the user.
- Never claim for a profile the user did not name, and never draft for a person
  claimed by another profile.
- Never write a message for someone you skipped for lack of a hook.
- Never raise a cap, work around a lock, or re-queue a rejected draft unchanged.
