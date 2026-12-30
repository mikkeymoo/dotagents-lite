#!/usr/bin/env node
// Guards a typed /lfg run. UserPromptExpansion starts it, each Bash call records the
// accept: command, and Stop holds the turn open until the command passed after the last
// edit and the reported commit is on origin. Does nothing outside an /lfg run.
import { readAcceptCommand } from "./accept-command.js";
import { analyzeTranscript } from "./check-evidence.js";
import { runHook } from "./hook-runtime.js";
import { isEntry } from "./is-entry.js";
import { beginRun, captureAcceptance, judgeRun, loadRun, saveRun } from "./lfg-run.js";

export function main(input) {
  if (input.hook_event_name === "UserPromptExpansion") beginRun(input);
  if (input.hook_event_name !== "Stop") {
    captureAcceptance(input);
    return {};
  }
  const run = loadRun(input);
  if (!run) return {};
  const accept = readAcceptCommand(input.cwd) || run.accept || null;
  const evidence = input.transcript_path ? analyzeTranscript(input.transcript_path, accept) : null;
  const verdict = judgeRun(input, run, evidence, accept);
  if (verdict.status) saveRun({ ...run, status: verdict.status });
  // stop_hook_active: this turn was already sent back once, so never block it twice.
  if (verdict.reason && input.stop_hook_active !== true) return { decision: "block", reason: `[lfg] ${verdict.reason}` };
  return {};
}

if (isEntry(import.meta.url)) await runHook("lfg-guard", main);
