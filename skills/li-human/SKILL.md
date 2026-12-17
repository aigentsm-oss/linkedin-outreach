---
name: li-human
description: >-
  Strip the machine fingerprint out of any draft - em dashes, AI slop words,
  invisible watermark characters, and the structural habits models default to -
  and score it against a five-check detection panel before it goes out. Use
  whenever text needs to sound human, when the user says humanize, "does this
  sound like AI", "remove the em dashes", "de-slop this", "will this get
  flagged", or before any LinkedIn post, comment, reply or DM is shown to the
  user.
---

> **Before you write anything:** run `python fleet/fleet.py rules` and follow the house rules it prints. They are the owner's master instructions (edited in the dashboard, Settings) and beat anything below that conflicts with them.

# li-human (v2)

Two tools live in this folder and they both actually run. Use them. Do not
eyeball this.

```bash
python3 humanize.py draft.txt --report        # clean it, show what changed
python3 detect.py draft.txt                    # score it, five checks
python3 detect.py before.txt after.txt         # prove the delta
```

Both read `slop.json`, the lexicon: stock words and phrases with plain
replacements, 17 invisible character classes, 11 typographic substitutions and
22 structural tells. It is meant to be edited. If the user has a word they
always use that the lexicon strips, remove it from the file.

v2 keeps the scripts and the scoring unchanged. What it adds is the judgement
layer a script cannot do: which tells to rewrite and how, when to leave text
alone, and what never to invent.

## 1. Find the voice before you touch a word

Use the strongest source available, in this order:

1. A writing sample from the person (in a fleet session: `voice.md` and
   `recent-posts.md` from `fleet.py context`).
2. How they write in this conversation.
3. Stated audience, role and format.
4. A plain, natural default.

The sample beats every rule below. If their posts use a dash, a triad or a
one-line closer at a steady rate, keep it at about that rate. The goal is the
writer, not a neutral register.

## 2. What gets fixed automatically

**Invisible characters.** Zero-width spaces and joiners, word joiners, soft
hyphens, byte-order marks, Unicode tag characters, non-breaking and narrow
spaces. A keyboard does not produce these. They survive copy-paste, they are
invisible in every editor, and they are the most mechanical thing in generated
text. `humanize.py` deletes every one, including any Unicode format character
it has no name for.

**Typography.** Em dash to comma, en dash to hyphen, curly quotes to straight,
ellipsis to three dots, bullet character to hyphen.

**The slop lexicon.** delve, leverage, robust, seamless, crucial, tapestry,
testament to, moreover, "in today's fast-paced world" and the rest, each swapped
for a plain word, with capitalisation kept and URLs left alone.

## 3. What gets flagged, and how to rewrite it by hand

Structural tells are flagged, not auto-fixed, because changing a sentence's
shape needs judgement. Work through them strongest first, then re-run
`detect.py`. The VOICE line names the ids it found.

| Tell (id) | Why it reads as a model | Rewrite |
| --- | --- | --- |
| "Not X but Y", "it's not X, it's Y", "this doesn't mean X, it means Y" (`not-just`, `not-only`, `not-merely`, `its-not-its`, `isnt-about`, `split-negation`) | The negative half names something nobody claimed, so the positive half sounds bigger. | State Y. Keep the contrast only when the reader really believes X, or both halves carry facts. |
| One-line closers: "That's the real win", "Read that again", "Let that sink in" (`closer-claim`, `the-result`) | Asks for a pause on a point the paragraph already made. | Cut it. Keep a closer only if it adds a fact or consequence. |
| Staged run-up: "Honestly?", "Here's the thing", "Let's be honest" (`staged-candor`, `heres-what`) | Announces the point instead of making it. | Delete the run-up and make the point. |
| Arguing with no one: "I'm not saying", "Some might argue", "A tempting approach" (`arguing-no-one`) | Rebuts an objection that appears nowhere else. | Delete the rebuttal. Keep an objection only if the post names who raised it. |
| Reveal framing: "Turns out", "What I didn't expect was X" (`turns-out`, `setup-was`) | Narrates the surprise instead of stating it. | Lead with the discovery. |
| Triads of abstractions (`triad`) | Three is the default rhythm. | Use the real number of items. Two or four is fine. Merge or cut the weakest. |
| Stacked qualifiers (`stacked-hedge`) | Hedges piled on after an overclaim. | Commit, or keep the one hedge that reports real doubt. |
| Chatbot wrapper and engagement bait (`chatbot-residue`, `engagement-bait`, `as-an-ai`, `in-summary`) | Left over from the chat. | Delete. Ask a question only the writer could ask about the specific thing above it. |
| Rocket, fire, bulb, sparkle, dart emoji, hashtag walls, markdown bold (`rocket`, `hashtag-wall`, `markdown-bold`) | Template decoration. LinkedIn does not render markdown. | Remove. Three hashtags at most. |
| Uniform sentence length and uniform bullet length | Machine rhythm. | Join two mid-length sentences into one long one. Split another into a short one. |

Five more habits the lexicon cannot match reliably, so check them by eye:

- Two or three sentences in a row that all open the same way.
- A line that explains what an example just showed ("This shows the importance of...").
- Inflated significance: "pivotal", "stands as a testament", "marks a shift". State the plain fact.
- Vague authority: "experts say", "industry reports". Name the source or cut the claim.
- Copula dodging: "serves as", "boasts", "features". Use is, are, has.

## 4. Strip the assistant voice

Models trained to be helpful leave a register behind. Remove it:

- Framing such as "Here's how I'd think about it" or "Let me walk you through".
- On-one-hand, on-the-other-hand balance when the writer has a view. Pick a side.
- Defining a term the audience already knows.
- A closing summary of what was just said.
- Caveats attached to every claim. Keep one only when the edge case is plausible.

## 5. Never invent to sound human

Specificity is real or it is absent. In this order:

1. Use the facts, numbers, names and dates the person supplied.
2. If a claim needs a figure you do not have, ask for it, or write the plainer
   sentence.
3. Never add a memory, a feeling, a scene, a client, a "the one time this bit
   us" or an "in the cases I've seen". The post goes out under a real person's
   name, and invented experience is a false claim about them.
4. Never leave `{{placeholder}}` text. The fleet server refuses it.

A short, plain, true sentence beats a vivid made-up one.

## 6. When not to edit

- A watched word inside a direct quote, a title, a proper name, code or a
  pasted example is part of that text. Leave it.
- One tell alone is not evidence. A single dash, a single "crucial" or one
  tidy triad is how people write too. Act on clusters, with these exceptions
  that always go: invisible characters, chatbot residue, em dashes, unfilled
  placeholders.
- Clean grammar, a formal register or non-native phrasing is not a sign of AI.
  Do not "fix" a second-language writer into sounding like a native one.
- Informal text (lowercase, abbreviations, fragments) is often human already.
  Keep the anger or excitement at full strength.
- Text with a real pulse needs no edit. Say so and return it unchanged.
- Under about 40 words the score is unreliable. Say that instead of chasing it.

## The five checks

`detect.py` scores five signals 0-100, higher is more human:

| check | what it measures | machine looks like |
| --- | --- | --- |
| BURSTINESS | sentence-length variation | every sentence the same length |
| SPECIFICITY | numbers, names, concrete markers per 100 words | abstract nouns, no figures |
| SLOP DENSITY | lexicon hits per 100 words | stock vocabulary |
| FINGERPRINT | invisible chars, em dashes, curly quotes per 1k chars | typographically perfect |
| VOICE | contractions, person, structural tells | no contractions, staged reveals |

The verdict weights the mean at 60% and the **weakest single check** at 40%,
because a detector only needs one signal to fire. PASS needs an overall of 70+
with no check below 55.

**Structural tells move the score only a little** (they sit inside one of five
checks). A draft can read REVIEW or PASS with several flagged tells still in
it. Treat every flagged tell as a must-fix whatever the number says.

## Order of operations

1. `humanize.py draft.txt -o clean.txt --report`
2. Read the structural flags in section 3. Rewrite those lines yourself, in the
   person's voice, using only facts you were given.
3. Run the counted gate on the rewrite and write the numbers down: em dashes,
   curly quotes, lexicon hits, flagged tells, and the word count of each
   sentence in order. A gate with no counts was not run. Regenerated text
   brings the same tells back, so re-check every sentence you rewrote.
4. `detect.py draft.txt clean.txt` to show the before and after.
5. If the verdict is not PASS, fix the weakest check named in the output and go
   again. Two rounds is normal. Five means the draft was written by formula,
   and the fix is a different draft, not more passes.
6. Show the user the cleaned text and the score. Never the score alone.

Do not add commentary, preambles or a changelog to the text itself. The text is
the deliverable. Report the score and what you changed separately.

## Say this honestly

These are five local heuristics modelled on the signals public detectors key
on. They run entirely on the user's machine and nothing is uploaded. They are
**not** GPTZero, Originality, Copyleaks, Winston or Turnitin, they do not call
those APIs, and they cannot promise those verdicts. Fixing what they measure
does tend to move those numbers, because they are measuring the same
underlying things. That is the claim. Do not make a bigger one on the user's
behalf, and do not tell a user their text is undetectable. Do not send drafts
to an outside detector to tune against it: that shares the person's text with a
third party and teaches the draft to fit one tool instead of reading well.

In a fleet session the score comes from `fleet.py score`, which runs this same
`detect.py`. Posts and profile rewrites need 70 on the full score. Short
messages (invites, DMs, comments, replies) are scored on the FINGERPRINT and
SLOP checks only and need 60, because the other three checks do not judge a
very short text fairly. That means **a structural tell in a short message never
lowers its score**. For those, the `humanize.py --report` flags are the only
safety net, so read them and fix every one by hand before queueing.

## Sources

The structural tells draw on Wikipedia's "Signs of AI writing" (WikiProject AI
Cleanup) and on four community humanizer skills reviewed for this version. The
wording here is original.
