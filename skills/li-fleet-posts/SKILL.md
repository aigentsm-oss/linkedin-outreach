---
name: li-fleet-posts
description: >-
  Build one profile's week of content and fill its posting database: plan the
  slots with li-plan, write the posts with li-post, queue comments with
  li-comment and replies with li-reply, and record results. Use when the user
  says "plan <profile>'s week", "write this week's posts for <slug>", "post
  ideas for <profile>", "comments for <profile>", or pastes post analytics.
---

> **Before you write anything:** run `python fleet/fleet.py rules` and follow the house rules it prints. They are the owner's master instructions (edited in the dashboard, Settings) and beat anything below that conflicts with them.

# li-fleet-posts

Each profile has its own posting database: ideas become drafts, drafts are
approved in the dashboard, the human posts them, and the numbers come back for
`li-audit`. This skill feeds that pipeline for one profile at a time. It reuses
the core `li-plan`, `li-post`, `li-comment`, `li-reply`, `li-carousel` and
`li-audit` skills unchanged.

Follow the fleet rules in `li-fleet-onboard`.

## Steps

### 1. Load the profile

```bash
python fleet/fleet.py context --slug <slug>
```

Read `.fleet-work/<slug>/voice.md`, `snapshot.md` and `recent-posts.md`. The snapshot
is everything already known about this profile (About, Featured, Activity, projects,
experience, proof). **Never ask the user for anything the snapshot already contains.**
If the snapshot or voice is missing or empty, run the profile read from
`/li-fleet-onboard` (step 2c, B) first; do not send the user to type it in.
If `themes` in `profile.json` is empty, propose 3 or 4 from the snapshot and ask the
user to confirm; save them with `profile_upsert` only after they do. Do not repeat an
angle already in `recent-posts.md`.

### 2. Get what really happened this week (for this profile only)

This is the one thing the snapshot cannot know. Ask one short question, as `li-plan`
does: what happened this week for **this person** (a client call, a number, a
mistake, something they built, an argument), and any number they are happy to
publish. If they have nothing new, draft from the projects and experience in the
snapshot and say so. Never borrow another profile's story, and never invent one.

### 3. Plan the week

Follow `li-plan`: the profile's `weekly_post_target` posts (default 4), a mix of
proof, opinion, teach, story and offer, never two of one type back to back. For
each slot: theme, angle drawn from step 2, and a hook formula number from
`skills/li-post/hooks.json`.

- **Themes must come from the profile's own list** (`profile.json`). The server
  refuses any other theme, and refuses a theme another profile used in the last 14
  days. If a theme is taken, pick a different angle or one of the profile's other
  themes.
- **Slots** are in the audience's timezone, sent as UTC ISO times
  (`2030-01-07T13:15:00Z`). Tuesday to Thursday mornings is the default. No two
  profiles may post within 30 minutes of each other; if the server says a slot
  clashes, move it by 45 minutes and retry.

### 4. Write each post

Follow `li-post` exactly: three hook options, one full draft in this profile's
voice, 900 to 1,300 characters, **digits not words for numbers** (the humanizer's
specificity check counts digits), no links in the body, three hashtags at most.
Put any link in a first-comment file instead.

- Needed number not given: ask for it. A `{{placeholder}}` cannot be queued, and
  the dashboard will not let it be approved.
- **Always run the humanizer on every post, comment and reply you write, before queueing.**
  Run `python skills/li-human/humanize.py <file> --report`, rewrite any structural flag by hand,
  and show its summary line ("N artefacts removed, N structural tells flagged") in your report.
  Scoring with `fleet.py` alone is not enough: the score does not clean the text. If
  `humanize.py` changed the text, queue the cleaned version.
  Posts need a human score of **70 or more**; `fleet.py` scores them with the real
  `detect.py`.
- Save to `.fleet-work/<slug>/drafts/post-<n>.txt` (plain text, no BOM).

```bash
python fleet/fleet.py queue-post --slug <slug> --theme "<theme>" --type proof --hook 17 \
  --file <post.txt> --slot 2030-01-07T13:15:00Z [--first-comment <c.txt>]
```

Server refusals are the cross-profile rules working, not bugs:

| Refusal | What to do |
| --- | --- |
| `theme ... not owned by` | use one of the profile's themes |
| `theme ... used by '<other>'` | choose a different angle or theme |
| `too similar to a post by` | rewrite from scratch, not a light edit |
| `opening line too close` | new first line |
| `slot clashes with` | move the slot 45 minutes |
| `near-repeat of your own post` | a new angle |
| `below the 70 required` | fix the weakest check named by `detect.py` |

Retry at most twice per post, then report it.

### 5. Carousels

`li-carousel` produces the slide copy. Queue the slide-by-slide copy with
`--type carousel`. The PDF is built from that copy by the user; say so.

### 6. Comments on other people's posts

When the user pastes 5 to 10 posts for this profile, follow `li-comment` (nine
types, two options each, never "Great post"), humanize, and queue the one chosen:

```bash
python fleet/fleet.py queue-comment --slug <slug> --author "<author>" --ref "<post url>" --file <c.txt>
```

**Fleet profiles do not comment on each other.** The server refuses a comment
whose author is another fleet profile, because five accounts boosting each other
reads as an engagement pod. Do not try to route around it.

### 7. Replies under this profile's own posts

When the user pastes the comments on one of this profile's posts, follow
`li-reply` (triage into lead, substance, peer, support, noise) and queue each
reply with `--kind reply`.

### 8. Results

When the user pastes analytics for a post that was posted, record them:

```bash
python fleet/fleet.py metrics --post <id> --impressions N --reactions N --comments N --saves N
```

Monthly, run `li-audit` on this profile's measured posts. Report what to repeat
and what to stop. Do not compare profiles' reach to each other; they have
different audiences.

### 9. Report

```
WEEK  ·  asha  ·  4 posts queued, 6 comments queued
Tue 08:15  PROOF    pricing  #17  queued
Thu 08:00  OPINION  seo      #1   queued
...
refused: 1 (theme taken by ravi, moved to "reporting")
next: approve at <dashboard>/approvals, then run /li-fleet-posts <slug> again to publish
```

### 10. Publish the posts the human approved

Running this skill is the authorisation to publish **posts the human has approved in the
dashboard, and nothing else**. Approval is the gate: Claude cannot approve, and an
unapproved post is never listed. Run this phase first each time, before drafting more.

1. **List what is approved for this profile.**

   ```bash
   python fleet/fleet.py approved-posts --slug <slug>
   ```

   Empty means nothing to publish: say so and go on to drafting.
2. **Get into the right account.** Same check as `/li-fleet-onboard` step 2c A, in the
   built-in browser: signed in as this profile (name matches, "Edit intro" present, slug
   matches). Any other account: stop. Never publish from the wrong account.
3. **Which posts go now.** Only a post whose `slot_at` has arrived (or that has no slot).
   **One post per run** (there is no per-day limit; the owner removed the 24-hour rule), and never a post that is not at the front
   of the approved list. A later slot waits for the next run. Do not wait or sleep inside
   a run.
4. **Publish one post.** Open `linkedin.com/feed/`, open the "Start a post" composer,
   confirm visibility is "Anyone", clear the editor (select all, Backspace, check it is
   empty), type the approved `body`, then **read it back and require an exact match**
   (whitespace-collapsed). No tags, mentions, polls or links in the body.
   **Picture:** get one from this profile's own bank only:

   ```bash
   echo {"slug":"<slug>"} | python fleet/fleet.py raw image_pick --file -
   ```

   `image` null means the bank is empty: publish text only and tell the user to add pictures
   (also say how many are `left`). Otherwise save the base64 `data` to
   `.fleet-work/<slug>/post-image.<png|jpg|webp>`, attach that file with the composer's
   image button, and check the preview shows before you click Post. After the post is
   confirmed live (step 5), mark it used so it is never reused:

   ```bash
   echo {"slug":"<slug>","id":<image id>,"post_id":<post id>} | python fleet/fleet.py raw image_use --file -
   ```

   Take a screenshot and aim at the real Post button, then click it once.
5. **Confirm it is live, without retrying blindly.** Open
   `/in/<slug>/recent-activity/all/` and find the newest post whose first line matches.
   If it is not there, do not click Post again: check again, then stop and report. A
   duplicate post is worse than a late one.
6. **Record it.** Build the post URL from the activity id
   (`https://www.linkedin.com/feed/update/urn:li:activity:<id>/`) and run:

   ```bash
   python fleet/fleet.py posted --slug <slug> --post <id> --url <url>
   ```

7. **First comment, if the post has one** (this is where a link goes). On the profile's
   **own** new post only: open the comment box, type `first_comment`, verify, click
   Comment.
8. **Stop and report, do not retry, if** LinkedIn shows a warning, a verification or
   CAPTCHA step, "unusual activity", a rate-limit message, or the page differs from what
   these steps expect. Tell the user exactly what appeared.

Report what was published (first line, time, URL), what was left for a later slot, and
what was refused.

## Never

- Never publish a post that is not on the approved list, never publish one twice, and
  never more than one post per run.
- Never comment on anyone else's post, react, repost, tag or mention people, send a
  message, invite or connection request, or edit any other part of the profile. Comments
  you drafted for other people's posts stay drafts that the human posts.
- Never write a post using another profile's story, numbers or phrasing.
- Never fabricate a metric, client or result. Unknown numbers are questions.
- Never use a theme the profile does not own.
