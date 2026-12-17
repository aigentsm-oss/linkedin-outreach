---
name: li-fleet-inbox
description: >-
  Triage the messages one profile received, match replies to the database so the
  sequence stops, and draft the replies worth sending, using li-inbox. Use when
  the user pastes a profile's LinkedIn messages or says "they replied", "triage
  <profile>'s inbox", "handle replies for <slug>", or "stop messaging <person>".
---

> **Before you write anything:** run `python fleet/fleet.py rules` and follow the house rules it prints. They are the owner's master instructions (edited in the dashboard, Settings) and beat anything below that conflicts with them.

# li-fleet-inbox

When a prospect replies, every pending message to them must stop immediately,
and the reply deserves a real answer. This skill does both for one profile. It
reuses the core `li-inbox` skill unchanged.

Follow the fleet rules in `li-fleet-onboard`. The user pastes the messages; do
not log in to LinkedIn or read the inbox with a browser tool.

## Steps

1. **Load the profile.**

   ```bash
   python fleet/fleet.py context --slug <slug>
   ```

2. **Triage with `li-inbox`.** Sort the pasted messages into LEAD, RECRUITER,
   PEER, ASK and SPAM, counts first, and say which tell gave away any automated
   sequence.

3. **Match every real reply to the database.** For each person who answered one
   of this profile's outreach messages:

   ```bash
   python fleet/fleet.py find --slug <slug> "<name or company>"
   ```

   Only this profile's own prospects are searched. If several match, ask the user
   which; if none match, the person is not one of this profile's prospects, so
   treat the message as a normal inbound and do not add them to anything.

4. **Stop the sequence.**

   ```bash
   python fleet/fleet.py reply --prospect <id> --note "<one line>" --text "<the prospect's message, word for word>"
   ```

   This marks them replied, cancels every unsent follow-up for them, and puts their
   message in the owner's reply box on the dashboard. It cannot be undone from here.

5. **Answering is `li-fleet-reply`, not this skill.** The owner picks the reply writer in
   Settings: Off (the owner writes every reply), Draft (the machine writes it, the owner
   reads and sends it) or Auto (it writes and the saved reply goes out; a "no" or a
   meeting ask always waits for the owner). Sending stays in `li-fleet-outreach` step 6b.
   Say what bucket each reply is in (LEAD, RECRUITER, PEER, ASK) so the owner sees what
   matters first.

6. **Report** counts per bucket, who was marked replied and is now waiting for the
   owner, and which messages were SPAM with no reply.

## Never

- Never reply to or contact anyone outside the database as outreach.
- Never send a reply yourself. Only a saved reply is sent, by the sender worker, and only as the Settings say.
- Never keep a sequence running after a reply.
