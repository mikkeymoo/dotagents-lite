---
description: Show or update the dotagents-lite config installed in this session
argument-hint: "[status|update] (default: status)"
allowed-tools: Bash, Read
---

Manage the dotagents-lite install in `~/.claude`. The clone is at
`~/.dotagents-lite`. Action: **$ARGUMENTS** (empty means `status`).

- `status`: run `node ~/.dotagents-lite/install.mjs --check` and report the
  installed commit, the counts and any file that differs.
- `update`: run the two commands below, then report what changed. Skills load
  live. Agents, hooks, settings and `CLAUDE.md` may need a new session.

  ```bash
  git -C ~/.dotagents-lite pull --ff-only
  node ~/.dotagents-lite/install.mjs
  ```

Edits made under `~/.claude` disappear with the container. To keep a change,
make it in the `dotagents-lite` repository and push it.
