# Architecture: multi-sender flow

```
Owner (dashboard login)            Claude Code workers (fleet token)             LinkedIn / BNI
  Connect accounts  ───────────►  li-fleet-scan: verify account, read own
                                  profiles, draft voice + strategy card
  Approve strategy card ───────►  li-fleet-find: search by gap categories,
                                  add people with a real hook (25 reads/day)
                                  li-fleet-outreach, for the signed-in sender:
                                    claim_daily (5, mixed categories)
                                    verify_match (name + company on real profile)
                                    queue invite with the industry angle
                                    assign_send_times (local business hours,
                                      7 minutes apart across all senders)
                                    send what is due  ─────────────────────────►  connect / follow
  Write replies (reply box) ───►  send each saved reply once  ─────────────────►  message
  Notifications, KPIs, Insights ◄  record_outreach / reply / events
```

## Two doors

- **Owner door** (`/api/ui`, session cookie): approve cards, approve drafts, write replies, add themes.
- **Worker door** (`/api/fleet`, bearer token): everything else. It has no action that writes a reply, approves a
  card or approves a draft.

## Tables added in this build

| Table or column | Purpose |
| --- | --- |
| `connected_accounts` | LinkedIn and BNI status per sender, no credentials |
| `profiles.strategy`, `card_status` | voice card and strategy card, draft or approved |
| `prospects.country`, `industry`, `match_status`, `match_note`, `found_for_profile_id` | discovery and the match check |
| `drafts.send_at`, `angle_category` | randomised send time, the angle the message carries |
| `replies` | a prospect's message and the answer the owner wrote |

## Rules the server enforces

- A person found for one sender is never given to another.
- Search results are added only with a hook and an on-strategy industry, 25 reads per sender per day.
- Follow and connection request need `match_status = matched`.
- First message and invite carry the industry angle from the sender's card.
- 5 people per sender per day, at most 20 invites a day.
- Sends are at least 7 minutes apart across all senders, inside the person's local 09:30 to 17:30.
- Replies: only the dashboard can save text; the worker sends it once, to that person only.
- A theme belongs to one sender, and a sender owns at most 4.
