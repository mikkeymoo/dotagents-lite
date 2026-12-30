---
name: shortcut-ledger
disable-model-invocation: true
description: Collect deliberate shortcut markers into a ledger so a deferral cannot quietly become permanent. Use when the user asks what was deferred, what shortcuts were taken, to list the shortcuts, or invokes /shortcut-ledger. Do not use for ordinary TODOs or a bug list.
metadata:
  trigger: Asking what was deliberately simplified and never revisited
  origin: adapted from DietrichGebert/ponytail (ponytail-debt), with the marker renamed to shortcut
---

# Shortcut Ledger

`rules/karpathy-pitfalls.md` says that a corner cut on purpose gets a marker
naming its ceiling and the trigger to revisit:

    # shortcut: global lock, per-account locks if throughput matters

There is no second reviewer here and no backlog grooming meeting, so nothing
else will ever surface those again. This skill is the thing that does.

## Scan

Skip vendored and build output. Cover the comment prefixes this machine
actually writes — `#` for Python and PowerShell, `//` for JS and C#, `--`
for T-SQL:

```bash
grep -rnE '(#|//|--) ?shortcut:' . --exclude-dir=.git --exclude-dir=node_modules --exclude-dir=dist --exclude-dir=build --exclude-dir=__pycache__ --exclude-dir=.venv --exclude-dir=shortcut-ledger --exclude='karpathy-pitfalls.md' || true
```

Two exclusions are load-bearing and both are deliberately narrow. The comment
prefix keeps prose that merely mentions the convention from matching.
`--exclude-dir=shortcut-ledger` and `--exclude=karpathy-pitfalls.md` drop the
only two files that document the marker, each carrying a worked example that
would otherwise head every ledger.

Do not widen that to `--exclude='*.md'`. The skills, agents, commands, and
rules in this repo are all markdown, so excluding markdown hides real markers
and reports a clean ledger that is simply false, which is the exact failure
this skill exists to prevent.

`grep` exits 1 when it matches nothing. That is the clean-ledger case, not an
error, which is what `|| true` is for.

If a stack here uses another comment prefix, widen the alternation rather than
dropping the prefix requirement.

## Output

One row per marker, grouped by file:

    <file>:<line>, <what was simplified>. ceiling: <the limit named>. upgrade: <the trigger>.

The convention is `shortcut: <ceiling>, <upgrade trigger>`, so read the ceiling
and the trigger straight out of the comment. Do not invent either one. If the
comment names only a ceiling, that is the finding, not a gap to fill in.

Tag any marker with no upgrade trigger `no-trigger`. Those are the ones that
rot, because nothing will ever tell you it is time.

Close with `<N> markers, <M> with no trigger.` When the scan is empty, say
`No shortcut debt. Clean ledger.` and stop.

## Boundaries

Reads and reports. Changes nothing, fixes nothing, deletes no marker. Write the
ledger to a file only if asked for one.

A marker is not a bug report. Whether a ceiling is worth raising is a judgment
for the person reading the ledger — this skill only makes sure they get to
make it.
