import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { checkMojibake } from "../../claude/hooks/mojibake.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const HOOK = join(__dirname, "..", "..", "claude", "hooks", "edit-gate.js");

const QQQ = "?".repeat(3);
const BOM = String.fromCharCode(0xfeff);
const MOJI = String.fromCodePoint(0xe2, 0x20ac, 0x2122);

const SEQUENCES = [
  [0xe2, 0x20ac, 0x22],
  [0xe2, 0x20ac, 0x2122],
  [0xe2, 0x20ac, 0x153],
  [0xe2, 0x20ac],
  [0xc2, 0x20],
  [0xc3, 0xa9],
  [0xc3, 0xa8],
  [0xc3, 0x20],
  [0xc3, 0xa2],
  [0xc3, 0xae],
  [0xc3, 0xb4],
  [0xc3, 0xbb],
  [0xc3, 0xa7],
].map((cps) => String.fromCodePoint(...cps));

function run(toolInput, { toolName = "Edit", env = {}, sessionId } = {}) {
  return spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({
      session_id: sessionId,
      tool_name: toolName,
      tool_input: toolInput,
    }),
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
}

function assertDeny(res) {
  assert.equal(res.status, 0);
  const out = JSON.parse(res.stdout);
  assert.equal(out.hookSpecificOutput.hookEventName, "PreToolUse");
  assert.equal(out.hookSpecificOutput.permissionDecision, "deny");
  assert.match(
    out.hookSpecificOutput.permissionDecisionReason,
    /mojibake|replacement characters/,
  );
}

test("clean Edit content exits 0 silently", () => {
  const res = run({
    file_path: "a.txt",
    old_string: "x",
    new_string: "plain text",
  });
  assert.equal(res.status, 0);
  assert.equal(res.stdout, "{}");
});

test("a run of question marks between word characters in an Edit new_string is denied", () => {
  assertDeny(
    run({ file_path: "a.txt", old_string: "x", new_string: `caf${QQQ}bar` }),
  );
});

test("the same run in a MultiEdit edits[].new_string is denied", () => {
  assertDeny(
    run(
      {
        file_path: "a.txt",
        edits: [
          { old_string: "a", new_string: "fine" },
          { old_string: "b", new_string: `caf${QQQ}bar` },
        ],
      },
      { toolName: "MultiEdit" },
    ),
  );
});

test("the same run in Write content is denied", () => {
  assertDeny(
    run({ file_path: "a.txt", content: `abc${QQQ}def` }, { toolName: "Write" }),
  );
});

test("question marks with whitespace around them are not mojibake and pass", () => {
  const res = run({
    file_path: "a.txt",
    new_string: `what is this ${QQQ} maybe`,
  });
  assert.equal(res.status, 0);
  assert.equal(res.stdout, "{}");
});

test("a cp1252 mojibake sequence is denied", () => {
  const res = run({ file_path: "a.txt", new_string: "it" + MOJI + "s" });
  assertDeny(res);
  assert.match(
    JSON.parse(res.stdout).hookSpecificOutput.permissionDecisionReason,
    /^Content contains mojibake sequence /,
  );
});

test("a leading BOM warns on stderr and exits 0 without a decision", () => {
  const res = run({ file_path: "a.txt", content: BOM + "hello" });
  assert.equal(res.status, 0);
  assert.equal(res.stdout, "{}");
  assert.match(res.stderr, /BOM/);
});

test("a BOM that is not the first character does not warn", () => {
  const res = run({ file_path: "a.txt", content: "a" + BOM + "hello" });
  assert.equal(res.status, 0);
  assert.equal(res.stderr, "");
});

test("a clean MultiEdit passes", () => {
  const res = run(
    {
      file_path: "a.txt",
      edits: [
        { old_string: "a", new_string: "fine" },
        { old_string: "b", new_string: "also fine" },
      ],
    },
    { toolName: "MultiEdit" },
  );
  assert.equal(res.status, 0);
  assert.equal(res.stdout, "{}");
  assert.equal(res.stderr, "");
});

test("every sequence in the list is detected and named", () => {
  assert.equal(new Set(SEQUENCES).size, 13);
  for (const seq of SEQUENCES) {
    const r = checkMojibake({ new_string: `a${seq}b` });
    assert.ok(r?.block, seq);
    assert.ok(r.block.includes(`'${seq}'`), seq);
  }
});

test("checkMojibake returns block, warn or null", () => {
  assert.equal(checkMojibake({ new_string: "plain" }), null);
  assert.equal(checkMojibake({}), null);
  assert.equal(checkMojibake(undefined), null);
  assert.ok(checkMojibake({ content: `a${QQQ}b` }).block);
  assert.ok(checkMojibake({ content: BOM + "x" }).warn);
  assert.equal(checkMojibake({ content: BOM + "x" }).block, undefined);
});

test("globs and regexes with underscore neighbours stay quiet", () => {
  assert.equal(checkMojibake({ content: `ls report_${QQQ}_final` }), null);
  assert.equal(checkMojibake({ content: `x_${QQQ}` }), null);
  assert.equal(checkMojibake({ content: `a ${QQQ} b` }), null);
});
