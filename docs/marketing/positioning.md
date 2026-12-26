# Positioning, messages and sales enablement

Status: Current
Owner: Product marketing
Last updated: 2026-12-26

Who we speak to, what we say, the evidence each message rests on, and how to talk to a business buyer.
This page is for internal use. Nothing in it is published.

It does not own:

- whether a feature may be shown or claimed: the claims gate in [README.md](README.md) and the ledger in
  [demo-readiness.md](demo-readiness.md);
- plan names, prices and what a plan includes: `packages/contracts/types/src/billing-catalog.ts` and
  `packages/contracts/types/src/billing-plan-catalog.ts`;
- the words the product itself shows: `POSITIONING` and `MARKETING` in
  `apps/web/lib/marketing-constants.ts`, and product names in
  `packages/contracts/types/src/product-names.ts`;
- facts about other products: `apps/web/lib/comparisons/comparisons.ts`;
- how ready each enterprise control is: `docs/product/enterprise-readiness.md`.

## What we sell, in one minute

One assistant, on the web first, in which a person picks the model. The same account is meant to work on
six surfaces. A person who does not want our cloud can use a local model or their own provider key in the CLI and VS
Code. Plans for one person are Free, Premium, Max and Ultra; for organizations Team and Enterprise. There is
no Basic plan any more, and there is no separate "AGI Work" choice: a person asks, and chat decides when a
request needs a longer task (D-2026-12-24-01). Do not use either name. The live site still shows both until `main` is deployed
(`docs/architecture/release-architecture.md`, "Current state"). If somebody asks, say that Basic is being removed and that
no plan is on sale.

**Nothing is for sale.** No plan is sold before 2027-01-01 (R-07), and that date is a floor, not an opening
day. No public launch date exists.

## Audiences

| Audience                                               | What they need to hear                             | Status                                                                                                           |
| ------------------------------------------------------ | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| People trying an assistant for free                    | What they can do today on the web, at no cost      | Waits on the Free entry gate ([demo-readiness.md](demo-readiness.md))                                            |
| People switching from another assistant                | Pick the model, keep your history, use your files  | The Free parts wait on the same gate; the paid parts on fresh records and open sales                             |
| Developers                                             | The CLI with their own provider key                | Held: the published CLI is older than its safety fixes (blocker 14), and no local-model answer has been recorded |
| Solo consultants who write recurring comparison briefs | A draft they can check, from sources they approved | Proposed test, not started: `audit/plan/first-customer-validation.md`                                            |
| Business buyers, through non-technical reps            | Outcomes for a team, in plain words                | Held: no enterprise control has been seen working, and nothing is sold                                           |

The founder has not decided which audience comes first.

## Positioning line (draft)

"One assistant that lets you choose the model, keeps your work in one place, and is free to start on the
web."

"Free to start on the web" may go out only after the Free entry gate passes on the released build.

## Feature messages

Every message names a capability, its state, and what may be said today. All records ran on local builds;
none is from production. Record ids are in `audit/ledger/verification-records.jsonl`.

| Message in plain words                             | Plans                                  | State on 2026-12-26                                                                                                                                                        | May say today                                                                  |
| -------------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Ask, get a full answer, find it again later        | Free and up                            | Implemented on main; seen working locally on the web (S17.02, S5.10)                                                                                                       | After the Free entry gate                                                      |
| Ask about a PDF; keep a topic's chats together     | Free and up                            | Implemented on main; seen working locally (S14.01, S4.08)                                                                                                                  | After the Free entry gate. No counts                                           |
| Pick the model your plan includes                  | Free and up                            | Implemented on main; seen working locally with a hand-picked model (S17.02); in Chrome only the list of models was seen (S78.19)                                           | "Pick a model". Never "Auto picks the best one": Auto on Free was never driven |
| Plans, diagrams and charts in the answer           | Plan by plan, see demo-readiness       | Implemented on main; local records from November on a paid account, now stale (S22.19, S22.31)                                                                             | No, until fresh records                                                        |
| Office files from a chat                           | Free makes files under D-2026-12-07-04 | Implemented on main; paid local records from November, not checked against later code (S29.39)                                                                             | No                                                                             |
| Images                                             | Paid                                   | Implemented on main; paid local record from November, not checked against later code (S76.14)                                                                              | No                                                                             |
| Deep Research, longer tasks, schedules             | Paid                                   | Implemented on main; no ledger record of a whole journey                                                                                                                   | No                                                                             |
| A temporary chat is not saved to your history      | Free and up                            | Implemented on main; paid local record from November, not checked against later code (S41.01)                                                                              | Only the notice's own words, after a fresh record. Never "no trace"            |
| Start in one app, continue in another              | Free and up                            | Partially implemented: Chrome to web seen locally (S18.28); Desktop and Mobile are not released                                                                            | No                                                                             |
| Use your own provider account                      | Free, CLI and VS Code                  | Implemented on main; seen working on a local CLI build (S15.28), partial in VS Code                                                                                        | No, until a fixed CLI is published                                             |
| Run a model on your own computer                   | Free, CLI                              | Unverified: the one record is partial and no answer completed (S78.24)                                                                                                     | No                                                                             |
| Connect your apps                                  | Free and up                            | Partially implemented: some connectors are released in code, the rest are coming soon, and production needs a key before any can connect (founder-actions, "[Connectors]") | No                                                                             |
| Pay for use without a plan                         | Free                                   | Implemented on main, switched off, awaiting migration, not deployed                                                                                                        | No. Do not mention it                                                          |
| Control your phone or computer from another device | Paid                                   | Coming soon; the server refuses it                                                                                                                                         | "Coming soon" at most                                                          |

## Never say

- "Better than" or any win over a named product. Blind rounds went both ways
  (`knowledge-base/70-qa/results/web/coverage.md`, Recheck rounds).
- "Works on six apps" or "everywhere". Desktop and Mobile read Coming soon
  (`apps/web/lib/surface-status.ts`).
- "Uploads are scanned for malware" (D-2026-12-01-10).
- "Your data never leaves the United States", "always on", or any uptime figure. `/sla` promises none.
- User counts, customers, testimonials, certifications or a launch date. None is on record.
- A price in words. Read it from the pricing page when it is needed.
- A model's name or id typed in copy. The picker shows it on screen.

## Sales enablement

Material for reps who are not engineers and who speak to executives. **Held** until paid sales open and at
least one enterprise row in [demo-readiness.md](demo-readiness.md) has evidence. It is kept here so that the
words are ready, and so that nobody invents them in a hurry.

### Who buys

The buyers and their problems are the seven use cases in `docs/product/enterprise-readiness.md` section 4.
They are reasoning from what the product does, not from customers. In short:

| Person                       | What they worry about                            | The part that answers it                                |
| ---------------------------- | ------------------------------------------------ | ------------------------------------------------------- |
| Head of IT                   | Many separate AI subscriptions and no control    | One workspace, allowed models, usage view               |
| Head of security             | Where data goes, and who did what                | Policy, connector rules, the audit trail and its export |
| Head of legal or compliance  | Keeping and producing AI work                    | Legal hold, retention windows                           |
| Finance or a department head | A bill nobody can predict                        | Seats and a spend limit for the workspace               |
| Head of engineering          | A coding agent that reaches only approved places | Allowed hosts and models for coding sessions            |

### Questions that qualify

Ask these before a demo. A "must have" we do not offer ends the conversation politely, and the reason is
written down.

1. What should be different for your team three months from now?
2. How many people would use it in the first month, and in which jobs?
3. Which AI tools do they use today, and who pays for them?
4. Must people sign in through your company login on day one? (We cannot do that yet.)
5. Do you need a SOC 2 report, ISO 27001 or a HIPAA agreement? (We have none.)
6. Must data stay in a country other than the United States? (We cannot do that yet.)
7. What does your security team need to see before a trial?
8. Who signs, who pays, and by when?

A trial is agreed only through the process in `docs/product/enterprise-readiness.md` section 3.

### Honest answers to common objections

| They say                                 | We say                                                                                                                                                                                                                                                                                                                                                | Where it comes from                                       |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| "We already have an assistant."          | "Keep it if it does the job. The difference here is that your people can pick models from several companies in one place, under one set of rules. Try one task your team does every week."                                                                                                                                                            | `apps/web/lib/comparisons/comparisons.ts`                 |
| "Do you have SOC 2?"                     | "No. We hold no SOC 2 report, no ISO certificate and no outside penetration test, and no audit is running. Our trust page lists what we do and what we have not done, with dates."                                                                                                                                                                    | `/trust`; `docs/runbooks/support-operations.md` section 7 |
| "Do you train on our data?"              | Give the published words: "No. AGI does not train AGI-owned models on your prompts, responses or files." Then add that the terms of the model's provider apply to what that provider receives, and send both pages. Do not put it in your own words, and promise nothing for a provider                                                               | `/data-use`, `/dpa`                                       |
| "Can we use our company login?"          | "Not yet. It is coming soon, and we have no date."                                                                                                                                                                                                                                                                                                    | D-2026-12-01-12                                           |
| "What uptime do you guarantee?"          | "None. We publish support response targets, and we say openly that we give no uptime figure and no credits." The page that says this is on `main` and not deployed. Until it is, the live `/sla` still shows a planned 99.9% target and a planned credit formula. Say: "Those are plans on an old page, not a promise. We guarantee no figure today." | `/sla`                                                    |
| "You are very small."                    | "Yes. Support answers in business hours, not around the clock. You can export your data at any time. If you need a guaranteed service level today, we are not the right choice yet."                                                                                                                                                                  | `/sla`, `/support`                                        |
| "Will the price change?"                 | "The price is on the pricing page. A change is announced by email and in the product and starts only at a renewal."                                                                                                                                                                                                                                   | D-2026-12-02-21                                           |
| "Which of our tools does it connect to?" | "Let me check the list for you today." Then check the directory; do not answer from memory                                                                                                                                                                                                                                                            | `packages/contracts/types/src/connector-release.ts`       |

### What a rep must not promise

- Company login, a directory for a new workspace, a region outside the United States, a certification or a
  HIPAA agreement. The current list is `docs/compliance/enterprise-operations.md`, "Not offered yet".
- An uptime figure, a recovery time, a service credit or support around the clock.
- A feature "next month". There is no public date for anything.
- A discount, a price or a contract term. Only the founder agrees those.
- That an admin control was "tested with customers". No enterprise control has a record.

### Words

- **Say:** "Your team picks the AI model that suits each task, in one place." "Work stays organized in
  projects." "You set what people may use."
- **Do not say:** BYOK, routing, inference, trust boundary, provider, CLI, local model. When those features
  may be claimed, say "use your own AI account" or "run on your own computer".

### How to compare us with another product

1. Take facts only from `apps/web/lib/comparisons/comparisons.ts`. Each was read on the other product's own
   page, on the date in `COMPARISONS_REVIEWED`, and carries the address.
2. If the date is old or the question is not there, ask market-competitor-researcher for a fresh reading.
   Never fill a gap from memory. "Not confirmed on an official page" is a complete answer.
3. State the difference, then who should pick the other product. The public pages do the same in `pickThem`.
4. Never say one is better. Nothing has measured that.

## Product copy and the evidence behind it

The three lines this page used to list as saying more than the evidence have been corrected in code:
`POSITIONING.wedge`, `MARKETING.tagline` and the platform count (`MARKETING.surfaces`), which now shows only
released surfaces. One gap is left:

| Where                                                                                           | Line                              | Gap                                                                                                    |
| ----------------------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `MARKETING_FEATURE_MATRIX` in `apps/web/lib/marketing-constants.ts`, the Local and own-key rows | "Install", leading to `/download` | No answer from a local model is recorded, and the only published CLI is older than the fixes on `main` |

## Related documents

- [video-briefs.md](video-briefs.md) and [content-calendar.md](content-calendar.md): what is made from these
  messages.
- `docs/runbooks/public-launch.md`: the launch process and who announces what.
- `docs/product/commercial.md`: what each plan is for.
