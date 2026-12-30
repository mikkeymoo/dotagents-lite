# Business-register bands

Two bands beside the blog band in `scripts/bands.json`: `scripts/bands-email.json` and
`scripts/bands-report.json`. Both were calibrated on 2026-09-28 with
`scripts/build-business-corpus.py`, after the `prose()` apostrophe fix. Only the
percentiles ship. The corpora stay under `%TEMP%\stop-slop-corpus\`, and rebuilding them
takes the two downloads and about 50 `claude -p` calls.

## Email: `bands-email.json`

- **Human corpus:** Enron, `enron_mail_20150507.tar.gz` from
  `https://www.cs.cmu.edu/~enron/`. Sent folders only (`_sent_mail`, `sent`,
  `sent_items`), single-part plain text. The extractor cuts quoted replies, forwards,
  signatures, Lotus Notes "Name 01/30/2001 10:36 AM" headers and `To:`/`cc:` blocks, and
  skips a message with no subject left. It keeps 120 to 1,200 words, at most 8 messages
  per author, deduplicated by hash.
- **Counts:** 729 accepted texts from 125 authors, written 1999 to 2002 (432 of them in
  2001). 564 were long enough to measure, and those 564 built the band.
- **AI set:** 24 emails, 12 from Sonnet and 12 from Opus, via `claude -p` with hooks,
  CLAUDE.md, MCP and tools disabled. Prompt: "Write an internal business email of 150 to
  400 words to a colleague. Subject: <a human subject line>. Sign as J. Output only the
  email." Each subject was used once.
- **Thresholds:** defaults, no steps.
- **evaluate.py on held-out humans:** 140 held out; B1 FAIL 1%, and evaluate.py listed no other check.
  An author-disjoint split (31 authors never seen in calibration) gave 0 FAILs.

## Formal report: `bands-report.json`

- **Human corpus:** `seanm924/edgar-corpus-extended` on Hugging Face (Apache-2.0), the
  2021 test shard (715 filings, 713 companies). Item 7 (MD&A) only, one excerpt per
  company. The extractor keeps prose paragraphs that end in sentence punctuation and drops
  table-like, forward-looking, safe-harbor, "incorporated by reference" and risk-factor
  paragraphs. Excerpts run 300 to 950 words.
- **Counts:** 300 texts from 300 companies, all 2021 filings; 389 to 968 words, median 706.
- **AI set:** 24 texts, 12 from Sonnet and 12 from Opus, same `claude -p` setup. Prompt:
  "Write the Overview and Results of Operations part of a 10-K MD&A, 500 to 800 words, for
  a company like this one: <first two sentences of a human excerpt>. Output only the MD&A
  text, no notes or disclaimers." The texts ran long (median 904 words). One disclaimer
  sentence was removed by hand. The first generation pass carried claude.ai connector
  notices in every text and was discarded.
- **Thresholds:** `LEXICON_MIN` raised from 3 to 4 (one step), set in `_thresholds`.
- **evaluate.py on held-out humans (75 held out):**

  | Check | Defaults | `LEXICON_MIN` 4 |
  | ----- | -------- | --------------- |
  | B1    | 8%       | 1%              |
  | C1    | 3%       | 3%              |
  | C2    | 1%       | 1%              |

## Known limits

- **The email band catches almost no AI email.** B1 and C1 flagged none of the 24
  Claude emails. The separating rates are lexical diversity (AUC 0.93) and contractions
  (0.84), and they only move the band score. In email the band mainly stops human prose
  being flagged; the checklist and the guard carry the rest.
- **Enron is 2001 prose.** Its writers typed dashes as " - ", so em-dash counts are near
  zero, and modern email may read slightly off on contractions.
- **MD&A is one filing year and boilerplate-heavy.** The human excerpts have no headings
  by construction, so any report with markdown headings sits on the AI side of that one
  rate.
- **Several rates are zero-width** (p10 = p50 = p90 = 0): questions, em dashes and
  headings in the report band; semicolons, em dashes, AI-lexicon words and participial
  clauses in the email band. The data put them there.
- **The AI sets are 24 texts each.** The AUCs are rough; the direction matters more.
- **No proposal band.** No public proposal corpus exists. For proposals, use the report
  band, or calibrate from the writer's own pre-2023 files with `aimeter.py --calibrate`
  and compare with `--sample`.
