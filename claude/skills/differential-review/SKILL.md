---
name: differential-review
disable-model-invocation: true
description: "Security-focused review of a diff, commit range or PR: classify each changed file by risk, read removed code through git history, count callers of what changed, check that changed code has a test, then write a findings report. Use when asked to review a change for security problems, check whether a change re-introduces a bug that was fixed before, or find what else a change could break. Do not use for greenfield code with no baseline, formatting-only or docs-only changes, or a correctness review of this repo's own edits (use /code-review)."
license: CC-BY-SA-4.0. Derived from trailofbits/skills; see "Attribution" at the end.
metadata:
  trigger: Reviewing a diff, commit range or PR for security regressions and blast radius
  origin: Hand-ported and trimmed from trailofbits/skills plugins/differential-review (CC BY-SA 4.0) to Node, PowerShell, Python, C# and T-SQL; see "Attribution" at the end
---

# Differential Security Review

A change is judged against what it replaced. The removed lines say what the code was
protecting; the callers say how far a mistake travels; the tests say whether anyone
would notice.

## Rules

1. Rank by risk, never by size. A two-line change to a check can matter more than a
   400-line move.
2. Every finding carries a `path:line`, a commit or blame reference, and a concrete
   input or sequence that triggers it. No generic advice.
3. State what was not covered and how confident the review is.
4. Write the report to a file, not only to chat.

| Excuse | Do instead |
| ------ | ---------- |
| "Small PR, quick look" | Classify by risk first. |
| "Just a refactor" | Treat as HIGH until the old invariants are shown to survive. |
| "Git history takes too long" | Run the blame step; it is where regressions show. |
| "Blast radius is obvious" | Count the callers. |
| "No tests, not my problem" | Missing tests raise the rating. |

## Phase 0: Triage

```bash
git diff <base>..<head> --stat
git log <base>..<head> --oneline
git diff <base>..<head> --name-only
```

Size the work by changed files: under 20 read every dependency, 20 to 200 read one hop
out from the risky files, over 200 follow critical paths only.

| Risk | Triggers |
| ---- | -------- |
| HIGH | Auth, permissions, crypto, secrets, external calls, SQL built from strings, deserialisation, file or process execution, a removed check |
| MEDIUM | Business logic, state changes, new public functions or endpoints, schema changes |
| LOW | Comments, tests, logging, UI text |

## Phase 1: Read both versions

For each changed region write BEFORE, AFTER, the behaviour change, and the security
consequence. For every removed or weakened check:

```bash
git log -S "removed_code" --all --oneline
git blame <base> -- <file>
```

Escalate when the removed code came from a commit whose message says fix, security or
CVE, or was added in the last month. A pattern that was added, removed for a security
reason, and added again is a regression: CRITICAL.

## Phase 2: Test coverage

List changed production files and changed test files separately. For each changed
function search the tests for its name. A new function with no test, a changed
validation with unchanged tests, or logic over 20 lines with no test raises the risk
one level.

## Phase 3: Blast radius

Count callers of each changed function with `grep -rn "name(" .` over the source
extensions in use. 1 to 5 is LOW, 6 to 20 MEDIUM, 21 to 50 HIGH, over 50 CRITICAL. A
HIGH-risk change with HIGH or CRITICAL radius gets the deepest read and goes first.

## Phase 4: Deep read of HIGH items

For each HIGH function map the entry conditions, what it reads and writes, what it
calls, and which trust boundary it crosses. Ask what must always be true and whether
the change keeps it true. Ask why the code changed, why the old code existed, and what
fails in production. Look for the same check in sibling code and whether the diff
removed it in only one place.

## Phase 5: Attacker view (HIGH items only)

Name who can reach the code (anonymous, authenticated user, another service, a file a
user supplies), the exact inputs they control, and the steps to the bad outcome. Rate
it: exploitable now, exploitable under a stated precondition, or theoretical. Drop a
scenario you cannot walk through step by step.

## Patterns to check, by stack

- **Removed validation.** `git diff <range> | grep "^-"` for dropped `if`, `throw`,
  `raise`, `assert`, `ValidateScript`, `ArgumentNullException.ThrowIfNull`, or a
  `WHERE` clause. Was it moved, or lost?
- **Node.** `child_process.exec` with interpolated input, `eval` or `new Function`,
  `path.join` on user input without a root check, `JSON.parse` of untrusted input
  without a schema, prototype pollution through object merges, secrets in logs.
- **PowerShell.** `Invoke-Expression` or `& $var` on input, `-ExecutionPolicy Bypass`,
  `ConvertTo-SecureString -AsPlainText`, credentials in parameters or transcripts,
  `Invoke-WebRequest | iex`, broadened `-Force` or `-Recurse`.
- **Python.** `subprocess` with `shell=True`, `pickle` or `yaml.load` on untrusted
  data, string-built SQL, `verify=False`, `assert` used as a check (stripped by `-O`),
  bare `except` hiding a failed check.
- **C#.** String-built `SqlCommand`, `BinaryFormatter` and friends, `Process.Start`
  with input, `[AllowAnonymous]` or a removed `[Authorize]`, `ServerCertificate`
  validation callbacks returning true, `Path.Combine` on user input.
- **T-SQL.** Dynamic SQL via `EXEC(@s)` or `sp_executesql` with concatenation,
  `EXECUTE AS` widening, `GRANT` or role changes, `TRUSTWORTHY ON`, a dropped `WHERE`
  on `UPDATE` or `DELETE`, `xp_cmdshell`, credentials in a linked-server definition.
- **Double accounting.** The same decrement or insert performed in two related paths
  for one event.

## Report

Write `DIFFERENTIAL_REVIEW_REPORT.md` beside the work (not inside a client-data
repo's tracked tree). Sections: scope and base..head; method and coverage limits;
findings, each with severity, `path:line`, evidence from blame or history, trigger,
and fix; test-coverage gaps; blast-radius table; what was not reviewed; confidence.
Findings come first, most severe at the top.

## Before delivering

- Every changed file was classified.
- Blame was read on every removed security-relevant line.
- Blast radius counted for each HIGH item.
- Each finding has a line reference and a concrete trigger.
- The report file exists and the user has its path.

## Attribution

Hand-ported from `trailofbits/skills`, `plugins/differential-review` (author Omar
Inuwa), licensed CC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0/. This
file is a shortened adaptation: the Solidity and Rust examples became Node,
PowerShell, Python, C# and T-SQL patterns; the separate methodology, adversarial,
patterns and reporting files and the adversarial-modeler agent are folded into the
phases above. Under the licence this file stays CC BY-SA 4.0.
