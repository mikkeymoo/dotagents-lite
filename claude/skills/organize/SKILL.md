---
name: organize
description: "Tidy a repo's layout, asking which areas each run: move docs, move code behind a passing check, format configured files, fold config sprawl behind an equivalence proof, and report dead files, big files, naming, duplicates and unused deps. Never commits. Typed only. Do not use for restructuring a codebase into a new layout (/blueprint) or editing file contents."
argument-hint: "[plan] [<area>...|all] [<path>] (blank: asks which areas, then applies)"
allowed-tools: Read, Edit, Write, Bash, PowerShell, Glob, Grep, AskUserQuestion
disable-model-invocation: true
metadata:
  trigger: "/organize [plan] [areas] [path] — invoke by name"
---

# /organize

Tidy the layout of the repo in the working directory, in any language. Ask which
areas, survey, show one table per pass, ask, apply with `git mv`, verify, report.
Typed only: moving files is a decision a person makes, not one the model infers.
Never commits; `/commit` takes it from here. Today's date is the reference for
every age below.

Arguments: **$ARGUMENTS**. Form: `/organize [plan] [<area>...|all] [<path>]`.

- `plan` first: stop after the tables and write nothing.
- Areas: `docs code tidy config dead split naming dupes deps`; `all` is every
  one. A named area is listed first in Step 0 and named in the question text.
- Area words always win over directory names (`docs`, `code`, `config` are
  common directories). The path that limits the survey is the last token
  containing `/` or starting with `.` (`src/`, `./docs`). Blank means the whole
  repo.
- An unknown word stops the run and prints the area list.

| area     | what it does                                                            |
| -------- | ----------------------------------------------------------------------- |
| `docs`   | Pass 1: move or archive non-code files, untrack OS junk                 |
| `code`   | Pass 2: move code files and rewrite references, behind a passing check  |
| `tidy`   | run the formatters and import sorters the repo already configures       |
| `config` | fold config files into one, Pass 2 only, behind an equivalence proof   |
| `dead`   | report files nothing references                                         |
| `split`  | report files far above the repo's median size                           |
| `naming` | report names off the dominant style; ticked rows become Pass 2 renames  |
| `dupes`  | report exact and near-duplicate files                                   |
| `deps`   | report unused dependencies                                              |

## Step 0. Ask which areas

Always the first action, before any survey, `plan` included. One
`AskUserQuestion` call, three questions (the limit is four per call, two to four
options each):

1. **Apply** (multi): docs, code, tidy, config.
2. **Report** (multi): dead, split, naming, dupes + deps.
3. **Client data in this repo?** (single): "yes, local tools only" (the
   default when unsure) or "no".

Areas named in `$ARGUMENTS` come first in their list and are named in the
question text, since no option preselects. Nothing ticked is stop.

Client data yes: no `npx`, no `uvx`, no downloads of any kind. A report tool
missing locally is named in the report and skipped.

Read the references only when their areas are ticked:

- `code` or `naming`: read `references/code-moves.md` before Pass 2.
- Any report area or `config`: read `references/reports.md` before the reports.

A docs-only run loads neither.

## Preconditions

Run `git rev-parse --show-toplevel` and `git status --porcelain --untracked-files=no`.

- Not a git repo: stop. Without git a move cannot be undone in one command.
  Offer `git init` plus a first commit, or `plan`.
- Uncommitted changes to tracked files: `plan` carries on and lists them.
  Otherwise stop and list them. The tidy has to land as its own commit so
  `git revert` undoes exactly it. Suggest `/commit` or a stash. Untracked files
  do not block; they are never moved.

Before any check or edit, take the snapshot: `git status --porcelain -uno`,
kept in a temp file. Pass 1 ends with a second snapshot (below).

**The repo's check command.** Find it (test script, `cargo`, `dotnet`, `go`,
Pester, `make test`), show it, and confirm once before running it: a test suite
may touch a live database or service. Declined or none found
means code rows are recommend-only; docs still move.

**Formatter baseline**, before Pass 1: for each formatter the repo configures
(its config file or devDependency; `.editorconfig` alone does not count), run
its check on the untouched tree: `prettier --check`, `ruff format --check`,
`black --check`, `gofmt -l`, `cargo fmt --check`,
`dotnet format --verify-no-changes`. `~/.claude/hooks/post-format.mjs` reformats a file
the moment Edit touches it where that config exists, a `.md` under prettier
included, so a dirty tree turns every file it would touch into ASK, and `tidy`
is skipped.

## What Pass 1 moves, and what it never moves

Candidates are **non-code files** with one of these extensions: `.md`,
`.markdown`, `.rst`, `.txt`, `.adoc`, `.org`, `.pdf`, `.docx`, `.png`, `.jpg`,
`.jpeg`, `.gif`, `.svg`, `.drawio`, `.excalidraw`, plus the OS junk under
UNTRACK. Code goes through Pass 2 only.

Candidates come from the **repo root**, and from directories that hold no code
and no manifest of their own. A directory with its own manifest (`package.json`,
`pyproject.toml`, `Cargo.toml`, `go.mod`, `*.csproj`, `pom.xml`, `*.psd1`,
`CMakeLists.txt`, ...) is a package root: its files are KEEP, because package
registries and per-package tooling read them where they are.

Never a candidate, never touched:

- `.git/`, submodules, symlinks (`git ls-files -s` mode `120000`), and anything
  ignored by `.gitignore`
- dependency and build trees: `node_modules/`, `vendor/`, `.venv/`, `venv/`,
  `dist/`, `build/`, `out/`, `bin/`, `obj/`, `target/`, `.next/`, `coverage/`
- `.txt` files a tool reads by name: `requirements*.txt`, `CMakeLists.txt`,
  `constraints*.txt`, `robots.txt`, `LICENSE.txt`, `CODEOWNERS`
- this setup's own homes: `.claude/`, `docs/solutions/`, `DECISIONS.md`,
  `CLAUDE.md`, `AGENTS.md`, `lessons/`
- anything under a directory a site generator builds. Look for `mkdocs.yml`,
  `docusaurus.config.*`, `_config.yml`, `conf.py`, `book.toml`, `astro.config.*`
  at any depth (`git ls-files | grep -E ...`); a move inside that tree changes
  public URLs

Never in any filename: README, LICENSE, COPYING, NOTICE, CHANGELOG, HISTORY,
CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, SUPPORT. GitHub, package registries and
humans look for these where they are. They are KEEP at any depth.

## Pass 1: docs

Skipped unless `docs` is ticked.

1. **Inventory.** `git ls-files` for tracked files,
   `git ls-files --others --exclude-standard` for untracked ones, and the root
   listing. Note the stacks from their manifests, the package roots, the
   site-generator trees, and whether a docs directory already exists under
   another name (`doc/`, `documentation/`, `wiki/`): an existing name wins over
   `docs/`, written `<docs>` below. Note whether `origin` points at a public
   host; a public `docs/` may be a GitHub Pages source.

2. **Reference check, for every candidate**, before any verdict. Search the
   tracked tree, binary-flagged files included, for the repo-relative path, the
   basename, and the stem (basename without extension):

   ```bash
   git grep -n -i --text -F -e "<path>" -e "<basename>" -e "<stem>" -- . ":!<path>"
   ```

   Use double quotes around the `:!` pathspec; Git Bash mangles single-quoted
   ones. Sort each hit:
   - **Tool hit**: code, a script, CI (`.github/workflows/`, `.gitlab-ci.yml`,
     `azure-pipelines.yml`), `Dockerfile`, compose, `Makefile`, `justfile`, a
     manifest, `CODEOWNERS`, `.gitignore`, `.gitattributes`, a site nav, a
     CLAUDE.md `@import`, or any glob in those files that would match the
     candidate (`COPY *.md`, `docs/*`).
   - **URL hit**: the path inside a `://` link, such as a GitHub blob URL.
   - **Doc hit**: a relative link or mention in markdown.
   - **Noise**: the stem or basename names something else: a different
     directory's `README.md`, a common word, or the stem inside a longer
     filename (`NOTES` in `deploy-notes.md`). Discount it and say so; noise is
     never a tool hit.

   A file encoded as UTF-16 (common for `.ps1`, `.sln` and `.csproj` on Windows)
   does not match an ASCII grep. If the tree holds any, open them with `Read` and
   search by eye. Inbound links from other repos, issues and bookmarks cannot be
   seen from here; the report says so once.

3. **Classify.** Apply in order; the first match wins.

   | #   | Verdict     | When                                                                                                    |
   | --- | ----------- | ------------------------------------------------------------------------------------------------------- |
   | 1   | **KEEP**    | on a never-touch list above, a package root's file, or already under `<docs>/`                          |
   | 2   | **ASK**     | any tool hit or URL hit; an LFS mismatch (below); a target path that already exists, case-insensitively; a file a dirty formatter baseline would reformat |
   | 3   | **UNTRACK** | tracked OS junk: `Thumbs.db`, `.DS_Store`, `desktop.ini`, `*.stackdump`, `*.orig`, `*.rej`              |
   | 4   | **ARCHIVE** | a staleness signal from group A, plus one more from either group                                        |
   | 5   | **ASK**     | a group A signal alone                                                                                  |
   | 6   | **MOVE**    | a doc or asset loose at the root or in a no-code directory                                              |

   **Group A, the file says it is finished:**
   - The name (case-insensitive) is a work product: `*summary*`, `*report*`,
     `plan*`, `*_plan*`, `todo*`, `notes*`, `*-notes*`, `implementation*`,
     `fix*`, `*_v1*`, `*-old*`, `*.bak`, `draft*`, `scratch*`, `untitled*`, or a
     date in the name.
   - The body says it is done: every checkbox ticked, "completed", "resolved",
     "superseded by", "no longer".

   **Group B, the world moved on:**
   - Its last commit (`git log -1 --format=%cs -- <file>`) is over 90 days old
     while the repo has commits in the last 30.
   - The reference check found no doc hits.
   - Names it cites (functions, files, commands) no longer exist in the tree.

   A doc hit from README or CLAUDE.md overrides ARCHIVE: the file is live, so
   it is MOVE or KEEP.

   **LFS check** for every MOVE and ARCHIVE:
   `git check-attr filter -- <from> <to>`. Different answers, or `lfs` on
   either, makes it ASK.

   **Targets.** MOVE goes to `<docs>/<name>`, images and diagrams to
   `<docs>/assets/<name>`. ARCHIVE goes to `<docs>/archive/<source dir>/<name>`,
   mirroring the source directory so two `NOTES.md` cannot collide. If `<docs>/`
   may be a public Pages source, ARCHIVE becomes ASK: archiving there publishes
   the notes.

   Untracked files get a verdict in the report only. They are not git's to
   move, and the user may be mid-edit in one.

4. **Show the table.** Grouped by verdict, KEEP as a count of candidates kept.
   The files this pass would create or change sit in the table too:

   ```
   verdict   from                         to                                       why
   MOVE      ARCHITECTURE.md              docs/ARCHITECTURE.md                     living doc at root; README.md:2 link to rewrite
   ARCHIVE   IMPLEMENTATION_SUMMARY.md    docs/archive/IMPLEMENTATION_SUMMARY.md   A: name, body done; B: 157 days, unlinked
   UNTRACK   Thumbs.db                    (.gitignore)                             OS junk; other clones lose it on pull
   ASK       deploy-notes.md              -                                        Dockerfile:2 COPY deploy-notes.md
   WRITE     .gitignore                   -                                        created: 1 line
   WRITE     docs/archive/README.md       -                                        created: 1 entry
   KEEP      3 candidates
   ```

   **`plan` stops after all tables**, with the recommendations and the
   uncommitted-changes list if Preconditions found one. No report block.

   Otherwise wait until the Pass 2 table and the reports are also ready, ask
   them in one call (Questions, call 2), and apply this pass first.

5. **Apply.**
   - MOVE and ARCHIVE: create the target directory, then `git mv <from> <to>`.
     A case-only rename on Windows (`notes.md` to `NOTES.md`) goes through a
     temporary name in two `git mv` steps.
   - UNTRACK: `git rm --cached <file>`, then the bare filename as a line in
     `.gitignore` (created if missing), so it matches at any depth. The file
     stays on this disk; every other clone deletes it on the next pull, which is
     the point for OS junk.
   - ARCHIVE: one line per file in `<docs>/archive/README.md`, created if
     missing:

     ```
     - `IMPLEMENTATION_SUMMARY.md` (archived 2026-10-05): work-product summary, unlinked, last touched 2026-05-01
     ```

   - `git add` each WRITE row.

6. **Rewrite links.** Each doc hit that pointed at a moved file, and each
   relative link inside a moved file that now resolves from a new depth. Edit
   those lines only, then `git add` them. A handful of changed lines keeps a
   moved file far above git's 50% rename-similarity threshold.

7. **Verify.**
   - Every relative link in a moved or edited markdown file resolves to a path
     that exists. List any that do not.
   - `git status --short` matches the table: `R` for each move, `D` in the
     index for each untrack, `M`/`A` for the WRITE rows and rewritten links,
     nothing else.
   - Run the confirmed check command, if any. A missed reference fails there
     first.

Pass 1 ends with everything staged. Take a new `git status --porcelain -uno`
snapshot and the list of directories that exist now; both are the baseline
Pass 2 rolls back to.

## Pass 2: code

Skipped unless `code`, a `naming` row or a `config` row is ticked. For code and
naming, read `references/code-moves.md` first: it holds the per-stack table, gates 1 to 4,
the never-move list and the rewrite recipes. Only code that survives the gates
moves; every other row is a recommendation.

The mechanics below span both passes and live here so they cannot be skipped.

1. **Eligible paths.** A `<from>` is eligible only if tracked in HEAD, clean in
   the worktree, and untouched by Pass 1 (a file Pass 1 edited or staged is
   ASK: `git restore --staged` would drop that edit). Record each referrer by
   its pre-move path; a referrer Pass 1 staged is ASK for the same reason.
2. **Move, keeping the index at the docs state.** `git mv <from> <to>`, then
   `git restore --staged -- <from> <to>`. After this the index still equals
   Pass 1, `<from>` shows as deleted in the worktree and `<to>` as untracked.
   Referrer edits stay unstaged. Nothing in Pass 2 runs `git add`.
3. **Gate 4 line count.** For each moved file, write `git show HEAD:<from>` to
   a `mktemp` file, then `git diff --no-index --numstat -- "$tmp" <to>` (exit 1
   means a difference, not an error). Process substitution fails on Git for
   Windows (`Could not access '/proc/<pid>/fd/63'`). Fewer than 20 changed
   lines, else revert that file and ASK.
4. **Rollback on a failed check**, per path, never as one pathspec list. Order
   matters, since a case-only rename on Windows would otherwise delete the
   restored file:
   1. delete `<to>` first;
   2. `git restore --worktree -- <from>`, then the same for each referrer;
   3. remove only directories absent from the end-of-Pass-1 directory list;
   4. compare `git status --porcelain -uno` with the Pass 1 snapshot and report
      any difference.

   Pass 1 stays staged. A failed code check undoes the code pass alone.

   In `plan`, gates 1 to 3 decide each row; gate 4 and the post-check need a
   real move, so the table marks code MOVE rows "provisional on gate 4".
5. **`tidy` with moves in the same run is deferred.** A formatter run would mix
   whitespace into the rename similarity. The report says: `/commit`, then
   `/organize tidy`.

`tidy` without moves: run each configured formatter whose baseline `--check`
was clean on the untouched tree, on tracked files only; leave the result
unstaged.

**`config` folds** run in Pass 2 with the same mechanics: edits unstaged, one
fold per row, the equivalence proof from `references/reports.md` re-run after
each. A proof that differs rolls that fold back per path, as in step 4.

## Reports

Skipped unless a report area or `config` is ticked. Read `references/reports.md`
first. Reports write nothing, apart from the Pass 2 renames a ticked `naming`
row turns into and the `config` folds above. Client-data repos use local tools only (Step 0).

## Questions, call 2

After the tables, one `AskUserQuestion` call, up to four questions:

1. Pass 1 and Pass 2 together: apply all, apply without ARCHIVE, or stop.
2. to 4. Multi-select, one per table that has ASK rows (docs, code, reports),
   listing the rows to move anyway, empty by default. Four options per
   question; any overflow is listed in the question text for "say the row
   numbers".

A row moved anyway takes the target rule it would have had, and its tool hits
are rewritten alongside the doc hits. A shrug is stop. Code rows moved anyway
still pass gates 1, 2 and 4; they skip only the ASK.

## Recommendations

Report these, write none of them unasked. The checklist (README, `.gitignore`, `.gitattributes`, LICENSE, lockfile, CI, committed binaries or secrets, misplaced code, scattered docs) is in `references/recommendations.md`: read it before the final report.

## Report format

```
scope       <repo or path>, <n> tracked files, stacks: <list>
areas       applied: <list>; reported: <list>; client data: <yes|no>
applied     moved <n>, archived <n>, untracked <n>, kept <n>
code        moved <n>, rewritten referrers <n>, asked <n>, recommend-only <n>
tidy        <formatter>: <n> files | skipped (<why>) | deferred
reports     dead <n>, split <n>, naming <n>, dupes <n>, deps <n>, config <n>
asked       <n> (<n> moved anyway, <n> left in place)
links       <n> rewritten, <n> broken (listed below), external inbound links not checkable
check       <command>  <pass|fail|none|declined>
commit      index first (Pass 1), then worktree paths: <list>
next        /commit

recommendations
- <one line each>
```

Leave out a line whose area was not ticked. Reports follow the block, one table
per area.

## Notes

- Undo before committing: if only Pass 1 ran, `git reset --hard`, then delete the
  files this run created (the WRITE rows and any new `<docs>/` directories). If
  Pass 2 ran, roll it back per path as in Pass 2 step 4, then the same. After
  committing: `git revert <sha>` for each commit.
- This tidies what exists. Restructuring a codebase into a new layout is a
  `/blueprint` task with tests behind it.
- A second run straight after the first should find nothing. If it finds
  something, the two runs disagree, and that is worth reading before applying.
