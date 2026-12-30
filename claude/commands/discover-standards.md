---
description: Read this repo and propose paths:-scoped rule files -- proposes, never writes unasked
argument-hint: "[a stack or directory to focus on, optional]"
allowed-tools: Read, Glob, Grep, Bash, Agent, Write
---

Propose the per-stack rules this repo has earned, as `.claude/rules/*.md` files
with `paths:` frontmatter, so they load only when a matching file is touched (Claude Code loads a
`paths:` rule when the model reads or edits a file the glob matches). Write nothing until the proposals have been read and accepted one by one.

Focus: **$ARGUMENTS** (empty means the whole repo).

## Steps

1. **Read the repo with `scout`** (read-only, Haiku). Ask it for: the stacks
   present and where each lives (globs, not prose); the config that already
   states a convention (`.editorconfig`, `.tsqllintrc`, `PSScriptAnalyzerSettings.psd1`,
   `pyproject.toml`, `.eslintrc`, `Directory.Build.props`, a CONTRIBUTING file);
   the test runner and how it is invoked; three recurring patterns a new file
   would be expected to follow (naming, error handling, a helper everything
   uses); and anything the repo's own `CLAUDE.md` already says, so the rule does
   not repeat it. Conclusions only, with file paths as evidence.
2. **Draft at most three rule files.** One per stack that has more than a
   handful of files. Each is short (under 40 lines), states rules as
   imperatives with a one-line reason, and cites the file that shows the
   convention in use. The frontmatter is the whole point:

   ```markdown
   ---
   paths:
     - "sql/**/*.sql"
     - "**/*.sql"
   ---

   # T-SQL in this repo
   ...
   ```

   A rule that would be true in every repo does not belong here; that is
   `~/.claude/rules/karpathy-pitfalls.md` or the global `CLAUDE.md`. A rule
   that is only true for one file is a comment in that file.
3. **Show each proposal in full**, as a fenced block with its target path, and
   say what evidence it rests on. Then stop and ask, once, which of them to
   write. Do not write on a shrug; an unread rule file is context cost with
   nothing behind it.
4. **Write only what was accepted**, to `.claude/rules/<name>.md` in the
   project. Never write to `~/.claude/rules/`: that directory is global by
   definition, and a per-stack rule belongs in a `paths:`-scoped file, as
   `rules/tsql.md` and `rules/python.md` show.

## Output

For each proposal: the target path, the `paths:` globs, the rule file, the
evidence. Then one question: which to write. After writing, list the files
written and say that they take effect in the next session that touches a
matching file.
