---
id: "DOC-70-qa-start-here-how-to-test-like-a-human"
type: "qa-method"
title: "How to test like a human"
last_reviewed: "2026-12-25"
---
# How to test like a human

How to run a test, the words for places and actions, the machines, the accounts, the shared steps and what to record are in [docs/qa/README.md](../../../docs/qa/README.md). The steps themselves are the files listed in [docs/qa/INDEX.md](../../../docs/qa/INDEX.md). This page keeps only what those files do not say.

## The bar for "pass"

1. It finishes, with the right and complete result.
2. First words appear within a few seconds and the answer streams smoothly.
3. Nothing looks broken on the way: no error text, stuck spinner or dead button.
4. It is still there after a reload or restart, and on the other apps where it should sync.
5. Done side by side with the same task in Claude or ChatGPT, it is not visibly worse.
6. It looks right in light and dark, at desktop and phone sizes.
7. If the plan does not include it, the person sees a clear Upgrade or waitlist message, never an error.

## Where a result goes

- `audit/ledger/verification-records.jsonl`, written with `pnpm evidence:record`, is the record. A result that is not there does not count as seen (see [where-things-stand.md](where-things-stand.md)).
- `results/<app>/results.csv` is the older tester sheet, keyed by the ledger's item ID (for example `S13.10`). Do not add to it.
- A defect goes to `audit/registers/known-flaws.md` ([docs/qa/README.md](../../../docs/qa/README.md), After a run), never to the older `defects/found-by-testing.csv`: the item ID, the app, what was seen, the steps, the screenshot. The tester does not edit the project.

## Before you call something broken

First rule out the instrument. In the Claude desktop app's built-in browser, a hidden pane paints nothing, so `requestAnimationFrame` never fires even though the page reports itself visible. Pages then hang on the splash, and timers and animations freeze until a screenshot forces a frame. Show the pane, or take a screenshot, before you call a page slow or stuck.
