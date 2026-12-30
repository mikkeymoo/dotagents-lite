import { tmpdir } from "os";

const norm = (p) => String(p).replace(/\\/g, "/").toLowerCase();

const TEMP_ROOTS = [tmpdir(), process.env.TEMP, process.env.TMP, process.env.TMPDIR]
  .filter(Boolean)
  .map((p) => norm(p).replace(/\/+$/, ""));

// Literal env references show up in shell commands before they expand.
const TEMP_LITERAL_RE = /^(?:\$\{?(?:tmpdir|tmp|temp)\}?|%(?:temp|tmp)%|\$env:(?:temp|tmp))(?:[\\/]|$)/i;

export function isTempPath(p) {
  if (!p) return false;
  const n = norm(p);
  if (TEMP_LITERAL_RE.test(String(p))) return true;
  if (/(^|\/)tmp(\/|$)/.test(n)) return true;
  if (/\/appdata\/local\/temp(\/|$)/.test(n)) return true;
  return TEMP_ROOTS.some((r) => n === r || n.startsWith(r + "/"));
}
