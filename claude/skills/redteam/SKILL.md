---
name: redteam
description: Attack a plan with three independent reviewers (breaker, skeptic, pre-mortem), then keep only the findings that survive a check against the code. Invoke by name for a plan that touches data, money, client output or something hard to reverse; a smaller plan gets /blueprint's single architect pass. Do not use for reviewing a diff already written (/code-review) or a plan with nothing hard to reverse.
argument-hint: "[plan path] (blank: CURRENT_TASK.md or the newest plan file, whichever is newer)"
disable-model-invocation: true
metadata:
  trigger: "/redteam, invoke by name"
---

# redteam

A plan reviewed by the session that wrote it is reviewed by its author. This
sends it to reviewers who never saw the conversation, each told to break it
from one direction, then checks every objection against the code so the
report holds defects, not debate. It reviews plans; a diff goes to
`/code-review`. It never edits code.

What the user typed after `/redteam`: `$ARGUMENTS`. If that still reads
`$ARGUMENTS` or is blank, nothing was passed.

## Step 1: find the plan, say what it costs

The arguments, trimmed, are one path (it may contain spaces). If a path was given and does not exist, stop and name it.
Never fall through to another plan.

Without a path, compare two candidates:

- the `## Plan` section of `.claude/CURRENT_TASK.md`, which is what the
  implementer reads;
- the newest `.md` in `.claude/plans/`, where plan mode writes. Old plans pile
  up there, so the newest file may belong to an earlier task.

Take the newer of the two by modification time. Neither: take the plan from
the conversation and write it verbatim to a `mktemp` file, never
inside a repo; Step 4 deletes it. No plan anywhere: ask what to review, in
one line, and stop. Also note the spec, the rest of `CURRENT_TASK.md`, if one
exists: "does not do what was asked" is a finding only the spec can support.

Print one line: the plan path, its modified time, its first heading, and the
cost: "3 reviewers (1 Opus, 2 Sonnet), roughly 75-150k tokens". If the plan
file is more than a day old, ask before spawning whether it is the right one.

## Step 2: three reviewers, in parallel

Record `git status --porcelain`. Spawn three `architect` agents in one
message, `run_in_background: false`, so all three come back together; the
`model` value per call overrides the agent's default. Each prompt
holds: the plan path, the spec path if any, the repo root, its lens, the
finding format, and this line verbatim:

> Read-only. Do not run the plan's commands, its tests, installers, or
> anything that writes; read files and grep. No evidence, no finding: reply
> `none` rather than pad. Your usual **Unverified** section is welcome.

Nothing from the conversation goes in: a reviewer that read the reasoning has
been persuaded by it.

| Lens           | Model    | Prompt core                                                                                                                                                                                                                                                                   |
| -------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Breaker**    | `opus`   | Assume the plan is wrong and find where. A file it must touch but does not list; a caller, test or config the change breaks; an edge case in the data (empty, duplicate, NULL, Unicode, a path with spaces); an acceptance command that would pass on a wrong implementation. |
| **Skeptic**    | `sonnet` | Assume the plan is too big. A step that need not exist; something the repo, the stdlib or an installed dependency already does (grep for it); a simpler route to the same acceptance; scope that drifted from the spec.                                                       |
| **Pre-mortem** | `sonnet` | It is two weeks later and this went badly. Write the incident in three lines, then find the plan line that allowed it: data loss, an irreversible step, a secret or client data exposed, a deploy, hook or CI job this repo depends on.             |

Finding format, at most six, most severe first, under 500 words:

```
<n>. <one-line defect>
   where:    <plan line quoted, or file:line>
   scenario: <concrete input or state> -> <what goes wrong>
   fix:      <the plan change that removes it>
```

Run `git status --porcelain` again when they return. Any difference is a
reviewer that wrote something: report it at the top and do not continue
until the user has seen it.

## Step 3: verify every finding yourself

Start only when every reviewer has replied or failed. This is the step that
makes it a review instead of a pile of objections.

1. **Merge** duplicates across reviewers; a defect two lenses found
   independently is stronger, so note which found it.
2. **Check each against the repo.** Open the file, run the grep, read the
   lines it cites. Then label it:
   - **CONFIRMED**: the code or the plan shows it.
   - **PLAUSIBLE**: consistent with the code, but needs a run or data to
     prove.
   - **REJECTED**: quote the `file:line` or plan line that contradicts it.
     No quote, no rejection: it stays PLAUSIBLE. You wrote the plan; this
     rule is what stops the author overruling the reviewer on feel.

Never pass a finding through on the reviewer's say-so.

## Step 4: report, then ask

```
redteam  <plan path>
reviewers  breaker 4 | skeptic none | pre-mortem 3

#  verdict    lens            defect                                      fix
1  CONFIRMED  breaker+premort  accept: runs `npm test`, no test covers X   add a test for X to the plan
2  PLAUSIBLE  pre-mortem      ...                                         ...
3  REJECTED   skeptic         ...                                         -- <quoted contradiction>

summary  <n> confirmed, <n> plausible, <n> rejected
```

If any reviewer neither replied nor failed cleanly, the summary line reads
`INCOMPLETE: <lens> did not reply` instead of the counts, so an empty table is
never mistaken for a clean plan.

Then ask which CONFIRMED and PLAUSIBLE fixes to apply. `AskUserQuestion`
takes at most four options per question and four questions per call: group
the fixes four to a question, multi-select. One fix is a yes-or-no question;
more than sixteen are asked in plain text by number. A shrug changes nothing.

Apply the picked fixes to the plan that was reviewed and, when that was a
`.claude/plans/` file, to the `## Plan` section of `CURRENT_TASK.md` as well,
since that is what the implementer reads. A changed acceptance command replaces the
line starting `accept:` in `CURRENT_TASK.md`, and only when the reviewed plan
is that task's plan; otherwise print the new command and leave the file
alone. A conversation plan's fixes are listed for the user, and the temp file
from Step 1 is deleted, whether or not the run got this far.

## Notes

- Zero confirmed findings from three replies is a result, not a failure. Say
  so and stop; re-running until something turns up is how a reviewer invents
  objections.
- Haiku is not a reviewer here: a missed defect costs more than the tokens.
