---
name: grill-me
description: Interrogate the user one question at a time to pin down requirements and write the spec before building. Invoke by name when a request is underspecified. Do not use for a request that already has files, scope and an acceptance check.
disable-model-invocation: true
metadata:
  trigger: "/grill-me — invoke by name"
  origin: adapted from mattpocock/skills (grill-me + grilling) and obra/superpowers (brainstorming, MIT)
---

# Grill Me

Interview until there is nothing left to guess. The goal is a written spec, not
code: do not write implementation code during this skill. If the answer becomes
obvious three questions in, say so and stop early.

## Rules

- **One question per turn.** Never a numbered list of six. A wall of questions gets
  one vague answer covering none of them.
- **Attach your recommended answer** and one line of why. The user should be able to
  reply "yes" and keep moving.
- **Ask the expensive question first** — the one whose wrong answer wastes the most work.
- **Stop when the answers stop changing the plan.** Then state the spec back in a
  short paragraph and ask for a single confirmation.

## Question shape

> **Should the exception report roll up by owner or by batch?**
> Recommend owner: that is who you chase, and batch is recoverable from it.
> Batch-first makes the follow-up query a re-join.

Not:

> What granularity? What fields? Should I include dates? What about filters?

## Question order

Order by how much a wrong answer would cost, skipping any the request already answers:

1. **Who reads the output, and what decision do they make with it?**
   Cuts more scope than any other question.
2. **What does the finished thing look like?** A file, a page, a table, a scheduled job.
3. **Where does the data come from, and is it already trusted?**
4. **What is explicitly out of scope for this pass?**
5. **What does "wrong" look like?** The output that would make them say "that's not right."
6. **What already exists that this should match?** An existing page, query, or naming scheme.

## What to grill hardest

The things that are expensive to change after they are built:

- **The grain** of a table, query, or visual. Wrong grain means a rewrite.
- **The audience and the decision** the output drives.
- **Definitions of loaded nouns** — exception, duplicate, active, complete. Each has
  several defensible meanings and they produce different numbers.
- **The boundary** — what is deliberately not included.
- **The comparison** — what the output will be checked against for correctness.

## Push back on these

- **A stated solution with no stated problem.** "Add a slicer" — ask what they could
  not see without it.
- **Every-case scope.** "All the exception types" usually means the three that matter.
- **Borrowed vocabulary.** If a term is doing heavy lifting (active, duplicate,
  exception, batch), pin its exact meaning now. Ambiguous nouns become wrong joins.

## Output

If the task touches two files or fewer, skip the file and just state the spec
inline: goal, done-when, out-of-scope, still-guessing. Most tasks do not earn a file.

Otherwise write the result to `.claude/CURRENT_TASK.md` **in the current project**, in
this shape, then stop and wait for confirmation. Per-project, not global: two repos
can be mid-task at once without clobbering each other, and the spec sits next to
the code it describes.

```markdown
phase: spec
accept: TBD

# <task>

**Goal** — one sentence, in terms of the decision it enables.
**Done when** — observable criteria, checkable without opinion.
**In scope** — files, pages, queries.
**Out of scope** — what was explicitly deferred.
**Open questions** — anything still guessed.
```

Before writing it, make sure git will ignore it. `git check-ignore -q
.claude/CURRENT_TASK.md`; if that exits non-zero, append the path to
`.git/info/exclude` rather than to `.gitignore` — the scratch spec is yours, not
the project's, and editing a shared ignore file to hide it is a change the repo
owner did not ask for.

Line 1 is the phase marker. `/blueprint` moves it on as it runs, and
`/dev` reads it to say where the task stands. Only `/grill-me`, `/blueprint`, `/lfg` and `/compound` write it — TEST,
REVIEW and SHIP leave no mark, so `phase: build` means BUILD has run, not that
nothing after it has. It is advisory — nothing validates
it, and a stale marker is read against `git status` rather than believed.

Line 2 is the acceptance command. Write `accept: TBD` here unless the spec
already names the exact command that proves the work — it usually does not, and
`/blueprint` is the phase that decides it. A command written here must run the
behaviour (a test, the script itself), never only `grep` docs or `test -f` a file.
`/dev` flags `TBD` and other placeholders as an open item.
