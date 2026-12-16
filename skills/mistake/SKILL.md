---
name: mistake
description: >-
  Add controlled spelling errors (swapped, missing, doubled or wrong letters) to
  supplied TEST text, for QA and typo-handling experiments such as spell-checkers,
  search tolerance and parsers. Use when the user says "/mistake", "add typos to this
  test text", "make a typo version", or wants misspelled synthetic data. It is a text
  transformer, not a writing assistant, and it is never used on real messages.
---

# mistake

Adds spelling errors to text the user supplies **as test data**, and shows the result
with a clear label. The work is done by `mistake.mjs` in this folder, so the same input,
options and seed always give the same output.

## Use it: `/mistake`

```bash
node skills/mistake/mistake.mjs [--every 20|30|40|50|60|70 | --freq low|medium|high] [--keep Name1,Name2] [--types transposition,omission,duplication,substitution] [--seed N] [--lang en] [--compare] [--json] "text"
```

Text can also be piped in with `-`. Defaults: `--freq medium`, all four types, `--seed 1`, `--lang en`.

## Settings

| Setting | Values | Meaning |
| --- | --- | --- |
| Words per mistake | `--every` 20, 30, 40, 50, 60 or 70 (nothing in between) | One error at a random spot in each window of that many words. A short text under the number may get none. Overrides `--freq` |
| Frequency | `low` 8%, `medium` 20%, `high` 40% | Chance that an eligible word gets one error (used when `--every` is not given) |
| Names to keep | `--keep Anna,Pawan` | Words that are never changed, even at the start of a sentence. The word right after Hi, Hello, Hey or Dear is always kept |
| Error types | `transposition`, `omission`, `duplication`, `substitution` | Which kinds may be used (default all four) |
| Language | `en` | English only; any other value is refused |
| Output | modified text (default) or `--compare` | Comparison shows original, modified and the list of changes |
| Seed | any number | Same seed, same result; change it for a different variation |

## Transformation rules

- **transposition**: two neighbouring letters swap (`Receive` -> `Recieve`).
- **omission**: one letter is dropped (`Connection` -> `Connetion` is one drop).
- **duplication**: one letter is doubled (`Tomorrow` -> `Tommorow`).
- **substitution**: one letter becomes a neighbouring key on a QWERTY keyboard (`Number` -> `Nunber`).
- One error per word at most. The first letter is never changed. Words under 4 letters (5 for omission) are left alone.
- **Never changed:** names (a capital letter in mid-sentence), URLs, emails, `@handles`, `#tags`, numbers, anything with digits, `_`, `/`, `\`, `:` or an inner `.`, ALL-CAPS codes, and anything in `` `code` `` or fenced code blocks.
- Meaning is kept: errors are small, so a reader still sees the intended word.

## Boundaries (read before every use)

- Apply it **only to text the user explicitly supplies as test text, or to synthetic test data**.
- **Do not** use it silently on real customer communications, LinkedIn outreach, or any message meant to be sent to a person. If the text looks like a real message to send, stop and ask whether it is test data.
- **Never say or imply the modified text was typed by a person.** Always show it as "synthetic typos added by the mistake tool" (the `--compare` output already does).
- This skill is not connected to the fleet's drafting or sending. Do not add it to any outreach step.

## Examples

```text
$ node skills/mistake/mistake.mjs --compare --freq high --seed 3 "Because the connection number was wrong, we will receive it tomorrow."
ORIGINAL: ...
MODIFIED (synthetic typos added by the mistake tool, not human typing): ...
CHANGES (n): word -> typo [type], ...
```

Exact output depends on the seed; run it to see yours. Protected text stays exact:
`Email ana@example.com about https://x.io/a_b on 2026-03-04 with `npm run build`.`

## Tests

`tests/mistake.test.mjs` covers each error type, frequency, the protected-text rules, the seed, language and the output labels. Run `cd dashboard && npm test`.

## Add it to your Claude Code setup

This folder is already a project skill in this repository (`skills/mistake/`). To use it in every project, copy it once:

```powershell
Copy-Item -Recurse skills\mistake "$env:USERPROFILE\.claude\skills\mistake"
```

(Use your own Claude config folder if `CLAUDE_CONFIG_DIR` is set.) Then `/mistake` works in any session. The script path in the commands above becomes `~/.claude/skills/mistake/mistake.mjs`.
