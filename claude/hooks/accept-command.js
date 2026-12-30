import { existsSync, readFileSync } from "fs";
import { dirname, join } from "path";

// Placeholders /grill-me leaves on the `accept:` line before /blueprint has
// written a real command. None of these is something to run.
const ACCEPT_PLACEHOLDER_RE = /\b(TBD|TODO|NEEDS CLARIFICATION)\b|\{\{/i;

/**
 * The nearest `.claude/CURRENT_TASK.md` at or above `cwd`, stopping after the
 * first directory holding a `.git` entry (dir or file) or at the filesystem
 * root. Null when none is found.
 */
export function findTaskFile(cwd) {
  if (!cwd) return null;
  let dir = cwd;
  for (;;) {
    const file = join(dir, ".claude", "CURRENT_TASK.md");
    if (existsSync(file)) return file;
    if (existsSync(join(dir, ".git"))) return null;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/**
 * The acceptance command from the nearest `.claude/CURRENT_TASK.md` (see
 * findTaskFile), or null when
 * there is no task file, no `accept:` line, or only a placeholder on it.
 * Surrounding backticks are stripped so the line can be written either way.
 */
export function readAcceptCommand(cwd) {
  const file = findTaskFile(cwd);
  if (!file) return null;
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return null;
  }
  const m = /^accept:[ \t]*([^\r\n]+?)[ \t]*\r?$/im.exec(text);
  if (!m) return null;
  const cmd = m[1].replace(/^`+|`+$/g, "").trim();
  if (!cmd || ACCEPT_PLACEHOLDER_RE.test(cmd)) return null;
  return cmd;
}
