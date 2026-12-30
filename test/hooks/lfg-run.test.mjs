import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { beginRun, loadRun, saveRun, judgeRun, captureAcceptance } from "../../claude/hooks/lfg-run.js";

const input = { session_id: "session", cwd: "/repo", command_name: "lfg" };
const message = { ...input, last_assistant_message: "lfg: fix\naccept npm test -> passed\ncommit abcdef123 pushed to claude/fix-1" };
const pushed = () => ({ branch: "claude/fix-1", head: "abcdef123456", upstream: "abcdef123456" });
test("only an explicit lfg expansion starts a session-scoped run", () => {
  const dir = mkdtempSync(join(tmpdir(), "lfg-run-"));
  try {
    beginRun({ ...input, command_name: "dev" }, dir);
    assert.equal(loadRun(input, dir), null);
    beginRun(input, dir);
    const state = loadRun(input, dir);
    assert.equal(state.status, "active");
    assert.equal(loadRun({ ...input, session_id: "other" }, dir), null);
    assert.equal(loadRun({ ...input, cwd: "/elsewhere" }, dir), null);
    saveRun({ ...state, status: "complete" }, dir);
    assert.equal(loadRun(input, dir), null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("a successful acceptance and matching local push record complete a run", () => {
  assert.deepEqual(judgeRun(message, input, { hasCheck: true }, "npm test", pushed), { status: "complete" });
});
test("report prose alone cannot complete a run", () => {
  assert.ok(judgeRun(message, input, { hasCheck: false }, "npm test", pushed).reason);
  assert.ok(judgeRun(message, input, { hasCheck: true }, null, pushed).reason);
  assert.ok(judgeRun(message, input, { hasCheck: true }, "manual: inspect", pushed).reason);
  assert.ok(judgeRun(message, input, { hasCheck: true }, "npm test", () => ({ ...pushed(), upstream: "old" })).reason);
});
const report = (body) => ({ ...input, last_assistant_message: `lfg: fix\naccept npm test -> passed\n${body}` });
const judge = (body) => judgeRun(report(body), input, { hasCheck: true }, "npm test", pushed);
test("wrapped commit line completes", () => {
  assert.deepEqual(judge("commit abcdef123 Fix the stuck marker so a wrapped report line still completes\n  pushed to claude/fix-1"), { status: "complete" });
  assert.ok(judge("commit abcdef123 Fix the marker\nunrelated line\npushed to claude/fix-1").reason);
  assert.deepEqual(judge("**commit abcdef123** Fix the marker\npushed to claude/fix-1"), { status: "complete" });
});
test("multi-commit report completes on the HEAD sha", () => {
  const body = "commit 1111111 first piece pushed to claude/fix-1\ncommit abcdef123 second piece pushed to claude/fix-1\ncommit 2222222 third piece pushed to claude/fix-1";
  assert.deepEqual(judge(body), { status: "complete" });
  assert.ok(judge("commit 1111111 first piece pushed to claude/fix-1\ncommit 2222222 third piece pushed to claude/fix-1").reason);
  assert.ok(judge("commit abcdef123 first piece\ncommit 2222222 third piece pushed to claude/fix-1").reason);
});
test("not yet pushed to claude/fix-1 does not complete", () => {
  assert.ok(judge("commit abcdef123 not yet pushed to claude/fix-1").reason);
  assert.ok(judge("commit abcdef123 isn't pushed to claude/fix-1").reason);
  assert.ok(judge("commit abcdef123 will be pushed to claude/fix-1").reason);
  assert.ok(judge("commit abcdef123 Fix the marker\nnot yet pushed to claude/fix-1").reason);
});
test("a subject that says not still completes", () => {
  assert.deepEqual(judge("commit abcdef123 Password rows not in Initial move there   pushed to claude/fix-1"), { status: "complete" });
  assert.deepEqual(judge("commit abcdef123 Rows that will not link get flagged\n   pushed to claude/fix-1"), { status: "complete" });
});
const marker = (dir, started) => saveRun({ session_id: "session", cwd: "/repo", status: "active", ...started }, dir);
test("marker older than 24h is ignored", () => {
  const dir = mkdtempSync(join(tmpdir(), "lfg-age-"));
  try {
    marker(dir, { started_at: new Date(Date.now() - 25 * 3600e3).toISOString() });
    assert.equal(loadRun(input, dir), null);
    marker(dir, { started_at: new Date(Date.now() - 23 * 3600e3).toISOString() });
    assert.equal(loadRun(input, dir).status, "active");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("marker without started_at is ignored", () => {
  const dir = mkdtempSync(join(tmpdir(), "lfg-nostart-"));
  try {
    marker(dir, {});
    assert.equal(loadRun(input, dir), null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("unparseable started_at is ignored", () => {
  const dir = mkdtempSync(join(tmpdir(), "lfg-badstart-"));
  try {
    marker(dir, { started_at: "not a date" });
    assert.equal(loadRun(input, dir), null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("waits and named stops preserve their intended lifecycle", () => {
  assert.deepEqual(judgeRun({ ...input, background_tasks: [{}] }, input), { wait: true });
  assert.deepEqual(judgeRun({ ...input, last_assistant_message: "lfg-paused: answering your status question" }, input), { wait: true });
  assert.deepEqual(judgeRun({ ...input, last_assistant_message: "lfg-stop: user interrupted" }, input), { status: "stopped" });
  assert.deepEqual(judgeRun({ ...input, background_tasks: [{}], last_assistant_message: "done\n\nlfg-stop: run already reported" }, input),
    { status: "stopped" });
  assert.equal(judgeRun(message, null), null);
});

test("acceptance survives task-file retirement after commit", () => {
  const dir = mkdtempSync(join(tmpdir(), "lfg-accept-"));
  try {
    const run = { ...input, cwd: dir };
    mkdirSync(join(dir, ".claude"));
    const task = join(dir, ".claude", "CURRENT_TASK.md");
    writeFileSync(task, "accept: npm test\n");
    beginRun(run, dir);
    captureAcceptance(run, dir);
    assert.equal(loadRun(run, dir).accept, "npm test");
    rmSync(task);
    captureAcceptance(run, dir);
    assert.equal(loadRun(run, dir).accept, "npm test");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a report naming another branch does not complete", () => {
  assert.ok(judge("commit abcdef123 Fix pushed to main").reason);
  assert.ok(judge("commit abcdef123 Fix pushed to claude/fix-12").reason);
  assert.deepEqual(judge("commit abcdef123 Fix   pushed to `claude/fix-1`, PR https://x/1"), { status: "complete" });
});
