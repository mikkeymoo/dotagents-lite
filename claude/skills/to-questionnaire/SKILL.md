---
name: to-questionnaire
description: Turn the open questions in a task into a questionnaire for someone else to answer, such as a PM, client contact or vendor. Invoke by name when the facts a task needs are held by another person. Do not use to interview the user (use /grill-me) or for a question the user can answer in the conversation.
disable-model-invocation: true
license: MIT. Adapted from mattpocock/skills; see "Attribution" at the end.
metadata:
  trigger: "/to-questionnaire, invoke by name"
  origin: adapted from mattpocock/skills skills/productivity/to-questionnaire @ 59db609 (MIT)
---

# To Questionnaire

`/grill-me` pulls a spec out of the user. This pulls facts out of someone else:
the PM who knows the billing terms, the client contact who knows which
accounts are in scope, the vendor who knows the export format. They answer
async, often in one pass, so every question has to stand on its own.

## Grill the send, not the subject

The user cannot answer the questions themselves; that is why they are going out.
Ask them only about the send, one exchange each:

1. **Who is it going to?** Role, what they know that the user does not, and how
   formal the message should be. More than one recipient is fine; the list is
   grouped by recipient.
2. **What do you need back?** The decisions or facts the task cannot move
   without. Take them from the open questions in `.claude/CURRENT_TASK.md` or
   the conversation first, and ask the user to confirm or trim the list.

## Write the questions

- **Most important first.** Async means you may get one pass.
- **One idea per question**, never compound, answerable in a line or two.
- **A why line** only where the question could be misread or invite a throwaway
  answer: what the answer changes.
- **Pin loaded nouns.** "Active user", "billable", "duplicate" each have
  several meanings; ask for the one the recipient means.
- **Offer the default** when the user has one: "We plan to bill from the
  processed size; tell us if your terms use the collected size."
- **End with a catch-all:** anything we did not ask that we should know?

Shape:

```markdown
**Purpose:** <the decision riding on the answers>
**Context:** <one paragraph for a reader who was not in the conversation>
**Answer by:** <date, if the user gave one>. "I don't know" is a useful answer.

1. <question>
   _Why: <what the answer changes>_
```

## Output

If the `web-message-ready` skill is listed, hand it the questionnaire, the
recipient and the tone, so it returns a copy-ready message for Outlook or
Teams. If it is not listed, return the questionnaire as markdown in the reply
and say that `web-message-ready` was not available. Write no file to the repo.

## Attribution

Adapted from `mattpocock/skills`, `skills/productivity/to-questionnaire`
(commit 59db609), under the MIT License:

> MIT License
>
> Copyright (c) 2026 Matt Pocock
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

Changes: the file output became a hand-off to `web-message-ready` with a plain
markdown fallback; questions are grouped by recipient and drawn from
`CURRENT_TASK.md`; eDiscovery and billing examples replace the generic ones.
