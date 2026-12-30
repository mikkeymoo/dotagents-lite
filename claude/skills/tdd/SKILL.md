---
name: tdd
disable-model-invocation: true
description: Test-driven development — the red/green loop and the rules that make it produce tests worth keeping. Use when the user asks to work test-first, says "TDD" or "red-green-refactor", or is building a new behaviour in a project that already has a test runner (vitest, jest, pytest). Do not use for SQL, DAX, PBIP, or throwaway scripts, and not for diagnosing an existing failure — use systematic-debugging for that.
metadata:
  trigger: Building a new behaviour test-first in a repo that already runs tests
  origin: adapted from an upstream tdd skill; trimmed for this setup
---

# Test-Driven Development

TDD is the red → green loop. This skill is the reference that makes that loop
produce tests worth keeping: what a good test is, where tests go, when the loop
is not worth running, and the anti-patterns. Consult it before and during the
loop, not after.

**There is no refactor step here.** Upstream removed it because agents essentially
never did it, and separating implementation from review works better. What you get
is red → green; refactoring belongs to `/code-review`. "Red-green-refactor" still
fires this skill because that is what people type.

## When NOT to run the loop

The loop costs a full cycle per behaviour. Spend it where a test can disagree
with the code. Skip it — write the code, then a test if one is warranted — for:

- Config, wiring, glue, type annotations, straight CRUD delegation.
- Anything with no independent source of truth to assert against. If the only way
  to state the expected value is to restate the implementation, you will write the
  tautological test this skill warns about. That is the loop failing, not passing.
- SQL, DAX, PBIP/TMDL, and one-off scripts. There is no runner wired up for them
  here, and a green assertion you had to hand-compute proves nothing.
- Browser and end-to-end tests. They are too slow for red → green to pay for
  itself, and an agent that writes one first will burn a long loop concluding the
  *test* is broken for a feature that does not exist yet. Write them after the
  behaviour works.

If the change does not clear that bar, say so and move on. Do not run the loop
just because this skill loaded.

## What a good test is

Tests verify behaviour through public interfaces, not implementation details.
Code can change entirely; tests shouldn't. A good test reads like a specification:
"user can checkout with valid cart" tells you exactly what capability exists, and
it survives refactors because it doesn't care about internal structure.

See [tests.md](tests.md) for good/bad pairs and [mocking.md](mocking.md) for
mocking guidelines. Both carry TypeScript and Python examples.

## Seams: where tests go

A **seam** is the public boundary you test at — the interface where you can
observe behaviour without reaching inside. A function's exported signature, an
HTTP route's request/response, a module's public API, a CLI's argv and exit code.
Tests live at seams, never against internals.

**Test only at pre-agreed seams.** Before writing any test, name the seams under
test and confirm them with the user. No test is written at an unconfirmed seam.
You can't test everything; agreeing the seams up front is how testing effort lands
on the critical paths instead of on every edge case.

**Name the trade-off, not just the label.** A list of candidate seams is useless
to choose between. For each one you propose, state in a clause: what it catches,
what it misses, and how slow it is. For example:

> - `parseInvoice()` — catches field-mapping and format bugs, misses anything
>   about how the file is read, runs in milliseconds.
> - the `POST /invoices` route — also catches auth, validation and serialisation,
>   misses nothing the parser seam catches, needs a test server, ~100× slower.

Then ask: "Which seams should we test?" Wait for the answer before writing a test file.

## Anti-patterns

- **Implementation-coupled**: mocks internal collaborators, tests private methods,
  or verifies through a side channel (querying the database instead of using the
  interface). The tell: the test breaks when you refactor but behaviour hasn't changed.
- **Tautological**: the assertion recomputes the expected value the way the code
  does (`expect(add(a, b)).toBe(a + b)`, a snapshot derived by hand the same way,
  a constant asserted equal to itself), so it passes by construction and can never
  disagree with the code. Expected values must come from an independent source of
  truth: a known-good literal, a worked example, the spec.
- **Horizontal slicing**: writing all tests first, then all implementation. Bulk
  tests verify _imagined_ behaviour — you test the _shape_ of things rather than
  what the caller cares about, the tests go insensitive to real changes, and you
  commit to test structure before understanding the implementation. Work in
  **vertical slices**: one test → one implementation → repeat, each test a
  **tracer bullet** that responds to what the last cycle taught you.

## Rules of the loop

- **Red before green.** Write the failing test first, run it, and confirm it fails
  for the reason you expect — not on an import error or a typo. Then write only
  enough code to pass it. Don't anticipate future tests or add speculative features.
- **One slice at a time.** One seam, one test, one minimal implementation per cycle.
- **Refactoring is not part of the loop.** It belongs to `/code-review`.

## It's working if

- You stopped and named the seams, with trade-offs, and waited, before any test file existed.
- One test appeared, went red, got just enough code to pass, and only then did the next appear.
- Test names read as capabilities ("user can checkout with valid cart"), not internals
  ("checkout calls paymentService.process").
- Expected values are literals traceable to the spec, not values recomputed the way the code computes them.
- Renaming an internal function breaks nothing in the suite.
- Mocks appear only at external boundaries (the payment API, the clock), never around your own modules.
