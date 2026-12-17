---
name: li-fleet-find
description: >-
  Find new prospects for one sender by searching LinkedIn from that sender's
  approved strategy card, in any country, and add only people with a real hook
  to the database. Use when the user says "find prospects for <slug>", "search
  LinkedIn for <slug>", "fill today's list", or when a sender has no new
  prospects left.
---

> **Before you write anything:** run `python fleet/fleet.py rules` and follow the house rules it prints. They are the owner's master instructions (edited in the dashboard, Settings) and beat anything below that conflicts with them.

# li-fleet-find

The sender's approved strategy card says which industries to reach (gap
categories) and why (the angle for each). This skill turns that into LinkedIn
searches, reads the result pages, and queues candidates. It does not start from a
CSV, and it is not limited to India. It never connects, follows or messages.

Follow the fleet rules in `li-fleet-onboard`. Use the built-in browser
(`mcp__Claude_Browser__*`), signed in as this sender. Passwords are never typed.

## Steps

1. **Load the sender and the card.**

   ```bash
   python fleet/fleet.py context --slug <slug>
   python fleet/fleet.py raw profile_get --file -      # stdin {"slug":"<slug>"}
   ```

   The card must be `approved`. If not, stop and tell the user to approve it on
   the dashboard (Connect accounts, Strategy card). Never write your own categories.

2. **Check the account.** Open `linkedin.com/in/me/` and confirm the right sender
   is signed in (name, "Edit intro", slug). Anything else: stop.

3. **Pick today's categories.** From `gap_categories`, pick 2 to 3. Include one the
   sender's network lacks most. Spread across countries: use the sender's
   `wants` and the card's angles to choose roles (for example "clinic manager",
   "operations head") and 2 to 3 countries per search. Do not limit to the
   sender's home country.

4. **Search, read-only.** Build a LinkedIn people search per category and country.
   Wait 5 to 15 seconds between page loads. Read result cards only: name, headline,
   company, location, profile link, and any recent-activity line. Do not open
   profiles from here, do not click Connect, Follow or Message. **At most 25
   profiles read per sender per day**; the server enforces it.

5. **Write a hook for each candidate** from what the result card shows: a specific
   line (their headline, a post they made, a role change). No hook, no row. Never
   invent a mutual connection or something you "noticed".

6. **Submit.**

   ```bash
   python fleet/fleet.py raw find_candidates --file payload.json
   ```

   Payload: `{"slug","search":"<the search text>","rows":[{"url","name","company","role","hook","country","industry"}]}`.
   `industry` must be one of the card's gap categories or wants. The server
   skips rows with no hook or an off-strategy industry, and refuses past the daily cap.

7. **Report**: read, added, already known, skipped for no hook, skipped off
   strategy, and the countries covered. Then `fleet.py raw record_event`
   kind `task_run`, and `fleet.py raw report_run` with
   `{"slug","task":"find","status":"ok","counts":{"read":n,"added":n}}` (status `failed` with an `error` if the run stopped).

## Stop at once if

LinkedIn shows a warning, a verification step, a CAPTCHA, "unusual activity" or a
rate-limit message. Record `record_event` kind `outreach_blocked` and contact no one.

## Never

- Never search while signed in as another account, or for a sender with a draft card.
- Never add anyone without a hook, or outside the card's categories.
- Never connect, follow, message, like or comment. Matching and sending come later
  in the outreach run, after `verify_match`.
