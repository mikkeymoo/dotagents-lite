import { spawnSync } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { delimiter, join } from "node:path";

const WIN = process.platform === "win32";

function runnable(path) {
  try {
    if (!statSync(path).isFile()) return false;
    if (!WIN) accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

// Searches PATH only, never the working directory: the hook runs inside client repos.
export function findTool(name) {
  for (const dir of (process.env.PATH || "").split(delimiter)) {
    if (!dir) continue;
    for (const file of WIN ? [`${name}.exe`, name] : [name]) {
      const path = join(dir, file);
      if (runnable(path)) return path;
    }
  }
  return null;
}

// keep: on Windows an npm tool is an extensionless sh shim Node cannot spawn, so Git Bash runs it.
// The command is one quoted string because MSYS globs bare arguments, and `[id].tsx` is a real name.
export function runTool(path, args, options = {}) {
  const opts = { encoding: "utf8", windowsHide: true, ...options };
  if (!WIN || path.toLowerCase().endsWith(".exe")) return spawnSync(path, args, opts);
  const quote = (arg) => `'${arg.replaceAll("'", `'\\''`)}'`;
  const line = ["exec", ...[path.replaceAll("\\", "/"), ...args].map(quote)].join(" ");
  return spawnSync(findTool("bash") ?? "bash", ["-c", line], opts);
}
