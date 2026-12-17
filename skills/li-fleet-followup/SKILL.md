---
name: li-fleet-followup
description: >-
  Write the messages that are due for one profile: the first DM after someone
  accepts, then the +4 day and +10 day follow-ups, using li-dm. Use when the
  user says "what is due", "write the follow-ups for <profile>", "they accepted",
  "first message to my new connections", or at the start of each working day.
---

> **Before you write anything:** run `python fleet/fleet.py rules` and follow the house rules it prints. They are the owner's master instructions (edited in the dashboard, Settings) and beat anything below that conflicts with them.

# li-fleet-followup

The sequence per person is fixed by the core `li-dm` skill: invite note, first
message after they accept, a follow-up at +4 days, and a close-the-loop message
at +10 days. Then stop. The database tracks the clock and refuses early or extra
messages, so this skill only writes what is genuinely due.

Follow the fleet rules in `li-fleet-onboard`.

## Steps

1. **Load the profile and see what is due.**

   ```bash
   python fleet/fleet.py context --slug <slug>
   python fleet/fleet.py due --slug <slug>
   ```

   Each row has the person, the `next_kind` (`dm1`, `fu1` or `fu2`), when it fell
   due, and `last_message`, the text that was sent before. A person appears for
   `dm1` only after the human marked them **accepted** in the dashboard. People
   who replied or were stopped never appear.

2. **If nothing is due, say so and stop.** Do not write extras.

3. **Write each message as `li-dm` specifies**, in this profile's voice:
   - **dm1:** 2 to 4 sentences. Reference the specific thing from the invite note
     (`last_message`). Give something before asking: a number, a template, a name,
     an answer. One small ask. No calendar link.
   - **fu1 (+4 days):** add something new. Never "just bumping this" or "following
     up on my last message". If there is genuinely nothing new, skip this person
     and say so; no new thing means no follow-up.
   - **fu2 (+10 days):** close the loop. Say you will stop, and mean it.

   Do not invent news about the person or their company. Use only what is in the
   database row, `last_message`, or what the user tells you.

4. **Humanize** each one with `li-human`; save to
   `.fleet-work/<slug>/drafts/<prospect_id>-<kind>.txt`.

5. **Queue.**

   ```bash
   python fleet/fleet.py queue-draft --slug <slug> --prospect <id> --kind <dm1|fu1|fu2> --file <path>
   ```

   Refusals are the clock and the rules talking (`not due until...`, `needs the
   invite accepted`, `prospect is replied`). Report them; do not retry.

6. **Report** how many of each kind were queued, who was skipped and why, and
   remind the user to approve and then send by hand.

## Never

- Never send anything, and never write a fourth message to anyone.
- Never write a follow-up that restates the previous message.
- Never touch a person owned by another profile.
