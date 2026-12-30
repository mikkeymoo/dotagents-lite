#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { checkMojibake } from "./mojibake.js";
import { isEntry } from "./is-entry.js";
import { runHook } from "./hook-runtime.js";

const deny = (reason) => ({ hookSpecificOutput: {
  hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason,
} });

export function strictJsonPath(path) {
  const file = basename(path.replace(/\\/g, "/")).toLowerCase();
  return file.endsWith(".json") && !/^(?:tsconfig|jsconfig).*\.json$/.test(file) &&
    !/^\.?devcontainer\.json$/.test(file) && !/(?:^|[\\/])\.vscode[\\/]/i.test(path);
}

export function prospectiveText(input, cwd, read = readFileSync) {
  const tool = input.tool_input || {};
  if (input.tool_name === "Write") return tool.content;
  if (!["Edit", "MultiEdit"].includes(input.tool_name)) return null;
  let text;
  try { text = read(resolve(cwd || process.cwd(), tool.file_path), "utf8"); }
  catch { return null; }
  const edits = input.tool_name === "Edit" ? [tool] : tool.edits;
  if (!Array.isArray(edits)) return null;
  for (const edit of edits) {
    if (typeof edit.old_string !== "string" || !edit.old_string || typeof edit.new_string !== "string") return null;
    if (!text.includes(edit.old_string)) return null;
    if (!edit.replace_all && text.indexOf(edit.old_string) !== text.lastIndexOf(edit.old_string)) return null;
    text = edit.replace_all ? text.split(edit.old_string).join(edit.new_string) : text.replace(edit.old_string, () => edit.new_string);
  }
  return text;
}

const parses = (text) => {
  try { JSON.parse(text.replace(/^\uFEFF/, "")); return true; } catch { return false; }
};

// keep: a file that was already invalid (conflict markers, JSONC) stays editable; a missing file counts as valid.
function validBefore(input, read = readFileSync) {
  try { return parses(read(resolve(input.cwd || process.cwd(), input.tool_input.file_path), "utf8")); }
  catch { return true; }
}

export function evaluate(input, read) {
  if (!["Edit", "Write", "MultiEdit"].includes(input.tool_name)) return {};
  const tool = input.tool_input || {};
  const encoding = checkMojibake(tool);
  if (encoding?.block) return deny(encoding.block);
  if (encoding?.warn) process.stderr.write(encoding.warn + "\n");
  if (typeof tool.file_path === "string" && strictJsonPath(tool.file_path)) {
    const text = prospectiveText(input, input.cwd, read);
    if (typeof text === "string" && !parses(text) && validBefore(input, read))
      return deny("[edit-gate] The resulting strict JSON does not parse. Fix the syntax before writing.");
  }
  return {};
}

export async function main(input) {
  const result = evaluate(input);
  if (result.hookSpecificOutput?.permissionDecision === "deny") return result;
  return result;
}

if (isEntry(import.meta.url)) await runHook("edit-gate", main, { failClosed: true });
