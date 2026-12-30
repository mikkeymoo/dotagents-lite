import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve, relative, isAbsolute } from "node:path";
import { execFileSync } from "node:child_process";
import { findTaskFile, readAcceptCommand } from "./accept-command.js";

const directory = () => process.env.LFG_STATE_DIR || join(homedir(), ".claude", "usage");
const MAX_RUN_MS = 24 * 60 * 60 * 1000;
const statePath = (session, dir) => join(dir, `lfg-${createHash("sha256").update(String(session)).digest("hex").slice(0, 24)}.json`);

export function beginRun(input, dir = directory()) {
  if (String(input.command_name || "").replace(/^\//, "") !== "lfg" || !input.session_id || !input.cwd) return;
  mkdirSync(dir, { recursive: true });
  writeFileSync(statePath(input.session_id, dir), JSON.stringify({
    session_id: input.session_id, cwd: resolve(input.cwd), status: "active", started_at: new Date().toISOString(),
  }));
}

export function loadRun(input, dir = directory()) {
  if (!input.session_id || !input.cwd) return null;
  try {
    const path = statePath(input.session_id, dir);
    if (!existsSync(path)) return null;
    const state = JSON.parse(readFileSync(path, "utf8"));
    const age = Date.now() - Date.parse(state.started_at);
    if (!(age <= MAX_RUN_MS)) return null;
    const within = relative(state.cwd, resolve(input.cwd));
    if (state.session_id !== input.session_id || state.status !== "active" ||
        within === ".." || within.startsWith(".." + (process.platform === "win32" ? "\\" : "/")) || isAbsolute(within)) return null;
    return state;
  } catch { return null; }
}

export function saveRun(state, dir = directory()) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(statePath(state.session_id, dir), JSON.stringify(state));
}

export function captureAcceptance(input, dir = directory()) {
  try {
    const state = loadRun(input, dir);
    if (!state || !findTaskFile(input.cwd)) return;
    const accept = readAcceptCommand(input.cwd);
    if (state.accept !== accept) saveRun({ ...state, accept }, dir);
  } catch {}
}

export function localPushState(cwd) {
  const git = (args) => execFileSync("git", args, { cwd, encoding: "utf8", timeout: 3000, windowsHide: true }).trim();
  const branch = git(["branch", "--show-current"]);
  return { branch, head: git(["rev-parse", "HEAD"]), upstream: git(["rev-parse", `refs/remotes/origin/${branch}`]) };
}

const COMMIT_LINE = /^\W*commit\s+([a-f0-9]{7,40})\b/i;
const pushedTo = (branch) => new RegExp(`\\bpushed to \`?${branch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w/-])`, "i");
const NEGATED = /\b(?:not|yet|will)\b|n't/i;
// keep: only the words just before "pushed" can negate it; a commit subject may say "not" anywhere.
const NEGATION_WINDOW = 16;

const claimsPush = (lines, i, branch) => {
  const PUSHED = pushedTo(branch);
  const asserted = (text, lead = "") => {
    const at = text.search(PUSHED);
    return at >= 0 && !NEGATED.test(`${lead} ${text.slice(0, at)}`.slice(-NEGATION_WINDOW));
  };
  if (PUSHED.test(lines[i])) return asserted(lines[i]);
  const next = lines[i + 1] ?? "";
  return !COMMIT_LINE.test(next) && asserted(next, lines[i]);
};

export function judgeRun(input, state, evidence, accept, git = localPushState) {
  if (!state) return null;
  const message = input.last_assistant_message || "";
  // keep: a named stop retires the run even while subagents are listed; finished subagents stay in
  // background_tasks, and checking them first left the marker active for every later turn.
  if (/^\s*lfg-stop:\s*\S/m.test(message)) return { status: "stopped" };
  if (Array.isArray(input.background_tasks) && input.background_tasks.length) return { wait: true };
  if (/^\s*lfg-paused:\s*\S/m.test(message)) return { wait: true };
  const lines = message.split("\n");
  const commits = lines.flatMap((line, i) => {
    const m = COMMIT_LINE.exec(line);
    return m ? [{ sha: m[1].toLowerCase(), i }] : [];
  });
  if (!commits.length || !/^\W*lfg:/m.test(message)) return { reason: "Finish the active /lfg run with its report, or use lfg-paused: <reason> / lfg-stop: <reason>." };
  if (!accept || /^manual:/i.test(accept) || !evidence?.hasCheck)
    return { reason: "The active /lfg run needs a successful result for its exact acceptance command after the latest edit. Run it as a separate command." };
  try {
    const pushed = git(state.cwd);
    if (pushed.branch && pushed.head === pushed.upstream &&
        commits.some(({ sha, i }) => pushed.head.startsWith(sha) && claimsPush(lines, i, pushed.branch)))
      return { status: "complete" };
  } catch {}
  return { reason: "The report needs a line `commit <sha> <subject> pushed to <branch>` that names the current branch and its HEAD, and origin must have that commit. Confirm the push before completing /lfg." };
}
