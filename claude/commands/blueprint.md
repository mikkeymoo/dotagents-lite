---
description: Phase 2 of the cycle -- plan mode writes the plan, architect reviews it
argument-hint: "[what to plan, if there is no spec file yet]"
allowed-tools: Read, Glob, Grep, Bash, Agent, Edit, Write, EnterPlanMode, ExitPlanMode
---

PLAN. Plan mode writes the plan; `architect` reads it back, because a solo
repo needs its only second opinion from someone who did not write the plan.

Task: **$ARGUMENTS**

## Where the spec comes from

Read `.claude/CURRENT_TASK.md` in the current project if it exists — that is
what `/grill-me` writes. If it does not exist, **do not stop
and do not create one**: use `$ARGUMENTS` as the task and carry on. A plan
command that demands a spec file first is a plan command nobody runs.

If `$ARGUMENTS` is empty and there is no task file, ask what to plan. That is
the only case where this stops.

## Steps

1. **Enter plan mode** (`EnterPlanMode`). Read enough to plan against reality,
   not against the prompt; if that means sweeping many files for a conclusion,
   that is `scout`'s job. Write the plan: files in scope in the order they get
   touched, the exact acceptance command, and what breaks if this is wrong. The
   plan file lands in `.claude/plans/` in the project (`plansDirectory` in
   settings.json), and `Ctrl+G` opens it in the editor before you accept it.
   **1a. Look up prior lessons.** Pull the task's distinctive terms (tool, file,
   table or hook names) and `grep -ril` them over the project's `docs/solutions/`
   and any `DECISIONS.md`.
   Put each match under a **Prior lessons** heading in the plan, one line with its
   source; no match means no heading.
2. **Spawn `architect` to review it**, still inside plan mode: hand it the plan
   and the spec and ask for holes — a file it missed, an acceptance command that
   would pass on a wrong implementation, a risk left out. Read the review
   critically; apply what is right and note what was declined and why. Use the Task routing table in CLAUDE.md: independent review is for high-risk work or a plan that benefits from a fresh context, not a file-count threshold.
3. **Exit plan mode** (`ExitPlanMode`). Accepting the plan titles the session
   after it, which is what `/resume` will list.

## Output

Append to `.claude/CURRENT_TASK.md` (create it if the task warrants a file at
all — Quick work may not), set the marker on line 1 to `phase: plan`,
and replace line 2 with the real command: `accept: <the exact command>`, no
placeholder left. Line 2 is where `/dev` and `/lfg`
look for it, so the `**Acceptance**` line below repeats it in prose but does
not replace it:

```markdown
## Plan

**Files in scope** — the list, in the order they get touched.
**Acceptance** — the exact command that proves it works, and its expected output.
**Risks** — what breaks if this is wrong, and what is hard to reverse.
```

`accept:` is the load-bearing line. The implementer gets it,
and phase 4 runs it. A
plan with no acceptance command has not finished. If nothing can prove the
work by command — a wording change, a one-off report — write
`accept: manual: <what to look at>` so the line is filled and it is clear
there is nothing to run.

The command must exercise the behaviour: a test, a run of the script, a query
whose count is checked. `grep` for a phrase in docs or `test -f` on a new file
proves the text was typed, not that the feature works; use either only beside a
behaviour check, never as the whole line.

## Multi-unit work: the run-spec

When the plan splits into two or more units that should ship as separate
commits and run hands-off, also write the plan as a run-spec file (say
`docs/specs/<name>.md`) that `/lfg <path>` can take as its request. `/lfg`
supplies the stop list, the report block and the push; the spec supplies the
units, their order and the authorisations. Use this skeleton and fill every
bracket from the plan; drop a section that has nothing to say:

```markdown
# <name>: <one-line goal>

Spec and plan of record, <date>. Decisions taken: <list>. Reviewed by: <architect, /redteam, or none>.

## How to run this with /lfg

**One `/lfg` run goes through every unit, in order:**

    /lfg <path to this file>

The run is a loop. Start at the first unit whose Progress row is empty. For each unit: build it,
pass its acceptance, `/simplify` and `/code-review` it, fill its Progress row, commit it staged by
path (subject `<name> U<n>: ...`) and push the working branch. One unit per commit, never one commit
across two units.

- **Parallel units:** <units that share no source file, run as `engineer` with `isolation: "worktree"`;
  the executive merges after the first is pushed and re-runs the acceptance command>. A unit that edits
  files both touch starts only after both are on the branch.
- **A stop ends the whole run.** Pushed units stay pushed; the stopped unit has nothing pushed and is
  left in the tree. The report names the stop.
- **Resuming** is the same command; the Progress table says where to pick up. Done units are never redone.
- **Delegate per unit** to `engineer` with the unit text, its files and its acceptance. The executive
  keeps diff review, `/code-review`, stop decisions, commit and push. <No `scout` for anything that
  produces SQL or DAX.>
- **Context:** compaction will happen. This file's Progress table and `.claude/CURRENT_TASK.md` are the
  record; update both after each push.
- **Final report:** one `/lfg` report block per unit, each with its own `accept` output and pushed sha.

**Acceptance per unit.** <The exact command, e.g. `npm test`>, green for every unit. The unit's named new
tests must appear in the runner's list output; the executive checks that, not the engineer's report.
<Extra acceptance for the last unit, e.g. live probes written up with a PASS or a named result.>

**Authorised in advance (not /lfg stops):** <each write, install, or external call the run may make,
scoped to a named environment; reading is implied>

**Still stops (in addition to /lfg's own list):**

- <any write outside the named environment>
- <a new dependency>
- <a pinned output or test that must not change>
- <a unit-specific acceptance failing after two fix attempts>

## Units

### U1: <name>
Files: <list>. Does: <what>. Accept: <command and expected output>.

## Progress

| Unit | Commit | Accept output | Notes |
| ---- | ------ | ------------- | ----- |
| U1   |        |               |       |
```

A single-unit plan does not need this; the `accept:` line is enough for `/lfg`.

Then state the next step under the Task routing policy. Stop after the plan unless
the user already authorized hands-off execution, including `/lfg`; in that case
continue within the accepted scope without asking for the same authorization again.
