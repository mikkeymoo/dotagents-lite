---
description: Stage, commit, and push an atomic change on the working branch
argument-hint: "[optional scope hint, e.g. 'just the hook fix']"
allowed-tools: Bash, Read, Glob, Grep
---

Commit the current work as one logical unit and push it.

Scope hint: **$ARGUMENTS** (empty means infer the scope from the diff).

## Steps

1. **Look before staging.** Know which branch you are on. A cloud session names
   its working branch in its instructions; commit there. If you are on the
   default branch, create a branch first unless the user or the project's
   instructions say to commit to it.

   ```bash
   git branch --show-current
   git status --short
   git diff
   git diff --staged
   ```

2. **Split if the diff is not one logical unit.** Unrelated changes get separate
   commits, not one combined message. A prepared index left by `/organize`
   commits first as its own commit, then the worktree paths its report lists.
   If the working tree holds two changes, commit the one matching the scope hint
   and say what you left behind.

3. **Stage explicitly by path.** Never `git add .` and never `git add -A` — an
   accidental file in a config repo is a leaked secret waiting to happen.

   ```bash
   git add <path> [<path> ...]
   ```

4. **Check what you staged** with `git diff --staged` before writing the message.
   Confirm nothing under `.credentials.json`, `*.env`, or `projects/` snuck in.

5. **Commit.** Subject in the imperative, under ~70 chars, saying what changed and
   why — not which files moved. Body only when the why is not obvious from the subject.
   End the body with `Verified: <the command that passed this session>`, or
   `Verified: none` if no check ran; nothing blocks on it.

6. **Push the branch.** Pre-authorized; no confirmation needed.

   ```bash
   git push -u origin HEAD
   ```

   If the branch has no open pull request, open a draft one, unless the user
   asked for none or the push went to the default branch.

7. **Report** the commit hash, the subject and the pull request link, plus anything deliberately left uncommitted.

8. **Retire the task file.** If `.claude/CURRENT_TASK.md` exists in this project
   and this commit finished the task it describes, delete it.

   ```bash
   rm .claude/CURRENT_TASK.md
   ```

   Nothing else clears it, and a spec that outlives its task is worse than no
   spec: `/dev` will report last week's goal against today's tree.

   If the commit shipped only part of the task, **leave the file** and say which
   parts remain, so the next session resumes instead of restarting.

9. **Hand off to LEARN.** Suggest `/compound` if the task turned up something
   non-obvious a future session would otherwise rediscover — a root cause, a
   dead end, an external system's real behavior. Most commits should not
   produce one; say that plainly rather than nudging out of habit.

## Notes

- If the pre-commit state is unclear or the diff is large and mixed, stop and show
  the user the grouping you propose before staging.
- Never `--no-verify`, never force-push.
