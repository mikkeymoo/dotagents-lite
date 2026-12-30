# stop-slop

Based on Quirón by ilien, https://github.com/ilien-dev/quiron, vendored on 2026-09-24
under the GNU AGPL v3 with its attribution term (see `LICENSE` and `NOTICE`). The name
`stop-slop` is this repo's; the method, the patterns, the scripts, the band file and the
lexicons are Quirón's.

What it does: removes the habits that mark prose as machine-written, then measures the
result against human baselines instead of scoring it by feel. `SKILL.md` is the
instructions, `scripts/` the measuring apparatus:

| script            | job                                                                     |
| ----------------- | ----------------------------------------------------------------------- |
| `aimeter.py`      | 23 rates against the human p10 to p90 band; flags AI side and overshoot |
| `audit.py`        | the 33-pattern checklist, four states; exit code is the FAIL count      |
| `factdiff.py`     | numbers, links, names and claims in a rewrite that no source has        |
| `guard.py`        | residue (R1-R4) and, with a source, what a rewrite added (F1-F6)      |
| `check.sh`        | one loop iteration; converged means two clean, ruled runs in a row      |
| `bands.json`      | the band: 167 pre-2022 dev.to posts                                     |
| `bands-email.json` | email band: 564 Enron sent messages, 125 authors                      |
| `bands-report.json` | formal-report band: 300 10-K MD&A excerpts (2021); `LEXICON_MIN` 4  |
| `evaluate.py`     | scores a band on held-out humans; upstream 1.2.0, unchanged             |
| `build-business-corpus.py` | builds the email and report corpora under `%TEMP%` and the AI sets |
| `lexicons/`       | the 2026 AI-lean and human-lean word lists                              |

Python 3 standard library only. `check.sh` runs `python3` or `python`, whichever is on
PATH, and keeps its state under the OS temp directory.

Version 1.2.0 (upstream `d807289`) is ported, with the cold-read prose in
`references/cold-read.md`. Four small fixes to the Python scripts and lexicons are made
in place: curly apostrophes in `aimeter.prose()`, the A10 alternation in `audit.py`, and
`through` and `across` out of `claude-lean.txt`; `genuinely` went into `ai-lean.txt` as
upstream did. `factdiff.py` and `evaluate.py` are byte-identical to upstream.

What was left upstream on purpose: the Spanish and fiction bands and lexicons, the eval
corpus, the upstream corpus builders, the brand assets and the docs site. The
"Deviations from upstream" section at the end of `SKILL.md` lists every change made
here. `CHANGELOG.md` keeps the history of the two earlier versions of this skill.
