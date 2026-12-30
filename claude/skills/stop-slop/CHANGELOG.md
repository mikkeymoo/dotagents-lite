# Changelog

## 2026-09-28

Ported upstream 1.2.0 (`d807289`) and fixed four things in the scripts. Evidence for
each is in `research/RESEARCH-2026-09-28-stop-slop.md` in the dotagents repo.

### Added

- `bands-email.json` (564 Enron sent messages, 125 authors) and `bands-report.json` (300
  10-K MD&A excerpts, 2021 filings); held-out humans fail at most 3% of any check. The
  report band raises `LEXICON_MIN` to 4. No proposal band. `references/registers.md`.
- `evaluate.py` (upstream `d807289`, unchanged) and `build-business-corpus.py`.
- `references/cold-read.md`: the fresh-agent judge prompt and the measured ladder.
- SKILL.md: notes-first, leave-no-trace, end-on-a-fact and sincerity-marker rules, a cold
  read step (checklist now has 8 items), the watermark limit and the responsible-use request.
- `references/numbers.md`: the September 2026 rounds, more "measured and not shipped"
  checks, the watermark paragraph (Anthropic's wording: light editing does not remove it
  completely, a rewrite that replaces every word does).
- `references/sources.md`, `references/word-choice.md`: the 1.2.0 entries.
- `scripts/test_stop_slop.py` and `scripts/fixtures/`.
- `scripts/guard.py`, run by `check.sh`: residue (chatbot markup, placeholders, invisible and
  mixed-script characters) and, with `--source`, fidelity (length ratio against the draft,
  added commitments, labels, scope words, quotes). Pattern rows 34 and 35, `scripts/test_guard.py`.

### Changed

- `description` now names Word documents, PowerPoint decks, PDF reports, client email
  and proposals, and mentions the guard the next phase adds.
- `genuinely` joins `ai-lean.txt`; `really` and `actually` leave the plain-word advice.
- `claude-lean.txt` drops `through` and `across` (`KOBAK_NOISE` already ignores both).
- `aimeter.prose()` maps six curly-apostrophe glyphs to `'`; a contraction was two words.
- audit A10 no longer matches `third-party`, `cross-functional` or `well-known`.
- `references/sources.md`: TextPulse has 13 working papers and sells a humanizer, so its
  papers are labelled vendor-authored.
- The Python scripts are no longer all byte-identical to upstream; `factdiff.py` still is.
- SKILL.md and `references/numbers.md` Part D say "trained detector" where they said
  "perplexity-based": GPTZero dropped perplexity and burstiness in autumn 2023. Part D
  records the GPT-2 perplexity probe (AUC 0.55 email, 0.73 report; burstiness reversed
  between registers) that closed the perplexity.py idea; `references/sources.md` has the
  detector sources.

## 2026-09-24

Replaced wholesale by a trimmed copy of [ilien-dev/quiron](https://github.com/ilien-dev/quiron)
(AGPL-3.0-only with an attribution term; `LICENSE` and `NOTICE` are in this
directory). The MIT skill below, with its `references/{phrases,structures,chatbot,
guardrails,examples}.md`, is gone; git history has it. The name stayed.

### Why

The earlier skill ranked tells by hand and ended in a 1-10 self-score. Quirón
measures: `aimeter.py` scores 23 rates against a human band and reports AI side or
overshoot; `audit.py` runs 33 patterns with PASS/FAIL/TELL/READ states, FAIL reserved
for what under 5% of human posts do; `factdiff.py` lists the specifics a rewrite
invented; `check.sh` counts two clean, ruled runs as converged. Its numbers contradict
three rules the old skill carried: assistants use less passive voice than humans, zero
adverbs and zero dashes sit under the human band, and high lexical diversity is an AI
marker. Its blind tests are why the skill now asks for the writer's material first:
style edits alone left rewrites at 82% judged-AI, the author's notes brought that to 37%.

### Kept from the previous versions

- The scope clause: this repo's own documentation, commits and code comments are out.
- The name, so every reference in this repo still resolves.

### Not vendored

Spanish and fiction bands and lexicons, `references/spanish.md`, the eval corpus, the
corpus builders, `evaluate.py`, the brand assets, the docs site.

### Changed here

- `check.sh` resolves `python3` or `python` (Git Bash on Windows has only `python`)
  and keeps its state under the OS temp directory instead of a dotfile next to the text.
- `references/numbers.md` and `references/word-choice.md` lost the paragraphs about
  files not vendored. The Python scripts are byte-identical to upstream.
- SKILL.md trimmed from 26 KB to 19 KB: register routing and other-language sections
  removed, the rest condensed. "Deviations from upstream" at its end is the full list.


## 2026-09-18

Second merge from [blader/humanizer](https://github.com/blader/humanizer) (MIT),
which was rebuilt on 2026-09-06 around 25 patterns ordered by strength and
realigned with the current Wikipedia article. The 2026-09-04 merge below predates
that rebuild by two days, so the ranking and several pattern families were missing
here.

### Added

- **Two-tier strength ranking (SKILL.md)** - the gap this merge existed to close.
  The skill previously had a false-positive list but nothing saying which tells are
  decisive on their own. Now split into _act on one sighting_ and _weak alone_,
  with the governing principle stated: a tell counts in proportion to how rarely a
  careful writer would make it on purpose. Structural tells outrank word-level ones
  because word habits change with every model release.
- **Inflated significance (phrases.md)** - stands as a testament, pivotal moment,
  enduring legacy, indelible mark. Tracked at all three scales: the phrase, the
  stock "Challenges and Legacy" section, and the bright-future send-off paragraph.
- **Sales language (phrases.md)** - nestled, vibrant, boasts, breathtaking,
  must-visit. Advertising register applied to places, products, and organizations.
- **Borrowed authority (phrases.md)** - experts argue, observers have cited,
  prestige-outlet lists, follower counts. Carries an explicit never-invent-a-source
  rule, and defers to guardrails.md on unsourced claims not being a tell.
- **Vague connection (phrases.md)** - associated with, linked to, tied to. Includes
  humanizer's restraint: if the source does not name the relationship, keep the
  vague wording rather than inventing a role.
- **Shallow -ing riders (phrases.md)** - highlighting, underscoring, symbolizing,
  fostering bolted onto a plain fact.
- **Verbs that avoid is/are/has (phrases.md)** - serves as, stands as, boasts,
  features, maintains.
- **Sayings that sound deep (structures.md)** - the real question is, at its core,
  plus the aphorism templates (X is the Y of Z, X becomes a trap, the currency of X).
- **Hyphenated pairs (structures.md)** - the before-noun / after-noun rule, which
  is a grammar fix rather than a style preference.
- **Final sweep and shape-edit check (SKILL.md)** - the five tells that most often
  survive a rewrite, and a reminder that restructuring drops facts more often than
  word-level edits do.

### Reconciled

humanizer has no keep-every-claim constraint and no repo-docs exemption, so
several of its examples and instructions contradicted rules this skill already
had. Caught in review before commit:

- **Two examples were teaching fidelity failures.** The sales-language rewrite
  appeared to invent "Ethiopia" (a condensing error here - the source does say
  "Gonder in Ethiopia"; the before-text now quotes it in full). The verbs example
  turned "over 3,000 square feet" into "3,000 square feet", converting a lower
  bound into an exact figure. The sayings example swapped _trust_ for
  _predictability_ and added an _often_ the source never had.
- **"Cut the claim" outranked by "keep every claim".** Borrowed Authority now cuts
  the _attribution_ and keeps the assertion. Only a bare prestige list or follower
  count supporting no claim may be deleted outright. Inflated-significance
  send-offs may still be cut, with the reason stated: they assert nothing checkable.
- **Dramatic fragments moved to _weak alone_.** humanizer treats them as act-on-one;
  guardrails.md already said to flag them only when several appear in a row.
  guardrails now explicitly overrides a tier assignment when the two disagree.
- **Tier defaults and word collisions.** Unmarked patterns default to _weak alone_,
  since sections predating this system carry no marker. When a word sits in two
  tiers ("boasts" is both Sales Language and a lazy verb), the stronger tier wins.
- **Detection separated from emission.** One em dash is no evidence of AI authorship
  and never justifies a rewrite on its own, but rule 6 still keeps them out of
  output. These were three different thresholds for the same mark.
- **Naming.** The tier lists and final sweep first used humanizer's section names
  ("staged run-ups", "arguing with no one"), which appear nowhere else here. Both
  now use this skill's own section names and say which file each lives in.

### Not taken

- humanizer's single-file layout. This skill keeps a small SKILL.md with lazy-loaded
  `references/`, so only what a rewrite needs enters context.
- humanizer's numbered 1-25 scheme. The nine thematic rules here already map onto
  the same material; renumbering would have churned every cross-reference for no gain.
- The repo-docs exemption and the fidelity constraints stay local additions.
  humanizer has no equivalent, and without them the em-dash rule fights house style.

## 2026-09-04

Merged material from [blader/humanizer](https://github.com/blader/humanizer) (MIT)
rather than installing it as a second skill, which would have put two
model-invoked prose editors with contradictory rules in the same context.

### Added

- **Scope section (SKILL.md)** — the skill applies to prose written for a reader.
  Repo documentation, `CLAUDE.md`, commit messages, changelogs, and code comments
  are explicitly out of scope, so the em-dash rule stops fighting house style.
- **Two fidelity constraints (SKILL.md)** — keep every claim, invent no facts.
  These outrank every style rule.
- **Voice matching (SKILL.md)** — a user-supplied writing sample overrides the
  style rules, em dashes included.
- **Rule 9 and `references/chatbot.md`** — conversational wrappers, knowledge-cutoff
  disclaimers, speculative gap-filling, and agreeable throat-clearing.
- **`references/guardrails.md`** — what not to flag, and human details to keep. The
  skill previously had no false-positive list of any kind.
- **Fidelity dimension** in the scoring rubric; the scale is now out of 60.

### Fixed

- `references/examples.md` demonstrated claim-changing rewrites. Example 2 cut the
  quantifier from "most teams struggle with alignment" and relabelled it as hedge
  removal; Example 3 deleted two of three claims and added an instruction the
  source never gave; Example 4's output contained an em dash, which rule 6 removes.
  All three are corrected, and the old versions are kept as counterexamples under
  "Rewrites that fail fidelity."
- "Kill all adverbs" softened to empty adverbs only. An adverb that changes the
  meaning of a sentence stays.
- The em-dash rule now yields to a writing sample.

## 2026-01-13

### Added

**Phrases (references/phrases.md)**

- Throat-clearing: "Here's what I find interesting", "Here's the problem though"
- Performative emphasis: "creeps in", "I promise", "They exist, I promise"
- Telling instead of showing: "This is genuinely hard", "This is what leadership actually looks like"

**Structures (references/structures.md)**

- Binary contrasts: "Not X. But Y.", "It's not this. It's that.", "stops being X and starts being Y"
- Rhythm patterns: staccato fragmentation, dashes for dramatic pause, hedging as reassurance
- Word patterns: absolute words (always, never, everyone, etc.), AI-overused intensifiers (deeply, truly, fundamentally, inherently, simply, literally, inevitably)

## 2026-01-12

- Restructured skill following Claude Code best practices (PR #1)
- Split into SKILL.md and references/ folder

## 2025-01-12

- Initial release
