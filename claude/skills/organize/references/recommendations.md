# Recommendations

Report these, write none of them unasked. One line each: what is missing, why
it matters in this repo, the one-line fix. Skip any that already holds or does
not apply.

- **README** missing, or with no line on how to install or run the thing.
- **`.gitignore`** missing, or not covering the dependency and build trees the
  inventory found; tracked build output or logs (untracking those is a choice
  this command does not make, since a build or test may read them).
- **`.gitattributes`** missing in a repo edited on Windows: `* text=auto` and
  `*.sh text eol=lf` stop CRLF breaking shell scripts.
- **LICENSE** missing in a repo with a public remote.
- **Lockfile** missing for a manifest that declares dependencies.
- **CI** missing, or present without a test step.
- **Committed binaries or secrets**: `*.exe`, `*.dll`, `*.zip`, `*.pfx`,
  `*.pem`, `.env` in the tracked tree. The path only, never the content.
- **Misplaced code** Pass 2 left alone, with the stack rule that blocked it.
  Only when `code` ran; otherwise one line: "code layout not surveyed".
- **Scattered docs** under package roots or code directories that Pass 1 left.
