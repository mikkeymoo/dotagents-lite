# Reference: report areas

Contents: dead, split, naming, dupes, deps, config, Also report.

Read when a report area or `config` is ticked. Every report writes nothing;
ticked `config` and `naming` rows apply in Pass 2.
Client data yes (Step 0): local tools only, no `npx`, no `uvx`; a missing tool is
named and its row skipped.

Tools missing locally run once through `npx` or `uvx`, never added to the repo,
pinned to the version verified 2026-10-10. Bump a pin only after checking the
registry again (`npm view <pkg> version`, `pip index versions <pkg>`):

| tool          | invocation                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------ |
| knip          | `npx knip@6.41.0`                                                                                            |
| jscpd         | `npx jscpd@5.4.1`                                                                                            |
| deptry        | `uv run --with deptry==0.25.1 deptry .` in the project venv (deps, below)                                    |
| cargo-machete | local `cargo machete` only; it is a `cargo install`, not a one-shot runner, so a missing one is named and skipped |

`knip` loads the repo's executable config files (`knip.config.ts`, and plugins
read `*.config.js`), so running it executes repo code. The confirm-before-check
step covers that; a declined check means no knip.

## dead

A file with zero inbound references and not convention-loaded. Convention-loaded
files are never dead, whatever the grep says: `conftest.py`, `__init__.py`,
`*_test.go`, `*.test.*`, `*.spec.*`, migrations, `Public/*.ps1` in a module, Cargo
auto targets (`src/main.rs`, `src/bin/*`, `tests/*`, `examples/*`, `benches/*`),
route and page folders, `.github/` workflows, files a manifest lists, and files
named in a `Dockerfile`, `Makefile` or CI step. Inbound means a `git grep -F`
hit for the path, the module string or the stem outside the file itself. A dynamic
loader in the repo (`importlib`, glob requires, `Assembly.Load`) turns the whole
directory into "unknown", not dead.

Table: path, last commit date, why it looks dead, what would prove it live.

## split

Per language, take the median line count of tracked source files of that
language. A file over 3x that median is a candidate; list the 5 largest only.
Add the seams: top-level classes or functions with their line ranges, and the
import clusters (groups of symbols only used together). Say where a split would
cross a public path (`code-moves.md`, Never move). Nothing is split by this
command.

## naming

Find the dominant file-name style per directory tree and language
(`kebab-case`, `snake_case`, `PascalCase`, `camelCase`), counting tracked files.
A file off the dominant style in a tree where it holds over 80% is a row. Skip
names a framework fixes (`__init__.py`, `Dockerfile`, `README.md`, `mod.rs`,
`index.ts`, `_app.tsx`, `[id].tsx`). A ticked row becomes a rename in Pass 2 and
passes the same gates; an unticked one stays a report row. Case-only renames
follow the Windows rule in `code-moves.md`.

## dupes

- **Exact:** `git ls-tree -r -l HEAD` prints mode, type, blob hash, size and
  path per file. Keep rows with size over 200, drop lockfiles and generated
  files (Also report, below), group by hash, and list each group with 2 or more
  paths.
- **Near:** `npx jscpd@5.4.1 --min-lines 15 --reporters console <path>` where the
  tool is allowed; otherwise `git diff --no-index --stat` between candidate
  pairs that share a stem or a size within 10%.

Table: files, similarity, and which copy is the likely original (older, more
referenced). Nothing is merged.

## deps

Unused dependencies by stack, using the tool the repo already carries, else the
pinned one above:

| stack  | tool                                                                         |
| ------ | ---------------------------------------------------------------------------- |
| TS/JS  | `npx knip@6.41.0 --dependencies`                                             |
| Python | `deptry .` inside the project venv (`uv run --with deptry==0.25.1 deptry .`); a bare `uvx` run cannot see the installed packages and flags used ones, so its rows are marked unreliable |
| Rust   | `cargo machete` when installed                                               |
| Go     | `go mod tidy -diff` (Go 1.23 and later; read-only)                           |
| C#     | no one-shot unused check; `dotnet list package` is advisory, so report none  |

Each hit is a report row, not a removal: a dependency used only through a
plugin, a CLI or a string (`jest` presets, Babel plugins, `pytest` plugins) shows
as unused. Say which.

## config

Config sprawl: several files that could be one (`.eslintrc*` plus
`package.json#eslintConfig`, `pytest.ini` plus `pyproject.toml`, `.prettierrc`
variants, `tox.ini` and `setup.cfg`). Every row is ASK; a row ticked in call 2
folds in Pass 2 (SKILL.md, `config` folds) and carries an equivalence proof
taken from the tool's own output before and after:

- pytest: `pytest --co -q` configfile line and collected count unchanged;
- prettier: `prettier --find-config-path <file>` and a clean `--check` on the
  same files;
- eslint: `eslint --print-config <file>` identical for a sample of files;
- ruff, black, mypy: the tool's `--show-settings` or config-printing output.

Precedence is part of the proof. `pytest.ini` beats `pyproject.toml`; the first
config file found wins in most tools, so folding the lower one into the higher
one changes nothing, while folding the higher into the lower changes behaviour
silently. A tool with no way to print its resolved config gets no proof, and the
row stays a report line.

## Also report

- **Tracked generated files:** `*.min.js`, `*.map`, `dist/`, `bin/`, `obj/`,
  `__pycache__/`, `*.pyc`, compiled outputs. Untracking is a choice this command
  does not make; the path only.
- **Stale barrels:** an `index.ts` or `__init__.py` re-exporting nothing that is
  imported through it.
- **Scope boundary:** what this run did not look at, so a quiet report is not
  read as a clean repo. Name the ignored trees, the untracked files, the
  submodules, the stacks with no tool, and any area skipped for client data.