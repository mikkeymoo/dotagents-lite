import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate, prospectiveText, strictJsonPath } from "../../claude/hooks/edit-gate.js";

const write = (path, content) => ({ tool_name: "Write", tool_input: { file_path: path, content } });
const denied = (out) => out.hookSpecificOutput?.permissionDecision === "deny";

test("ordinary comments pass without loading the style classifier", () => {
  assert.deepEqual(evaluate(write("app.py", "# Initialize cache\ncache = {}")), {});
});
test("encoding checks remain active when comment enforcement is off", () => {
  assert.ok(denied(evaluate(write("app.py", 'value = "abc???def"'))));
});
test("strict JSON rejects comments and broken syntax", () => {
  for (const content of ['{"a":}', '{"a":1,}', '// comment\n{"a":1}'])
    assert.ok(denied(evaluate(write("settings.json", content))));
  assert.deepEqual(evaluate(write("settings.json", '{"a":1}')), {});
});
test("JSONC paths keep their supported syntax on Windows and Unix", () => {
  for (const path of ["tsconfig.json", "C:\\repo\\tsconfig.build.json", "/repo/.vscode/settings.json", ".vscode/settings.json", "devcontainer.json", ".devcontainer.json", "config.jsonc"])
    assert.equal(strictJsonPath(path), false, path);
});
test("an Edit checks the full resulting document", () => {
  const input = { tool_name: "Edit", cwd: "/repo", tool_input: { file_path: "a.json", old_string: '"a":1', new_string: '"a":2' } };
  assert.equal(prospectiveText(input, input.cwd, () => '{"a":1}'), '{"a":2}');
  assert.deepEqual(evaluate(input, () => '{"a":1}'), {});
  input.tool_input.new_string = '"a":';
  assert.ok(denied(evaluate(input, () => '{"a":1}')));
});
test("ambiguous edits defer to the edit tool without guessing", () => {
  const input = { tool_name: "Edit", tool_input: { file_path: "a.json", old_string: "1", new_string: "2" } };
  assert.equal(prospectiveText(input, "/repo", () => "[1,1]"), null);
  input.tool_input.replace_all = true;
  assert.equal(prospectiveText(input, "/repo", () => "[1,1]"), "[2,2]");
});
test("MultiEdit applies replacements in order and keeps literal dollar sequences", () => {
  const input = { tool_name: "MultiEdit", tool_input: { file_path: "a.json", edits: [
    { old_string: "one", new_string: "two" }, { old_string: "two", new_string: "$&" },
  ] } };
  assert.equal(prospectiveText(input, "/repo", () => '{"a":"one"}'), '{"a":"$&"}');
});

test("an already-invalid JSON file stays editable while it stays invalid", () => {
  const conflict = '{\n<<<<<<< HEAD\n"a":1,\n=======\n"a":2,\n>>>>>>> x\n}';
  const input = { tool_name: "Edit", cwd: "/repo", tool_input: { file_path: "a.json", old_string: '"a":1,', new_string: '"a":3,' } };
  assert.deepEqual(evaluate(input, () => conflict), {});
  assert.deepEqual(evaluate(write("a.json", conflict + " "), () => conflict), {});
});
test("a JSONC file with comments can be edited", () => {
  const jsonc = '// note\n{"a":1}';
  const input = { tool_name: "Edit", cwd: "/repo", tool_input: { file_path: "a.json", old_string: '"a":1', new_string: '"a":2' } };
  assert.deepEqual(evaluate(input, () => jsonc), {});
});
test("valid JSON broken by an edit is still denied", () => {
  const input = { tool_name: "Edit", cwd: "/repo", tool_input: { file_path: "a.json", old_string: '"a":1', new_string: '"a":' } };
  assert.ok(denied(evaluate(input, () => '{"a":1}')));
  assert.ok(denied(evaluate(write("a.json", '{"a":}'), () => '{"a":1}')));
});
