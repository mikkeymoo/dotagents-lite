#!/usr/bin/env node
// keep: post-format.mjs - PostToolUse hook for Edit|Write. Formats the edited file, nothing else.
//
// Formatters only: project-wide checks after every edit stalled unrelated work.
// A formatter runs only where the project carries its config for that file type
// (.editorconfig does not count): a global tool otherwise reformats client
// repos. Temp paths are never formatted.
//
// Never blocks. Exit 0 always.
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { findTool, runTool } from "./find-tool.js";

const WIN = process.platform === "win32";
const slashes = (path) => path.replaceAll("\\", "/");

const GENERATED_RE = /node_modules\/|\/(dist|build|target|\.venv|__pycache__|vendor|\.arena)\/|\.min\.(js|css)$/;
// Vendored from ilien-dev/quiron and patched in place; a reformat would bury the
// deviation lines SKILL.md records under a whole-file diff.
const VENDORED_RE = /\/stop-slop\/scripts\/(aimeter|audit|factdiff|evaluate)\.py$|\/stop-slop\/.*\.md$|\/skills\/arena\//;
// /tmp, a tmp/ segment, and the Windows temp folder.
const TEMP_RE = /\/tmp\/|\/AppData\/Local\/Temp\//;

function underTempRoot(file) {
  // Git Bash spells D:\x as /d/x, and Windows paths compare without case.
  const comparable = (path) => (WIN ? slashes(path).replace(/^\/([a-z])(?=\/|$)/i, "$1:").toLowerCase() : slashes(path));
  const target = comparable(WIN ? resolve(file) : file);
  return [process.env.TMPDIR, process.env.TEMP, process.env.TMP]
    .some((root) => root && target.startsWith(`${comparable(root).replace(/\/$/, "")}/`));
}

function matches(path, pattern) {
  try { return pattern.test(readFileSync(path, "utf8")); } catch { return false; }
}

function hasPrettier(dir) {
  try {
    if (readdirSync(dir).some((name) => name.startsWith(".prettierrc") || name.startsWith("prettier.config."))) return true;
  } catch {}
  return matches(join(dir, "package.json"), /"prettier"\s*:/);
}
const hasAny = (...names) => (dir) => names.some((name) => existsSync(join(dir, name)));
const hasBiome = hasAny("biome.json", "biome.jsonc");
const hasRuff = (dir) => hasAny("ruff.toml", ".ruff.toml")(dir) || matches(join(dir, "pyproject.toml"), /^\[tool\.ruff/m);
const hasBlack = (dir) => matches(join(dir, "pyproject.toml"), /^\[tool\.black\]/m);
const hasRustfmt = hasAny("rustfmt.toml", ".rustfmt.toml");
const hasGoMod = hasAny("go.mod");

// The walk stops at the git root.
function configUp(file, check) {
  for (let dir = dirname(resolve(file)); ; dir = dirname(dir)) {
    if (check(dir)) return true;
    if (existsSync(join(dir, ".git")) || dirname(dir) === dir) return false;
  }
}

function warnMissing(ext, fix) {
  const flag = join(tmpdir(), `.dotagents-no-fmt-${ext}`);
  if (existsSync(flag)) return;
  process.stderr.write(`[dotagents] project has a formatter config for .${ext} files but the formatter is missing (${fix})\n`);
  try { writeFileSync(flag, ""); } catch {}
}

function format(file) {
  const ext = file.slice(file.lastIndexOf(".") + 1);
  const run = (name, args) => {
    const tool = findTool(name);
    if (tool) runTool(tool, [...args, file], { stdio: "ignore" });
    return Boolean(tool);
  };

  if (/^(ts|tsx|js|jsx|mjs|cjs|json|md|css|scss|html|yaml|yml)$/.test(ext)) {
    if (configUp(file, hasPrettier) && !run("prettier", ["--write"])
      && !(matches("package.json", /"prettier"/) && run("pnpm", ["exec", "prettier", "--write"]))) {
      warnMissing(ext, "install prettier");
    }
    if (configUp(file, hasBiome) && !run("biome", ["format", "--write"])) warnMissing(ext, "install biome");
  } else if (ext === "py") {
    if (configUp(file, hasRuff)) {
      if (!run("ruff", ["format"])) warnMissing(ext, "install ruff");
    } else if (configUp(file, hasBlack) && !run("black", ["-q"])) {
      warnMissing(ext, "install black");
    }
  } else if (ext === "rs") {
    if (configUp(file, hasRustfmt) && !run("rustfmt", [])) warnMissing(ext, "install rustfmt");
  } else if (ext === "go" && configUp(file, hasGoMod)) {
    // gofmt has no config file, so a go.mod stands in for the opt-in.
    if (run("gofmt", ["-w"])) run("goimports", ["-w"]);
    else warnMissing(ext, "install gofmt (bundled with Go)");
  }
}

try {
  const input = JSON.parse(readFileSync(0, "utf8"))?.tool_input;
  const file = input?.file_path || input?.path;
  if (typeof file === "string" && statSync(file).isFile()) {
    const path = slashes(file);
    if (!GENERATED_RE.test(path) && !VENDORED_RE.test(path) && !TEMP_RE.test(path) && !underTempRoot(file)) format(file);
  }
} catch {}
