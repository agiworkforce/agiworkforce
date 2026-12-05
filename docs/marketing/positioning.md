# Positioning and messaging

Status: Current
Owner: Product marketing
Last updated: 2026-12-05

Who we speak to, what we say, and the evidence each message rests on. Every line here passes the
claims gate in [README.md](README.md) or says which gate it waits on; the row-level evidence is in
[demo-readiness.md](demo-readiness.md). Product names come from
`packages/contracts/types/src/product-names.ts` (`COMPANY_SITE_NAME`, `PRODUCT_NAMES`); the lines
the product itself shows are `POSITIONING` and `MARKETING` in `apps/web/lib/marketing-constants.ts`.
This page is a draft for internal use; nothing in it is published.

## Audiences

| Audience                                    | What they need to hear                            | Status                                                                                                     |
| ------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| People trying an assistant for free         | What they can do today on the web, at no cost     | Waits on the Free entry gate ([demo-readiness.md](demo-readiness.md))                                      |
| People switching from another assistant     | Pick the model, keep your history, use your files | Free parts wait on the same gate; paid parts wait on fresh records and paid sales (none before 2027-01-01) |
| Developers                                  | The CLI with their own provider key               | Held: blocker 14 open, no local-model turn seen                                                            |
| Business buyers, through non-technical reps | Outcomes for a team, in plain words               | Held: no enterprise evidence and nothing sold before 2027-01-01 (`docs/product/commercial.md`)             |

## Positioning line (draft)

"One assistant that lets you choose the model, keeps your work in one place, and is free to start
on the web."

Each part maps to a pillar below. "Free to start on the web" may go out only after the Free entry
gate passes on the released build.

## Message pillars

| Pillar                         | Message in plain words                                                   | Evidence (newest record)                                                                                                      | May say today                                                                           |
| ------------------------------ | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Free on the web                | Ask, get a full answer, and find it again later                          | S17.02, S5.10 web pass, local, `e41c8a720b`                                                                                   | After the Free entry gate                                                               |
| Your files and projects        | Ask about a PDF; keep a topic's chats together                           | S14.01, S4.08 web pass, local                                                                                                 | After the Free entry gate; no upload or project counts                                  |
| Your choice of model           | Pick from the models your plan includes                                  | S17.02 (hand-picked), S78.19 chrome                                                                                           | "Pick a model" only. Never "Auto picks the best model": Free Auto has never been driven |
| Answers you can use            | Plans, diagrams, charts, office files and images in the answer           | S22.19, S22.31, S29.39, S76.14; all paid, local, stale                                                                        | No: paid, stale records, and paid sales are closed                                      |
| Privacy you control            | A temporary chat is not saved to your history, search or memory          | S41.01 paid, local, OpenAI only                                                                                               | Only the notice's words, after a fresh record; never "no trace"                         |
| One account across apps        | Start in one app, continue in another                                    | S18.28 Chrome to web, local; Chrome Store sign-in never seen (blocker 35)                                                     | No                                                                                      |
| Your own key, your own machine | Use your own provider account, or a model on your computer, from the CLI | S15.28 own key pass on a local CLI 0.0.11 build, partial on a local VS Code VSIX; local model: S78.24 partial, never answered | No: blocker 14 open; "on your computer" has no record at all                            |

## Never say

- "Better than" or any win over a named product: blind rounds went both ways
  (`knowledge-base/70-qa/results/web/coverage.md`, Recheck rounds).
- "Works on six apps" or "everywhere": desktop and mobile read Coming soon
  (`apps/web/lib/surface-status.ts:6-13`).
- "Uploads are scanned for malware" (D-2026-12-01-10).
- User counts, customers, testimonials, certifications, a launch date or a price in words; prices
  are read from the pricing page at the time of use.
- A model's name or id typed in copy; the picker shows it on screen.

## Plain-words pitch for sales reps (held)

For non-technical reps speaking to executives. Held until paid sales open and an enterprise row in
[demo-readiness.md](demo-readiness.md) has evidence; kept here so the words are ready.

- **Say:** "Your team picks the AI model that suits each task, in one place." "Work stays
  organized in projects." "A temporary chat is not saved to history."
- **Do not say:** BYOK, routing, inference, trust boundary, provider, CLI, local model. Say "use
  your own AI account" or "run on your own computer" only once those pillars may be said.
- **Do not promise:** single sign-on, admin policies, audit logs, data residency or uptime. None
  has a ledger record on the released build; Enterprise SSO is Coming soon (D-2026-12-01-12).

## Product copy that says more than the evidence

These lines ship in code and are not changed here (code edits are proposals for the coordinator).

| Where                                                               | Line                                                 | Gap                                                                                                                        |
| ------------------------------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/lib/marketing-constants.ts:36` (`POSITIONING.wedge`)      | "Run Local and BYOK from the CLI."                   | No local-model turn has run (S78.24); the CLI release is blocked (blocker 14)                                              |
| `apps/web/lib/marketing-constants.ts:207-208` (`MARKETING.tagline`) | "Local-first privacy ... Multi-provider routing ..." | No local turn on a released surface; Free Auto routing never driven                                                        |
| `apps/web/lib/marketing-constants.ts:206` (`MARKETING.surfaces`)    | "6 Platforms"                                        | Two of six read Coming soon                                                                                                |
| `apps/web/lib/marketing-constants.ts:110-118` (Local plan row)      | "Install" from `/download`                           | No local-model answer is recorded on a released surface; desktop and mobile are Coming soon and the CLI release is blocked |
