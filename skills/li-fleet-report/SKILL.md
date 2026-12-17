---
name: li-fleet-report
description: >-
  Report where the whole fleet stands and resume cleanly after switching Claude
  accounts or sessions. Use when the user says "fleet status", "how far have we
  got", "what is left", "report", "resume", "I switched accounts", "where did we
  stop", or at the start of any new session.
---

> **Before you write anything:** run `python fleet/fleet.py rules` and follow the house rules it prints. They are the owner's master instructions (edited in the dashboard, Settings) and beat anything below that conflicts with them.

# li-fleet-report

The fleet's state lives in the database and its instructions live in the git
repo, not in any Claude account. So a new session, or a different Claude account
with the same two environment variables, can pick up exactly where the last one
stopped. This skill reads that state and says what it means.

Follow the fleet rules in `li-fleet-onboard`. This skill only reads.

## Steps

1. **Check the connection and the overlap counters.**

   ```bash
   python fleet/fleet.py ping
   ```

   If `FLEET_API_URL` or `FLEET_TOKEN` is not set (typical right after switching
   accounts), tell the user to set those two variables as in `README.md`,
   then retry. Nothing else about the old account is needed.

2. **Read the whole fleet, then each profile.**

   ```bash
   python fleet/fleet.py status
   python fleet/fleet.py status --slug <slug>
   ```

3. **Report in plain language, per profile:**
   - profile score and whether outreach is unlocked
   - prospects owned, invites used today against the cap, sent, replies
   - posts pending approval, approved and waiting to be posted, published
   - anything waiting on the human: approvals, items to send, rewrites to apply

4. **Say what to do next, in order.** Typical:
   1. profiles still locked: finish `/li-fleet-onboard` for them
   2. items waiting for approval or sending are the human's step, in the dashboard
   3. `/li-fleet-followup <slug>` for anyone with due messages
   4. `/li-fleet-run <slug>` for profiles with invites left today
   5. `/li-fleet-posts <slug>` for any profile with fewer than its weekly target

5. **Resuming after an interrupted session.** `open_prospects` in a profile's
   status lists people claimed or drafted. A claim older than 30 minutes with no
   draft has already returned to the pool; nothing needs fixing. People marked
   `drafted` are waiting for approval. Just run the next command above: every
   write is safe to repeat, and a repeated draft returns `"duplicate": true`.

6. **Overlap check.** The three counters (`prospects_with_multiple_profiles`,
   `drafts_by_non_owner`, `companies_split_across_profiles`) must all be 0. If
   any is not, say so loudly and stop all outreach; that is a bug to investigate,
   not something to work around.

## Never

- Never change anything from this skill. It reports.
- Never present counts as done work: "queued" is not "sent". Only items the human
  marked sent or posted count as done.
- Never hide a non-zero overlap counter.
