---
paths:
  - "**/*.py"
---

# Python

- Lint with `ruff check`; default accept command is `pytest -q`. Exit code 5 means no tests were collected, which is a failed check, not a pass.
- Before any `pip install`, confirm a venv is in use: `python -c "import sys; print(sys.prefix != sys.base_prefix)"` prints `True`. Install with `python -m pip` so the package lands in the interpreter you just checked; bare `pip` and the `py` launcher can resolve to a different Python on Windows.

## PyInstaller on Windows

- Build inside the project venv. A build from the global interpreter bundles everything installed there.
- `--onefile` unpacks to `%TEMP%` on every launch: slow start, and antivirus flags it more often. `--onedir` starts fast and is the one to debug with; ship the whole folder.
- Imports done through `importlib`, plugin loaders or string names are invisible to the analysis. Add `--hidden-import <module>`; the missing names are listed in `build/<name>/warn-<name>.txt`.
- Data files need `--add-data "src;dest"` (semicolon on Windows, colon elsewhere), and the code reads them from `sys._MEIPASS` when frozen, not from `__file__`.
- The check is the built exe, not the script: run `dist\<name>\<name>.exe` (or `dist\<name>.exe`) from a different working directory, with a real input, and read the exit code.
