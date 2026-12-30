# dotagents-lite

Claude Code skills, agents, commands, rules and hooks for cloud sessions on
[claude.ai/code](https://claude.ai/code). A setup script copies them into
`~/.claude` before Claude starts, so they work in any repository you open.

## Set it up

1. On claude.ai/code, open the environment menu and create or edit an environment.
2. Paste [`cloud-setup.sh`](cloud-setup.sh) into **Setup script**. The clone needs
   `github.com`, which Trusted and Full network access both allow.
3. Start a new session in that environment. Type `/dotagents` to see what loaded.

A session that is already running does not change. Start a new one.

## Update it

Push to this repository's default branch. Claude caches the setup result for
about two days, so new sessions can lag behind a push. To get a change sooner:

- in the current session, run `/dotagents update`
- for all new sessions, change the number in the setup script's comment

## What it installs

| Kind | Names |
| --- | --- |
| Commands | `/dev` `/blueprint` `/lfg` `/commit` `/compound` `/decomment` `/discover-standards` `/dotagents` |
| Skills Claude loads itself | `context7` `powershell-review` `systematic-debugging` `verify` |
| Skills you type | `/arena` `/differential-review` `/grill-me` `/organize` `/redteam` `/shortcut-ledger` `/sql-review` `/stop-slop` `/tdd` `/to-questionnaire` `/writing-great-skills` |
| Agents | `architect` `engineer` `powershell-reviewer` `scout` `sql-reviewer` |
| Rules | engineering defaults, Python (`*.py`), T-SQL (`*.sql`) |

Hooks: `destructive-gate` blocks force-pushes, `rm -rf` on root or home, and
downloads piped to a shell. `edit-gate` blocks broken JSON and garbled encoding.
`injection-flag` warns when tool output reads like instructions to an AI.
`post-format` runs a formatter the project has configured. `lfg-guard` keeps an
`/lfg` run open until its acceptance command passed and its commit is pushed.

`settings.json` also turns off commit attribution and the six `web-*` plugins from
claude.ai that duplicate a skill here. Other claude.ai skills and connectors stay on.

## Work on it

Edit files under `claude/`, which mirrors `~/.claude`. Then:

```bash
npm test                                # hooks, installer, content checks
node install.mjs --home /tmp/try        # install somewhere harmless
node install.mjs --check                # compare ~/.claude with this checkout
```

The installer keeps existing settings and `CLAUDE.md` text, leaves files it did not
write, and stops if `~/.claude` is linked to the full dotagents repository.

**This repository is public.** Keep client names, server names, schemas and
credentials out. Upload private skills to claude.ai instead; cloud sessions load
those on their own.

## Credits

`stop-slop` is Based on Quirón by ilien, https://github.com/ilien-dev/quiron
(AGPL-3.0, see its `LICENSE` and `NOTICE`). `arena` is MIT, see its `LICENSE`.
Other skills name their origin in their frontmatter.
