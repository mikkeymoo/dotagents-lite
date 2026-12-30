#!/usr/bin/env node
import { createInterface } from "readline";
import { readFileSync } from "fs";
import { createHash } from "crypto";
import { homedir } from "os";
import { join, resolve } from "path";
import { stripBodies, maskQuotes, execPayloads } from "./shell-writes.js";
import { isEntry } from "./is-entry.js";
import { emitHook } from "./hook-runtime.js";

const STAMP_FILE = join(homedir(), ".claude", "usage", "sql-reviewed.jsonl");

const ci = (w) => [...w].map((c) => `[${c.toLowerCase()}${c.toUpperCase()}]`).join("");

const FETCH = "(?:curl|wget|iwr|irm|Invoke-WebRequest|Invoke-RestMethod)";
const ELEVATE =
  "(?:(?:sudo|doas|env)(?:[ \\t]+-[ug][ \\t]+\\S+|[ \\t]+-\\S+|[ \\t]+\\w+=\\S+)*[ \\t]+)*";
const SHELL = `${ELEVATE}(?:[\\w./\\\\-]*[/\\\\])?(?:(?:ba|z|da|k)?sh|iex|Invoke-Expression|pwsh|powershell)`;
const FETCH_RE = new RegExp(`\\b${FETCH}\\b`, "i");
const PIPE_TO_SHELL_RE = new RegExp(`\\|[ \\t]*(?:${SHELL})(?:\\.exe)?(?![\\w.-])`, "i");
const PIPE_TO_INTERPRETER_RE = new RegExp(
  `\\|[ \\t]*(?:python[0-9.]*|py|node|perl|ruby)(?:\\.exe)?(?:[ \\t]+-)?[ \\t]*(?:$|[|;&)])`,
  "i",
);
const CHAIN_BREAK_RE = /&&|\|\||;|\n/g;
const SHELL_WORD_RE = /\b(?:ba|z|da|k)?sh\b/;
const SUBST_BREAK_RE = /[|;\n]/g;

// "head ... tail" within one command segment. One regex with a span between them
// rescans the rest of the line from every head word (quadratic on a long
// command), and a hook that times out fails open.
// accept(index) vets each tail match by its position in text.
function headThenTail(text, breakRe, headRe, tailRe, accept) {
  let from = 0;
  const bounds = [...text.matchAll(breakRe)].map((m) => [m.index, m.index + m[0].length]);
  bounds.push([text.length, text.length]);
  for (const [stop, next] of bounds) {
    const seg = text.slice(from, stop);
    const h = headRe.exec(seg);
    if (h) {
      const tailStart = h.index + h[0].length;
      const tail = seg.slice(tailStart);
      if (!accept) {
        if (tailRe.test(tail)) return true;
      } else {
        for (const m of tail.matchAll(new RegExp(tailRe.source, "g")))
          if (accept(from + tailStart + m.index)) return true;
      }
    }
    from = next;
  }
  return false;
}
const IEX_FETCH_RE = new RegExp(
  `\\b(?:iex|Invoke-Expression)\\b[ \\t]*\\(*[ \\t]*(?:-Command[ \\t]+)?\\(*[ \\t]*(?:${FETCH}\\b|New-Object[ \\t]+(?:System\\.)?Net\\.WebClient)`,
  "i",
);
const IEX_SUBST_RE = new RegExp(
  `\\b(?:iex|Invoke-Expression)\\b[ \\t]*\\(*[ \\t]*(?:-Command[ \\t]+)?\\(*[ \\t]*"?\\$\\([ \\t]*${FETCH}\\b`,
  "gi",
);
const SHELL_PROCSUB_TAIL_RE = /<\(\s*(?:curl|wget)\b/;
const SHELL_CMDSUB_TAIL_RE = /-c\s+["']?\$\(\s*(?:curl|wget)\b/;

const SCRIPTBLOCK_FETCH_RE = new RegExp(
  `\\[scriptblock\\]::Create\\([ \\t]*\\(*[ \\t]*${FETCH}\\b`,
  "i",
);
const EVAL_FETCH_RE =
  /(?<=(?:^|[;&|({\n]|\b(?:then|do)\b)[ \t]*)(?:eval|source|\.)[ \t]+(?:["']?\$\(|["']?`|<\()[ \t]*(?:curl|wget)\b/g;

const WRAPPER_RE =
  /\b(?:bash|sh|zsh|pwsh|powershell)(?:\.exe)?(?:[ \t]+-\S+)*?[ \t]+-(?:c|Command)\b/i;

const SQLCMD = `${ci("sqlcmd")}(?:\\.exe)?`;
const INVOKE_SQLCMD = `${ci("Invoke-Sqlcmd")}`;
const VALUE =
  "(@(['\"])[ \\t]*\\r?\\n[\\s\\S]*?\\r?\\n\\2@|\"(?:[^\"\\\\]|\\\\.)*\"|'[^']*'|[^\\s\"']+)";
const SQLCMD_QUERY_RE = new RegExp(`\\b${SQLCMD}\\b[^\\n]{0,2000}?\\s-[Qq][ \\t]*${VALUE}`, "g");
const PS_QUERY_RE = new RegExp(
  `\\b${INVOKE_SQLCMD}\\b[^\\n]{0,2000}?\\s-${ci("Q")}(?:${ci("uery")})?(?::[ \\t]*|[ \\t]+)${VALUE}`,
  "g",
);
const SQLCMD_FILE_RE = new RegExp(`\\b${SQLCMD}\\b[^\\n]{0,2000}?\\s-i[ \\t]*${VALUE}`, "g");
const PS_FILE_RE = new RegExp(
  `\\b${INVOKE_SQLCMD}\\b[^\\n]{0,2000}?\\s-${ci("InputFile")}[ \\t]+${VALUE}`,
  "g",
);

function unwrap(v) {
  if (v.startsWith("@"))
    return v.replace(/^@['"][ \t]*\r?\n/, "").replace(/\r?\n['"]@$/, "");
  if (/^(["']).*\1$/s.test(v)) return v.slice(1, -1);
  return v;
}

function valuesOf(re, command) {
  return [...command.matchAll(re)].map((m) => unwrap(m[1]));
}

const PS_SWITCH_RE =
  /^-(?:abortonerror|dedicatedadministratorconnection|disablecommands|disablevariables|encryptconnection|ignoreprovidercontext|includesqlusererrors|outputsqlerrors|suppressprovidercontextwarning|trustservercertificate|verbose|debug|whatif|confirm|force)$/i;

// Invoke-Sqlcmd binds its first positional argument to -Query.
function positionalQueries(command) {
  const out = [];
  for (const start of command.matchAll(new RegExp(`\\b${INVOKE_SQLCMD}(?![\\w-])`, "g"))) {
    const token = new RegExp(`[ \\t]*(?![;|&)\\r\\n])${VALUE}`, "y");
    token.lastIndex = start.index + start[0].length;
    let takesValue = false;
    for (let m = token.exec(command); m; m = token.exec(command)) {
      const v = m[1];
      if (/^-[A-Za-z]/.test(v)) takesValue = /:$/.test(v) || (!/:/.test(v) && !PS_SWITCH_RE.test(v));
      else if (takesValue || v.startsWith(",")) takesValue = v.startsWith(",");
      else {
        out.push(unwrap(v));
        break;
      }
    }
  }
  return out;
}

function hasSqlClient(code, masked = maskQuotes(code)) {
  const probe = WRAPPER_RE.test(masked) ? code : masked;
  return new RegExp(`(?:^|[\\s;|&("'])(?:${SQLCMD}|${INVOKE_SQLCMD})(?![\\w-])`).test(probe);
}

function stripSqlComments(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
}

const OBJECT_KINDS =
  "TABLE|VIEW|PROCEDURE|PROC|FUNCTION|DATABASE|SCHEMA|INDEX|TRIGGER|LOGIN|USER|SYNONYM|TYPE|SEQUENCE|ROLE|STATISTICS|ASSEMBLY|CERTIFICATE|SERVER\\s+ROLE|EXTERNAL\\s+TABLE|PARTITION\\s+SCHEME|PARTITION\\s+FUNCTION|XML\\s+SCHEMA\\s+COLLECTION|SYMMETRIC\\s+KEY|ASYMMETRIC\\s+KEY";
const SQL_NAME = "((?:\\[[^\\]]*\\]|[^\\s;(\\[])+)";
const SQL_LIST_NAME = "((?:\\[[^\\]]*\\]|[^\\s;,(\\[])+)";
const ALTER_DROP_RE = new RegExp(`\\bALTER\\s+TABLE\\s+${SQL_NAME}\\s+DROP\\b`, "gi");
const DROP_RE = new RegExp(`\\bDROP\\s+(?:${OBJECT_KINDS})\\s+(?:IF\\s+EXISTS\\s+)?${SQL_LIST_NAME}`, "gi");
const TRUNCATE_RE = new RegExp(`\\bTRUNCATE\\s+TABLE\\s+${SQL_NAME}`, "gi");
const DELETE_RE = new RegExp(
  `(?<!\\b(?:ON|FOR|AFTER|OF|THEN)\\s+)\\bDELETE\\s+(?:TOP\\s*\\(\\s*\\d+\\s*\\)\\s*(?:PERCENT\\s+)?)?(?:FROM\\s+)?${SQL_NAME}`,
  "i",
);
const UPDATE_RE = new RegExp(
  `(?<!\\b(?:ON|FOR|AFTER|OF|THEN)\\s+)\\bUPDATE\\s+(?:TOP\\s*\\(\\s*\\d+\\s*\\)\\s*)?${SQL_NAME}\\s+(?:WITH\\s*\\([^)]*\\)\\s*)?SET\\b`,
  "i",
);
const SKIP_STATEMENT_RE = /^\s*(?:GRANT|DENY|REVOKE|CREATE|ALTER|MERGE)\b/i;

const isScratch = (name) => /^[#@]/.test(name);

const STATEMENT_START_RE =
  /(?:SELECT|INSERT|UPDATE|DELETE|MERGE|DROP|TRUNCATE|EXEC|EXECUTE|DECLARE|IF|BEGIN|PRINT)\b/iy;
const NOT_A_START_RE = /\b(?:ON|FOR|AFTER|OF|THEN|INSTEAD|OUTPUT|ELSE)\s*$/i;

// T-SQL needs no `;` between statements, so a WHERE in a later statement must
// not cover an earlier bare DELETE: cut at every statement keyword outside
// parentheses and string literals, except after ON/FOR/... (ON DELETE CASCADE).
function splitStatements(text) {
  const out = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "'") {
      const end = text.indexOf("'", i + 1);
      i = end === -1 ? text.length : end;
    } else if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    else if (c === ";") {
      out.push(text.slice(start, i));
      start = i + 1;
    } else if (depth === 0 && i > start && /\w/.test(c) && !/\w/.test(text[i - 1])) {
      STATEMENT_START_RE.lastIndex = i;
      if (
        STATEMENT_START_RE.test(text) &&
        !NOT_A_START_RE.test(text.slice(start, i)) &&
        !SKIP_STATEMENT_RE.test(text.slice(start, i)) &&
        /\S/.test(text.slice(start, i))
      ) {
        out.push(text.slice(start, i));
        start = i;
      }
    }
  }
  out.push(text.slice(start));
  return out;
}

const WHERE_RE = /WHERE(?!\w)/iy;

// A WHERE inside a subquery or a string literal does not limit the outer statement.
function hasTopLevelWhere(stmt) {
  let depth = 0;
  for (let i = 0; i < stmt.length; i++) {
    const c = stmt[i];
    if (c === "'" || c === "[") {
      const end = stmt.indexOf(c === "'" ? "'" : "]", i + 1);
      i = end === -1 ? stmt.length : end;
    } else if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    else if (depth === 0 && /\w/.test(c) && !/[\w@#.]/.test(stmt[i - 1] || "")) {
      WHERE_RE.lastIndex = i;
      if (WHERE_RE.test(stmt)) return true;
    }
  }
  return false;
}

export function sqlFindings(sql) {
  const text = stripSqlComments(sql);
  const found = [];
  for (const m of text.matchAll(DROP_RE))
    if (!isScratch(m[1])) found.push(`DROP ${m[1]}`);
  for (const m of text.matchAll(TRUNCATE_RE))
    if (!isScratch(m[1])) found.push(`TRUNCATE TABLE ${m[1]}`);
  for (const m of text.matchAll(ALTER_DROP_RE))
    if (!isScratch(m[1])) found.push(`ALTER TABLE ${m[1]} DROP`);
  const batches = text.split(/^[ \t]*GO[ \t]*$/im);
  for (const stmt of batches.flatMap(splitStatements)) {
    if (SKIP_STATEMENT_RE.test(stmt) || hasTopLevelWhere(stmt)) continue;
    const d = DELETE_RE.exec(stmt);
    if (d && !isScratch(d[1])) found.push(`DELETE without WHERE on ${d[1]}`);
    const u = UPDATE_RE.exec(stmt);
    if (u && !isScratch(u[1])) found.push(`UPDATE without WHERE on ${u[1]}`);
  }
  return found;
}

function scanDownloads(command, code, masked, ps) {
  const found = [];
  const quotedTarget = maskQuotes(code.replace(/\|[ \t]*(["'])([\w./\\-]+)\1/g, "| $2"), ps);
  if (
    headThenTail(quotedTarget, CHAIN_BREAK_RE, FETCH_RE, PIPE_TO_SHELL_RE) ||
    headThenTail(quotedTarget, CHAIN_BREAK_RE, FETCH_RE, PIPE_TO_INTERPRETER_RE)
  )
    found.push("a download piped to a shell");
  if (
    IEX_FETCH_RE.test(masked) ||
    SCRIPTBLOCK_FETCH_RE.test(masked) ||
    [...code.matchAll(IEX_SUBST_RE)].some((m) => masked[m.index] === code[m.index])
  )
    found.push("Invoke-Expression on a download");
  const wrapped = WRAPPER_RE.test(masked);
  if (
    headThenTail(code, SUBST_BREAK_RE, SHELL_WORD_RE, SHELL_PROCSUB_TAIL_RE, (i) => wrapped || masked[i] === code[i]) ||
    headThenTail(code, SUBST_BREAK_RE, SHELL_WORD_RE, SHELL_CMDSUB_TAIL_RE) ||
    [...code.matchAll(EVAL_FETCH_RE)].some((m) => masked[m.index] === code[m.index])
  )
    found.push("a shell running a download inline");
  return found;
}

export function downloadFindings(
  command,
  code = stripBodies(command),
  masked = maskQuotes(code),
  ps = false,
) {
  const found = new Set(scanDownloads(command, code, masked, ps));
  for (const [text, inner] of payloadTexts(code, ps)) {
    const c = stripBodies(text, inner);
    for (const f of scanDownloads(text, c, maskQuotes(c, inner), inner)) found.add(f);
  }
  return [...found];
}

// PowerShell escapes with a backtick and `\` is a path separator, so only Bash gets backslash escapes.
function shellSegments(text, ps) {
  const esc = ps ? "`" : "\\";
  const segs = [];
  let cur = [];
  let tok = "";
  let have = false;
  let lead = "";
  const pushTok = () => {
    if (have) cur.push(tok);
    tok = "";
    have = false;
  };
  const endSeg = () => {
    pushTok();
    if (cur.length > 0) {
      cur.sep = lead;
      segs.push(cur);
      lead = "";
    }
    cur = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "'") {
      const end = text.indexOf("'", i + 1);
      tok += text.slice(i + 1, end === -1 ? text.length : end);
      have = true;
      i = end === -1 ? text.length : end;
    } else if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') {
        if (text[j] === esc && j + 1 < text.length && '"\\$`'.includes(text[j + 1])) j++;
        tok += text[j++];
      }
      have = true;
      i = j;
    } else if (c === esc && i + 1 < text.length && `"' \\\`$`.includes(text[i + 1])) {
      tok += text[++i];
      have = true;
    } else if (c === "#" && !have) {
      const nl = text.indexOf("\n", i);
      i = nl === -1 ? text.length : nl - 1;
    } else if (c === "\n" || c === "\r" || c === ";" || c === "|" || c === "&") {
      endSeg();
      lead = (lead + c).slice(-2);
    } else if (/\s/.test(c)) pushTok();
    else {
      tok += c;
      have = true;
    }
  }
  endSeg();
  return segs;
}

const GIT_RE = /^(?:.*[/\\])?git(?:\.exe)?$/i;
const POSIX_SHELL_RE = /^(?:.*[/\\])?(?:ba|z|da|k)?sh(?:\.exe)?$/i;
const PS_SHELL_RE = /^(?:.*[/\\])?(?:pwsh|powershell)(?:\.exe)?$/i;
const GIT_VALUE_OPTS = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--super-prefix", "--config-env"]);
const PUSH_VALUE_OPTS = new Set(["-o", "--push-option", "--repo", "--receive-pack", "--exec"]);

function forcedPush(args) {
  let i = 0;
  while (i < args.length && args[i].startsWith("-")) i += GIT_VALUE_OPTS.has(args[i]) ? 2 : 1;
  if (args[i] !== "push") return false;
  let positional = false;
  for (i++; i < args.length; i++) {
    const a = args[i];
    if (a === "--") positional = true;
    else if (!positional && PUSH_VALUE_OPTS.has(a)) i++;
    else if (!positional && (a === "--force" || /^-[A-Za-z]*f[A-Za-z]*$/.test(a))) return true;
    else if (a.length > 1 && /^\+|:\+/.test(a)) return true;
  }
  return false;
}

function substitutions(text, ps) {
  const out = [];
  let dq = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === (ps ? "`" : "\\")) i++;
    else if (c === "'" && !dq) {
      const end = text.indexOf("'", i + 1);
      i = end === -1 ? text.length : end;
    } else if (c === '"') dq = !dq;
    else if (c === "$" && text[i + 1] === "(") {
      let depth = 1;
      let j = i + 2;
      for (; j < text.length && depth > 0; j++) {
        if (text[j] === "(") depth++;
        else if (text[j] === ")") depth--;
      }
      out.push(text.slice(i + 2, depth === 0 ? j - 1 : j));
      i = j - 1;
    } else if (c === "`" && !ps) {
      const end = text.indexOf("`", i + 1);
      out.push(text.slice(i + 1, end === -1 ? text.length : end));
      i = end === -1 ? text.length : end;
    }
  }
  return out;
}

const KEYWORD_RE = /^(?:then|do|else|elif|if|while|until|!|\{|\})$/;
const RTK_RE = /^(?:.*[/\\])?rtk(?:\.exe)?$/i;
const RTK_RUNNER_RE = /^(?:proxy|err|test|summary)$/;
const IEX_CALL_RE = /^(?:iex|Invoke-Expression)\((.*)$/is;
const CONTINUATION_RE = /[ \t]*\\\r?\n[ \t]*/g;
const PS_CONTINUATION_RE = /[ \t]*`\r?\n[ \t]*/g;
const joinLines = (text, ps) => text.replace(ps ? PS_CONTINUATION_RE : CONTINUATION_RE, " ");
const CMD_RE = /^(?:.*[/\\])?cmd(?:\.exe)?$/i;
const isPsCommandFlag = (t) => t.length >= 2 && "-command".startsWith(t.toLowerCase());

function segmentMatches(tokens, depth, ps, leaf, flow) {
  let i = 0;
  let elevated = false;
  tokens = [...tokens];
  tokens[0] = tokens[0].replace(/^(?:\$\(|[({])+/, "");
  if (tokens[0] === "") tokens.shift();
  if (tokens.length > 0) tokens[tokens.length - 1] = tokens[tokens.length - 1].replace(/\)+$/, "");
  let rtk = false;
  while (i < tokens.length) {
    const t = tokens[i];
    if (rtk && (t.startsWith("-") || RTK_RUNNER_RE.test(t))) {
      i++;
      continue;
    }
    rtk = false;
    if (KEYWORD_RE.test(t) || /^(?:sudo|doas|env|command|exec|nohup|time|call)$/i.test(t) || RTK_RE.test(t) || /^\w+=/.test(t)) {
      elevated = elevated || /^(?:sudo|doas|env)$/i.test(t);
      rtk = RTK_RE.test(t);
      i++;
    } else if (elevated && t.startsWith("-")) i += t === "-u" || t === "-g" ? 2 : 1;
    else break;
  }
  const head = tokens[i];
  if (head === undefined) return false;
  const rest = tokens.slice(i + 1);
  const hit = leaf(head, rest, flow);
  if (hit !== undefined) return hit;
  if (depth >= 3) return false;
  if (POSIX_SHELL_RE.test(head)) {
    const k = rest.findIndex((t) => /^-[A-Za-z]*c[A-Za-z]*$/.test(t));
    return k !== -1 && k + 1 < rest.length && matchIn(joinLines(rest[k + 1], false), depth + 1, false, leaf);
  }
  if (PS_SHELL_RE.test(head)) {
    const k = rest.findIndex(isPsCommandFlag);
    return k !== -1 && matchIn(joinLines(rest.slice(k + 1).join(" "), true), depth + 1, true, leaf);
  }
  const call = IEX_CALL_RE.exec(head);
  if (call) return matchIn([call[1], ...rest].join(" "), depth + 1, ps, leaf);
  if (head === "eval") return matchIn(rest.join(" "), depth + 1, ps, leaf);
  if (/^(?:iex|Invoke-Expression)$/i.test(head)) {
    const k = rest.findIndex((t) => !isPsCommandFlag(t));
    return matchIn(rest.slice(k === -1 ? rest.length : k).join(" "), depth + 1, ps, leaf);
  }
  if (CMD_RE.test(head)) {
    const k = rest.findIndex((t) => /^\/[ck]$/i.test(t));
    return k !== -1 && matchIn(rest.slice(k + 1).join(" "), depth + 1, true, leaf);
  }
  return false;
}

function matchIn(text, depth, ps, leaf) {
  if (depth > 0 && leaf.text) leaf.text(text, ps);
  const flow = { sep: "", prev: null, cd: null };
  for (const s of shellSegments(text, ps)) {
    flow.sep = s.sep;
    if (segmentMatches(s, depth, ps, leaf, flow)) return true;
    flow.prev = s;
  }
  return depth < 3 && substitutions(text, ps).some((s) => matchIn(s, depth + 1, ps, leaf));
}

function payloadTexts(code, ps) {
  const out = [];
  const leaf = () => undefined;
  leaf.text = (t, p) => out.push([t, p]);
  matchIn(code, 0, ps, leaf);
  return out;
}

const pushLeaf = (head, rest) => (GIT_RE.test(head) ? forcedPush(rest) : undefined);

// Deny rules in settings.json match literal prefixes, so global options
// (git -c k=v push -f), grouped flags (-fu) and bash -c wrappers slip past them.
export function forcePushFindings(command, tool = "Bash", code = stripBodies(command)) {
  return matchIn(code, 0, tool === "PowerShell", pushLeaf) ? ["a force push (git push -f)"] : [];
}

const RM_RE = /^(?:.*[/\\])?(?:rm|Remove-Item|ri|del|rd|rmdir|erase)(?:\.exe)?$/i;
const RECURSIVE_RE = /^(?:-[fivIdrR]*[rR][fivIdrR]*|--recursive|-[rR](?:e(?:c(?:u(?:r(?:se?)?)?)?)?)?)$/;
const HOME_RE =
  /^(?:~(?:[A-Za-z_][\w-]*)?|\$HOME|\$USERPROFILE|\$\{(?:HOME|USERPROFILE)(?::?[-=+?][^}]*)?\}|\$env:(?:USERPROFILE|HOME|HOMEPATH|HOMEDRIVE)|\$env:HOMEDRIVE\$env:HOMEPATH|\$HOMEDRIVE\$HOMEPATH|%USERPROFILE%|%HOMEPATH%|%HOMEDRIVE%(?:%HOMEPATH%)?|[A-Za-z]:|\/[A-Za-z])?$/i;
const HOME_PATHS = (() => {
  const h = homedir().replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  const m = /^([a-z]):(\/.*)$/.exec(h);
  return new Set(m ? [h, `/${m[1]}${m[2]}`] : [h]);
})();

const ABSOLUTE_RE = /^(?:[~$%/]|[A-Za-z]:)/;

function collapseDots(a) {
  if (!ABSOLUTE_RE.test(a)) return a;
  const out = [];
  for (const s of a.split("/")) {
    if (s === "..") out.pop();
    else if (s !== ".") out.push(s);
  }
  return out.join("/");
}

function stripTail(a) {
  let end = a.length;
  for (;;) {
    if (a[end - 1] === "/") end--;
    else if (end >= 2 && a[end - 2] === "/" && (a[end - 1] === "*" || a[end - 1] === ".")) end -= 2;
    else return a.slice(0, end);
  }
}

// `rm -rf /*` and `rm -rf ~/*` cannot be deny rules: the glob would match every absolute path.
function rootTarget(arg) {
  if (!arg) return false;
  const a = collapseDots(stripTail(arg.replace(/\\/g, "/")));
  return HOME_RE.test(a) || HOME_PATHS.has(a.toLowerCase());
}

const XARGS_RE = /^(?:.*[/\\])?xargs(?:\.exe)?$/i;
const FIND_RE = /^(?:.*[/\\])?find(?:\.exe)?$/i;
const CD_RE = /^(?:cd|chdir|pushd|Push-Location|Set-Location|sl)$/i;
const PIPE_SOURCE_RE = /^(?:.*[/\\])?(?:echo|printf|ls|dir|gci|Get-ChildItem)(?:\.exe)?$/i;
const CWD_ALIAS_RE = /^(?:\*|\.\*|\.\/?(?:\*|\.\*)?)$/;
const FIND_NAMED_RE = /^-(?:i?name|i?path|i?wholename|i?regex|i?lname)$/;
const FIND_EXEC_RE = /^-(?:exec|execdir|ok|okdir)$/;
const PS_RECURSE_RE = /^-r(?:e(?:c(?:u(?:r(?:se?)?)?)?)?)?:(.*)$/i;

const piped = (flow) => /(?:^|[^|])\|$/.test(flow.sep);
const cwdIsRoot = (flow) => flow.cd !== null && !/\|/.test(flow.sep) && rootTarget(flow.cd);
const rootArg = (a, flow) => rootTarget(a) || (cwdIsRoot(flow) && CWD_ALIAS_RE.test(a));

// An -name/-path style test narrows the sweep, so only an unfiltered find counts as a wipe.
function findScope(args, flow, needDelete) {
  let i = 0;
  while (i < args.length && /^-(?:[HLP]|O\d?)$/.test(args[i])) i++;
  const paths = [];
  while (i < args.length && !/^(?:-|!$|\\?\()/.test(args[i])) paths.push(args[i++]);
  const expr = args.slice(i);
  if (paths.length === 0) paths.push(".");
  if (!paths.some((p) => rootArg(p, flow)) || expr.some((a) => FIND_NAMED_RE.test(a))) return false;
  if (!needDelete) return true;
  return expr.includes("-delete") || expr.some((a, k) => FIND_EXEC_RE.test(a) && RM_RE.test(expr[k + 1] || ""));
}

function pipeIsRoot(flow) {
  if (!piped(flow) || !flow.prev) return false;
  const [h, ...a] = flow.prev;
  if (FIND_RE.test(h)) return findScope(a, flow, false);
  if (!PIPE_SOURCE_RE.test(h) || a.some((x) => /^-(?:filter|include|exclude)/i.test(x))) return false;
  return a.filter((x) => !(x.startsWith("-") && x.length > 1)).some((x) => rootArg(x, flow));
}

function removesRoot(rest, flow) {
  let positional = false;
  let recursive = false;
  const targets = [];
  for (const a of rest) {
    if (!positional && a === "--") positional = true;
    else if (!positional && a.startsWith("-") && a.length > 1) {
      const ps = PS_RECURSE_RE.exec(a);
      recursive = recursive || RECURSIVE_RE.test(a) || (ps !== null && !/^(?:\$false|false|0)$/i.test(ps[1]));
    } else if (a.startsWith("/") && /^\/[sS]$/.test(a)) recursive = true;
    else targets.push(a);
  }
  if (!recursive) return false;
  const explicit = targets.filter((t) => !t.includes("{}"));
  return explicit.some((t) => rootArg(t, flow)) || (explicit.length === 0 && pipeIsRoot(flow));
}

function trackCd(rest, flow) {
  if (/\|/.test(flow.sep)) return;
  const t = rest.filter((a) => !(a.startsWith("-") && a.length > 1))[0] ?? "~";
  if (t === "-") flow.cd = null;
  else flow.cd = flow.cd !== null && !ABSOLUTE_RE.test(t) ? `${flow.cd}/${t}` : t;
}

function rmLeaf(head, rest, flow) {
  if (CD_RE.test(head)) {
    trackCd(rest, flow);
    return undefined;
  }
  if (FIND_RE.test(head)) return findScope(rest, flow, true) || undefined;
  if (XARGS_RE.test(head)) {
    const j = rest.findIndex((a) => RM_RE.test(a));
    return j !== -1 && removesRoot(rest.slice(j + 1), flow) ? true : undefined;
  }
  if (!RM_RE.test(head)) return undefined;
  return removesRoot(rest, flow);
}

export function rootRemoveFindings(command, tool = "Bash", code = stripBodies(command)) {
  return matchIn(code, 0, tool === "PowerShell", rmLeaf) ? ["a recursive delete of the filesystem root or the home directory"] : [];
}

const PROTECTED_RE = new RegExp(
  String.raw`\.credentials\.json|(?:^|[\\/'"\s])id_(?:rsa|ed25519)(?![\w-]|\.pub\b)|\.pem\b`,
  "i",
);
const CRED_VERB_RE =
  /^(?:.*[/\\])?(?:Get-Content|gc|cat|type|more|Select-String|sls|Copy-Item|cp|copy|Move-Item|Get-Item|Import-Csv|findstr)(?:\.exe|\.com)?$/i;
const DOTNET_READ_RE = /\[(?:System\.)?IO\.File\]::(?:Read|Open)/gi;
const COMMAND_OPENERS = new Set(["=", "+=", "{", "(", "$(", "@(", "&", ".", "in", "else", "do", "then"]);
const cdProtected = (flow) =>
  flow.cd !== null && PROTECTED_RE.test(collapseDots(flow.cd.replace(/\\/g, "/")));

function hasReadVerb(tokens) {
  let atCommand = true;
  for (const raw of tokens) {
    const assign = /^\$[\w:]+\+?=(.*)$/s.exec(raw);
    const t = assign ? assign[1] : raw;
    const bare = t.replace(/^(?:\$\(|@\(|[({])+/, "");
    const opened = assign !== null || bare !== t;
    if ((atCommand || opened) && CRED_VERB_RE.test(bare)) return true;
    atCommand = bare === "" || COMMAND_OPENERS.has(bare);
  }
  return false;
}

function credentialLeaf(head, rest, flow) {
  if (CD_RE.test(head)) {
    trackCd(rest, flow);
    return undefined;
  }
  const tokens = [head, ...rest];
  if (!hasReadVerb(tokens)) return undefined;
  if (PROTECTED_RE.test(tokens.join(" ")) || cdProtected(flow)) return true;
  const source = piped(flow) ? flow.prev : null;
  return (source && PIPE_SOURCE_RE.test(source[0]) && PROTECTED_RE.test(source.join(" "))) || undefined;
}

// [IO.File]::Read*/Open* takes the path inside the call, so it is matched on live
// (unquoted) text and the path is checked up to the next statement break. Newlines
// do not end the span: the call's arguments may wrap.
function dotNetReads(text) {
  const masked = maskQuotes(text, true);
  for (const m of masked.matchAll(DOTNET_READ_RE)) {
    const span = masked.slice(m.index, m.index + 2000);
    const stop = span.search(/[;|]/);
    if (PROTECTED_RE.test(text.slice(m.index, m.index + (stop === -1 ? span.length : stop)))) return true;
  }
  return false;
}

// Native PowerShell(Get-Content ...) deny rules match the command text only: they miss
// `cd dir; Get-Content f` and [IO.File]::ReadAllText.
export function credentialReadFindings(command, code = stripBodies(command, true)) {
  const text = code;
  const hit =
    matchIn(text, 0, true, credentialLeaf) ||
    // Payloads are cut from text, so no raw match means no .NET read in any payload.
    (/\[(?:System\.)?IO\.File\]::(?:Read|Open)/i.test(text) &&
      [text, ...payloadTexts(text, true).map(([t]) => t)].some(dotNetReads));
  return hit
    ? ["a PowerShell read of a credential file (.credentials.json, an ssh key or a .pem)"]
    : [];
}

function stampedHashes() {
  const hashes = new Set();
  let text;
  try {
    text = readFileSync(STAMP_FILE, "utf8");
  } catch {
    return hashes;
  }
  for (const line of text.split("\n")) {
    try {
      hashes.add(JSON.parse(line).sha256);
    } catch {}
  }
  return hashes;
}

function unreviewedFiles(command, cwd) {
  const files = [...valuesOf(SQLCMD_FILE_RE, command), ...valuesOf(PS_FILE_RE, command)]
    .flatMap((v) => v.split(","))
    .map((v) => v.trim().replace(/^["']|["']$/g, ""))
    .filter(Boolean);
  const out = [];
  let stamped = null;
  for (const f of files) {
    let bytes;
    try {
      bytes = readFileSync(resolve(cwd || process.cwd(), f));
    } catch {
      continue;
    }
    stamped = stamped || stampedHashes();
    if (stamped.has(createHash("sha256").update(bytes).digest("hex"))) continue;
    out.push({ file: f, findings: sqlFindings(bytes.toString("utf8")) });
  }
  return out;
}

// The provider-neutral checks, for the Codex hook. SQL and credential reads stay Claude-only.
export function catastrophicFinding(raw, tool = "Bash") {
  const ps = tool === "PowerShell";
  const command = joinLines(raw, ps);
  const payloads = execPayloads(raw, ps).filter((p) => p.kind === "code").map((p) => p.text);
  const code = [stripBodies(raw, ps), ...payloads].join("\n");
  return [
    ...downloadFindings(command, code, maskQuotes(code, ps), ps),
    ...forcePushFindings(command, tool, code),
    ...rootRemoveFindings(command, tool, code),
  ][0];
}

// Returns { deny: reason } | { warn: text } | null.
export function evaluate(input) {
  if (!input || (input.tool_name !== "Bash" && input.tool_name !== "PowerShell"))
    return null;
  const raw = input.tool_input && input.tool_input.command;
  if (typeof raw !== "string" || !raw) return null;
  const ps = input.tool_name === "PowerShell";
  const command = joinLines(raw, ps);

  const payloads = execPayloads(raw, ps);
  const code = [stripBodies(raw, ps), ...payloads.filter((p) => p.kind === "code").map((p) => p.text)].join("\n");
  const masked = maskQuotes(code, ps);
  const downloads = downloadFindings(command, code, masked, ps);
  if (downloads.length > 0)
    return {
      deny:
        `[destructive-gate] blocked: ${downloads.join("; ")}. ` +
        "Save it first (curl -o file / Invoke-WebRequest -OutFile), read it, then run the file.",
    };

  const pushes = forcePushFindings(command, input.tool_name, code);
  if (pushes.length > 0)
    return {
      deny:
        `[destructive-gate] blocked: ${pushes.join("; ")}. ` +
        "Use --force-with-lease, or run it yourself in a terminal.",
    };

  const removes = rootRemoveFindings(command, input.tool_name, code);
  if (removes.length > 0)
    return {
      deny: `[destructive-gate] blocked: ${removes.join("; ")}. Name the directory you mean.`,
    };

  // From Bash, only a pwsh/powershell -Command payload is checked: the Read deny covers cat.
  const reads = ps
    ? credentialReadFindings(command, code)
    : /pwsh|powershell/i.test(code)
      ? payloadTexts(code, false).filter(([, p]) => p).flatMap(([t]) => credentialReadFindings(t, t)).slice(0, 1)
      : [];
  if (reads.length > 0)
    return {
      deny:
        `[destructive-gate] blocked: ${reads.join("; ")}. ` +
        "Load credentials through a script (python or node).",
    };

  if (hasSqlClient(code, masked)) {
    const sql = [
      ...valuesOf(SQLCMD_QUERY_RE, command),
      ...valuesOf(PS_QUERY_RE, command),
      ...positionalQueries(command),
      ...payloads.filter((p) => p.kind === "sql").map((p) => p.text),
    ].flatMap(sqlFindings);
    if (sql.length > 0)
      return {
        deny:
          `[destructive-gate] blocked: ${[...new Set(sql)].slice(0, 4).join("; ")} sent inline through sqlcmd/Invoke-Sqlcmd. ` +
          "Add a WHERE and run a SELECT COUNT(*) with the same predicate first; for DROP/TRUNCATE put it in a migration script reviewed by sql-reviewer.",
      };
    const files = unreviewedFiles(command, input.cwd);
    if (files.length > 0) {
      const risky = files.flatMap((x) => x.findings.map((d) => `${x.file}: ${d}`));
      return {
        warn:
          `[sql-review] ${files.slice(0, 3).map((x) => x.file).join(", ")} has no sql-reviewer stamp for its current contents. ` +
          (risky.length > 0 ? `It contains ${risky.slice(0, 4).join("; ")}. ` : "") +
          "Run the sql-reviewer agent on it before executing; a clean review stamps the file hash in ~/.claude/usage/sql-reviewed.jsonl.",
      };
    }
  }
  return null;
}

function runCli() {
  const rl = createInterface({ input: process.stdin });
  let raw = "";
  let gotData = false;
  rl.on("line", (line) => {
    raw += line;
    gotData = true;
  });
  const quiet = () => {
    process.stdout.write("{}");
    process.exit(0);
  };
  process.stdin.on("error", () => {
    if (!gotData) quiet();
  });
  setTimeout(() => {
    if (!gotData) quiet();
  }, 5000).unref();

  rl.on("close", () => {
    let verdict = null;
    let payload = {};
    try {
      payload = JSON.parse(raw);
      verdict = evaluate(payload);
    } catch {
      verdict = null;
    }
    let out = {};
    if (verdict && verdict.deny)
      out = {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: verdict.deny,
        },
      };
    else if (verdict && verdict.warn)
      out = {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          additionalContext: verdict.warn,
        },
      };
    emitHook("destructive-gate", payload, out, verdict?.deny ? "destructive-command" : verdict?.warn ? "unreviewed-sql" : "none");
  });
}

if (isEntry(import.meta.url)) runCli();
