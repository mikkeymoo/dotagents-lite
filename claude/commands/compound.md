---
description: Phase 7 of the cycle -- capture what this task taught, so the next one starts smarter
argument-hint: "[what was learned, or 'refresh' to audit the existing store]"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash, AskUserQuestion
---

LEARN. Write down the one thing this task taught that the code does not say
out loud, so the next session starts where this one finished instead of
rediscovering it.

Source: **$ARGUMENTS** (empty means use what this session actually did).

If `$ARGUMENTS` is `refresh`, skip to the **Refresh** section at the bottom.

## The bar, and it is a high one

Most tasks teach nothing durable, and a learnings store that accepts everything
becomes a directory nobody greps. Apply the counterfactual before writing a
word:

> If this document did not exist, would a future session reading the final
> code, tests, comments and existing docs still repeat the mistake, or redo
> substantial investigation?

**No means write nothing.** Say which task you considered and why it failed the
bar, then stop. That is a successful run, not a skipped one. Effort spent, diff
size and "it was hard" establish nothing — a three-hour fight whose whole answer
is now visible in the fix is exactly the case that fails.

What passes, typically:

- a root cause whose fix looks arbitrary without it (`the retry is 3 because the
  API 502s on the second call, not because 3 is a nice number`)
- a dead end worth not re-walking — the approach that looked right and was not
- an external system's undocumented real behavior, such as a vendor
  API or the Claude Code harness itself
- a convention decided here that the code can only imply

**One learning per run.** A session that produced two gets two runs. Batching
is how "Learning 3" ends up written into a document that nobody numbered.

## Where it lands

`docs/solutions/<category>/<kebab-slug>.md` in the project
being worked on. If the project already has a docs layout, that layout wins over
this list; do not impose a second taxonomy on a repo that has one.

Categories: `root-causes/`, `integration/`, `performance/`, `data/`,
`conventions/`, `tooling/`, `workflow/`.

```markdown
---
title: <the finding, as a sentence, not a topic>
date: YYYY-MM-DD
verified: YYYY-MM-DD
category: <from the list>
applies_when:
  - "<the situation a future session would be in when this matters>"
---

# <same as title>

## What happened
The symptom, and the shape of the thing that produced it.

## Why it happened
The root cause. This is the section that earns the file.

## What didn't work
The approach that looked right. One line each, no narrative.

## What to do next time
The rule, stated so it can be followed without reading the rest.
```

`verified` starts as today's date; `refresh` moves it forward when a doc is
re-checked against the tree, and a doc whose `verified` is over 90 days old is a
refresh candidate.

`applies_when` is the load-bearing field: it is what makes the store findable by
grep when nobody remembers the file exists. Write the *situation*, not the topic.

## Steps

1. **Pick the one learning** and run it against the bar above. Out loud, in one
   line, so the judgment is visible rather than assumed.
2. **Check for an existing doc on it** — `grep -ril` over `docs/solutions/`.
   Same problem and same cause means **update that
   file**, not a new one; add a `last_updated:` line and fold the fresher
   context in. Two docs on one problem drift apart, and then both are suspect.
   A different angle on the same area is a new file; say that it overlaps.
3. **Verify every claim against the current tree before writing it.** A path, a
   line number or an assertion about how something behaves gets checked, not
   recalled. A learnings store is trusted by default, which is exactly why a
   wrong one costs more than no store at all.
4. **Write the one file**, and commit it with the work. This container is
   discarded after the session, so an uncommitted learning is lost.
5. **Make it findable.** If the project's `CLAUDE.md` does not already point at
   `docs/solutions/`, add one line to it — the smallest sentence that sends a
   future session there before it starts work in a documented area. A store no
   instruction file names is a store nothing reads.
6. **Set the marker** on line 1 of `.claude/CURRENT_TASK.md` to `phase: learn`
   if the file exists — though `/commit` usually deleted it already, in which
   case there is nothing to mark and that is fine.
7. **Report** the path written, and the one-line claim it now makes.

## Not this command

- **A correction to how Claude behaves** belongs in the project's `CLAUDE.md` or
  a `.claude/rules/` file. `/compound` is for when the *project* held a surprise.
- **A deliberate shortcut with a revisit trigger** is a `# shortcut:` marker and
  `/shortcut-ledger`. Those are debts, not knowledge.
- **A spec for work not yet done** is `/grill-me`.

## Refresh

`/compound refresh [scope hint]` audits the store instead of adding to it. A
stale learning is worse than a missing one, because it is read with the same
trust as a true one.

Read each doc under `docs/solutions/` against
the current tree and give every one exactly one outcome:

- **Keep** — still true, still distinct. Set `verified:` to today.
- **Update** — the reasoning holds, the details drifted. Fix the paths, names
  and claims; do not rewrite the finding.
- **Delete** — the code changed such that the problem cannot recur, or the
  repo now states the same thing somewhere a reader hits first. Quote the file
  that supersedes it. Version history is the archive; do not move it to
  `_archived/`.

A doc that contradicts another outranks a merely stale one — a contradiction
misleads actively. Report every file with its outcome and the evidence, apply
the Keeps and Updates, and ask before any Delete. Never edit product code here.
