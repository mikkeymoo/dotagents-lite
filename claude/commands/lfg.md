---
description: Run the whole cycle hands-off and open a draft PR -- no pause for diff review
argument-hint: "[what to build or fix]"
allowed-tools: Bash, Read, Edit, Write, Glob, Grep, Agent, Skill

---

Take **$ARGUMENTS** from request to pushed branch without stopping to ask.

This runs phases 3 through 7 back to back and pushes the working branch as a
draft pull request. It does not pause for a diff review. The **stop list** below
and the pull request replace that pause, so write the commit messages and the
final report for the person who reviews the PR later.

If `$ARGUMENTS` is empty, ask what to build. That is the only question this
command asks. Include the line `lfg-stop: no request supplied`.

## Route first

- **A concrete report of wrong behaviour** ("the export double-counts") →
  `systematic-debugging` owns it. Reproduce before fixing. The fix is the build.
- **Normal or High-risk work under the Task routing table in CLAUDE.md**,
  or work whose acceptance is unclear → run `/blueprint` first
  (plan mode writes the plan, `architect` reviews it), then build against it.
- **Anything else** → straight to build.

Do not write a spec. `/grill-me` is interactive by design and this command
is not; if the request is too vague to build, that is a **stop**, not a thing to
resolve by guessing.

## The run

1. **Establish the acceptance command before writing code.** Save it to the
   project task file as `accept: <command>` even for a small /lfg run. The exact command
   that will prove this worked, and what its output should look like. Take it
   from the `accept:` line of `.claude/CURRENT_TASK.md` (a placeholder there
   does not count), the project's `CLAUDE.md`, or the repo's test runner. **No
   acceptance command means stop** — see the stop list.
2. **Build** under the Task routing policy in CLAUDE.md: hand each part with a clean interface
   to `engineer` (in parallel where they don't overlap); coupled steps stay in the main loop,
   which keeps review and integration. Smallest change that does the job.
3. **Run the acceptance command. Paste the real output.** Not a description of
   it. A failure here is information: fix it and re-run, up to twice. Still
   failing on the third is a stop. Fix the code, not the test: add tests freely,
   and update or remove one whose expected behaviour the request changes, but never weaken,
   skip or delete a test, or hardcode a value to match its input, to get a pass.
4. **`/simplify`** on the diff. Skip for a docs-only or sub-10-line change.
5. **`/code-review`.** Apply what is right, decline what is not, and **write the
   reason for every decline into the final report**. A declined finding nobody
   can see is a finding that was skipped.
6. **Re-run the acceptance command** if steps 4 or 5 changed code. Simplify and
   review both edit; neither is trusted to be behaviour-preserving on its word.
7. **Commit atomically, staged by path.** Never `git add .`, never `git add -A`.
   Split unrelated changes into separate commits. Then `git push -u origin HEAD`
   and open a draft pull request if the branch has none. Say in the subject what
   changed and why. Never merge the pull request.
8. **`/compound`** if the run turned up something that clears the bar. Most runs
   will not, and writing nothing is the correct outcome.

## Stop, push nothing, and say why

Autonomy is only safe where the failure modes are cheap and reversible. These
are neither, so the run ends at the first one that holds. **A stop leaves
nothing pushed** — report the state, leave the tree as it is, and hand it back.

- **No acceptance command can be established.** Unverifiable work must not
  ship itself. This is the most common stop and the most important one.
- **The acceptance command still fails** after two fix attempts. A third is how
  a plausible-looking fix for the wrong problem gets pushed.
- **The only way to pass is to change a test the request does not cover.** Report
  the test and why it looks wrong. A test whose expected behaviour the request
  changes is part of the build, not a stop.
- **The request is too vague to build** without guessing at intent.
- **A secret, credential or migration is in the diff** — `.env*`, `secrets/`,
  `credentials/`, `migrations/`, `.pem`, `id_rsa`, `id_ed25519`, a token, a
  connection string. Check the paths with `git diff --name-only <base branch>`
  plus `git ls-files -o --exclude-standard`, matching case-insensitively on path
  segments (`src/Migrations/001.sql` hits, `migrations.md` does not). This is a
  judgment fence, not a hook: a rename or a symlink gets past it.
- **The change grew past what was asked.** If the work turned out to need a
  refactor, a schema change, or a new dependency nobody mentioned, that is a
  decision, not an implementation detail.
- **Anything hard to reverse**: destructive SQL (`DROP`, `TRUNCATE`, an
  unqualified `DELETE`/`UPDATE`), a package publish, a force-push, deleting
  data, rewriting history, or touching a file outside the repo.
- **`/code-review` finds something you cannot resolve**, or the fix for it is
  larger than the original change.
- **The repo has no remote**, or the push is refused. Commit locally and say so.
  In a cloud session the container is discarded, so an unpushed commit is lost.
- **The user rejects a tool call or interrupts the run.** The user is steering
  now: stop, push nothing, report the tree state, and wait for their next message.

## Report

The report is the review. Write it so that reading it, plus `git log -p`, tells
you everything a diff review would have:

```
lfg: <the request, one line>

route      <debug | plan | direct>, and why
build      <tier used>, <files touched>
accept     <the exact command>  ->  <its real output, or the relevant lines>
simplify   <n applied, n skipped>   (or: skipped, sub-10-line change)
tests      <existing tests changed, each with the reason, or "none">
review     <n applied>; declined: <each one, with the reason>
commit     <sha> <subject>   pushed to <branch>, PR <link>
compound   <path written, or: nothing cleared the bar>

left out   <anything deliberately not done, or "nothing">
```

If the run stopped, replace everything from the stop point with one line saying
which stop fired and what the tree looks like now.

## Notes

- `/dev` still works mid-run and afterwards; this command writes `phase: build`
  and then whatever later phases write, same as running them by hand.
- This does not replace implementing by hand → `/simplify` → `/code-review` → `/commit`.
  Run those by hand when the change is one you want to see before it ships;
  reach for this when the change is routine and the acceptance command is real.
- A Stop hook, `lfg-guard`, checks this run. It sends the turn back once if the
  `accept:` command has not passed after the last edit, or if the `commit` line of
  the report does not name the branch and commit that are on `origin`. Keep the
  `lfg:` and `commit ... pushed to <branch>` lines in the shape shown above.
- While waiting or answering a status question, include a line
  `lfg-paused: <reason>`. A stop report includes a line `lfg-stop: <reason>`.
- Run acceptance in its own shell call after all edits. A compound call that both
  writes source and tests is weak evidence that the final tree passes.
