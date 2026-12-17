---
name: li-fleet-outreach
description: >-
  Run today's outreach for the one sender who is signed in: claim the daily 5,
  verify each person on their real profile, write the industry-angle message,
  then follow and send only what is due. Use when the user says "run outreach",
  "work today's list for <slug>", or when the scheduled outreach task fires.
---

> **Before you write anything:** run `python fleet/fleet.py rules` and follow the house rules it prints. They are the owner's master instructions (edited in the dashboard, Settings) and beat anything below that conflicts with them.

# li-fleet-outreach

This is the autonomous daily run. The owner asked for it in plain words: send a
connection request to each person only after their name matches, 5 people a day per
sender, different senders at different times, and the first message must speak to
the person's own field. It supersedes the "never send" line in `li-fleet-onboard`
rule 3 for this skill only. Every other rule there still holds.

The built-in browser holds **one LinkedIn account at a time**. This run works for
the sender who is signed in right now and nobody else.

## Gate (stop here if any line fails)

1. Open `linkedin.com/in/me/`. Find the matching sender with
   `python fleet/fleet.py raw profile_get --file -` (stdin `{"slug":"<slug>"}`):
   name, "Edit intro", and slug must match `linkedin_url`. No match or nobody
   signed in: record `record_event` kind `task_failed`, note "waiting for sign-in
   as <name>", and stop. Never use another account.
2. `python fleet/fleet.py context --slug <slug>`: score at or above the unlock,
   voice not empty. Otherwise print "outreach locked" and stop.
3. The strategy card must be `approved`. Otherwise stop and say so.

## Steps

1. **Today's 5.** `python fleet/fleet.py raw claim_daily --file -` with
   `{"slug":"<slug>"}`. "already claimed" is fine: continue with what is held.
   If fewer than 5 came back, run `li-fleet-find` for this sender first, then claim again.

2. **Verify every claimed person on their real profile.** Open `url` in the browser.
   Read the name and current company shown. Then:

   ```bash
   python fleet/fleet.py raw verify_match --file -
   ```

   with `{"slug","prospect_id","seen_name","seen_company"}`. A mismatch stops that
   person for good: do nothing else with them. A match unlocks the next steps.

3. **Write the first message** for each matched person without a draft. Use
   `strategy.angle_map[<their industry>]` from the sender's card as the substance:
   name that industry's problem in your own words, one specific reference to them
   (from their `hook`), one line on who the sender is, no ask, 200 characters or
   fewer for the invite note. Follow `li-dm`, humanize with `li-human`, then
   `fleet.py queue-draft --kind invite`. The server refuses a note that does not
   carry the angle. Never use a BNI hook unless the sender is a BNI member and
   the person came from BNI.

4. **Send times.** After drafts are approved (auto-approve may do it), run
   `fleet.py raw assign_send_times --file -` with `{"slug":"<slug>"}`. Each draft
   gets a random time in the person's local business hours, 7 minutes or more from
   any other sender's.

5. **Send what is due.** `fleet.py raw due_to_send --file -`. For each row in `due`
   (at most 3 per run, 40 to 120 seconds between actions): open the profile, confirm
   the name again, then Connect with the note (More, then Connect, if needed; Follow
   only if Connect is not offered). Record it:

   ```bash
   python fleet/fleet.py raw record_outreach --file -
   ```

   with `{"slug","prospect_id","event":"invite_sent"}` (and `"followed"` if you
   followed). The server refuses either event without a verified match.

6. **Acceptances, follow-ups, replies.** Open My Network, Sent invitations, or the
   person's profile. Newly connected: record `{"event":"connected"}`. Then handle
   `fleet.py due --slug <slug>` as in `li-fleet-followup`: write, humanize, queue,
   assign send times, and send only when due. A reply from a prospect: run
   `fleet.py reply --prospect <id> --note "<one line>" --text "<their message, word for word>"`;
   do **not** write an answer. A meeting agreed: record
   `{"event":"meeting","at":"<ISO time with offset>"}`.

6b. **Send the owner's replies.** `fleet.py raw due_replies --file -` with
   `{"slug":"<slug>"}` lists replies the owner wrote and saved. For each one: open
   that person's conversation, confirm the name at the top matches `name`, paste
   `body` exactly as written (no edits, no additions), read it back, send once. Then
   `fleet.py raw reply_sent --file -` with `{"slug","id"}`. If anything fails (wrong
   thread, send button missing, warning), do not retry: `fleet.py raw reply_failed`
   with `{"slug","id","note":"<what happened>"}`. The owner sees it in Notifications.

7. **Record the run.** `record_event` kind `outreach_run`, note: claimed N,
   verified N, mismatched N, invites N, connected N, replies N.

## Hard rules

- Never type or store a password or code. If LinkedIn shows a login wall,
  checkpoint, CAPTCHA, verification or any restriction warning: stop immediately,
  contact no one else, record kind `outreach_blocked`.
- Never contact anyone not in the fleet database, or who has replied or been stopped.
- Never send anything that was not queued and approved through the fleet.
- Never like, comment, post, endorse, InMail or attach files.
- Never invent a mutual connection, a client or something you "noticed".
