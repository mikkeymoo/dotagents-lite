---
name: sql-review
description: Spawn the sql-reviewer agent on a .sql file, the staged or uncommitted .sql diff, a pasted query, or a .py/.ps1 wrapper, after collecting the intake it needs. Typed only. Do not use for writing a query, or code with no SQL in it. Use when a query is about to run or ship and needs a wrong-numbers review.
disable-model-invocation: true
metadata:
  trigger: "/sql-review <file | diff | query text | wrapper.py> — invoke by name"
---

# /sql-review

Run `sql-reviewer` on one target and print its verdict. The agent cannot ask you
anything mid-run, so this command gathers the intake first and stops with the
agent's **Open questions** when it returns them.

## Resolve the target from `$ARGUMENTS`

- A path ending in `.sql`: that file.
- `diff`: every `.sql`, `.py` and `.ps1` file in `git diff --cached --name-only`,
  `git diff --name-only` and `git ls-files --others --exclude-standard` together,
  each path once. One spawn per file.
- A path ending in `.py` or `.ps1`: the SQL strings inside it, plus the wrapper
  itself (which client runs them, how values reach them).
- Anything else: the text is the query.
- Blank: ask which of the above.

## Intake, before the spawn

Read the target. Fill what the text settles, ask `AskUserQuestion` for the rest,
one question per gap, never more than four:

1. **Target database**: which server and database, its SQL Server version, and
   where its schema is documented (a DDL file, a migration folder, a skill).
2. **Destination**: invoice, Power BI model, client deliverable,
   ad-hoc answer.
3. **Claimed grain**: one row per what, in the author's words.
4. **Live checks**: allowed (default) or offline for this run.

## Spawn

`Agent` with `subagent_type: sql-reviewer`. The prompt carries the
target path or text, the four intake answers, and the line "Read
`~/.claude/skills/sql-review/references/` for the target's check list before the
first finding." Pass `isolation` only when the agent must write a scratch file.

## After

- **Open questions** came back: print them, collect answers with
  `AskUserQuestion`, spawn again with the answers appended. Do not answer on
  the author's behalf.
- A verdict came back: print it unchanged, findings first. Then offer the
  Unverified commands one at a time; run the ones the user approves with the
  read-only client they name and paste the output under the finding.
- `Do not run` on an invoice destination: say so in one line and stop. Fixing the
  query is a separate turn, through `/code-review --fix` or by hand.

## References

`references/checks-tsql.md` holds the generic T-SQL checks that
`agents/sql-reviewer.md` does not carry in its body. Add a check there with the
wrong result it prevents and the source it came from; the agent body stays a
procedure.
