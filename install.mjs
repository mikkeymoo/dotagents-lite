#!/usr/bin/env node
// Copies claude/ into ~/.claude and merges settings.json and CLAUDE.md.
//   node install.mjs            install or update
//   node install.mjs --check    report drift, write nothing (exit 1 on drift)
//   --home <dir>                target another directory instead of ~/.claude
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, rmdirSync, writeFileSync, chmodSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = dirname(fileURLToPath(import.meta.url));
const SRC = join(REPO, "claude");
const DIRS = ["agents", "commands", "hooks", "rules", "skills"];
const BEGIN = "<!-- dotagents-lite:begin -->";
const END = "<!-- dotagents-lite:end -->";

const args = process.argv.slice(2);
const check = args.includes("--check");
const homeAt = args.indexOf("--home");
if (homeAt !== -1 && !args[homeAt + 1]) fail("--home needs a directory");
const HOME = homeAt === -1 ? join(homedir(), ".claude") : args[homeAt + 1];
const MANIFEST = join(HOME, ".dotagents-lite.json");

function fail(message) {
  console.error(`dotagents-lite: ${message}`);
  process.exit(1);
}

const isLink = (path) => {
  try { return lstatSync(path).isSymbolicLink(); } catch { return false; }
};

// The full dotagents repo links ~/.claude to its checkout, so a copy here would write into that repo.
const linked = [...DIRS, "CLAUDE.md", "settings.json"].filter((name) => isLink(join(HOME, name)));
if (existsSync(join(HOME, ".dotagents-install.json")) || linked.length > 0)
  fail(`${HOME} is managed by the full dotagents repo; nothing written. This installer is for cloud containers.`);

const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.name === "__pycache__" ? [] : e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);

const readJson = (path, fallback) => {
  if (!existsSync(path)) return fallback;
  try { return JSON.parse(readFileSync(path, "utf8")); }
  catch (error) { fail(`${path} is not valid JSON (${error.message}); nothing written`); }
};

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// Our scalar wins, arrays are unioned, keys we do not set stay as they are.
function merge(base, ours) {
  if (Array.isArray(base) && Array.isArray(ours)) {
    const seen = new Set(base.map((v) => JSON.stringify(v)));
    return [...base, ...ours.filter((v) => !seen.has(JSON.stringify(v)))];
  }
  if (!isObject(base) || !isObject(ours)) return ours;
  const out = { ...base };
  for (const [key, value] of Object.entries(ours)) out[key] = key in out ? merge(out[key], value) : value;
  return out;
}

function mergeClaudeMd(current, ours) {
  const block = `${BEGIN}\n${ours.trim()}\n${END}\n`;
  const from = current.indexOf(BEGIN);
  const to = current.indexOf(END);
  if (from !== -1 && to > from) return current.slice(0, from) + block + current.slice(to + END.length).replace(/^\n/, "");
  return current.trim() ? `${current.trimEnd()}\n\n${block}` : block;
}

function commit() {
  try { return execFileSync("git", ["-C", REPO, "rev-parse", "--short", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); }
  catch { return "unknown"; }
}

const manifest = readJson(MANIFEST, { commit: "none", files: [] });
const files = DIRS.flatMap((dir) => walk(join(SRC, dir))).map((path) => relative(SRC, path));
const owned = new Set(manifest.files);

const writes = [];
const skipped = [];
const plan = (path, content, mode) => {
  if (!existsSync(path) || !readFileSync(path).equals(Buffer.from(content))) writes.push({ path, content, mode });
};
for (const file of files) {
  const target = join(HOME, file);
  const content = readFileSync(join(SRC, file));
  if (existsSync(target) && !owned.has(file) && !readFileSync(target).equals(content)) skipped.push(file);
  else plan(target, content, statSync(join(SRC, file)).mode & 0o777);
}

const settingsPath = join(HOME, "settings.json");
const settings = merge(readJson(settingsPath, {}), readJson(join(SRC, "settings.json")));
plan(settingsPath, `${JSON.stringify(settings, null, 2)}\n`);

const claudeMdPath = join(HOME, "CLAUDE.md");
const currentMd = existsSync(claudeMdPath) ? readFileSync(claudeMdPath, "utf8") : "";
plan(claudeMdPath, mergeClaudeMd(currentMd, readFileSync(join(SRC, "CLAUDE.md"), "utf8")));

const installed = files.filter((file) => !skipped.includes(file));
const stale = manifest.files.filter((file) => !files.includes(file) && existsSync(join(HOME, file)));

if (!check) {
  for (const { path, content, mode } of writes) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
    if (mode) chmodSync(path, mode);
  }
  for (const file of stale) {
    rmSync(join(HOME, file));
    for (let dir = dirname(file); dir.includes("/"); dir = dirname(dir)) {
      try { rmdirSync(join(HOME, dir)); } catch { break; }
    }
  }
  writeFileSync(MANIFEST, `${JSON.stringify({ commit: commit(), files: installed }, null, 2)}\n`);
}

const names = (dir) => new Set(installed.filter((f) => f.startsWith(`${dir}/`)).map((f) => f.split("/")[1])).size;
const counts = `${names("skills")} skills, ${names("agents")} agents, ${names("commands")} commands, ${names("rules")} rules`;
console.log(`dotagents-lite ${check ? manifest.commit : commit()}: ${counts} -> ${HOME}`);
for (const file of skipped) console.log(`  kept your own ${file}; the repo's copy differs`);
if (check) {
  for (const { path } of writes) console.log(`  differs: ${path}`);
  for (const file of stale) console.log(`  stale: ${file}`);
  process.exitCode = writes.length || stale.length ? 1 : 0;
} else {
  console.log(`  ${writes.length} written, ${stale.length} removed`);
}
