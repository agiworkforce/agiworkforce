# Marketing

Status: Current
Owner: Product marketing
Last updated: 2026-12-05

The owner page for marketing content production: what may be shown, how a demo is set up, the
video briefs, the content calendar and the asset inventory. It holds plans and rules, not
evidence and not product requirements. Nothing here is published, posted or scheduled; every
outward step is a founder action (list below).

## What lives where

| Question                                                           | Owner                                                           | Not here                                                |
| ------------------------------------------------------------------ | --------------------------------------------------------------- | ------------------------------------------------------- |
| Which journeys are shown, their prompts, common setup and pass bar | `docs/product/demo-journeys.md`                                 | This folder reuses J1 to J6 and adds only video framing |
| What has been seen working                                         | `audit/ledger/verification-records.jsonl`                       | Cited by record id only                                 |
| What Free gets per surface                                         | `docs/product/commercial.md`, "Free On Each Surface"            |                                                         |
| Free launch status per surface                                     | `knowledge-base/70-qa/start-here/free-launch-readiness.md`      |                                                         |
| Which surfaces are released                                        | `apps/web/lib/surface-status.ts`                                |                                                         |
| Seeded accounts and local storage                                  | `docs/development/local-test-accounts.md`                       |                                                         |
| Mobile store screenshots                                           | `apps/mobile/store-listing/screenshots/RUNBOOK.md`              |                                                         |
| Chrome Web Store assets                                            | `apps/extension/store-assets/assets.json`                       |                                                         |
| Search and AI-search plan                                          | [seo.md](seo.md)                                                |                                                         |
| Positioning lines used in the product                              | `apps/web/lib/marketing-constants.ts` (`POSITIONING`, `LAUNCH`) |                                                         |

## Files in this folder

- [demo-readiness.md](demo-readiness.md): the claims ledger. Per feature and surface, the evidence
  level, whether it is safe to demo, and why; then the demo environment and its gaps.
- [video-briefs.md](video-briefs.md): eight candidate briefs for the strongest features with
  evidence, none passing the claims gate yet, and the
  formats (Reels, Shorts, TikTok, YouTube long form, tutorials, comparisons, founder-led,
  enterprise) on one storytelling frame.
- [content-calendar.md](content-calendar.md): six weeks ordered by product readiness, and the
  asset inventory with specs and status.

## The claims gate

A capability may be shown or claimed only when all four hold. If one fails it is left out or
labelled "Coming soon".

1. **Released surface.** The surface reads "Available now" in `apps/web/lib/surface-status.ts`
   (verified in code, `apps/web/lib/surface-status.ts:6-13`: web, VS Code and Chrome are
   Available now; desktop, CLI and mobile are Coming soon).
2. **Latest record passes.** The newest ledger record for that id and surface is a `runtime`
   `pass`. Count the newest record, not the number of passes: several passes were later re-graded
   to partial (S78.24 and S72.18 on CLI, S10.28 on Chrome, S39.02 on web). The code, model entry
   and prompt under it must not have changed since (`docs/product/demo-journeys.md`; check with
   `pnpm evidence:affected`); a stale record needs a fresh one.
3. **A real journey.** `test:` records filed as runtime are tests, not journeys. Records on
   synthetic data with no live generation (mobile S22.15, S22.34, S22.35) do not count.
4. **A viewer can reach it.** The plan in the video is a plan a viewer can get: Free for anything
   offered as "try it now"; paid plans only with the waitlist call to action, because nothing is
   sold before 2027-01-01 (`docs/product/commercial.md`, Free On Each Surface). A Free call to
   action also needs the Free entry gate in [demo-readiness.md](demo-readiness.md): sign-up and a
   first answer on the default selection a new account lands on (Free Auto), seen on the released
   build, which no record shows yet. A hand-picked model does not meet it.

Every record cited in this folder ran on a local build. None is a production record
(`free-launch-readiness.md`, Levels: "No line on any app has reached it").

## Rules for every piece of content

- **Nothing staged.** No canned answers, faked progress, edited timings or composited output; a
  step that fails in a take is fixed in the product, not cut (`docs/product/demo-journeys.md`).
  Short formats therefore use steps that finish in real time.
- **Synthetic data only.** No real names, emails or customer data on screen.
- **Models in words.** The picker names the model on screen; scripts and captions never type a
  model name or id.
- **Leader footage stays internal.** A leader's take of the same prompt is for internal comparison
  and is never published (`docs/product/demo-journeys.md`, Common setup).
- **No performance or win claims** without a record that measured them on the build shown. The
  blind-judged rounds against a leader went both ways (`knowledge-base/70-qa/results/web/coverage.md`,
  Recheck rounds), so no "better than" line is supported.
- **No launch date in public copy** until `LAUNCH.publicLabel` in
  `apps/web/lib/marketing-constants.ts` changes; today it reads "Release date to be announced".
- **No testimonials, customers, logos of customers, certifications or user counts.** None is on
  record.
- **No economics.** Prices appear only by reference to the code that owns them; costs and margins
  go to the private business archive, never to this repository.
- **Publish only what production serves.** A recording made on a local build is published only
  after production serves a commit that carries the code under it (`pnpm evidence:affected`).

## Founder approval list

Every item below is a founder action; agents prepare drafts and stop.

1. Approve each video before it is posted, and post it.
2. Allow, or refuse, provider spend for takes: OpenAI is off for testing, so the OpenAI-only takes
   (J2, J4, J6, memory) and Free Auto cannot be re-shot on those models, and J5's edit step used an
   OpenAI image model. The default is to re-shoot on Anthropic models. Free Auto routes to OpenAI,
   so the Free entry gate (item 7) cannot be met without this spend.
3. Decide whether short formats may use a labelled time skip ("1 minute later") for long steps, or
   whether those steps stay out of short formats (open question, `video-briefs.md`).
4. Approve the Product Hunt listing, its date and gallery.
5. Set the public launch date in `LAUNCH` before any copy names it, and record it in its owner. No
   tracked owner names one today; `docs/product/commercial.md` says only that nothing is sold
   before 2027-01-01.
6. Approve the press kit, one-pager and enterprise deck before they leave the company, and supply
   the company facts, founder bio and contact route they need.
7. No Free video goes out before a record on the released build shows sign-up and a first turn on
   the default selection (requested from qa-lead; depends on item 2).
