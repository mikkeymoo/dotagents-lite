---
name: systematic-debugging
description: Find the root cause of a bug instead of patching the symptom. Use when something returns a wrong number, fails intermittently, or when the second fix attempt has failed. Do not use for a failure whose cause is already known, or building a new behaviour (tdd).
metadata:
  trigger: Wrong output, silent failure, "it worked yesterday", or a fix that did not hold
  origin: merged from obra/superpowers systematic-debugging and mattpocock/skills diagnosing-bugs
---

# Systematic Debugging

A wrong number is worse than an error. Errors announce themselves; a bad join or a
mis-filtered measure returns a plausible figure that ships. Trace it, do not guess.

Stop patching after the **second** failed fix. Two misses means the model of the
problem is wrong, not the code.

## Phases

### 1. Reproduce

Get a command that fails on demand. No reliable repro means no fix — only a
coincidence. Record the exact input, the exact output, and what you expected instead.

### 2. Minimize

Cut until removing one more thing makes the failure disappear. For a SQL query,
strip joins one at a time and watch the row count. For a script, delete branches.
The smallest failing case usually names the bug outright.

### 3. Hypothesize, then instrument

Write down what you believe is happening **before** looking. Then instrument to
prove or kill it. A hypothesis you cannot disprove with a command is not a
hypothesis, it is a hope.

| Stack      | Instrument with                                                                                                                 |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------- |
| PowerShell | `Write-Host` on the pipeline shape, `Get-Member` on unexpected objects, `-WhatIf`, `$ErrorActionPreference = 'Stop'`            |
| SQL        | run the CTEs one at a time; `COUNT(*)` before and after each join; `GROUP BY ... HAVING COUNT(*) > 1` to find the duplicate key |
| DAX        | strip to the bare aggregate, then add one filter at a time; check `CALCULATE` context transitions                               |
| Python     | print at the boundary, not the middle; check `dtype` and row count after each transform                                         |
| Node hooks | pipe a sample event JSON in and read the exit code and stderr                                                                   |

### 4. Fix the cause

The fix should explain every observed symptom. If it explains only the one you
looked at, keep going — you found _a_ bug, not _the_ bug.

### 5. Prove it

Re-run the repro from phase 1. Then re-run the case that already worked, to catch
the regression you just introduced. Use `verify` to report it.

## Usual suspects for this stack

- **Row count changed after a join** — a one-to-many you read as one-to-one. Count
  distinct on the join key before blaming the data.
- **Correct total, wrong slice** — DAX filter context, not arithmetic.
- **Works in the shell, fails in the hook** — different working directory, different
  encoding, or `~` expanding differently under Git Bash.
- **Mojibake in output** — UTF-8 boundary; check the encoding at the read, not the write.
- **Intermittent** — ordering or a cache, almost never randomness.
