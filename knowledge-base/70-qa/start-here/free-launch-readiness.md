---
id: 'DOC-70-qa-start-here-free-launch-readiness'
type: 'qa-method'
title: 'Free launch readiness'
last_reviewed: '2026-12-12'
revision: '2a321c7b5f'
---

# Free launch readiness (2026-12-04, checked 2026-12-12)

How far each line of the Free launch gate has got on each of the six apps, and what a Free user can hit today. The scope (what Free is meant to offer per app) is `docs/product/commercial.md`, "Free On Each Surface"; the gate and its acceptance criteria are `docs/product/requirements.md` section 23.4. This page holds only status, so it goes stale: re-read it against `audit/ledger/verification-records.jsonl` before trusting a cell.

**Basis.** Read on 2026-12-04 from branch `fix/launch-ops-wave8` at `2a321c7b5f`: its evidence ledger, `audit/registers/known-flaws.md`, `audit/blockers/`, `audit/decisions/founder-actions.md` and the engineering-org wave reports. Other waves were running the same day, so a later record may already have moved a cell. Production serves `e41c8a720b`; the web fixes of wave 3 are on this branch and not in production. The Chrome cells were updated the same day from the wave 8 records, run on a local build of `2a321c7b5f` with this branch's uncommitted changes (`2a321c7b5f+w8` below).

## Checked 2026-12-12

Re-read against `audit/registers/known-flaws.md` on this branch, `audit/blockers/`, `origin/main` (`241fadb64b`, 2026-12-11) and `audit/ledger/verification-records.jsonl` (362 lines). The matrix below keeps its 2026-12-04 wording where nothing newer was found; the cells that changed are marked "(2026-12-12)". What the check found:

- **CLI Free defects closed.** `CLI-SURFACE-PLAN-REFUSAL-NOT-PAYWALL-01` and `CLI-LOCAL-PROVIDER-KEEPS-CLOUD-MODEL-01` are gone from the register: the fix `340a09e574` holds a Free managed send to the plan and picks a local chat model, and `CLI-FREE-ACCOUNT-CREDIT-METERS-01` went with `e44a776e84`; all three commits are on `origin/main`. Seen working: the Free usage screen in the terminal passed a visual run on 2026-12-06 (S72.18, `628f2cbcc9`); the plan refusal and the local-model case have no run recorded after the fix, so they are fixed in source, not seen.
- **Never-run floor.** Two bypasses closed on main (`f591148829`, `d39e2257fb`); `CLI-NEVER-RUN-FLOOR-SPELLINGS-01` is still an open High row, and the published CLI is still 0.0.1 (blocker 14, re-checked 2026-12-12). The CLI 0.0.11 tag awaits the founder.
- **Records after 2026-12-05.** The ledger holds visual QA records dated 2026-12-06 for every app besides Web (Desktop 5, Mobile 8, CLI 6, Chrome 5, VS Code 3), many on Free accounts and read from screenshots, so they show screens, not whole journeys. They are added to the cells below. Nothing is seen working in production.
- **Production.** Production migrations are applied through 0469 (2026-12-09, `scripts/config/production-migrations-applied.json`), and deploys were recorded on 2026-12-06, 2026-12-07 and 2026-12-09. The commit production serves was not read today, so "not in production" for the wave 3 web fixes below is unknown, not true. The `Deploy Production Surfaces` workflow is still disabled.
- **Site labels** (`apps/web/lib/surface-status.ts`): Web, CLI, VS Code and Chrome say Available now; Desktop and Mobile say Coming soon. Desktop has no release (blocker 38, re-checked 2026-12-12). Source versions: Chrome 0.0.6, VS Code 0.0.2, CLI 0.0.11, Desktop 0.0.1; the Store and Marketplace versions were not read.
- **Open rows confirmed still open** in the register: the shared Free stop (`BILLING-FREE-SHARED-STOP-MULTI-ACCOUNT-01`, High), the serialising counter, the unverified image offer, the alert retry window, the organic-trip question, `CLIENTS-SERVED-MODEL-AND-LIMIT-FRAMES-WEB-ONLY-01`, `MOBILE-FREE-LIBRARY-QUOTA-UX-01`, `VSCODE-FREE-ACCOUNT-STATUS-CREDITS-01`, `DEV-LOCAL-ENV-PRODUCTION-STORAGE-01` and `EXT-CRX-KEY-MISSING-BLOCKS-CLERK-SYNC-01`.
- **CI.** The last 24 runs of `CI` on main were 8 passed, 3 failed and 13 cancelled (read with `gh run list` on 2026-12-12). The 2026-12-04 figure of 18 of 24 was a different count; cancelled runs include ones the merge queue superseded.

## Levels

| Level | Means |
| --- | --- |
| none | No record on the Free plan for this app, and nothing beyond code. |
| implemented | The code is at its owner and reachable; nobody has run it on Free. |
| tested | An automated test covers it; no person or driver used the app. |
| local, partial | A Free-plan record on a local build, graded partial: part of the criterion seen, part not. |
| local | A Free-plan record on a local build passed. Proves the code path, not the released build. |
| deployed | The build is public. Says nothing about whether it works for Free. |
| production | Seen working on Free in production. **No line on any app has reached it**: the Free checks of 2026-12-04 ran on local builds only, as the operation's rules required. |

A citation is `record id, app, commit`; every ledger record named here is dated 2026-12-04 unless it says otherwise. Records on paid plans (for example the web memory records of 2026-11-30) and Local-mode records (mobile S5.37) are not Free evidence and are not counted. Web rows marked `B<n>` or `R28:` come from the older web record [results/web/verifications.csv](../results/web/verifications.csv): Free-plan rechecks of 2026-11-27 and 28 on working-tree builds over `16bb58ce3b`. The wave 1 report's mention of a Free web memory pass was not found in either record. "Release report" is `docs/work/engineering-org/wave-01-discovery.md`, Six-surface readiness, read against production and the store listings on 2026-12-04.

## The gate, line by line

| Area | Web | Desktop | Mobile | Chrome | CLI | VS Code |
| --- | --- | --- | --- | --- | --- | --- |
| Register and sign in | local, partial: sign-in by Clerk ticket (S81.02, `e41c8a720b`); the sign-up form and email code were never seen (environment blocked, `where-things-stand.md`) | implemented: the Electron window reached the production sign-in form with no sign-in (`native-acceptance.mjs` desktop record, 2026-11-30, not Free) | implemented: Cloud is on in the build (`cloudChat: true`, `apps/mobile/lib/v1FeatureFlags.ts`); no Free sign-in recorded | local: signed-out gate, sign-in from the panel through the web tab, Log out to the gate and sign-in again (S3.01, S86.09, `2a321c7b5f+w8`); the docked panel loaded but was driven as the same page in a tab (S74.03, partial); sign-in with the Store identity and production Clerk never seen (EXT-CRX-KEY-MISSING-BLOCKS-CLERK-SYNC-01) | local, partial: device grant completed by the test driver, `agi login` itself not run (S72.10, `1974c9cb73`) | none |
| Core journeys | local: a Free turn streamed and settled (S17.02, `e41c8a720b`) | local: a Free turn in the unpackaged shell against a local web build (S17.02 desktop, 2026-12-05, `2a321c7b5f`); no packaged build | local: a Free Cloud turn on the iOS simulator, with the app's handlers fired by the driver (S17.02 mobile, 2026-12-05, `5c375b26c9`) | local: a Free turn streamed and settled (S19.10, `1974c9cb73`, again on `2a321c7b5f+w8`) | local: a Free own-key turn on a local 0.0.11 release build (S15.28 cli, 2026-12-05, `5c375b26c9`); the Local-model turn is still unseen (S78.24, 2026-12-05, partial) | local, partial: an own-key turn on a packaged 0.0.2 VSIX; supplying the key from inside the product was not exercised (S15.28 vscode, 2026-12-05, `2a321c7b5f`) |
| Model selection and routing | local, partial: a hand-picked everyday model answered (S17.02); Free Auto not driven, because it routes to OpenAI and testing spends nothing there; a new chat inheriting the last model failed its recheck (B22, `16bb58ce3b`) | none | local, partial (2026-12-12): the model picker open on a Free account, seen in a visual run (S9.02, 2026-12-06, `628f2cbcc9`) | local: Auto and one everyday model selectable, other models locked with their plan, a locked pick opens pricing and sends nothing (S78.19 chrome) | local, partial: Cloud refused 403 by the server; with no model chosen it names a Max-only default (S78.19 cli) | none |
| Conversations and history | local: survives reload and a fresh tab (S5.10, `e41c8a720b`) | local (2026-12-12): S5.10 passed in a visual run (2026-12-06, `628f2cbcc9`) | local, partial (2026-12-12): the Free chat history screen seen (S5.13, 2026-12-06, `628f2cbcc9`) | local: the Chrome conversation appeared in the panel and on the web, a follow-up sent on the web was answered, and the panel showed it when reopened (S18.28, `2a321c7b5f+w8`; extension built before wave 8's sign-out and limit fixes, which do not touch history) | none | none |
| Memory and context | none | none | none | none | none | none |
| Projects and files | local: a project created and answered in (S4.08); an upload read by the answer (S14.01); both `e41c8a720b`. The sixth project and the daily upload count were not tried | none | none | none | not in scope | not in scope |
| Tools and integrations | local: web search and the Upgrade rows for images, video and Deep Research (S34.07, S78.07 on `c890d13c38` with wave 3); partial on the production commit `e41c8a720b`; the server's refusal of a Free image request was never tried (BILLING-FREE-IMAGE-OFFER-ADMISSION-UNVERIFIED-01); a Free request for a Word file has no current record: the recheck that expected a refusal (R28:free-word-file-refusal, `16bb58ce3b`) was superseded by D-2026-12-07-04, which gives Free Word, Excel, PowerPoint and PDF files, so the open check is that such a request returns the file | none | none | none: page tools not driven | none | none |
| Usage limits | local: usage screen is Upgrade only (S4.39, `e41c8a720b`; the Upgrade-page meter fixes B127 and B139 verified on `16bb58ce3b`); limit notice failed on `e41c8a720b` and passed with the reset time on `c890d13c38` (S10.28) | none | implemented: the screen shows the plan and reset time, no Upgrade (`apps/mobile/app/(app)/settings/cloud-billing.tsx`; open question 14 in `audit/decisions/open-questions.md`) | local, partial: at the Free limit the panel's card is one line with the reset time and Upgrade only; the failed turn's own notice is the server's long text, which also offers an own provider key, shows Retry beside Upgrade, and is partly covered by the card at 420 px (S10.28 chrome, `2a321c7b5f+w8`) | local (2026-12-12): `agi usage` shows a Free account only its plan and Upgrade (S72.18, 2026-12-06, `628f2cbcc9`); the meters row is closed | implemented (`apps/extension-vscode/src/integrations/tierResolver.ts`); VSCODE-FREE-ACCOUNT-STATUS-CREDITS-01 not yet checked |
| Errors | local: the limit refusal and the Upgrade dialog (S10.28, S78.07 on `c890d13c38`); a chat answer to a Free request for a schedule still gives no paid-plan pointer (B128 not fixed, `16bb58ce3b`); B133 expected a Free request for Drive to be told connectors need a paid plan, which D-2026-12-07-04 withdrew, so the open check is that the chat offers Connect inline for a released connector (D-2026-12-07-03) | none | none | local: a locked model opens pricing (S78.19 chrome) | implemented (2026-12-12): the plan refusal and the `--provider ollama` model case are fixed in `340a09e574` and their rows are gone; no run after the fix is recorded | none |
| Security and privacy | tested: trust-page claims (`compliance-claim-honesty.test.ts` web record, 2026-12-01, partial); consent-first analytics built and off (E36); local runs reaching production storage fixed in source by wave 4, runtime acceptance open (DEV-LOCAL-ENV-PRODUCTION-STORAGE-01) | none: no Free-plan security record | none: no Free-plan security record | none: Store identity unproven (blocker 35, EXT-CRX-KEY-MISSING-BLOCKS-CLERK-SYNC-01) | deployed 0.0.1 predates the never-run fixes now on main (blocker 14); the floor is best-effort behind the sandbox (E33); `CLI-NEVER-RUN-FLOOR-SPELLINGS-01` is still open | none of its own; it runs the CLI's checks (blocker 14 applies) |
| Build and release | deployed: `e41c8a720b`, deployed by hand; the deploy workflow is disabled (release report); site says Available now (`apps/web/lib/surface-status.ts`) | implemented: signed and notarized locally (`packaged-acceptance.mjs` desktop record, 2026-11-30, partial); never released (release report); site says Coming soon (2026-12-12) | none: iOS App Review submission in progress in another session, Android refused by Play on 2026-11-26 (release report); site says Coming soon | deployed: Store 0.0.5, uploaded by hand (not re-read 2026-12-12); source is 0.0.6; the tagged pipeline is blocked (blocker 35); site says Available now | deployed: `v-cli-0.0.1` on GitHub Releases (2026-11-21, `release-cli.yml`, blocker 14); main now says Available now under D-2026-12-01-11 (2026-12-12; whether production serves it was not read); the CLI 0.0.11 tag awaits the founder | deployed: Marketplace 0.0.1 Preview, uploaded by hand (source is 0.0.2 on 2026-12-12; the listing was not re-read) (release report; founder action "[VS Code] Signed CLI release"); site says Available now although it installs the CLI |
| Cross-surface consistency | local: receives the Chrome conversation and continues it (S18.28 chrome) | none | none | local (S18.28) | not in scope: developer sessions do not join account history | not in scope, as the CLI |
| Testing and monitoring | tested: unit suites run in CI, which was red or cancelled in 18 of the last 24 main runs on 2026-12-04 and 16 of 24 on 2026-12-12 (3 failed, 13 cancelled; the merge queue is on); no signed-in or Free journey test (release report); Free records by agent on local builds only | none | none | local: agent-driven Free runs (W4, W8) | local: one agent-driven Free run (W4) | none |
| Documentation | scope and gate written (`commercial.md`, `requirements.md` 23.4); no Free help article | none for Free | none for Free | none for Free | none: CLI docs follow its release (D-2026-12-01-11) | none for Free |

What the last three rows do not show per app:

- **Cross-surface consistency.** One record crosses apps: Chrome to web and back (S18.28, pass on a local build). Only the web reads the served-model and usage-limit frames, so other apps can label an answer with a model that did not run it (CLIENTS-SERVED-MODEL-AND-LIMIT-FRAMES-WEB-ONLY-01). Free's missing Cloud in the CLI and VS Code is a plan difference that `audit/ledger/feature-surface-map.json` does not record. Usage screens differ: Upgrade only on the web, plan and reset on mobile, meters in the CLI.
- **Testing and monitoring.** No Free journey runs in CI or on a schedule; every Free record above was driven by hand or by an agent on a local build. No outside uptime monitor, no pager and no production error-tracking key exist (blockers 31 and 32; founder action F12); the founder approved free Sentry, Better Stack and PostHog accounts on 2026-12-04 and their keys are not yet set. A tripped Free stop alerts only through a configured channel (BILLING-FREE-STOP-ALERT-RETRY-WINDOW-01). The production database stays on Neon's free plan by founder choice, an accepted risk.
- **Documentation.** Scope and gate written 2026-12-04 (`commercial.md`, `requirements.md` 23.4). No help article explains Free per app yet; its text is with the support owner. The CLI's documentation follows its release (D-2026-12-01-11).

## What a Free user can hit today

In plain words, with the row that tracks each. "On this branch" means fixed in source and not yet deployed on 2026-12-04; the web fixes of wave 3 were merged and production was deployed on 2026-12-06, 2026-12-07 and 2026-12-09, so they may be live now, but the served commit was not read on 2026-12-12.

| What happens | Where | Tracked by |
| --- | --- | --- |
| At the Free limit the web message says only "Upgrade to continue", without when usage resets. Fixed on this branch. | Web (production) | S10.28 |
| Pressing Enter just after turning on web search can drop the message with no notice. Fixed on this branch. | Web (production) | S34.07 |
| The Deep Research row is greyed out with its reason only on hover. Fixed on this branch. | Web (production) | S78.07 |
| A few accounts using Free heavily can pause Free for everyone until the next day, because Free shares one emergency daily stop. Migration 0463, applied in production by 2026-12-05, narrows this but does not close it. | All Cloud apps | BILLING-FREE-SHARED-STOP-MULTI-ACCOUNT-01 |
| Free requests queue on one counter, so Free throughput is capped well below the scale target. | All Cloud apps | BILLING-FREE-DAY-COUNTER-SERIALISES-01 |
| The published CLI 0.0.1 predates the never-run fixes on main; destructive-command matching is best-effort outside the sandbox. (The Free usage meters, the 403 on a Cloud request and the ollama model case were fixed and their rows closed; checked 2026-12-12.) | CLI, VS Code | blocker 14, CLI-NEVER-RUN-FLOOR-SPELLINGS-01 |
| Signing in to the Store build of the Chrome extension has never been seen to work. | Chrome | EXT-CRX-KEY-MISSING-BLOCKS-CLERK-SYNC-01 |
| At the Free limit, the Chrome panel's notice on the failed turn shows the server's long text, which offers an own provider key Chrome does not have, plus a Retry button; the card above it is right. | Chrome | S10.28 (chrome, partial) |
| Logging out of the Chrome extension while a second extension page was open ended on "Couldn't check your Cloud access" instead of Sign in. Fixed on this branch; not checked on the Store build. | Chrome | S86.09 (chrome) |
| An answer outside the web can be labelled with a model that did not run it. | Desktop, Mobile, Chrome, VS Code, CLI | CLIENTS-SERVED-MODEL-AND-LIMIT-FRAMES-WEB-ONLY-01 |
| The mobile Library shows storage and download meters to Free. | Mobile | MOBILE-FREE-LIBRARY-QUOTA-UX-01 |
| Uploads get basic checks only; nothing scans them for malware. | All Cloud apps | D-2026-12-01-10 |
| The Desktop app and the mobile apps cannot be downloaded yet. | Desktop, Mobile | Build and release row above |

Also open behind the scenes, with no visible symptom yet: a server-side refusal of Free image requests was never exercised (BILLING-FREE-IMAGE-OFFER-ADMISSION-UNVERIFIED-01); whether ordinary use trips the shared stop was never measured (BILLING-FREE-STOP-ORGANIC-TRIP-UNVERIFIED-01).

## Next checks, in order

1. Web on the released build once wave 3 is deployed: sign-up, memory on and off, the sixth project, the daily upload and search counts, a direct Free image request to the server.
2. Desktop and VS Code: one Free sign-in and one turn each (Cloud chat on Desktop; a Local turn in VS Code).
3. Mobile: one Free Cloud turn after sign-in on a device build.
4. CLI: one Local and one own-key turn, then the same on a release that carries the never-run fix.
5. Chrome: the Store build's sign-in with production Clerk, and the toolbar button opening the docked panel.

Record each with `pnpm evidence:record` and the plan `free`, then update the cell here.
