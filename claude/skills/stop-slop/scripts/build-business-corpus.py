#!/usr/bin/env python3
"""Build the human and AI corpora that bands-email.json and bands-report.json come from.

Nothing here writes into the repo: texts go under %TEMP%\\stop-slop-corpus\\<register>\\{human,ai}
and downloads are cached in %TEMP%\\stop-slop-corpus\\downloads.

Usage:
  build-business-corpus.py human --register email|report [--out DIR] [--max-per-author 8]
  build-business-corpus.py ai --register email|report [--out DIR] [--human DIR] [--n 24]
                              [--models sonnet,opus]
  build-business-corpus.py lexicon --human DIR --ai DIR --out FILE

human email : Enron sent mail (CMU tarball), folders _sent_mail, sent, sent_items; plain-text
              single-part messages, quoted replies, forwards and sign-offs cut, 120-1,200 words.
human report: MD&A (section_7) of the 2021 shard of seanm924/edgar-corpus-extended, one
              excerpt per company, filings dated 2021 or earlier, 300-950 words.
ai          : `claude -p` with user CLAUDE.md, hooks and skills switched off, so the house
              writing rules do not scrub the tells the band is meant to measure.
lexicon     : words (calibration split only: every --holdout-th human file skipped, same K
              as evaluate.py) in at most 4% of human texts and at least 10% of AI texts that are not
              already in ai-lean.txt or KOBAK_NOISE.
"""

import argparse
import collections
import concurrent.futures
import email
import hashlib
import json
import os
import random
import re
import subprocess
import sys
import tarfile
import tempfile
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(tempfile.gettempdir(), "stop-slop-corpus")
DOWNLOADS = os.path.join(ROOT, "downloads")
ENRON_URL = "https://www.cs.cmu.edu/~enron/enron_mail_20150507.tar.gz"
ENRON_MIRROR = (
    "https://archive.org/download/2011_04_02_enron_email_dataset/"
    "enron_mail_20150507.tar.gz"
)
EDGAR_URL = (
    "https://huggingface.co/datasets/seanm924/edgar-corpus-extended/"
    "resolve/main/2021/test.jsonl"
)
SENT_FOLDERS = {"_sent_mail", "sent", "sent_items"}
SEED = 20260928


def fetch(urls, name):
    """Stream to the cache with resume; a URL that fails twice moves to the next."""
    os.makedirs(DOWNLOADS, exist_ok=True)
    dest = os.path.join(DOWNLOADS, name)
    if os.path.exists(dest) and not os.path.exists(dest + ".part"):
        return dest
    part = dest + ".part"
    for url in urls:
        for attempt in (1, 2):
            have = os.path.getsize(part) if os.path.exists(part) else 0
            req = urllib.request.Request(
                url, headers={"User-Agent": "stop-slop-corpus/1"}
            )
            if have:
                req.add_header("Range", f"bytes={have}-")
            try:
                with urllib.request.urlopen(req, timeout=60) as r:
                    mode = "ab" if have and r.status == 206 else "wb"
                    with open(part, mode) as f:
                        while chunk := r.read(1 << 20):
                            f.write(chunk)
                os.replace(part, dest)
                return dest
            except urllib.error.HTTPError as e:
                if e.code == 416 and have:
                    os.replace(part, dest)
                    return dest
                print(f"download {url} attempt {attempt} failed: {e}", file=sys.stderr)
            except Exception as e:
                print(f"download {url} attempt {attempt} failed: {e}", file=sys.stderr)
    sys.exit(f"download failed twice for every source of {name}; stopping")


def safe_out(path):
    real, root = os.path.realpath(path), os.path.realpath(ROOT)
    try:
        inside = os.path.commonpath([real, root]) == root
    except ValueError:
        inside = False
    cache = os.path.realpath(DOWNLOADS)
    if not inside or real == root or os.path.commonpath([real, cache]) == cache:
        sys.exit(f"--out must sit under {ROOT}, outside its downloads cache, got {path}")
    return path


def words(text):
    return re.findall(r"[A-Za-z']+", text)


CLOSER = re.compile(
    r"^\s*(thanks|thank you|regards|best regards|best|kind regards|sincerely|"
    r"cheers|talk to you soon|please advise|-{2,}\s*)[,.!]?\s*$",
    re.I,
)
CUT = re.compile(
    r"^\s*(-{3,}\s*original message|-{3,}\s*forwarded|_{5,}|"
    r"-{5,}.*forwarded by|>|(to|cc|bcc):\s|"
    r".{0,60}\d{1,2}/\d{1,2}/\d{2,4}\s+\d{1,2}:\d{2}\s*[AP]M\s*$)",
    re.I,
)
HEADER_BLOCK = re.compile(r"^\s*(from|to|sent|date|subject):", re.I)
LIST_ITEM = re.compile(r"^\s*([-*•o]|\d+[.)])\s")


def clean_email_body(body):
    lines = body.replace("\r", "").split("\n")
    out = []
    for i, line in enumerate(lines):
        if CUT.match(line) or "Forwarded by" in line:
            break
        if re.match(r"^\s*from:", line, re.I) and any(
            HEADER_BLOCK.match(x) for x in lines[i + 1 : i + 4]
        ):
            break
        out.append(line)
    while out and not out[-1].strip():
        out.pop()
    tail = max(0, len(out) - 6)
    for i in range(len(out) - 1, tail - 1, -1):
        if CLOSER.match(out[i]):
            out = out[:i]
            break
    text = "\n".join(out).strip()
    paras = []
    for para in re.split(r"\n\s*\n", text):
        merged = []
        for line in para.split("\n"):
            if merged and not LIST_ITEM.match(line):
                merged[-1] += " " + line.strip()
            else:
                merged.append(line.strip())
        paras.append("\n".join(merged))
    return "\n\n".join(p for p in paras if p.strip())


def usable_email(text):
    if re.search(r"\t| {3,}|https?://|<<|\bwww\.|@\w+\.", text):
        return False
    letters = sum(c.isalpha() for c in text)
    upper = sum(c.isupper() for c in text)
    return letters > 0.7 * len(text) and upper < 0.2 * letters


def human_email(out, max_per_author):
    path = fetch([ENRON_URL, ENRON_MIRROR], "enron_mail_20150507.tar.gz")
    cands = collections.defaultdict(list)
    seen = set()
    with tarfile.open(path, "r|gz") as tar:
        for member in tar:
            parts = member.name.split("/")
            if not member.isfile() or len(parts) < 4 or parts[-2] not in SENT_FOLDERS:
                continue
            author = parts[-3] if parts[0] == "maildir" else parts[1]
            if len(cands[author]) >= 60:
                continue
            msg = email.message_from_bytes(tar.extractfile(member).read())
            if msg.is_multipart() or msg.get_content_type() != "text/plain":
                continue
            body = msg.get_payload(decode=True)
            if not body:
                continue
            text = clean_email_body(body.decode("utf-8", "ignore"))
            n = len(words(text))
            if not 120 <= n <= 1200 or not usable_email(text):
                continue
            digest = hashlib.sha1(re.sub(r"\W+", "", text.lower()).encode()).hexdigest()
            if digest in seen:
                continue
            seen.add(digest)
            subject = re.sub(
                r"^((re|fw|fwd):\s*)+", "", (msg["Subject"] or "").strip(), flags=re.I
            )
            if not subject:
                continue
            year = (msg["Date"] or "")[-30:]
            m = re.search(r"\b(19|20)\d\d\b", year)
            cands[author].append((subject, text, m.group(0) if m else "?"))
    rng = random.Random(SEED)
    os.makedirs(out, exist_ok=True)
    for old in os.listdir(out):
        os.unlink(os.path.join(out, old))
    count, authors, years = 0, 0, collections.Counter()
    for author in sorted(cands):
        picks = rng.sample(cands[author], min(max_per_author, len(cands[author])))
        authors += bool(picks)
        for i, (subject, text, year) in enumerate(picks, 1):
            with open(
                os.path.join(out, f"{author}_{i}.txt"), "w", encoding="utf-8"
            ) as f:
                f.write(f"Subject: {subject}\n\n{text}\n")
            count += 1
            years[year] += 1
    print(
        f"email: {count} texts, {authors} authors, years {dict(sorted(years.items()))} -> {out}"
    )
    return count


BOILERPLATE = re.compile(
    r"forward-looking|incorporated (herein )?by reference|"
    r"should be read in conjunction|safe harbor|Private Securities Litigation|"
    r"Item\s+1A|Risk Factors",
    re.I,
)


def prose_paragraph(p):
    w = words(p)
    if len(w) < 12 or p[-1] not in ".!?:" or BOILERPLATE.search(p):
        return False
    digits = sum(c.isdigit() for c in p)
    return digits < 0.08 * len(p) and "|" not in p and not re.search(r" {3,}|\t", p)


def excerpt(section):
    picked, count = [], 0
    for p in re.split(r"\n+", section):
        p = p.strip()
        if re.match(r"^item\s*7\b", p, re.I) or not prose_paragraph(p):
            continue
        n = len(words(p))
        if count + n > 950:
            break
        picked.append(p)
        count += n
        if count >= 650:
            break
    return picked, count


def human_report(out):
    path = fetch([EDGAR_URL], "edgar_2021_test.jsonl")
    per_company = {}
    with open(path, encoding="utf-8") as f:
        for line in f:
            row = json.loads(line)
            year = re.search(r"(?:^|_)((?:19|20)\d\d)(?:\D|$)", str(row.get("year", row.get("filename", ""))))
            if year and int(year.group(1)) > 2021:
                continue
            cik = str(row.get("cik", row.get("filename")))
            if cik in per_company:
                continue
            picked, count = excerpt(row.get("section_7") or "")
            if 300 <= count <= 950:
                per_company[cik] = ("\n\n".join(picked), year.group(0) if year else "?")
    rng = random.Random(SEED)
    keys = sorted(per_company)
    rng.shuffle(keys)
    os.makedirs(out, exist_ok=True)
    for old in os.listdir(out):
        os.unlink(os.path.join(out, old))
    years = collections.Counter()
    for cik in keys[:300]:
        text, year = per_company[cik]
        with open(os.path.join(out, f"mdna_{cik}.txt"), "w", encoding="utf-8") as f:
            f.write(text + "\n")
        years[year] += 1
    n = min(300, len(keys))
    print(
        f"report: {n} texts, {n} companies, years {dict(sorted(years.items()))} -> {out}"
    )
    return n


def claude_text(prompt, model, scratch):
    env = dict(os.environ, CLAUDE_CODE_DISABLE_CLAUDE_MDS="1")
    cmd = [
        "claude",
        "-p",
        "--model",
        model,
        "--no-session-persistence",
        "--disable-slash-commands",
        "--setting-sources",
        "project",
        "--settings",
        '{"disableAllHooks":true}',
        "--strict-mcp-config",
        "--tools",
        "",
        "--mcp-config",
        '{"mcpServers":{}}',
    ]
    r = subprocess.run(
        cmd,
        input=prompt,
        cwd=scratch,
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=300,
        shell=(os.name == "nt"),
    )
    if r.returncode or not r.stdout.strip():
        sys.exit(f"claude -p unavailable or failed ({r.returncode}): {r.stderr[:300]}")
    return r.stdout.strip()


def sentences(text, k):
    return " ".join(re.split(r"(?<=[.!?])\s+", " ".join(text.split()))[:k])


def ai_texts(register, out, human_dir, n, models, workers):
    seeds = sorted(os.listdir(human_dir))
    random.Random(SEED + 1).shuffle(seeds)
    models = models.split(",")
    per = n // len(models)
    os.makedirs(out, exist_ok=True)
    jobs = []
    for mi, model in enumerate(models):
        for i in range(1, per + 1):
            dest = os.path.join(out, f"ai_{model}_{i}.txt")
            if not os.path.exists(dest):
                jobs.append((model, i, dest, seeds[mi * per + i - 1]))

    def run(job):
        model, i, dest, seed_name = job
        seed = open(os.path.join(human_dir, seed_name), encoding="utf-8").read()
        if register == "email":
            subject = seed.split("\n", 1)[0].removeprefix("Subject:").strip()
            prompt = (
                "Write an internal business email of 150 to 400 words to a colleague. "
                f"Subject: {subject}. Sign as J. Output only the email."
            )
        else:
            prompt = (
                "Write the Overview and Results of Operations part of a 10-K MD&A, "
                "500 to 800 words, for a company like this one: " + sentences(seed, 2)
                + " Output only the MD&A text, no notes or disclaimers."
            )
        scratch = os.path.join(ROOT, "scratch", f"{register}_{model}_{i}")
        os.makedirs(scratch, exist_ok=True)
        text = claude_text(prompt, model, scratch)
        if register == "email":
            text = re.sub(r"^\W*Subject:[^\n]*\n+", "", text, flags=re.I)
            text = f"Subject: {subject}\n\n{clean_email_body(text)}"
        with open(dest, "w", encoding="utf-8") as f:
            f.write(text + "\n")
        print(f"{model} {i}/{per}: {len(words(text))} words", flush=True)

    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        for fut in [pool.submit(run, j) for j in jobs]:
            fut.result()


def lexicon(human_dir, ai_dir, out, holdout):
    sys.path.insert(0, HERE)
    import aimeter

    def vocab(d, skip_every=0):
        sets = []
        for i, name in enumerate(sorted(os.listdir(d))):
            if skip_every and i % skip_every == 0:
                continue
            text = aimeter.prose(open(os.path.join(d, name), encoding="utf-8").read())
            sets.append({w for w in re.findall(r"[a-z]{4,}", text.lower())})
        return sets

    h, a = vocab(human_dir, holdout), vocab(ai_dir)
    skip = set(aimeter.KOBAK_NOISE) | set(aimeter.AI_LEAN)
    hc = collections.Counter(w for s in h for w in s)
    ac = collections.Counter(w for s in a for w in s)
    picked = sorted(
        w
        for w in ac
        if w not in skip and ac[w] / len(a) >= 0.10 and hc[w] / len(h) <= 0.04
    )
    with open(out, "w", encoding="utf-8") as f:
        f.write("\n".join(picked) + "\n")
    print(f"lexicon: {len(picked)} words -> {out}")


def main():
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawTextHelpFormatter
    )
    sub = ap.add_subparsers(dest="cmd", required=True)
    h = sub.add_parser("human")
    h.add_argument("--register", choices=("email", "report"), required=True)
    h.add_argument("--out")
    h.add_argument("--max-per-author", type=int, default=8)
    a = sub.add_parser("ai")
    a.add_argument("--register", choices=("email", "report"), required=True)
    a.add_argument("--out")
    a.add_argument("--human")
    a.add_argument("--n", type=int, default=24)
    a.add_argument("--models", default="sonnet,opus")
    a.add_argument("--workers", type=int, default=4)
    lx = sub.add_parser("lexicon")
    lx.add_argument("--human", required=True)
    lx.add_argument("--ai", required=True)
    lx.add_argument("--out", required=True)
    lx.add_argument("--holdout", type=int, default=4)
    args = ap.parse_args()
    if args.cmd == "lexicon":
        return lexicon(args.human, args.ai, args.out, args.holdout)
    base = os.path.join(ROOT, args.register)
    if args.cmd == "human":
        out = safe_out(args.out or os.path.join(base, "human"))
        count = (
            human_email(out, args.max_per_author)
            if args.register == "email"
            else human_report(out)
        )
        if count < 100:
            sys.exit(f"only {count} accepted texts; the phase stops under 100")
    else:
        ai_texts(
            args.register,
            safe_out(args.out or os.path.join(base, "ai")),
            args.human or os.path.join(base, "human"),
            args.n,
            args.models,
            args.workers,
        )


if __name__ == "__main__":
    main()
