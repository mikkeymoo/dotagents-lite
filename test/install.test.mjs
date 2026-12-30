import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const temp = () => mkdtempSync(join(tmpdir(), "lite-"));
const run = (home, ...args) => {
  const r = spawnSync(process.execPath, [join(REPO, "install.mjs"), "--home", home, ...args], { encoding: "utf8" });
  return { code: r.status, out: r.stdout + r.stderr };
};
const json = (path) => JSON.parse(readFileSync(path, "utf8"));

test("fresh install is complete and a second run changes nothing", () => {
  const home = temp();
  assert.equal(run(home).code, 0);
  for (const dir of ["agents", "commands", "hooks", "rules", "skills"])
    assert.deepEqual(readdirSync(join(home, dir)).sort(), readdirSync(join(REPO, "claude", dir)).sort());
  assert.equal(run(home, "--check").code, 0);
  assert.match(run(home).out, /0 written, 0 removed/);
});

test("every hook that settings.json names exists", () => {
  const { hooks } = json(join(REPO, "claude", "settings.json"));
  const commands = Object.values(hooks).flat().flatMap((group) => group.hooks.map((h) => h.command));
  assert.ok(commands.length > 0);
  for (const command of commands) assert.ok(existsSync(join(REPO, "claude", command.replace("node ~/.claude/", ""))), command);
});

test("existing settings and CLAUDE.md text survive, without duplicates on rerun", () => {
  const home = temp();
  writeFileSync(join(home, "settings.json"), JSON.stringify({ model: "x", permissions: { deny: ["Read(a)"] } }));
  writeFileSync(join(home, "CLAUDE.md"), "Mine.\n");
  run(home);
  run(home);
  const settings = json(join(home, "settings.json"));
  assert.equal(settings.model, "x");
  assert.ok(settings.permissions.deny.includes("Read(a)"));
  assert.equal(new Set(settings.permissions.deny).size, settings.permissions.deny.length);
  assert.equal(settings.hooks.PreToolUse.length, json(join(REPO, "claude", "settings.json")).hooks.PreToolUse.length);
  const md = readFileSync(join(home, "CLAUDE.md"), "utf8");
  assert.ok(md.startsWith("Mine."));
  assert.equal(md.split("dotagents-lite:begin").length, 2);
});

test("a file the installer did not write is kept; one dropped from the repo is removed", () => {
  const home = temp();
  mkdirSync(join(home, "agents"), { recursive: true });
  writeFileSync(join(home, "agents", "scout.md"), "mine");
  assert.match(run(home).out, /kept your own agents\/scout\.md/);
  assert.equal(readFileSync(join(home, "agents", "scout.md"), "utf8"), "mine");

  const manifest = json(join(home, ".dotagents-lite.json"));
  mkdirSync(join(home, "skills", "gone"));
  writeFileSync(join(home, "skills", "gone", "SKILL.md"), "old");
  writeFileSync(join(home, ".dotagents-lite.json"), JSON.stringify({ ...manifest, files: [...manifest.files, "skills/gone/SKILL.md"] }));
  assert.equal(run(home, "--check").code, 1);
  run(home);
  assert.equal(existsSync(join(home, "skills", "gone")), false);
});

test("refuses a linked desktop install and broken settings", () => {
  const home = temp();
  const target = temp();
  symlinkSync(target, join(home, "skills"));
  assert.equal(run(home).code, 1);
  assert.deepEqual(readdirSync(target), []);

  const broken = temp();
  writeFileSync(join(broken, "settings.json"), "{");
  assert.equal(run(broken).code, 1);
  assert.deepEqual(readdirSync(broken), ["settings.json"]);
});
