#!/usr/bin/env python3
"""Residue and fidelity guard: what no person types, and what a rewrite added.

Residue rules always run. Each is a FAIL, since a sent text should carry none of them:
  R1  chatbot markup (oaicite, citeturn, contentReference, chatgpt and openai utm tags)
  R2  unfilled placeholders (a pre-send error, not an AI tell; humans leave them too)
  R3  invisible characters (zero-width, word joiner, BOM after byte 0, bidi controls and marks; not the soft hyphen)
  R4  mixed-script words (a Cyrillic or Greek letter that looks Latin, inside a Latin word)

Fidelity rules run only with --source. Each fires only on an item that is in the
rewrite and in none of the sources. factdiff.py keeps numbers, links and names, so
this file does not look at them.
  F1  length ratio, rewrite words over the first source's words (the draft; notes
      passed as later sources would inflate the total and fake a short rewrite)
  F2  added commitments (FAIL)
  F3  added quality labels (TELL)
  F4  added scope words (READ, listed with no verdict)
  F5  added quoted spans of four or more words (FAIL)
  F6  share of rewrite sentences with no source sentence sharing 60% of its words (READ)

The F1 bands and the F2 to F6 word lists and cutoffs are patina's, taken as a starting
point. They are unvalidated on business text: no held-out human set was run through
them, so a TELL here is a prompt to look, not a measured tendency.

Usage:
  guard.py FILE [--source SRC ...] [--json]

Exit code is the number of FAIL items.
"""

import json
import os
import re
import sys
import unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from aimeter import prose, read_text  # noqa: E402

CHATBOT = re.compile(
    r"oaicite|citeturn\d*|contentReference|utm_source=(?:chatgpt\.com|openai)"
)
PLACEHOLDER = re.compile(
    r"(?i:\[(?:Name|Company|Date|insert[^\]]*)\]|\{\{[^}]*\}\}|XX/XX/XXXX|lorem ipsum)|\b(?:TBD|TODO)\b"
)
CODE = re.compile(r"```.*?```|~~~.*?~~~|`[^`\n]*`", re.S)
# U+00AD is left out on purpose: Word users type optional hyphens.
INVISIBLE = {
    0x061C,
    0x200B,
    0x200C,
    0x200D,
    0x200E,
    0x200F,
    0x2060,
    0xFEFF,
    *range(0x202A, 0x202F),
    *range(0x2066, 0x206A),
}

COMMITMENTS = re.compile(
    r"\b(?:we will|we'll|i will|i'll|going forward|follow up|circle back|reach out|"
    r"guarantee|commit to|ensure that)\b",
    re.I,
)
QUALITY = re.compile(
    r"\b(?:secure|auditable|compliant|robust|seamless|enterprise-grade|best-in-class|"
    r"industry-leading|proven)\b",
    re.I,
)
SCOPE = re.compile(
    r"\b(?:only|first|last|both|all|every|always|never|most|least|at once)\b", re.I
)
QUOTED = re.compile(r'"([^"\n]+)"|“([^”\n]+)”')
CURLY_QUOTED = re.compile(r"“([^”\n]+)”")
# Latin lookalikes only, so 2πr or sinθ in a technical draft is not a homoglyph.
CONFUSABLE = set("аеорсхуіјѕԁԛԝАВЕКМНОРСТХУІЈЅαοιυνρτκΑΒΕΖΗΙΚΜΝΟΡΤΥΧ")
SENT = re.compile(r"(?<=[.!?])\s+")


def script_of(ch):
    name = unicodedata.name(ch, "")
    for s in ("LATIN", "CYRILLIC", "GREEK"):
        if name.startswith(s):
            return s
    return None


def words(text):
    return re.findall(r"[\w']+", text)


def hits(rx, text):
    return {m.group(0).lower() for m in rx.finditer(text)}


def added(rx, text, sources):
    seen = set().union(*(hits(rx, s) for s in sources)) if sources else set()
    return sorted(hits(rx, text) - seen)


def word_set(s):
    return set(re.findall(r"[a-z0-9']+", s.lower()))


def sentences(text):
    return [s.strip() for s in SENT.split(text.replace("\n", " ")) if s.strip()]


def esc(s):
    return s.encode("unicode_escape").decode("ascii")


def norm(s):
    return " ".join(s.lower().split())


def residue(raw):
    out = []
    found = sorted({m.group(0) for m in CHATBOT.finditer(raw)})
    out.append(("R1", "chatbot markup", "FAIL" if found else "PASS", ", ".join(found)))

    found = sorted({m.group(0) for m in PLACEHOLDER.finditer(CODE.sub("", raw))})
    out.append(
        (
            "R2",
            "unfilled placeholders",
            "FAIL" if found else "PASS",
            "pre-send: " + " | ".join(found[:6]) if found else "",
        )
    )

    inv = [
        (i, c)
        for i, c in enumerate(raw)
        if ord(c) in INVISIBLE and not (ord(c) == 0xFEFF and i == 0)
    ]
    kinds = sorted({f"U+{ord(c):04X}" for _, c in inv})
    out.append(
        (
            "R3",
            "invisible characters",
            "FAIL" if inv else "PASS",
            f"{len(inv)} at offset {inv[0][0]}: {', '.join(kinds)}" if inv else "",
        )
    )

    mixed = []
    for w in re.findall(r"\w+", raw):
        scripts = {script_of(c) for c in w if c.isalpha()} - {None}
        if "LATIN" in scripts and len(scripts) > 1 and CONFUSABLE & set(w):
            mixed.append(esc(w))
    mixed = sorted(set(mixed))
    out.append(
        ("R4", "mixed-script words", "FAIL" if mixed else "PASS", " | ".join(mixed[:6]))
    )
    return out


def fidelity(text, sources):
    out = []
    src_words = len(words(sources[0]))
    new_words = len(words(text))
    if src_words:
        r = new_words / src_words
        if r < 0.30 or r > 2.00:
            state, tag = "FAIL", ""
        elif r < 0.50 or r > 1.50:
            state, tag = "TELL", " large"
        elif r < 0.70 or r > 1.30:
            state, tag = "TELL", ""
        else:
            state, tag = "PASS", ""
        out.append(
            (
                "F1",
                "length ratio",
                state,
                f"{r:.2f} ({new_words} words over {src_words}){tag}"
                if state != "PASS"
                else "",
            )
        )
    else:
        out.append(("F1", "length ratio", "READ", "the first source has no words"))

    for cid, name, rx, state in (
        ("F2", "added commitments", COMMITMENTS, "FAIL"),
        ("F3", "added quality labels", QUALITY, "TELL"),
        ("F4", "added scope words", SCOPE, "READ"),
    ):
        new = added(rx, text, sources)
        out.append((cid, name, state if new else "PASS", ", ".join(new)))

    src_norm = [norm(s) for s in sources]
    quotes = []
    pairs = CURLY_QUOTED if text.count('"') % 2 else QUOTED
    for m in pairs.finditer(text):
        span = m.group(1) or m.group(2)
        if len(words(span)) >= 4 and not any(norm(span) in s for s in src_norm):
            quotes.append(span.strip()[:60])
    out.append(
        (
            "F5",
            "added quoted spans",
            "FAIL" if quotes else "PASS",
            " | ".join(quotes[:4]),
        )
    )

    src_sets = [word_set(s) for src in sources for s in sentences(src)]
    new_sents = [s for s in sentences(text) if word_set(s)]
    fresh = [
        s
        for s in new_sents
        if not any(len(word_set(s) & ss) >= 0.6 * len(word_set(s)) for ss in src_sets)
    ]
    if fresh:
        out.append(
            (
                "F6",
                "edit fraction",
                "READ",
                f"{len(fresh)} of {len(new_sents)} sentences ({len(fresh) / len(new_sents):.0%}) "
                f"have no source sentence sharing 60% of their words",
            )
        )
    else:
        out.append(("F6", "edit fraction", "PASS", ""))
    return out


def run(path, sources=()):
    raw = read_text(path)
    results = residue(raw)
    if sources:
        results += fidelity(
            prose(raw), [prose(read_text(s)) for s in sources]
        )
    return results


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    args = sys.argv[1:]
    as_json = "--json" in args
    args = [a for a in args if a != "--json"]
    sources = []
    while "--source" in args:
        i = args.index("--source")
        target = args[i + 1] if i + 1 < len(args) else ""
        if not os.path.isfile(target):
            sys.exit(f"--source needs an existing file, got: {target or 'nothing'}")
        sources.append(target)
        del args[i : i + 2]
    paths = [a for a in args if not a.startswith("--")]
    if len(paths) != 1 or not os.path.isfile(paths[0]):
        sys.exit("usage: guard.py FILE [--source SRC ...] [--json]")
    if not read_text(paths[0]).strip():
        sys.exit(f"empty input: {paths[0]}")
    res = run(paths[0], sources)
    fails = sum(1 for r in res if r[2] == "FAIL")
    if as_json:
        print(
            json.dumps(
                {
                    "file": paths[0],
                    "fails": fails,
                    "items": [
                        dict(zip(("id", "name", "state", "detail"), r)) for r in res
                    ],
                },
                indent=1,
            )
        )
        return fails
    print(f"\n{os.path.basename(paths[0])}")
    print(f"{'':4}{'check':40}{'state':7}detail")
    for cid, name, state, detail in res:
        if state == "PASS":
            continue
        mark = {"FAIL": "!!", "TELL": "~ ", "READ": "??"}[state]
        print(f"{mark}{cid:5}{name:40}{state:7}{detail}")
    count = lambda s: sum(1 for r in res if r[2] == s)
    print(
        f"\n{count('PASS')} pass, {fails} fail, {count('TELL')} tell, "
        f"{count('READ')} need a human read"
    )
    return fails


if __name__ == "__main__":
    sys.exit(min(main(), 120))
