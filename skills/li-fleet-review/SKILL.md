---
name: li-fleet-review
description: >-
  The review agent. After the workers have run, read every sender's report and
  the pool, flag what needs the owner (failed runs, sign-in needed, no run, low
  pool, roster needed) and record one summary. Use when the user says "review the
  fleet", "how did the team do", or after li-fleet-orchestrate.
---

> **Before you write anything:** run `python fleet/fleet.py rules` and follow the house rules it prints. They are the owner's master instructions (edited in the dashboard, Settings) and beat anything below that conflicts with them.

# li-fleet-review

Read only. It changes nothing except its own report.

## Steps

1. **Read the team.**

   ```bash
   python fleet/fleet.py raw team_status --file -     # {}
   ```

2. **Check each sender**: state `failed`, `needs_signin`, `stale` or `idle` needs the owner. `waiting` means the strategy card is not approved.

3. **Check the pool**: `pool.low` or `pool.need_roster` needs the owner.

4. **Report.**

   ```bash
   python fleet/fleet.py raw report_run --file -
   # {"agent":"review","task":"daily","status":"ok"|"failed","counts":{"senders_ok":n,"needs_owner":n},"error":"<one line>"}
   ```

   Use `failed` with a one-line `error` naming who needs what ("Asha: sign in to LinkedIn"). The dashboard shows it on the Team page.

## Never

- Never fix a problem yourself: no sign-ins, no retries, no outreach.
