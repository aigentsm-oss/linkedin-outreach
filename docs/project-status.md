# Project status: done, going on, planned

Dated 2026-12-14. Branch `dev`. `main` stays at 510d981 until the owner says otherwise.

## Done (built and tested on `dev`, locally)
- Multi-sender database: connected accounts per sender (no credentials), voice/strategy card, daily claim, staggered random send times, owner-written replies that auto-send.
- Worker door and owner door: `/api/fleet` (token) and `/api/ui` (session). Reply text, approvals and card approval are owner-only.
- Skills: scan, find, outreach, inbox, onboard, run, followup, posts, report.
- Name-match check before connecting, and industry-angle first messages.
- Dashboard from the reference file: Overview, People, Conversations, Approvals, Follow-ups, Performance, Profiles, Accounts, Settings, notifications, KPIs, advice. Sidebar, sign-in page, delete profile, global sign-out, follow-up Manual/Automatic.
- Real-data local copy (`scripts/pull-real-data.mjs`), read-only from the live database.
- Cold-start fix for the PGlite `Aborted()` error.
- **Added 2026-12-14:**
  - Team page (lead agent, review agent, one card per sender) and `agent_reports`.
  - Shared pool: CSV import, one person once, no-link people wait for a LinkedIn match, low-pool and roster warnings.
  - Owner controls in Settings: new people a day, searches a day, pool warning level, replies on/off, invites and posts per profile.
  - BNI Connect reading as an opt-in, capped setting per sender (off by default).
  - Accounts page shows "Waiting for Claude to pick this up".
  - Skills `li-fleet-pool`, `li-fleet-orchestrate`, `li-fleet-review`.
- 33 automated tests pass, TypeScript clean.

## Going on (needs the owner)
- Local test of the new pages, then the official test with the real accounts.
- Real LinkedIn and BNI details for the live profile (the live record has none).
- Setting up one Playwright browser profile per sender (see `docs/run-guide.md`) and signing in once by hand in each.

## Planned (not built)
1. Status export: daily per-row status written back to a sheet or CSV.
2. Score gate: outreach is locked below a profile score of 70; making that threshold an owner setting.
3. Google Sheet sync (the dashboard database stays the master copy).
4. XLSX upload for the pool import (CSV only today).

## Not done or not verified
- Nothing has run against live LinkedIn or BNI pages (scan, search, verify, send, reply-send, BNI reading, pool linking).
- The live database needs `npm run migrate` before this code is deployed. Not done, not to be done unprompted.
- Deploys are manual (copy `dashboard/` to Vercel). Nothing here is live.
- The agents (lead, workers, review) are skills only; no scheduled task starts them yet.
