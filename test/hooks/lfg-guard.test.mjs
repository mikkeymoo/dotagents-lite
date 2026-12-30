// Drives the real hook process against a real git repo and remote.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HOOK = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "claude", "hooks", "lfg-guard.js");

function setup() {
  const root = mkdtempSync(join(tmpdir(), "lfg-guard-"));
  const cwd = join(root, "repo");
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  mkdirSync(join(cwd, ".claude"), { recursive: true });
  execFileSync("git", ["init", "-q", "--bare", join(root, "origin.git")]);
  git("init", "-q", "-b", "claude/work");
  git("remote", "add", "origin", join(root, "origin.git"));
  git("commit", "-q", "--allow-empty", "-m", "Fix");
  writeFileSync(join(cwd, ".claude", "CURRENT_TASK.md"), "phase: build\naccept: npm test\n");
  const transcript = join(root, "t.jsonl");
  const say = (...records) => writeFileSync(transcript, records.map((r) => JSON.stringify(r)).join("\n"));
  const hook = (event, extra = {}) => {
    const r = spawnSync(process.execPath, [HOOK], {
      input: JSON.stringify({ hook_event_name: event, session_id: "s", cwd, transcript_path: transcript, ...extra }),
      encoding: "utf8", env: { ...process.env, LFG_STATE_DIR: join(root, "state") },
    });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  const stop = (text, extra) => hook("Stop", { last_assistant_message: text, ...extra });
  return { root, cwd, git, say, hook, stop, done: () => rmSync(root, { recursive: true, force: true }) };
}
const typed = { type: "user", message: { content: "/lfg fix it" } };
const edit = { type: "assistant", message: { content: [{ type: "tool_use", id: "e", name: "Edit", input: { file_path: "/work/a.js" } }] } };
const ran = [
  { type: "assistant", message: { content: [{ type: "tool_use", id: "c", name: "Bash", input: { command: "npm test" } }] } },
  { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "c", content: "ok" }] } },
];

test("blocks until acceptance passed after the last edit and the branch is pushed", () => {
  const w = setup();
  try {
    w.hook("UserPromptExpansion", { command_name: "lfg" });
    w.hook("PreToolUse", { tool_name: "Bash", tool_input: { command: "npm test" } });
    rmSync(join(w.cwd, ".claude", "CURRENT_TASK.md"));
    const report = `lfg: fix it\ncommit ${w.git("rev-parse", "--short", "HEAD")} Fix   pushed to claude/work`;

    w.say(typed, edit, ...ran);
    assert.match(w.stop(report).reason, /origin must have that commit/);
    w.git("push", "-q", "origin", "HEAD");
    assert.equal(w.stop("All done!").decision, "block");
    w.say(typed, ...ran, edit);
    assert.match(w.stop(report).reason, /after the latest edit/);
    assert.deepEqual(w.stop(report, { stop_hook_active: true }), {});
    w.say(typed, edit, ...ran);
    assert.deepEqual(w.stop(report), {});
    assert.deepEqual(w.stop("unrelated later turn"), {});
  } finally { w.done(); }
});

test("silent without a typed /lfg, and lfg-stop ends a run", () => {
  const w = setup();
  try {
    w.say(typed, edit);
    w.hook("UserPromptExpansion", { command_name: "dev" });
    assert.deepEqual(w.stop("done"), {});
    w.hook("UserPromptExpansion", { command_name: "lfg" });
    assert.equal(w.stop("done").decision, "block");
    assert.deepEqual(w.stop("lfg-paused: waiting on CI"), {});
    assert.equal(w.stop("done").decision, "block");
    assert.deepEqual(w.stop("lfg-stop: too vague", { stop_hook_active: true }), {});
    assert.deepEqual(w.stop("done"), {});
  } finally { w.done(); }
});
