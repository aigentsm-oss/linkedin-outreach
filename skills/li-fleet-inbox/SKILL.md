---
name: li-fleet-inbox
description: >-
  Triage the messages one profile received, match replies to the database so the
  sequence stops, and draft the replies worth sending, using li-inbox. Use when
  the user pastes a profile's LinkedIn messages or says "they replied", "triage
  <profile>'s inbox", "handle replies for <slug>", or "stop messaging <person>".
---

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
   python fleet/fleet.py reply --prospect <id> --note "<one line>"
   ```

   This marks them replied and cancels every unsent follow-up for them. It cannot
   be undone from here. A person who says "not interested" or "stop" gets the same
   call, plus a short, warm, final decline reply and nothing after it.

5. **Draft the replies** for the buckets that get one, exactly as `li-inbox`
   says (LEAD answered in full for free, RECRUITER three questions or one line,
   ASK done or declined cleanly), in this profile's voice, humanized with
   `li-human`. Queue each as a reply:

   ```bash
   python fleet/fleet.py queue-comment --slug <slug> --kind reply --author "<name>" --file <reply.txt>
   ```

6. **Report** counts per bucket, who was marked replied, which replies are queued
   for approval, and which messages were SPAM with no reply.

## Never

- Never reply to or contact anyone outside the database as outreach. Inbound
  messages from strangers may be answered, but they are not added to the list.
- Never send a reply. The human approves it and sends it by hand.
- Never keep a sequence running after a reply.
