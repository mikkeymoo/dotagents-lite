---
name: verify
description: Prove work actually works before calling it done. Use before claiming a task is complete, a bug is fixed, or a change is safe to commit. Also use when building or changing an HTML report, dashboard or table-heavy page, branded or not; it holds the report checklist. Do not use for planning or exploring, where nothing has been built yet.
metadata:
  trigger: About to say "done", "fixed", "should work", or "that's complete"
  origin: written for dotagents; fills a gap no published skill covers for PowerShell/SQL/Power BI
---

# Verify Done

There is no second reviewer here; nothing catches a wrong claim except this step.

## The rule

Never assert that something works. Report what you ran and what it printed.

"This should work" is banned. So is "the fix is complete" with no command behind it.

## Before claiming done, produce three things

1. **The command you ran** — verbatim, copyable.
2. **Its actual output** — pasted, not paraphrased. Truncate long output at the part
   that proves the claim, and say you truncated it.
3. **What remains unverified** — the parts you did not or could not exercise.

If you cannot produce item 1, you have not verified anything. Say so plainly:
"I have not run this. To verify: `<command>`."

## Choosing the check

Pick the cheapest command that would **fail** if the change were wrong. A check
that passes whether or not your edit landed proves nothing.

| Change            | Check that can fail                                                      |
| ----------------- | ------------------------------------------------------------------------ |
| PowerShell script | run it against real input; `-WhatIf` first when it writes                |
| SQL query         | run it, then check row counts against a known-good baseline query        |
| DAX measure       | compare the measure against a hand-computed total for one filter context |
| PBIP edit         | reopen the project; confirm the report renders and the visual binds      |
| Node hook         | pipe a sample event JSON into it and read the exit code                  |
| Python script     | run it; for a pure function, run the function on a known input           |
| HTML page/report  | open it in a browser at two widths; read the screenshot, not the source  |
| Config edit       | re-read the file back, or run the tool that consumes it                  |

For an HTML report, dashboard or table-heavy page, open `references/html-report.md` and check
the rendered page against each item before claiming done.

## Prove the check can fail

Required for hooks, guards and billing logic; optional elsewhere.

- **Changing code no test covers:** first record its current output on representative
  input, as a test where a runner exists or as saved output otherwise. That records what
  the code does today, not that it is right. Afterwards, explain every difference.
- **Adding or relying on a test:** once it passes, plant one small bug in a scratch copy
  or worktree of the code it covers (flip a condition, drop a filter), run it and see it
  fail. If it still passes, it proves nothing; fix the test. Never plant the bug in a
  live system or in a linked config file. Rerun the check on the real code last.

Report the planted bug and the failure line with the evidence.

## Failure modes to name out loud

- **Edited but never executed.** The file changed; the behavior is unproven.
- **Ran a different thing.** Tested a helper, not the path the user hits.
- **Passing vacuously.** Zero rows returned, no tests collected, script exited early.
  A green result with an empty denominator is a red result.
- **Baseline never taken.** Without a before-number, an after-number proves nothing.
- **One filter context.** A DAX measure correct at the total is routinely wrong sliced.

## When verification is impossible

Some things genuinely cannot be checked from here — a report that needs Power BI
Desktop open, a query against a workspace you lack credentials for. That is fine.
What is not fine is letting it pass silently. End with the explicit line:

> Unverified: `<what>`. To confirm, run `<command>` / open `<thing>` and check `<observable>`.
