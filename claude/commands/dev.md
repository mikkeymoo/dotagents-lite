---
description: Where you are in the seven-phase cycle, the raw state, and the next command to type
argument-hint: "[nothing -- it reads the task file and git]"
allowed-tools: Read, Glob, Grep, Bash
---

Say where this task stands in the cycle and what the next command is. Nothing
else — this command reports, it does not do the phase it names.

The seven commands are independent and none of them remembers the others ran.
This is the only piece that does, on demand.

## Steps

1. Read `.claude/CURRENT_TASK.md` in the current project. Line 1 carries the
   marker, e.g. `phase: plan`.
2. If there is no file, report the no-file shape below and stop. **Do not create
   one.** No task file means a small change, which is the normal case, not an
   error to correct.
3. If there is a file, report: the goal in its own words, anything still open
   under `Open questions` — an unanswered question from SPEC is the most common
   reason a later phase produces the wrong thing — and the phase, worked out
   as in step 4. Then grep the file for placeholders and report every hit under
   `open:` too, with its line number:

   ```bash
   grep -nE 'TBD|TODO|\{\{|NEEDS CLARIFICATION' .claude/CURRENT_TASK.md
   ```

   `accept: TBD` on line 2 is the one that matters most: `/blueprint` has not run,
   or ran and did not finish, and nothing downstream can verify the work until
   it is a real command.
4. **The marker records the last phase that wrote it, and only four phases
   write.** `/grill-me` writes `spec`, `/blueprint` writes `plan`, `/compound`
   writes `learn`; the `build` marker is written by whoever implements, if
   anyone does. BUILD, TEST, REVIEW and SHIP otherwise leave no mark, so a
   marker reading `build` means "BUILD has run" — it does not mean TEST and
   REVIEW have not.
   Work the rest out from evidence, and say which you are reporting:
   - `git status --short` clean and the marker says `build` → already shipped,
     or the work was reverted. Check `git log --oneline -3` before guessing.
   - dirty tree, marker `build` → you are somewhere in TEST/REVIEW. Report review as unverified unless the session has evidence for this diff;
     name the next review step rather than asking the user to reconstruct the history.
   - dirty tree, marker `spec` or `plan` → _that_ is a stale marker: code exists
     that the marker does not know about. Say so.

   Never report a phase as fact when you inferred it. "marker says build, tree
   is dirty, so TEST or REVIEW" is the honest form.

## The cycle

```
1 SPEC    /grill-me                        out: .claude/CURRENT_TASK.md
2 PLAN    /blueprint                       out: files in scope + acceptance command
          /redteam (optional)              three lenses attack the plan before build
3 BUILD   implement directly | engineer agent | /lfg
4 TEST    /tdd, and verify before "done"
5 REVIEW  /simplify, then /code-review     (+/security-review, +/sql-review for T-SQL)
6 SHIP    /commit                          out: pushed branch, draft PR
7 LEARN   /compound                        out: a learning in docs/solutions/, or nothing
```

**Route with the Task routing table in `CLAUDE.md`.** Quick work can stay inline
without a task file. Normal work needs explicit scope and acceptance; high-risk
work needs domain checks and independent review. Do not infer complexity from
file count or require an engineer for a cohesive small change.

REVIEW is the one whose absence actually costs something. There is no second
reviewer here, so a skipped `/code-review` is not a shortcut, it is the review
not happening. Say so if it has not run; then stop — nothing here refuses.

## State

Print this snapshot first, whether or not a task file exists:

1. **Task.** The `phase:` and `accept:` lines (first two) of
   `.claude/CURRENT_TASK.md`, or `task: none`.
2. **Agents.** The subagents and background tasks this session can see
   running, name and one-line purpose, or `agents: not listable from here`
   rather than a guess.
3. **Tree.** `git status --short`, or `tree: clean`.
4. **Log.** `git log --oneline -3`.

```
task:    <phase line> | <accept line>      (or: none)
agents:  <name -- purpose, one per line>   (or: none running / not listable from here)
tree:    <git status --short output>       (or: clean)
log:     <three oneline commits>
```

## Output

After the snapshot, four lines, no more:

```
task:  <goal, one line>
phase: <marker>, tree is <clean|dirty> -> <where that puts you>
open:  <unanswered question, or a placeholder hit with its line>   (omit if none)
next:  <the command to type>
```

With no task file, two lines and nothing else — do not invent a phase for work
that never declared one:

```
task:  no task file -- small change, which is the normal path
next:  implement inline or delegate an independent task, then /simplify, then /code-review, then /commit
```
