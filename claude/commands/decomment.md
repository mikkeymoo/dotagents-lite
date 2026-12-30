---
disable-model-invocation: true
description: Strip narration comments from the diff, or a path, without touching code
argument-hint: "[path or glob; blank means the working-tree diff plus untracked files]"
allowed-tools: Read, Edit, Bash, Glob, Grep, Agent
---

Comment-only cleanup pass. Enforcement is off by default; run this when a
cleanup is useful. Code does not change in this pass. Report a comment that
should become an identifier rather than refactoring it here.

Scope: **$ARGUMENTS**. If empty, the files in `git diff --name-only` plus
`git ls-files --others --exclude-standard`, skipping `.md`, `.txt`, `.html`,
`.xml`, `.csv`, `.tmdl`, `.dax`, `.pbir` and anything under `node_modules/`,
`dist/`, `build/`, `vendor/`, `fixtures/`, `.venv/`. Say what is in scope
before editing; if it is more than fifteen files, list them and ask which.

## The rule, applied to every comment in order

Stop at the first step that matches.

1. **Narration.** Restates the code beneath it, names the step ("now loop
   through", "call the helper"), labels a section, marks the end of a block, or
   is a banner. **Delete.**
2. **Change narration.** Describes what changed, what was there before, when,
   or which task it was for ("previously", "fixed on", "added for the X flow").
   Addressed to a reviewer, not a reader. **Delete**; if the why is worth
   keeping, it belongs in the commit message, and say so in the
   report.
3. **Moving target.** Points at a spec section, a design doc, or a line number
   that will drift. **Delete**, or rewrite to the substance, or to a stable
   reference (an issue ID, a maintained README).
4. **Bloated why.** Real reasoning, but five lines where one non-obvious fact
   is what the reader needs at that line. **Trim** to that fact.
5. **Stale.** Describes code that is no longer there. **Delete.**
6. **Real context.** A constraint, an invariant, a landmine, a deliberate
   omission, a pointer out of the file, a tool directive. **Keep**, untouched.

Never touch: shebangs, license headers, tool directives (`eslint-`, `noqa`,
`tsqllint-`, `PSScriptAnalyzer`, `type:`), `TODO`/`FIXME` with a marker,
`shortcut:` and `keep:` markers, PowerShell comment-based help, docstrings and
JSDoc that answer something the signature does not. Test files keep their
Arrange/Act/Assert and Given/When/Then lines.

## Steps

1. Build the scope list and print it.
2. For each file, apply the rule above with `Edit`, one file at a time. For
   more than five files, hand the list to `engineer` with this file's rule
   section pasted into the prompt; review its diff before step 4.
3. Where a deleted comment was the only thing making a line readable, leave the
   code alone and add the line to **Needs a rename**.
4. Run the check. `accept:` on line 2 of `.claude/CURRENT_TASK.md` if the file
   exists, else the project's test or lint command, else `git diff --stat` and
   say no check ran.
5. Report.

## Report format

```
files      <n> in scope, <n> touched
removed    <n> narration, <n> change narration, <n> moving target, <n> stale
trimmed    <n>
kept       <n>
needs a rename   <path:line, one per line, or "none">
check      <command>  <pass|fail|none>
```

## Notes

- This never commits. Review the diff, then `/commit`.
- It is the post-hoc half. If the same files keep coming back through here, the
  fix is in the prompt that wrote them (`agents/engineer.md`, `CLAUDE.md`),
  not in running this more often.
