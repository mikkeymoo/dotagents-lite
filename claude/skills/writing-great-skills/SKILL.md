---
name: writing-great-skills
description: Reference for authoring and auditing skills in this repo. Invoke by name when writing a new skill or trimming an existing one. Do not use to run a skill or to edit agents, hooks or commands.
disable-model-invocation: true
metadata:
  trigger: "/writing-great-skills — invoke by name"
  origin: adapted from mattpocock/skills writing-great-skills
---

# Writing Great Skills

A skill exists to wrangle determinism out of a stochastic system. It buys
predictability of **process**, not of output. Every rule below serves that.

## Invocation is a budget decision

| Kind                                            | Cost                                          | Use when                               |
| ----------------------------------------------- | --------------------------------------------- | -------------------------------------- |
| Model-invoked (default)                         | `description` sits in context every turn      | the agent must reach for it on its own |
| User-invoked (`disable-model-invocation: true`) | zero context, but you must remember it exists | you decide when it applies             |

Default to user-invoked. Model-invoke only when waiting for a human to notice would
defeat the point — `verify` and `systematic-debugging` qualify; `handoff` does not.

## Information hierarchy

Three rungs, in order: steps inline in the skill → a reference file in the skill
directory → an external pointer. Push a rung down when only _some_ runs need it.
Inline what every run needs. Branching is the cleanest test: if half the runs skip
it, it belongs in `references/`.

Write the delta: only what the model gets wrong without the skill. Rationale, history
and rejected alternatives go in the commit message, not in the text the model loads; the
skill says what to do and how to check it. (GoogleChrome/modern-web-guidance-src
"course-correction" rule.)

Every step ends on a **checkable** completion criterion. "Consider the edge cases" is
not one. "Row count matches the baseline query" is.

## Leading words

One word that already carries the concept in the model's pretraining beats a
sentence explaining it. _Tracer bullet_, _red-green_, _fog of war_, _grain_, _tight_,
_vacuous_. When editing a skill, hunt for phrases that collapse into one such word:
"fast, deterministic, low-overhead" → _tight_.

## Failure modes when a skill misbehaves

- **Premature completion** — it quits early. Sharpen the completion criterion first;
  only split the skill if that fails.
- **No-op** — a line the model already obeys by default. Pure wasted load. Delete it.
- **Negation** — "don't write vague tests" names the elephant. Prompt the positive.
- **Sediment** — stale layers, because adding feels safe and removing feels risky.
  Re-read old skills with permission to delete.
- **Duplication** — two skills covering one job. Merge them.
- **Sprawl** — a skill that grew a second purpose. Split on the seam.

## House conventions

- Frontmatter: `name`, `description` (say _when to use it_, not what it is),
  `disable-model-invocation` when user-invoked, `metadata.trigger`, and
  `metadata.origin` when adapted from an upstream repo.
- Skills here are unprefixed. Bare name means it lives in this repo; `plugin:skill`
  means it came from a marketplace. Check for a collision with an installed plugin
  before claiming a name.
- Length is not a virtue in either direction. The best skills here are 30-60 lines.
