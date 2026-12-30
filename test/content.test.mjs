// This repo is public, and agents and skills point at each other by name.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO, "claude");
const front = (path) => /^---\n([\s\S]*?)\n---\n/.exec(readFileSync(path, "utf8"))?.[1];

test("no secrets, private addresses or personal paths", () => {
  const listed = spawnSync("git", ["ls-files", "-co", "--exclude-standard"], { cwd: REPO, encoding: "utf8" }).stdout;
  const files = listed.split("\n").filter((f) => f && !f.startsWith("test/") && existsSync(join(REPO, f)));
  assert.ok(files.length > 50);
  const banned = /\b(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01]))(?:\.\d{1,3}){2,3}\b|C:[\\/]+Users[\\/]+\w|sk-ant-|ghp_\w{20}|github_pat_|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|\.atlassian\.net|\.relativity\.one/;
  for (const file of files) {
    const hit = banned.exec(readFileSync(join(REPO, file), "utf8"));
    assert.equal(hit, null, `${file}: ${hit?.[0]}`);
  }
});

test("frontmatter is present and names match", () => {
  for (const name of readdirSync(join(SRC, "skills"))) {
    const meta = front(join(SRC, "skills", name, "SKILL.md"));
    assert.match(meta, new RegExp(`^name: ${name}$`, "m"));
    assert.match(meta, /^description: \S/m);
  }
  for (const file of readdirSync(join(SRC, "agents"))) {
    const meta = front(join(SRC, "agents", file));
    assert.match(meta, new RegExp(`^name: ${file.replace(".md", "")}$`, "m"));
    for (const [, skill] of meta.matchAll(/^ {2}- (\S+)$/gm)) assert.ok(existsSync(join(SRC, "skills", skill)), `${file} preloads ${skill}`);
  }
  for (const file of readdirSync(join(SRC, "commands"))) assert.match(front(join(SRC, "commands", file)), /^description: \S/m);
});

test("~/.claude paths named in the text exist", () => {
  const listed = spawnSync("git", ["ls-files", "-co", "--exclude-standard", "claude"], { cwd: REPO, encoding: "utf8" }).stdout;
  for (const file of listed.split("\n").filter((f) => f.endsWith(".md")))
    for (const [, path] of readFileSync(join(REPO, file), "utf8").matchAll(/~\/\.claude\/((?:skills|hooks|rules|agents|commands|scripts)\/[\w./-]*\w)/g))
      assert.ok(existsSync(join(SRC, path)), `${file} names ~/.claude/${path}`);
});
