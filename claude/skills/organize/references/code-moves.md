# Code moves

Contents: Per stack, Never move, Gates, in order, Rewrite recipes, Tidy.

Read before Pass 2 (`code` or `naming` ticked). No CLI tool moves code and
rewrites references across stacks, so each stack's own build or test is the gate.
Only the stacks below move anything; every other row is a recommendation.

## Per stack

| stack            | moves                                                                  | recommend-only                                                         | check                                                |
| ---------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------- |
| TS/JS            | files inside one package, relative specifiers rewritten                | across workspace packages; `exports`/`main`/`bin`/`types`; route folders | `tsc --noEmit` or the build, plus tests              |
| Python           | modules inside one package, `__init__` re-exports rewritten            | packages; `[project.scripts]`; entry points; string targets (`mock.patch`) | `python -c "import <new>"` per module, plus pytest   |
| Go               | whole package directories, import paths rewritten                      | a file across packages                                                 | `go build ./... && go vet ./...`                     |
| Rust             | files inside a crate, `mod`/`use` rewritten                            | workspace members; `src/bin`; `tests/`                                 | `cargo check && cargo test`                          |
| C#               | `.cs` inside one SDK-style project                                     | old-style csproj; `.resx`; Razor; `Views/Pages/wwwroot/Resources`      | `dotnet build`                                       |
| PowerShell       | scripts with no manifest; module files only with Pester                | `Public/` to `Private/`; anything a `.psd1` names                      | `Test-ModuleManifest`, `Import-Module -Force`, Pester |
| shell            | scripts, with `source`, hook commands in `settings.json` and CI paths rewritten |                                                               | the repo's test, else recommend                      |
| SQL, Terraform, others | none                                                             | all                                                                    | none knows them                                      |

A repo with several stacks takes each row by file. The check for a move is the
check of the stack that owns the file.

## Never move

Public paths: anything a manifest exports (`exports`, `main`, `bin`, `types`,
`[project.scripts]`, `.psd1` `FunctionsToExport`), entry points, framework route
or view folders (`app/`, `pages/`, `routes/`, `Views/`, `Pages/`, `wwwroot/`),
files named by a site nav, and files another repo or a deployed job reads by
path. These are recommend-only whatever the gates say.

## Gates, in order

1. **Baseline.** The stack's check passes on the untouched tree, else code is
   recommend-only. A check that writes to the tree (a snapshot runner without
   `--ci`, a test that regenerates fixtures) counts as no check. A check that
   never loads the moved file (plain JS with no importing test, Python with no
   test importing the module) passes a broken move and counts as no check for
   that file.
2. **Formatter baseline.** Run each configured formatter's `--check` on the
   untouched tree: `prettier --check`, `ruff format --check`, `black --check`,
   `gofmt -l`, `cargo fmt --check`, `dotnet format --verify-no-changes`. Only a
   formatter the repo configures counts; `.editorconfig` alone does not.
   `~/.claude/hooks/post-format.mjs` runs after every Edit or Write and reformats the file
   where the project carries that formatter's config, so the first import edit
   to a moved file could rewrite it whole and break rename detection. Dirty
   means: `tidy` is skipped, and any moved file or referrer the formatter flags
   becomes ASK. The script skips temp paths (`/tmp`, `AppData/Local/Temp`), so a
   dry run in a temp repo does not show this.
3. **Reference coverage, per file.** Any failure here is ASK:
   - no non-literal path expression in a referrer: template-literal `import()`,
     `require(variable)`, `path.join(__dirname, ...)`, `importlib`,
     `__import__`, `$PSScriptRoot` globs, `Assembly.Load`;
   - no referrer encoded as UTF-16 (`file`/`Read` shows it; a `git grep` misses
     it). Open and search by eye;
   - `git check-ignore -v <to>` prints nothing;
   - not a public path (above);
   - no path-keyed config boundary crossed silently: `.editorconfig` sections,
     workflow `paths:` filters, `Directory.Build.props`, `per-file-ignores`,
     `CODEOWNERS`, `rules/*.md` `paths:` frontmatter, tsconfig `include`/`paths`,
     jest or vitest `testMatch`. Name each one and rewrite it, or ASK.
   After rewriting, a case-sensitive `git grep -F` for the old path, the old
   module string and the basename must find only doc or changelog hits.
4. **Post-check.** The same command passes. Every moved file and every referrer
   shows under 20 changed lines in `git diff --stat`; otherwise revert that file
   and ASK. Moved-file line counts come from the `--no-index` form in SKILL.md,
   since the index holds the pre-move state.

## Rewrite recipes

Rewrite referrers with Edit, one hunk each, then re-grep. Record each referrer
by its pre-move path.

- **TS/JS.** Rewrite relative specifiers (`./x`, `../y/x`) in `import`,
  `export ... from`, `require` and `import()`. Update `tsconfig` `paths` and
  `include`, jest/vitest globs. Drop `.js` or add it per the repo's convention
  (ESM `nodenext` needs the extension). Barrel `index.ts` files re-export by
  relative path; a barrel that no longer re-exports anything after the move is
  stale: report it, do not delete it.
- **Python.** Rewrite `from pkg.old import x` and `import pkg.old`, relative
  `from .old import x`, and the package `__init__` re-export. Strings are not
  rewritten: `mock.patch("pkg.old.fn")`, entry-point tables and `importlib`
  targets make that file recommend-only. Check with
  `python -c "import pkg.new"` for each moved module before pytest.
- **Go.** A package directory moves whole; rewrite the import path in every
  importer (`git grep -F "module/old/path"`) and keep the `package` name unless
  it is also in the table. `go build ./... && go vet ./...` covers test files.
- **Rust.** Move the file, then the `mod` line in its parent (or `mod.rs`) and
  each `use crate::...` path. `cargo check` catches a miss; `cargo test` catches
  `#[path = ...]` and `include!`.
- **C#.** An SDK-style project globs `**/*.cs`, so a move inside it needs no
  csproj edit. Namespaces follow folders by convention only; leave them unless
  the repo's analyzer enforces folder-matches-namespace, then rewrite the
  `namespace` line and its `using` importers.
- **PowerShell.** Rewrite dot-sourcing (`. $PSScriptRoot\x.ps1`), `Import-Module`
  paths and `Join-Path $PSScriptRoot`. A module with a `.psd1` keeps its files
  where the manifest names them. Check with `Test-ModuleManifest`,
  `Import-Module -Force` and Pester.
- **shell.** Rewrite `source`, `. ./x.sh`, `bash x.sh`, hook `command` strings in
  `settings.json` and CI `run:` lines. Preserve the mode bit
  (`git ls-files -s` shows `100755`; `git mv` keeps it). Run the repo's test.
- **Case-only rename on Windows.** Two `git mv` steps through a temporary name.
  Windows passes locally and fails on a case-sensitive Linux CI, so the post-grep
  must be case-sensitive and the report says so.

## Tidy

`tidy` runs only the formatters and import sorters the repo configures, in
dependency order (sorter, then formatter), on tracked files, and only if the
baseline `--check` was clean on the untouched tree. Dirty before means skipped.
It never runs in the same pass as a move (SKILL.md, Pass 2 step 5).
