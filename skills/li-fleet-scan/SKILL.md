---
name: li-fleet-scan
description: >-
  Scan one sender's own LinkedIn and BNI profile after they connect, and write
  their voice card and strategy card (sells, network, wants, gap categories,
  angle map) as a draft for the owner to approve. Use when a connection request
  is pending, or the user says "scan <profile>", "build the voice card for
  <slug>", or "what categories should <slug> go after".
---

> **Before you write anything:** run `python fleet/fleet.py rules` and follow the house rules it prints. They are the owner's master instructions (edited in the dashboard, Settings) and beat anything below that conflicts with them.

# li-fleet-scan

When an owner presses Connect on the dashboard, this skill checks that the right
account is open, reads that sender's **own** pages, and writes two things the rest
of the fleet needs: a voice card (how they write) and a strategy card (who to
reach and why). The owner reviews and approves the card in the dashboard. Nothing
is sent or posted here.

Follow the fleet rules in `li-fleet-onboard`. Browser: when
`scripts/connect-watch.mjs` starts this skill, use the `mcp__browser__*` tools, which are attached to that
profile's own signed-in Chrome window. Otherwise use the built-in browser (`mcp__Claude_Browser__*`), never Chrome.
Passwords are never typed or stored.

## Steps

1. **Find the work.**

   ```bash
   echo {} | python fleet/fleet.py raw pending_connections --file -
   ```

   One row per pending provider. Empty: stop quietly. Do one sender at a time.

   Also run `echo {} | python fleet/fleet.py raw scan_queue --file -`: accounts that are already
   connected whose own pages have not been read yet (no card, or a draft that has not seen the BNI page).
   The watcher starts this skill from that list the moment an account turns Connected. When it names the
   slug, skip steps 2 and 8 (the account is already connected and checked) and go to step 3.

2. **Verify the account (LinkedIn).** Open `linkedin.com/in/me/`. Require all three:
   the name matches the profile, the page has an "Edit intro" control, the URL slug
   matches `linkedin_url`. If any fails, or nobody is signed in:

   ```bash
   echo {"slug":"<slug>","provider":"linkedin","status":"needs_signin","note":"<what you saw>"} | python fleet/fleet.py raw account_status --file -
   ```

   Then stop for that sender. Never use another account.

3. **Verify the account (BNI).** Only if the sender is a BNI member and a BNI link was
   given. Open that link in the same browser. If it needs a sign-in, report
   `needs_signin`. Read only the sender's **own** BNI profile page: category,
   chapter, "ideal referral" and "looking for" fields. Never open the member
   directory from this skill. Reading BNI connections and member searches belongs
   to `li-fleet-pool`, and only when the owner switched it on for this sender.

4. **Read, read-only.** Click nothing that changes anything. Capture from the
   sender's own LinkedIn: headline, About, Experience, Skills, the last 10 posts and
   comments (their words), and the industries and job titles visible in their own
   connections list (counts by industry, not names).

5. **Write the voice card** (`voice`): 150 to 450 words. How they sound (sentence
   length, openers, words they use and avoid), proof they can honestly use (facts
   seen on the page only), and what they never say. Add a short **Tone and emotion**
   part: the feeling their own posts and replies carry (for example proud, warm,
   blunt, curious, dry humour), how that shifts between a win, a problem and a
   thank-you, and how much energy they use. Later posts and messages must carry the
   same feeling. Base it only on their real words; if they have no posts, say it is inferred. Built from their own posts when
   they have them. If they have none, mark the first line `STATUS: THIN`. No em
   dashes. Run it through `li-human`.

6. **Write the strategy card** (`strategy`), from what you actually saw:
   - `sells`: what they offer, in their words.
   - `network`: industries already in their connections (up to 8).
   - `wants`: who they want to meet (the BNI ideal referral and "looking for"). Never leave it empty: the owner cannot approve the card without it. If the page does not say, infer 2 or 3 kinds of buyers or referral partners from what they sell, and say in `voice` that this part is inferred.
   - `gap_categories`: industries they want or fit that their network lacks (3 to 6).
     Prefer categories that include people who could use their offer even if they
     do not work in that field.
   - `angle_map`: for **every** gap category, one sentence linking this sender's
     offer to a real problem in that industry. Never invent a client or a result.
   Anything not seen is left empty, not guessed.

7. **Save the draft.**

   ```bash
   python fleet/fleet.py raw card_save --file payload.json
   ```

   Payload: `{"slug","voice","strategy":{"sells","network":[],"wants":[],"gap_categories":[],"angle_map":{"<category>":"<angle>"}}}`.
   The server refuses an approved card, a short voice, or an unfilled `{{`. Read the
   `problems` list in the reply and fix them.

8. **Report the connection** for each provider you verified:

   ```bash
   echo {"slug":"<slug>","provider":"linkedin","status":"connected"} | python fleet/fleet.py raw account_status --file -
   ```

9. **Record the run.** `fleet.py raw record_event` with kind `task_run` and one line:
   what was verified and whether the card is a draft.

## Never

- Never edit the profile, post, message, connect or follow.
- Never read anyone else's profile in this skill, or read BNI Connect beyond the sender's own page.
- Never approve a card. The owner approves it on the dashboard.
- Never write a category with no angle, or an angle with an invented fact.
