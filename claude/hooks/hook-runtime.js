import { appendFileSync, mkdirSync, writeSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

const EVENTS = new Set(["PreToolUse", "PostToolUse", "Stop", "SessionStart", "ConfigChange", "FileChanged", "UserPromptExpansion"]);
export function recordHook(id, event, outcome, rule = "none") {
  if (process.env.HOOK_METRICS !== "1") return;
  try {
    const dir = process.env.HOOK_METRICS_DIR || join(homedir(), ".claude", "usage");
    mkdirSync(dir, { recursive: true });
    appendFileSync(join(dir, "hook-metrics.jsonl"), JSON.stringify({
      ts: new Date().toISOString(), hook: id, event: EVENTS.has(event) ? event : "unknown", outcome, rule,
      elapsed_ms: Math.round(process.uptime() * 1000),
    }) + "\n");
  } catch {}
}

export function emitHook(id, input, output, rule = "none") {
  const decision = output?.hookSpecificOutput?.permissionDecision || output?.decision;
  const outcome = decision || (output?.hookSpecificOutput?.additionalContext ? "feedback" : "allow");
  recordHook(id, input?.hook_event_name || output?.hookSpecificOutput?.hookEventName || "unknown", outcome, rule);
  writeSync(1, JSON.stringify(output || {}));
}

export async function runHook(id, handler, { failClosed = false } = {}) {
  let input;
  try {
    const raw = await new Promise((resolve, reject) => {
      let text = "";
      const timer = setTimeout(() => { reject(new Error("Hook input timed out")); process.stdin.destroy(); }, 5000);
      timer.unref();
      process.stdin.setEncoding("utf8");
      process.stdin.on("data", (chunk) => { text += chunk; });
      process.stdin.once("end", () => { clearTimeout(timer); resolve(text); });
      process.stdin.once("error", (error) => { clearTimeout(timer); reject(error); });
    });
    if (!raw.trim()) return;
    input = JSON.parse(raw);
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Invalid payload");
    const output = await handler(input);
    const denied = output?.hookSpecificOutput?.permissionDecision === "deny";
    const rule = id === "edit-gate" && denied ?
      (output.hookSpecificOutput.permissionDecisionReason.startsWith("[edit-gate]") ? "json-syntax" : "encoding") : "none";
    emitHook(id, input, output, rule);
  } catch {
    emitHook(id, input, failClosed ? {
      hookSpecificOutput: {
        hookEventName: "PreToolUse", permissionDecision: "deny",
        permissionDecisionReason: `[${id}] Hook input or execution failed; inspect the hook error before retrying.`,
      },
    } : {}, "hook-error");
  }
}
