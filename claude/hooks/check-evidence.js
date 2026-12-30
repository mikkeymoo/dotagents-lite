// Reads the session transcript for proof that a check passed after the last edit.
import { openSync, fstatSync, readSync, closeSync, existsSync } from "fs";
import { extname } from "path";
import { isTempPath } from "./edit-scope.js";
import { findShellWrites } from "./shell-writes.js";

// Tools that create or modify a file. Edit/Write/MultiEdit carry `file_path`,
// NotebookEdit carries `notebook_path`; this hook only cares which file was
// touched, not what changed in it.
const EDIT_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);

// Case-insensitive; matched per command segment (see isCheckCommand), so
// `cd foo && npm test` counts but `git log --grep="go build"` does not.
const CHECK_COMMAND_RE =
  /\b(pytest|vitest|jest|mocha|(npm|pnpm|yarn|bun) (run )?(test|build|lint|typecheck|check)|dotnet (test|build)|cargo (test|build|clippy|check)|go (test|vet|build)|make (test|check)|tsc\b|ruff|eslint|Invoke-Pester|Invoke-ScriptAnalyzer|install\.ps1 -Verify|node --check|python3? -m (pytest|unittest|py_compile)|py_compile|bash -n|node --test|hook-smoke\.sh)\b/i;

// Viewer heads cannot verify a command merely by printing its name.
const VIEWER_HEAD_RE =
  /^\s*(?:rtk\s+)?(?:cat|type|less|more|head|tail|grep|egrep|rg|ag|ls|dir|echo|printf|Write-Host|Write-Output|wc|sed|awk|code|gc|Get-Content|Select-String|sls)(?![\w-])/i;

// Playwright MCP tools that read back page state: a real check the regex
// cannot see, because it is a tool call, not a shell command.
const BROWSER_CHECK_TOOLS = new Set([
  "mcp__playwright__browser_console_messages",
  "mcp__playwright__browser_snapshot",
]);

function checkSegments(command) {
  const segments = [];
  let quote = null, start = 0;
  for (let i = 0; i < command.length; i++) {
    const char = command[i];
    if (char === "`" || (char === "$" && command[i + 1] === "(")) return null;
    if (char === "\\") { i++; continue; }
    if (quote) { if (char === quote) quote = null; continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (/[;|\n#]/.test(char)) return null;
    if (char === "&") {
      if (command[i + 1] !== "&") return null;
      segments.push(command.slice(start, i)); start = ++i + 1;
    }
  }
  if (quote) return null;
  segments.push(command.slice(start));
  return segments;
}

export function isCheckCommand(command, acceptCmd = null) {
  if (typeof command !== "string") return false;
  const segments = checkSegments(command);
  if (!segments) return false;
  if (findShellWrites(command).length) return false;
  const last = segments.at(-1).trim().replace(/^rtk(?:\s+proxy)?\s+/, "");
  if (VIEWER_HEAD_RE.test(last) || /^git\b/i.test(last)) return false;
  if (acceptCmd && !/^manual:/i.test(acceptCmd)) {
    const expected = checkSegments(acceptCmd);
    if (!expected || expected.length > segments.length) return false;
    const normalize = (part) => part.trim().replace(/^rtk(?:\s+proxy)?\s+/, "");
    return segments.slice(-expected.length).every((part, index) => normalize(part) === normalize(expected[index]));
  }
  const match = CHECK_COMMAND_RE.exec(last);
  if (!match) return false;
  const prefix = last.slice(0, match.index).trimStart()
    .replace(/^(?:[A-Za-z_]\w*=\S+\s+)*/, "")
    .replace(/^(?:(?:npx|env|command|time)\s+|timeout\s+\d+\s+|cmd\s+\/c\s+)*/i, "");
  return prefix.trim() === "" || /^(?:bash\s+)?[.\w/-]+\/$/.test(prefix.trim());

}

export function successfulResult(record, block) {
  if (block.is_error === true) return false;
  const details = record.toolUseResult;
  if (details && typeof details === "object") {
    // hiddenRunFailure: Claude Code saw a failure the exit code hid ("tests", "other").
    if (details.interrupted || details.isError || details.backgroundTaskId || details.task_id ||
      details.hiddenRunFailure) return false;
    const code = details.exitCode ?? details.exit_code;
    if (code !== undefined && Number(code) !== 0) return false;
  }
  const text = typeof block.content === "string" ? block.content :
    (Array.isArray(block.content) ? block.content.map((x) => x?.text || "").join("\n") : "");
  return !/^(?:Exit code:?|Process exited with code)\s*[1-9]\d*\b/im.test(text) &&
    !/^(?:Command|Process) (?:running|started) in background/im.test(text) &&
    !/^Command was moved to the background/im.test(text);
}

// Tail-read cap. Transcripts run to multiple MB across a long session; the
// current turn is almost never more than a sliver of that, and a full read
// on every Stop multiplies with every turn in the session.
const MAX_TAIL_BYTES = 2 * 1024 * 1024;

/**
 * Read at most the last `maxBytes` of a file and drop the first (likely
 * partial) line -- open, stat for size, seek to size-maxBytes, read to EOF.
 */
function tailRead(filePath, maxBytes) {
  const fd = openSync(filePath, "r");
  try {
    const size = fstatSync(fd).size;
    const start = Math.max(0, size - maxBytes);
    const length = size - start;
    const buf = Buffer.alloc(length);
    readSync(fd, buf, 0, length, start);
    let text = buf.toString("utf8");
    if (start > 0) {
      const nl = text.indexOf("\n");
      text = nl === -1 ? "" : text.slice(nl + 1);
    }
    return text;
  } finally {
    closeSync(fd);
  }
}

/**
 * True if `content` is the shape a real user turn carries: a plain string,
 * or an array holding at least one `text` block. An array of only
 * `tool_result` blocks is a tool return landing back in the transcript as a
 * "user" line, not something the user typed, and must not look like one.
 */
function isUserTurnContent(content) {
  if (typeof content === "string") return true;
  if (Array.isArray(content))
    return content.some((c) => c && c.type === "text");
  return false;
}

/**
 * Background-task completions land as a plain-string "user" line without
 * isMeta; taking one as a turn boundary would drop the turn's earlier edits.
 */
function isTaskNotification(content) {
  const head =
    typeof content === "string"
      ? content
      : Array.isArray(content)
        ? (content.find((c) => c && c.type === "text") || {}).text
        : null;
  return (
    typeof head === "string" && head.trimStart().startsWith("<task-notification>")
  );
}

/**
 * Extension check: skip docs. `.claude/` and `.planning/` check: skip the
 * config/handoff plumbing those two directories hold. Temp paths (%TEMP%,
 * /tmp/, a `tmp/` segment) are scratch files, not work to verify. Checked on
 * either path separator since transcript paths are logged with Windows
 * backslashes.
 */
function isInScopeEdit(filePath) {
  if (!filePath) return false;
  if (extname(filePath).toLowerCase() === ".md") return false;
  const normalized = filePath.replace(/\\/g, "/");
  if (/(^|\/)\.claude(\/|$)/.test(normalized)) return false;
  if (/(^|\/)\.planning(\/|$)/.test(normalized)) return false;
  if (isTempPath(filePath)) return false;
  return true;
}

/**
 * Walk the tail-read JSONL and return the in-scope edits and whether any
 * check ran, starting after the last real user-turn boundary.
 *
 * Boundary detection skips two line shapes the spec's plain content-shape
 * rule doesn't mention: `isMeta: true` lines (the local-command-caveat text and
 * similar synthetic inserts Claude Code injects around slash commands, and
 * apparently around some harness-injected turns in this environment) match
 * the content shape but are not something the user typed -- treating one as
 * the boundary can slide it past the very edits it should be gating on, a
 * false negative with nothing on stdout to notice it by. `isSidechain: true`
 * lines are a subagent's own transcript replayed into the parent file; their
 * tool calls belong to that subagent's turn, not this one.
 */
export function analyzeTranscript(transcriptPath, acceptCmd = null) {
  if (!existsSync(transcriptPath)) return { edits: [], hasCheck: false };

  const text = tailRead(transcriptPath, MAX_TAIL_BYTES);
  const lines = text.split("\n");

  const parsed = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      parsed.push(JSON.parse(trimmed));
    } catch {
      // Malformed or truncated line (the tail cut it mid-object, or the file
      // has a bad line somewhere) -- skip it, never throw.
    }
  }

  // boundary stays -1 when the tail window holds no user line: the whole
  // window is then the current turn, not an empty one.
  let boundary = -1;
  for (let i = 0; i < parsed.length; i++) {
    const line = parsed[i];
    if (line.type !== "user") continue;
    if (line.isMeta === true || line.isSidechain === true) continue;
    const content = line.message && line.message.content;
    if (isTaskNotification(content)) continue;
    if (isUserTurnContent(content)) boundary = i;
  }

  const edits = [];
  const seen = new Set();
  const pending = new Map();
  let revision = 0;
  let hasCheck = false;
  const mutate = (path) => {
    if (!seen.has(path)) { seen.add(path); edits.push(path); }
    revision++;
    hasCheck = false;
  };

  for (let i = boundary + 1; i < parsed.length; i++) {
    const line = parsed[i];
    if (line.isSidechain === true) continue;
    const content = line.message?.content;
    if (!Array.isArray(content)) continue;
    if (line.type === "user") {
      for (const block of content) {
        if (block?.type !== "tool_result") continue;
        const check = pending.get(block.tool_use_id);
        if (check && check.revision === revision && successfulResult(line, block)) hasCheck = true;
        pending.delete(block.tool_use_id);
      }
      continue;
    }
    if (line.type !== "assistant") continue;
    for (const block of content) {
      if (block?.type !== "tool_use") continue;
      const input = block.input || {};
      if (EDIT_TOOLS.has(block.name)) {
        const path = input.file_path ?? input.notebook_path;
        if (isInScopeEdit(path)) mutate(path);
      } else if (block.name === "Agent" && input.subagent_type === "engineer") {
        mutate("(engineer task)");
      } else if (block.name === "Bash" || block.name === "PowerShell") {
        if (typeof input.command !== "string") continue;
        for (const write of findShellWrites(input.command)) {
          if (write.target !== null && !isInScopeEdit(write.target)) continue;
          mutate(write.target ?? `(${write.kind})`);
        }
        if (block.id && isCheckCommand(input.command, acceptCmd)) pending.set(block.id, { revision });
      } else if (BROWSER_CHECK_TOOLS.has(block.name) && !acceptCmd && block.id) {
        pending.set(block.id, { revision });
      }
    }
  }

  return { edits, hasCheck };
}
