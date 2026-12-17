---
name: li-fleet-reply
description: >-
  Write the answer to one prospect's reply, in the sender's own voice, and save it
  for the dashboard. Use when the watcher says a prospect replied and the reply
  writer is on, or when the owner says "answer <person>'s reply for <slug>".
---

> **Before you write anything:** run `python fleet/fleet.py rules` and follow the house rules it prints. They are the owner's master instructions (edited in the dashboard, Settings) and beat anything below that conflicts with them.

# li-fleet-reply

One prospect wrote back. You write the answer as the profile owner would, and save it.
The dashboard decides what happens next: in Draft mode the owner reads and sends it; in
Auto mode it goes out by itself, except when the person said no or asked for a meeting.

## Steps

1. **Load the profile voice.**

   ```bash
   python fleet/fleet.py context --slug <slug>
   ```

   Read `.fleet-work/<slug>/voice.md`. Write in that voice, nothing else.

2. **Read the message** the watcher gave you (the prospect's words, their name and
   company). Work out what they actually asked or said: a question, interest, a
   brush-off, a thank-you.

3. **Write the answer.**
   - Answer what they said first. One clear next step at most (a question back, or an offer).
   - 2 to 5 short sentences. Plain words. No pitch dump, no list, no sign-off block.
   - Use only facts from the voice card or the message. Never invent prices, results,
     names, dates or promises.
   - Do not agree a meeting time. If they want to talk, say a link will follow.
   - A "no" or "stop": one short, polite line, no push.
   - Humanize it with `li-human` (`python skills/li-human/humanize.py <file> --report`)
     and fix any structural flag by hand.

4. **Save it.** Write `{"slug":"<slug>","id":<reply id>,"body":"<the answer>"}` to
   `.fleet-work/<slug>/reply-<id>.json` and run:

   ```bash
   python fleet/fleet.py raw reply_draft --file .fleet-work/<slug>/reply-<id>.json
   ```

   If it replies with an error, fix the text and run it again. Then stop.

## Never

- Never send anything yourself, and never open LinkedIn. You only save the text.
- Never answer a person outside the reply you were given.
- Never add typos or misspellings on purpose.
