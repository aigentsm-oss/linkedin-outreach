---
name: li-fleet-orchestrate
description: >-
  The lead agent. Start each sender's worker run one at a time, 10 to 20 minutes
  apart, each in that sender's own browser profile, then hand over to the review
  agent. Use when the user says "run the fleet", "start all five", "run today's
  team", or from the scheduled task.
---

> **Before you write anything:** run `python fleet/fleet.py rules` and follow the house rules it prints. They are the owner's master instructions (edited in the dashboard, Settings) and beat anything below that conflicts with them.

# li-fleet-orchestrate

The lead agent does no browsing and no outreach. It only starts the workers and records that it did.

## Models

- Sender workers: Haiku 5.5 (`claude-haiku-5-5`), one per profile.
- Lead and review agents: Sonnet 5.5 (`claude-sonnet-5-5`).
- Orchestrator (the main session): Sonnet or Opus, the owner switches it.

This is a default for testing, not a rule. When starting a worker as a subagent, pass `model: "haiku"`.

## Steps

1. **List the senders.**

   ```bash
   python fleet/fleet.py raw team_status --file -     # {}
   ```

   Skip a sender whose state is `waiting` (card not approved) or `needs_signin` (the owner must sign in first).

2. **Start one worker at a time.** For each remaining sender, start a worker (one sub-agent) with this brief:
   "Run today's work for `<slug>` using only the browser tools of the `playwright-<slug>` MCP server (its own signed-in
   browser, set up by `scripts/browser-profiles.mjs`): `li-fleet-pool`, then
   `li-fleet-outreach`, then `li-fleet-inbox`. End with `report_run`. Touch no other sender."
   Wait 10 to 20 random minutes before starting the next. Never run two workers at the same minute.

3. **Report.**

   ```bash
   python fleet/fleet.py raw report_run --file -
   # {"agent":"orchestrator","task":"start","status":"ok","counts":{"started":n,"skipped":n}}
   ```

4. **Hand over** to `li-fleet-review` when the last worker has reported.

## Never

- Never open LinkedIn or BNI yourself. Never type a password. Never start a worker for a sender whose session needs sign-in.
- Never run more than one worker at a time unless the owner asked for it.
