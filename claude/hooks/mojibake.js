// Code points, never literals: a literal sequence in this file would trip the gate on its own source.
const SEQUENCES = [
  [0xe2, 0x20ac, 0x22],
  [0xe2, 0x20ac, 0x2122],
  [0xe2, 0x20ac, 0x153],
  [0xe2, 0x20ac],
  [0xc2, 0x20],
  [0xc3, 0xa9],
  [0xc3, 0xa8],
  [0xc3, 0x20],
  [0xc3, 0xa2],
  [0xc3, 0xae],
  [0xc3, 0xb4],
  [0xc3, 0xbb],
  [0xc3, 0xa7],
].map((cps) => String.fromCodePoint(...cps));

const QUESTION_RUN_RE = /[A-Za-z0-9]\?{3,}[A-Za-z0-9]/;
const BOM = 0xfeff;

function collectText(toolInput) {
  const edits = Array.isArray(toolInput.edits) ? toolInput.edits : [];
  return [
    toolInput.new_string,
    toolInput.content,
    ...edits.map((e) => e && e.new_string),
  ]
    .filter((s) => typeof s === "string" && s !== "")
    .join("\n");
}

export function checkMojibake(toolInput) {
  const text = collectText(toolInput || {});
  if (!text) return null;

  const hit = SEQUENCES.find((seq) => text.includes(seq));
  if (hit) {
    return {
      block: `Content contains mojibake sequence '${hit}': text was likely misencoded (UTF-8 read as cp1252). Re-source the content as UTF-8 before writing. Common fix: set PYTHONIOENCODING=utf-8 or open the source file in an editor that can detect encoding and re-save as UTF-8.`,
    };
  }

  if (QUESTION_RUN_RE.test(text)) {
    return {
      block:
        "Content contains 3+ consecutive replacement characters (???) adjacent to word characters: this indicates dropped Unicode codepoints from a codec mismatch. Re-source the content as UTF-8.",
    };
  }

  if (text.charCodeAt(0) === BOM) {
    return {
      warn: "[warn] Content starts with a UTF-8 BOM (EF BB BF). Some Windows tools require it; others break on it. Proceeding. Remove the BOM if it causes trouble.",
    };
  }

  return null;
}
