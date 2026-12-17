---
name: li-fleet-pool
description: >-
  Keep the shared prospect pool full for one sender: check the pool, top it up
  from public search, match no-link people to their LinkedIn profile, and (only
  when the owner switched it on for that sender) read the sender's own BNI
  connections and run a few BNI member searches within daily caps. Use when the
  user says "top up the pool", "fill the pool for <slug>", "link the unmatched
  people", or when a worker's run finds the pool low.
---

> **Before you write anything:** run `python fleet/fleet.py rules` and follow the house rules it prints. They are the owner's master instructions (edited in the dashboard, Settings) and beat anything below that conflicts with them.

# li-fleet-pool

The pool is every person waiting to be picked, shared by all senders. One person
exists once. This skill never connects, follows or messages anyone.

Follow the fleet rules in `li-fleet-onboard`. Use the browser profile of this sender
only. Passwords are never typed: if a page asks for a sign-in, stop, report
`needs_signin`, and let the owner sign in.

## Steps

1. **Check.**

   ```bash
   python fleet/fleet.py raw pool_check --file -      # {"slug":"<slug>"}
   ```

   Read `low`, `ready`, `need_roster`, `bni_read`, `bni_open_left`,
   `bni_search_left`, and `to_link` (people with no LinkedIn link yet).

2. **Link the unmatched.** For each row in `to_link` (at most 10), search LinkedIn
   for the name plus company (then name plus country). Open the best result and
   compare name, company and place with what we hold. Only a clear match counts.

   ```bash
   python fleet/fleet.py raw pool_link --file -   # {"slug","prospect_id","url"}
   ```

   No clear match: leave the row alone. It is never sent while it has no link.

3. **Top up from public search** when `low` is true: run `li-fleet-find` for this sender.

4. **BNI side, only if `bni_read` is true.** If it is false, skip this step and do
   not open BNI Connect at all.
   - Sign-in check: open the sender's own BNI page. A sign-in page means stop and report `needs_signin`.
   - Before every 5 profile opens, ask for budget; before each search, ask for one:

     ```bash
     python fleet/fleet.py raw bni_budget --file -   # {"slug","kind":"open"|"search","n":5}
     ```

     Use only the `granted` number. A 429 means today's cap is used: stop BNI.
   - Read at human pace (5 to 15 seconds between pages): the sender's own connections list,
     then a few member searches using the card's categories (for example B2B marketing,
     lead generation). Take only: name, company, category, chapter, city or country, and the public LinkedIn link if shown.
   - Submit what you read:

     ```bash
     python fleet/fleet.py raw pool_add --file -
     # {"slug","source":"bni_connection"|"bni_search","rows":[{"name","company","category","chapter","country","url"}]}
     ```

     The server drops anyone already in the pool.

5. **Roster alert.** If `need_roster` is true, do not try to fetch the BNI roster.
   Tell the owner to import a fresh BNI roster CSV on the People page.

6. **Report.**

   ```bash
   python fleet/fleet.py raw report_run --file -
   # {"slug","task":"pool","status":"ok","counts":{"linked":n,"added":n,"bni_opened":n}}
   ```

## Stop at once if

LinkedIn or BNI shows a warning, a verification step, a CAPTCHA or an unusual-activity
message. Report `failed` with the message and read nothing more that day.

## Never

- Never read BNI Connect when `bni_read` is false, or past a cap.
- Never copy a member's phone, email or anything beyond the fields above.
- Never message or connect from this skill.
