#!/usr/bin/env node
// Context7 documentation lookup over its REST API, so no MCP server has to run.
//   node ctx7.mjs search "<question>" [--library <name>]...
//   node ctx7.mjs resolve <library name> ["<question>"]
//   node ctx7.mjs docs <libraryId> "<question>"
//   common: [--max <chars>]  (default 12000; trims output to protect the caller's context)
// The key comes from CONTEXT7_API_KEY in the environment, else from ~/.context7/.env (same pattern
// repo); without one the anonymous quota applies.
// Exit 0: printed results. 1: HTTP or network failure. 2: bad usage or a refused query.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const ENV_FILE = join(homedir(), ".context7", ".env");
const BASE = "https://context7.com/api";
const MAX_QUERY = 400; // a lookup is a question, not a code paste; long text is the likely leak
const DEFAULT_MAX = 12000;

function stop(code, msg) {
  console.error(`ctx7: ${msg}`);
  process.exit(code);
}

function parse(argv) {
  const o = { cmd: argv[0], pos: [], libraries: [], max: DEFAULT_MAX };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--library") o.libraries.push(argv[++i] ?? stop(2, "--library needs a value"));
    else if (a === "--max") o.max = Number(argv[++i]);
    else if (a.startsWith("--")) stop(2, `unknown option ${a}`);
    else o.pos.push(a);
  }
  if (!(o.max > 0)) stop(2, "--max must be a positive number");
  return o;
}

function checkQuery(q, label) {
  if (!q || !q.trim()) stop(2, `${label} is required`);
  if (q.length > MAX_QUERY) stop(2, `${label} is ${q.length} chars; keep it under ${MAX_QUERY} and leave code and client details out`);
  return q.trim();
}

function apiKey() {
  const fromEnv = process.env.CONTEXT7_API_KEY?.trim();
  if (fromEnv) return fromEnv;
  if (!existsSync(ENV_FILE)) return "";
  for (const line of readFileSync(ENV_FILE, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?CONTEXT7_API_KEY\s*=\s*(.*?)\s*$/);
    if (m) return m[1].replace(/^(["'])(.*)\1$/, "$2");
  }
  return "";
}

async function get(path, params) {
  const url = new URL(`${BASE}${path}`);
  for (const [k, v] of params) url.searchParams.append(k, v);
  const headers = { "User-Agent": "ctx7-skill" };
  const key = apiKey();
  if (key) headers.Authorization = `Bearer ${key}`;
  let res;
  try {
    res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
  } catch (e) {
    stop(1, `request failed: ${e.message}`);
  }
  const body = await res.text();
  if (res.ok) return body;
  const left = res.headers.get("ratelimit-remaining");
  if (res.status === 401 || res.status === 403) stop(1, `HTTP ${res.status}: the Context7 API key was refused (CONTEXT7_API_KEY or ${ENV_FILE})`);
  if (res.status === 429) stop(1, `HTTP 429: rate limited${key ? "" : ` (no key in CONTEXT7_API_KEY or ${ENV_FILE}; the anonymous quota is lower)`}`);
  let detail = body.slice(0, 300);
  try { detail = JSON.parse(body).message ?? detail; } catch {}
  stop(1, `HTTP ${res.status}${left ? ` (rate limit remaining ${left})` : ""}: ${detail}`);
}

function emit(text, max) {
  if (text.length > max) text = `${text.slice(0, max)}\n\n[ctx7: trimmed at ${max} of ${text.length} chars; narrow the question or pass --max]`;
  process.stdout.write(text.endsWith("\n") ? text : `${text}\n`);
}

const o = parse(process.argv.slice(2));
switch (o.cmd) {
  case "search": {
    const q = checkQuery(o.pos.join(" "), "question");
    const params = [["query", q]];
    for (const l of o.libraries.slice(0, 4)) params.push(["library", l]);
    emit(await get("/v3/search", params), o.max);
    break;
  }
  case "resolve": {
    const [name, ...rest] = o.pos;
    if (!name) stop(2, "resolve needs a library name");
    const params = [["libraryName", checkQuery(name, "library name")]];
    if (rest.length) params.push(["query", checkQuery(rest.join(" "), "question")]);
    const { results = [] } = JSON.parse(await get("/v2/libs/search", params));
    if (!results.length) stop(1, `no library matched "${name}"`);
    const lines = results.slice(0, 8).map((r) => {
      const v = r.versions?.length ? `  versions: ${r.versions.slice(0, 6).join(", ")}${r.versions.length > 6 ? ", ..." : ""}` : "";
      return `${r.id}  ${r.title}  snippets=${r.totalSnippets} trust=${r.trustScore} updated=${(r.lastUpdateDate ?? "").slice(0, 10)}\n  ${r.description ?? ""}${v ? `\n${v}` : ""}`;
    });
    emit(lines.join("\n"), o.max);
    break;
  }
  case "docs": {
    const [id, ...rest] = o.pos;
    if (!id?.startsWith("/")) stop(2, "docs needs a library ID such as /vercel/next.js (get one from resolve)");
    emit(await get("/v2/context", [["libraryId", id], ["query", checkQuery(rest.join(" "), "question")]]), o.max);
    break;
  }
  default:
    stop(2, "usage: ctx7.mjs search|resolve|docs ... (see the header of this file)");
}
