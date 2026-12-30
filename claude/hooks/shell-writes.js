import { basename, extname } from "path";
import { isTempPath } from "./edit-scope.js";

// Hardlinked into ~/.claude: Edit/Write replace the file and break the link,
// so an in-place shell write (`cat tmp > settings.json`) is the right tool here.
const HARDLINKED = new Set(["settings.json", "keybindings.json", "statusline.sh"]);

// keep: data files (.json, .xml, .html, .yaml, .yml, .toml, .css) are routine tool output, not source; warning on them was noise.
const CODE_EXT = new Set([
  ".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx", ".py", ".ps1", ".psm1",
  ".sh", ".bash", ".sql", ".cs", ".go", ".rs", ".java", ".rb", ".php",
  ".c", ".cpp", ".h", ".hpp", ".scss", ".dax", ".tmdl",
]);

function literalTarget(raw) {
  const t = String(raw).replace(/^["']|["']$/g, "");
  if (!t || t.startsWith("&") || t.startsWith("/dev/")) return null;
  if (isTempPath(t)) return null;
  if (HARDLINKED.has(basename(t.replace(/\\/g, "/")).toLowerCase())) return null;
  return CODE_EXT.has(extname(t).toLowerCase()) ? t : null;
}

const BOUNDARY_RE = /&&|\|\||;|\n/g;
const CONSUMER_RE = new RegExp(
  "(?:^|[|;&(])[ \\t]*" +
    `(?:(?:[^\\s"'|;&]*[/\\\\])?(?:sudo|doas|env|time|nohup|command|exec)(?:\\.exe)?(?:[ \\t]+(?:-[ug][ \\t]+\\S+|-\\S+|\\w+=\\S+))*[ \\t]+)*` +
    "[\"']?(?:[^\\s\"'|;&]*[/\\\\])?" +
    "((?:ba|z|da|k)?sh|pwsh|powershell|sqlcmd|python[\\d.]*|node|iex|invoke-expression)(?:\\.exe)?[\"']?(?![\\w.-])",
  "i",
);
const SCRIPT_ARG_RE = /^(?:[ \t]+-\S*)*[ \t]+[^\s-]\S*\.(?:py|js|mjs|cjs)(?![\w.])/i;

// Boundaries are found once and each segment's first consumer is cached, so a
// command with thousands of here-strings stays linear. With stdin set, an
// interpreter given a script file is not reading code from the pipe.
function consumerFinder(text) {
  const bounds = [];
  for (const m of text.matchAll(BOUNDARY_RE)) bounds.push(m.index, m.index + m[0].length);
  const count = bounds.length / 2;
  const cache = new Map();
  return (idx, upto = text.length, stdin = false) => {
    let lo = 0;
    let hi = count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (bounds[2 * mid] < idx) lo = mid + 1;
      else hi = mid;
    }
    const start = lo > 0 ? bounds[2 * lo - 1] : 0;
    const end = lo < count ? bounds[2 * lo] : text.length;
    let m = cache.get(start);
    if (m === undefined) {
      m = CONSUMER_RE.exec(text.slice(start, end));
      cache.set(start, m);
    }
    if (!m || m.index + m[0].length > Math.min(end, upto) - start) return null;
    const name = m[1].toLowerCase();
    if (stdin && /^(?:python[\d.]*|node)$/.test(name)) {
      const tail = text.slice(start + m.index + m[0].length, end);
      if (SCRIPT_ARG_RE.test(tail)) return null;
    }
    return name === "sqlcmd" ? "sql" : "code";
  };
}

const HEREDOC_START_RE = /<<-?\s*(["']?)([A-Za-z_]\w*)\1/;
const PS_HERE_STRING_RE = /@(['"])[ \t]*\r?\n[\s\S]*?\r?\n\1@/g;
const PIPE_END_RE = /\|[ \t]*(?:#.*)?$/;
const BLANK_OR_COMMENT_RE = /^\s*(?:#.*)?$/;

// A heredoc body is file content unless the heredoc feeds a shell, interpreter or sqlcmd.
// Line joins skip bodies: a table row ending in | must not swallow the terminator.
function splitHeredocs(command, ps) {
  const join = ps !== undefined;
  const esc = ps ? "`" : "\\";
  const lines = command.replace(PS_HERE_STRING_RE, "@''@").split(/\r?\n/);
  const out = [];
  const bodies = [];
  let until = null;
  let adjacent = false;
  let k = 0;

  const take = (first, stopId) => {
    if (!join) return first;
    const parts = [];
    let piece = first;
    while (k + 1 < lines.length) {
      if (!piece.endsWith(esc) && !(piece.includes("|") && PIPE_END_RE.test(piece))) break;
      const masked = maskQuotes(piece, ps);
      let cut;
      let j = k + 1;
      if (masked.endsWith(esc)) cut = piece.slice(0, -1).trimEnd();
      else {
        const p = masked.search(/\|[ \t]*$/);
        if (p === -1) break;
        cut = piece.slice(0, p + 1);
        while (j < lines.length && BLANK_OR_COMMENT_RE.test(lines[j])) j++;
      }
      if (j >= lines.length || (stopId && lines[j].trim() === stopId)) break;
      parts.push(cut);
      piece = lines[j].replace(/^[ \t]+/, "");
      k = j;
    }
    parts.push(piece);
    return parts.join(" ");
  };

  for (; k < lines.length; k++) {
    if (until !== null) {
      if (lines[k].trim() === until.id) until = null;
      else if (until.kind) {
        const line = take(lines[k], until.id);
        out.push(line);
        bodies.push({ kind: until.kind, line });
      } else adjacent = false;
      continue;
    }
    const line = take(lines[k], null);
    if (ps && adjacent && /^[ \t]*\|(?!\|)/.test(line)) {
      out[out.length - 1] += " " + line.trimStart();
      continue;
    }
    out.push(line);
    adjacent = true;
    const flat = line.replace(/<<</g, "   ");
    const m = HEREDOC_START_RE.exec(flat);
    if (m) {
      until = { id: m[2], kind: consumerFinder(flat)(m.index) };
      adjacent = false;
    }
  }
  return { code: out.join("\n"), bodies };
}

export function stripBodies(command, ps) {
  return splitHeredocs(command, ps).code;
}

function readWord(text, start, esc) {
  let value = "";
  let i = start;
  while (i < text.length && !/[\s;|&)<>]/.test(text[i])) {
    const c = text[i];
    if (c === "'") {
      const end = text.indexOf("'", i + 1);
      value += text.slice(i + 1, end === -1 ? text.length : end);
      i = end === -1 ? text.length : end + 1;
    } else if (c === "$" && text[i + 1] === "'" && esc === "\\") {
      let j = i + 2;
      while (j < text.length && text[j] !== "'") {
        if (text[j] === "\\" && j + 1 < text.length) {
          j++;
          value += text[j] === "n" ? "\n" : text[j];
        } else value += text[j];
        j++;
      }
      i = j + 1;
    } else if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') {
        if (text[j] === esc && j + 1 < text.length && '"\\$`'.includes(text[j + 1])) j++;
        value += text[j++];
      }
      i = j + 1;
    } else if (c === esc && i + 1 < text.length) {
      value += text[i + 1];
      i += 2;
    } else {
      value += c;
      i++;
    }
  }
  return { value, end: i };
}

function wordsOf(text, esc) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    if (/[\s;|&)<>]/.test(text[i])) i++;
    else {
      const w = readWord(text, i, esc);
      out.push(w.value);
      i = w.end;
    }
  }
  return out;
}

const HERE_STRING_RE = /<<<[ \t]*/g;
const ECHO_RE = /\b(?:echo|printf)\b/g;
const LITERAL_PIPE_RE = /(^|[;&|(\n])[ \t]*("(?:[^"`\\]|[`\\][\s\S])*"|'[^']*')[ \t]*\|(?!\|)/g;

function echoPayload(args, printf, esc) {
  const words = wordsOf(args, esc);
  if (printf) {
    if (words[0] === "--") words.shift();
    if (words.length > 1 && words[0].includes("%")) words.shift();
  } else while (words.length > 0 && /^-[neE]+$/.test(words[0])) words.shift();
  return words.join(" ").replace(/\\[nr]/g, "\n").replace(/\\t/g, " ");
}

function echoPipes(code, live, esc) {
  const out = [];
  let from = 0;
  for (const h of code.matchAll(ECHO_RE)) {
    if (h.index < from || !live(h.index)) continue;
    const start = h.index + h[0].length;
    let quote = null;
    let i = start;
    for (; i < code.length; i++) {
      const c = code[i];
      if (quote) {
        if (c === esc && quote === '"') i++;
        else if (c === quote) quote = null;
      } else if (c === '"' || c === "'") quote = c;
      else if (c === ";" || c === "&" || c === "|" || c === "\n") break;
    }
    if (i >= code.length) break;
    from = i;
    if (code[i] === "|" && code[i + 1] !== "|")
      out.push({
        text: echoPayload(code.slice(start, i), h[0] === "printf", esc),
        consumer: code.slice(i, i + 500),
      });
  }
  return out;
}

// Text that quote masking hides from the gate but a shell, interpreter or
// sqlcmd still executes: heredoc bodies, here-strings, echo ... | shell. A
// match inside a quoted span mentions the form instead of using it.
export function execPayloads(command, ps) {
  const esc = ps ? "`" : "\\";
  const { code, bodies } = splitHeredocs(command, ps);
  const masked = maskQuotes(code, ps === true);
  const live = SHELL_WRAPPER_RE.test(masked) ? () => true : (i) => masked[i] === code[i];
  const out = [];
  const byKind = new Map();
  for (const b of bodies) byKind.set(b.kind, [...(byKind.get(b.kind) || []), b.line]);
  for (const [kind, lines] of byKind) out.push({ kind, text: lines.join("\n") });
  const kindAt = consumerFinder(code);
  for (const m of code.matchAll(HERE_STRING_RE)) {
    if (!live(m.index)) continue;
    const kind = kindAt(m.index, m.index);
    if (kind) out.push({ kind, text: readWord(code, m.index + m[0].length, esc).value });
  }
  for (const p of echoPipes(code, live, esc)) {
    const kind = consumerFinder(p.consumer)(0, undefined, true);
    if (kind) out.push({ kind, text: p.text });
  }
  for (const m of code.matchAll(LITERAL_PIPE_RE)) {
    if (m[1] !== "" && !live(m.index)) continue;
    const tail = m.index + m[0].length - 1;
    const kind = consumerFinder(code.slice(tail, tail + 500))(0);
    if (kind) out.push({ kind, text: readWord(m[2], 0, esc).value });
  }
  return out;
}

// Quoted spans and # comments are blanked so `git commit -m "a > b.js"` is not a
// redirect, except a quote directly after `>`, which is the redirect target.
// A quote that never closes leaves the rest of the text visible.
export function maskQuotes(text, ps = false) {
  const esc = ps ? "`" : "\\";
  const n = text.length;
  let out = "";
  let from = 0;
  let i = 0;
  while (i < n) {
    const c = text[i];
    if (c === esc) i += 2;
    else if (c === "#" && (i === 0 || /[\s;|&(]/.test(text[i - 1]))) {
      let end = text.indexOf("\n", i);
      if (end === -1) end = n;
      out += text.slice(from, i) + " ".repeat(end - i);
      from = i = end;
    } else if (c === "'" || c === '"' || (c === "$" && text[i + 1] === "'" && !ps)) {
      const ansi = c === "$";
      const q = ansi ? "'" : c;
      const escapes = ansi || q === '"';
      let j = i + (ansi ? 2 : 1);
      for (; j < n; j++) {
        if (escapes && text[j] === esc) j++;
        else if (text[j] === q) break;
      }
      if (j >= n) break;
      let k = i - 1;
      while (k >= 0 && (text[k] === " " || text[k] === "\t")) k--;
      if (text[k] !== ">") {
        out += text.slice(from, i) + " ".repeat(j + 1 - i);
        from = j + 1;
      }
      i = j + 1;
    } else i++;
  }
  return out + text.slice(from);
}

const REDIRECT_RE =
  /(?<![<>&=-])(?:\d|&)?>>?(?![&>])[ \t]*("[^"\n]+"|'[^'\n]+'|[^\s|;&<>()"']+)/g;
const TEE_RE = /\btee\b(?:[ \t]+-\w+)*[ \t]+("[^"\n]+"|'[^'\n]+'|[^\s|;&<>()"']+)/g;
const SED_I_RE = /\bsed[ \t]+(?:-\S+[ \t]+)*?(?:-[A-Za-z]*i\S*|--in-place\S*)(?=\s|$)/;
const PS_WRITE_RE = /\b(?:Set-Content|Out-File|Add-Content)\b/i;
const PY_OPEN_RE = /\bopen\s*\((.{0,200}?),\s*(?:mode\s*=\s*)?(["'])([rwxabt+]{1,3})\2/g;
const PY_PATH_WRITE_RE = /\.write_(?:text|bytes)\s*\(/;
const SED_SCRIPT_RE = /^[sy]([/|#,@]).*\1/;
// The quoted script after `bash -c` or `powershell -Command` is code, so it is not masked.
const SHELL_WRAPPER_RE =
  /\b(?:bash|sh|zsh|pwsh|powershell)(?:\.exe)?(?:[ \t]+-\S+)*?[ \t]+-(?:c|Command)\b/i;

function unquote(t) {
  return t.replace(/^["']|["']$/g, "");
}

const MKTEMP_VAR_RE = /\b([A-Za-z_]\w*)=["']?\$\(\s*mktemp\b/g;

// `D=$(mktemp -d); cat > "$D/s.js"` writes a scratch file the path check
// cannot see as temp, because the variable is not expanded yet.
function tempVarCheck(command) {
  const vars = [...command.matchAll(MKTEMP_VAR_RE)].map((m) => m[1]);
  if (vars.length === 0) return () => false;
  const re = new RegExp(`^["']?\\$\\{?(?:${vars.join("|")})\\}?(?:[\\\\/"']|$)`);
  return (raw) => re.test(String(raw));
}

// Returns [{ kind, target }]; target is null when the path is not a literal.
export function findShellWrites(command) {
  if (typeof command !== "string" || !command) return [];
  const writes = [];
  const isTempVar = tempVarCheck(command);
  const codeTarget = (raw) => (isTempVar(raw) ? null : literalTarget(raw));
  const code = stripBodies(command);
  const masked = maskQuotes(code);

  for (const m of masked.matchAll(REDIRECT_RE)) {
    const t = codeTarget(m[1]);
    if (t) writes.push({ kind: "redirect", target: t });
  }
  for (const m of masked.matchAll(TEE_RE)) {
    const t = codeTarget(m[1]);
    if (t) writes.push({ kind: "tee", target: t });
  }

  const cuts = [...masked.matchAll(/&&|\|\||[;|\n]/g), { index: masked.length, 0: "" }];
  let from = 0;
  for (const cut of cuts) {
    const mseg = masked.slice(from, cut.index);
    const seg = code.slice(from, cut.index);
    from = cut.index + cut[0].length;
    const tokens = seg.trim().split(/\s+/).map(unquote);
    const targets = (skip) =>
      tokens
        .slice(1)
        .filter((tok) => !skip(tok))
        .map(codeTarget)
        .filter(Boolean);
    const probe = SHELL_WRAPPER_RE.test(mseg) ? seg : mseg;
    if (SED_I_RE.test(probe))
      for (const t of targets((tok) => SED_SCRIPT_RE.test(tok)))
        writes.push({ kind: "sed -i", target: t });
    if (PS_WRITE_RE.test(probe))
      for (const t of targets(() => false))
        writes.push({ kind: "powershell write", target: t });
  }

  for (const m of command.matchAll(PY_OPEN_RE)) {
    if (!/[wax+]/.test(m[3])) continue;
    const lit = /^\s*[fFrR]?(["'])(.*?)\1\s*$/.exec(m[1]);
    if (lit) {
      const t = codeTarget(lit[2]);
      if (t) writes.push({ kind: "python open", target: t });
    } else {
      writes.push({ kind: "python open", target: null });
    }
  }
  if (PY_PATH_WRITE_RE.test(command))
    writes.push({ kind: "python write_text", target: null });

  return writes;
}
