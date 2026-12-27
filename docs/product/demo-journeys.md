# Demo journeys

Status: Current
Owner: Product
Last updated: 2026-12-26

The journeys we show to influencers, reviewers, investors and buyers (D-2026-11-28-33, CAP-095),
and, under Persona journeys, the end-to-end path each user segment of `requirements.md` section 5
takes from sign-up to first value to upgrade or return. The demo journeys J1 to J6 are built only
from capabilities a person has already seen working on the web app
(`knowledge-base/70-qa/results/web/coverage.md`, rows cited below), and each
recording is evidence: record it with `pnpm evidence:record` (method `runtime`) so it is reused, not
re-shot, until the code, model entry or prompt under it changes. Nothing in a demo is staged: no
canned answers, no faked progress, no edited timings. A step that fails during a recording is
fixed in the product, not cut from the video. Which feature may be shown today, per plan and
surface, is the claims ledger `docs/marketing/demo-readiness.md`. The page was read on 2026-12-05;
on 2026-12-26 its records, plan statements and line references were checked again and corrected, and
nothing was re-recorded. The website, the login and the Chrome start screen changed after every
recording (pull requests 737 and 742).

## Common setup

- App: the compiled local web build on `http://localhost:3000` with the local database and seeded
  accounts (`docs/development/local-test-accounts.md`); use the seeded `ultra` account (plan id
  `ultra`, label Ultra, `packages/contracts/types/src/billing-catalog.ts`) for paid
  journeys so a usage window never interrupts a take, the seeded `free` account for Free takes, and
  a fresh chat per take.
- Models: one GPT model and one Claude model from the picker, named on screen by the picker itself
  (family slots in `packages/ai/model-registry/catalog/model-families.json`); never type a model
  name into the prompt.
- Data: only synthetic fixtures (as described in `knowledge-base/70-qa/setup/`) or files generated
  in the take. No real names, emails or customer data.
- Capture: 1440 by 900, light theme, then one 390-wide pass for mobile web; screen video plus a
  still of the settled answer, kept in a capture folder outside the repository. The leader's take of the same prompt is captured beside ours for
  internal comparison only and never published.
- Pass bar for every journey: first token visible in under 3 s; no console error or raw error
  text; the settled answer matches or beats the leader's on content, layout and finish; reload
  shows the same transcript; Stop and Try again behave.

## J1 Everyday answers that look finished

Audience: anyone switching from ChatGPT or Claude. Verified rows 5, 11, 49 to 51.

1. "Plan a three-day trip to Lisbon in mid-December: weather, a day-by-day plan with sources, and
   what 500 US dollars is in euros."
2. Follow up: "Make day two rainy-day friendly."
3. Switch the model in the picker and ask "Summarise the plan in five bullets."

Expect: a weather card with an hourly strip, a currency table, cited sources that open the page
the model read, and the second model continuing the same thread with its name on the reply.

## J2 Work files you can open

Audience: professionals and teams. Verified rows 16, 17, 50, 51.

1. "Build a monthly household budget workbook: income, eight expense lines, totals with formulas,
   and a chart."
2. "Turn it into a five-slide deck for a family meeting."
3. "Write a one-page Word summary of the budget."

Expect: the workbook drawn in the panel with working formulas, slides at panel width with Present,
and a Word file that downloads and opens. Depends on the office template variable named in row 17.

## J3 See it, don't just read it

Audience: technology influencers. Verified rows 14, 43, 49, 50.

1. "Explain how DNS resolution works as a flowchart, then as a mind map."
2. "Make a small interactive quiz app with five questions about it."
3. "Chart the typical latency of each step as a bar chart."

Expect: flowchart and mind map fitted to the column, a working quiz in the artifact panel with
preview and source, and a chart drawn as part of the answer.

## J4 Your context, kept

Audience: people who live in one assistant. Verified rows 25, 26, 36.

1. Create a project "Garden plan" with an instruction ("answer as a concise UK gardener") and a
   synthetic PDF of the garden layout.
2. Ask "What should I plant along the north wall?" inside the project.
3. Save a preference to memory from chat, open a new chat and ask something that needs it.

Expect: the answer uses both the instruction and the PDF, and the new chat recalls the memory.

## J5 Images that iterate

Audience: creators. Verified row 13.

1. "Generate a minimalist poster for a jazz night in Lisbon."
2. "Make it night-time and add a tram." Then step back to the first version.

Expect: generation, an edit as a new version, and version navigation that survives reload.

## J6 Private when you want it

Audience: privacy-minded buyers and business leads. Verified row 44.

1. Start a temporary chat from the + menu and ask a sensitive-sounding question.
2. Show that it is absent from Recents and memory after reload.

Expect: the temporary chat never appears in history and the notice fits on one line. Local and
own-key demo journeys follow when the desktop and mobile apps are verified (D-2026-11-28-36); their
steps and current evidence are in Persona journeys, P1 and P2.

## Gaps found in recordings

- J1: the day-plan card (ledger S22.19) now leads the answer on both models, grouped by day, ahead
  of any weather, currency or photo cards, and it is drawn without a places key (no address, map
  or route). In the recorded GPT run the model did not fetch the weather, so that run has no
  weather card. Still open: utility cards sit above the prose rather than beside the paragraph
  that uses them, and GPT retells the days in prose under the card.
- J1: a reply keeps at most four cards. When it is full, a new card replaces the newest card of
  lower priority (plan, then weather or currency, then photo strips), but the model is still told
  a dropped card is shown (known flaw WEB-CAPPED-CARD-STILL-DESCRIBED-01).
- J1: three J1 turns filled the Premium test account's five-hour window (month at 2.65%); check
  whether that allowance is intended before a Premium demo.
- J1: the favicon proxy answers 404 for a cited site without an icon, which logs a console error;
  it should answer with a neutral icon. The fix is in the qa-web lane's work, not yet on main.

- J2: fixed in the product during the takes: "a one-page Word summary" now offers the Word tool,
  so the file is a .docx and not chat text (seen working); and a run that spends its last tool
  step now answers instead of ending on "Agent stopped after reaching the 10-step execution limit"
  (tested, not yet seen working: the passing take finished in six steps). Still open: the deck
  step asks for two approvals (after a page render, which counts as untrusted content, the code
  run needs approval while a private source is reachable), and the workbook's input cells start
  blank, so its totals and chart are empty; ChatGPT fills sample values. One take lost its
  sandbox mid-turn.
- J3: fixed in the product: a mind map drawn while the answer streamed could stay blank until a
  reload; seen drawing live in takes 2 and 3, while the last take's model wrote its mind map as a
  plain text tree. The reply after the quiz said the quiz was never made, because earlier tool
  calls never reached the model; they now do, not yet retaken. Still open: the chart drops one long
  axis label, and a wide mind map clips at the right edge. The quiz is an inline card, not an app in the artifact panel.
- J4: the project answer used both the instruction and the PDF, but needed three approval clicks
  for one gardening question: two web searches and an image search each asked first with the
  project PDF in context (the injection gate). Persistent memory starts off for a new account, so step 3 begins in Settings; ChatGPT
  starts with memory on.
- J5: a chat follow-up ("make it night-time and add a tram") makes a separate image; versions and
  Previous version exist only through the card's New version, so the take uses that.
- J6: passes; the temporary chat header also shows a Personalized pill.
- J2 to J6 each ran on one model, at 1440 wide only. The pass bar's 390-wide pass, Stop and Try
  again, first-token timing and the leaders' takes were not done this round. J2, J4, J5 and J6 ran
  on the build with the Word and step-limit fixes; J3's later takes added the Mermaid fix.

## Persona journeys

One journey per user segment of `docs/product/requirements.md` section 5 (5.1 to 5.3), across the
surfaces that segment uses: sign-up, first value, return, and the upgrade path. Each step carries
the web workflow it maps to in `docs/product/experience-contract.md` section 16.1 (the W01 to W26 table;
for a step on another surface, the nearest web workflow, since no other surface has such a list)
and the highest evidence level it has reached, read on 2026-12-05 from
`audit/ledger/verification-records.jsonl` (cited `record id, surface, outcome, date`) and
`knowledge-base/70-qa/`. Levels: **none** (no record), **implemented** (code at its
owner, never run), **tested** (automated only), **partial (local)** (part of the step seen on a
local build), **seen working (local)** (a local-build runtime pass), **QA record only** (a manual
pass in `knowledge-base/70-qa/results/web/coverage.md` with no ledger record), **deployed** (public
build, says nothing about whether the step works). The 2026-12-05 Mobile records (S3.01, S17.02,
S5.10, S10.28) ran on the iOS simulator with a development build, the app's own handlers fired by
the driver and no hardware tap or keyboard (their limits); the wave-8 Chrome records of 2026-12-05 loaded
the extension unpacked and drove the panel page in a tab, not the docked side panel (S74.03 chrome partial;
`knowledge-base/30-surfaces/chrome.md`, Wave-8 Free journey). No step of any journey has been seen working in
production: every runtime record below ran on a local build, as the Free checks required
(`knowledge-base/70-qa/start-here/free-launch-readiness.md`, Levels). These journeys are the target
path, not a demo script; a step below "seen working (local)" is not shown in a demo.

The upgrade step is the same for every segment today: the web Upgrade dialog shows the paid plans
and ends at the waitlist, and nothing is sold before 2027-01-01 (`docs/product/commercial.md`,
Bootstrap Rule and Free On Each Surface). Mobile sells nothing in the app (same section).

### P1 Privacy-conscious switcher (5.1)

Wants to run locally, know where data goes, choose the provider and keep a familiar chat. Uses
Web, Mobile, Desktop and the Chrome panel; the Chrome step is P3 step 8, which ran on a Free
account.

| #   | Step                                                         | Surfaces             | Contract | Evidence level                                                       | Source                                                                                                                                                                                                                                                                                    |
| --- | ------------------------------------------------------------ | -------------------- | -------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Lands on the public site and sees which apps are available   | Web                  | W25      | implemented                                                          | `apps/web/lib/surface-status.ts` (Desktop and Mobile say Coming soon); S2.01 web pass 2026-12-05 covers only the home hero and cookie banner, not the labels                                                                                                                              |
| 2   | Chats on the phone with an on-device model, no account       | Mobile               | W02      | implemented; layout only seen                                        | S5.37 mobile pass 2026-12-04 (Local mode layout, simulator); no on-device answer recorded; Local is the default mode (`knowledge-base/30-surfaces/mobile.md`, Modes: Local, own key, Cloud)                                                                                               |
| 3   | Creates an account                                           | Web                  | W01      | none                                                                 | The sign-up form and email code were never seen (`free-launch-readiness.md`, Register row); sign-in by test ticket only (S81.02 web pass 2026-12-04)                                                                                                                                      |
| 4   | Signs in on the phone and turns Cloud on after consent       | Mobile               | W01      | seen working (local, simulator, driven handlers)                     | S3.01 mobile pass 2026-12-05; Cloud is admitted only with provider-sharing consent (`mobile.md`, Modes, Switch rule)                                                                                                                                                                      |
| 5   | Gets a first Cloud answer on Free                            | Web, Mobile, Desktop | W02, W03 | seen working (local) on a hand-picked model; Mobile on the simulator | S17.02 web pass 2026-12-04; S17.02 desktop pass 2026-12-05; S17.02 mobile passed on the iOS simulator on 2026-12-05 and is partial since 2026-12-13 (sending on Android was inconclusive); Free Auto, the default, was never driven (`docs/marketing/demo-readiness.md`, Free entry gate) |
| 6   | Checks where data goes: a temporary chat and the trust pages | Web                  | W19      | seen working (local) on a paid plan only; trust pages tested         | S41.01 web pass 2026-11-28 (paid, predates later code); `compliance-claim-honesty.test.ts` web record 2026-12-01, partial                                                                                                                                                                 |
| 7   | Comes back: the chat is still there after reload or relaunch | Web, Mobile, Desktop | W02, W07 | seen working (local); Mobile on the simulator                        | S5.10 web pass 2026-12-04; S5.10 desktop pass 2026-12-06 and mobile pass 2026-12-13                                                                                                                                                                                                       |
| 8   | Reaches the Free limit and sees when usage resets            | Web, Mobile, Desktop | W20      | seen working (local); Mobile on the simulator                        | S10.28 web pass 2026-12-05 (one line with the reset time, Upgrade only); S10.28 mobile and desktop pass 2026-12-05; the mobile usage screen shows no Upgrade (open question 14)                                                                                                           |
| 9   | Upgrades                                                     | Web                  | W20      | seen working (local) up to the waitlist                              | S10.30 web pass 2026-12-05 (Premium and Max in words, join actions on screen); no purchase path is open                                                                                                                                                                                   |

Missing for this segment: an own-key or Local turn on Desktop or Web (Web has neither,
`commercial.md:95`), a Local-to-own-key fork (blocker 30), and any released Mobile or Desktop build.

### P2 Developer (5.2)

Wants local project context in the terminal and editor, own keys and local models, and no silent
cloud routing. Uses the CLI, VS Code and Desktop AGI Code. Free gets Local and own key there; Cloud
turns need Premium or above (`commercial.md`, Free On Each Surface; whether that holds is question 18 in
`audit/decisions/open-questions.md`).

| #   | Step                                                          | Surfaces              | Contract | Evidence level                                                                            | Source                                                                                                                                                                                                                                                                                                                        |
| --- | ------------------------------------------------------------- | --------------------- | -------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Installs the CLI                                              | CLI                   | W25      | deployed (0.0.1); not safe to announce                                                    | `v-cli-0.0.1` on GitHub Releases, 2026-11-21, without the never-run fix (blocker 14); 0.0.11 not yet published (`knowledge-base/30-surfaces/cli.md`, Not done or not verified)                                                                                                                                                |
| 2   | Signs in with the device flow                                 | CLI                   | W01      | seen working (local)                                                                      | S72.10 cli pass 2026-12-05 (release build 0.0.11)                                                                                                                                                                                                                                                                             |
| 3   | Runs a turn on an own provider key                            | CLI                   | W03      | seen working (local)                                                                      | S15.28 cli pass 2026-12-05                                                                                                                                                                                                                                                                                                    |
| 4   | Runs a turn on a local model                                  | CLI                   | W03      | partial (local)                                                                           | S78.24 cli partial 2026-12-05: with no local runtime installed it stops and sends nothing; no ledger record of a turn on a real local runtime                                                                                                                                                                                 |
| 5   | Asks for Cloud on Free and is refused before anything is sent | CLI                   | W03, W20 | seen working (local)                                                                      | S78.19 cli pass 2026-12-05                                                                                                                                                                                                                                                                                                    |
| 6   | A risky command asks first                                    | CLI                   | W16      | partial (local)                                                                           | S59.08 cli partial 2026-12-05 (scripted model, two of three modes)                                                                                                                                                                                                                                                            |
| 7   | Signs in from VS Code and runs an own-key and a local turn    | VS Code               | W01, W03 | deployed (Marketplace 0.0.1 Preview); sign-in seen working (local); turns partial (local) | S3.01 vscode pass 2026-12-25 (packaged 0.0.2 VSIX); S15.28 vscode partial (key passed through the environment, not the product); S109.22 vscode partial (not-running state only); a Local chat on Marketplace 0.0.1 on 2026-11-30 is reported in `knowledge-base/30-surfaces/vscode.md` (opening table) with no ledger record |
| 8   | Opens AGI Code in Desktop on a local model or own key         | Desktop               | W18      | tested (fixture model responses)                                                          | `native-acceptance.mjs` desktop records 2026-11-30; Desktop never released (blocker 38)                                                                                                                                                                                                                                       |
| 9   | Picks up a CLI session in Desktop or VS Code                  | CLI, Desktop, VS Code | W02      | implemented                                                                               | `audit/flows/cross-product-flows.md` (shared local session store); no record                                                                                                                                                                                                                                                  |
| 10  | Checks usage and upgrades for Cloud turns                     | CLI, VS Code, Web     | W20      | partial (local)                                                                           | S72.18 cli pass 2026-12-06 (the Free usage screen shows the plan and Upgrade only); S78.19 vscode partial 2026-12-05 (the picker names Premium; the sidebar refusal itself names no plan); purchase through the web waitlist only                                                                                             |

### P3 Power user and team (5.3)

Wants office files, images, Deep Research, projects, memory, shared work, connectors, billing,
usage limits, admin controls, retention and export or deletion (`requirements.md` 5.3). Uses Web first, then Chrome, Desktop and Mobile. Team acquisition is
waitlist-gated like every paid plan (`commercial.md`, Launch Posture).

| #   | Step                                                               | Surfaces    | Contract | Evidence level                                                        | Source                                                                                                                                                                                                                                      |
| --- | ------------------------------------------------------------------ | ----------- | -------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Creates an account                                                 | Web         | W01      | none                                                                  | As P1 step 3                                                                                                                                                                                                                                |
| 2   | Creates a project and asks in it                                   | Web         | W05      | seen working (local)                                                  | S4.08 web pass 2026-12-04 (Free, no instruction or file)                                                                                                                                                                                    |
| 3   | Adds an instruction and a file and gets an answer that uses both   | Web         | W04, W05 | seen working (local): upload on Free, instruction plus file paid only | S14.01 web pass 2026-12-04 (Free upload); S4.10, S4.09 web pass 2026-11-28 (paid, predate later code)                                                                                                                                       |
| 4   | Saves a preference to memory and a new chat recalls it             | Web         | W06      | seen working (local) on a paid plan only                              | S85.05, S39.04 web pass 2026-11-28; S39.11 web pass 2026-11-30; no Free record; memory starts off for a new account                                                                                                                         |
| 5   | Builds a workbook, deck and Word file that open and survive reload | Web         | W09, W11 | seen working (local) on a paid plan only                              | S29.39, S25.08 web pass 2026-11-28 (Max plan, J2; predate later code); no Free record                                                                                                                                                       |
| 6   | Generates an image and edits it                                    | Web         | W12      | seen working (local) on a paid plan only                              | S76.14, S76.15 web pass 2026-11-28 (Max plan, J5; predate later code); not on Free; demo waits on approved image spend                                                                                                                      |
| 7   | Runs Deep Research                                                 | Web         | W08      | QA record only, paid                                                  | Coverage row 45, 2026-11-25 (Team owner; the local stack had no search provider); not on Free                                                                                                                                               |
| 8   | Continues the same conversation from the Chrome side panel         | Chrome, Web | W02      | seen working (local, unpacked, panel page in a tab)                   | S18.28 chrome pass 2026-12-05; sign-in on the Store build never seen (blocker 35)                                                                                                                                                           |
| 9   | Connects a work app                                                | Web         | W14      | none (blocked locally)                                                | Coverage row 29 (OAuth connect needs HTTPS locally); Free includes released connectors (`BILLING_PLAN_CAPABILITY_TIERS`)                                                                                                                    |
| 10  | Publishes an artifact for colleagues                               | Web         | W10      | QA record only, paid                                                  | Coverage row 33, 2026-11-25 (Publish makes an artifact public in one click without a confirmation)                                                                                                                                          |
| 11  | Reviews usage and billing                                          | Web         | W20      | seen working (local) on Free; paid QA record only                     | S4.39 web pass 2026-12-04 (Free: Upgrade only); coverage row 40, 2026-11-25 (paid, no purchase path)                                                                                                                                        |
| 12  | Upgrades to a team plan and sets workspace policy                  | Web         | W22      | QA record only (read-only)                                            | Coverage row 41, 2026-11-25: console opened read-only; on 2026-11-25 a first policy save would have turned Cloud off; the code now starts from a policy that restricts nothing (D-2026-12-09-02), not seen in a running app; no invite seen |
| 13  | Exports data or deletes the account                                | Web         | W21      | none                                                                  | No ledger record (searched 2026-12-05)                                                                                                                                                                                                      |

## Not yet demo-ready

Read against `audit/blockers/` on 2026-12-05.

- **Every J1 to J6 recording is stale or unchecked.** All predate later web code; S22.19 and the J3
  records have later commits on their declared dependencies, and the rest were not checked
  (`docs/marketing/demo-readiness.md`, Stale records). Run `pnpm evidence:affected` and take a fresh
  record before reusing any of them.
- **The Free entry.** Sign-up has never been seen, and Free Auto, the default selection, has never
  been driven; no Free record is from production (`demo-readiness.md`, Free entry gate).
- **Desktop** has never been released; its Free journey was seen only in the unpackaged shell
  (blocker 38).
- **Mobile** is Coming soon (`surface-status.ts`): no store build has been run, no on-device
  answer is recorded, and the Play listing has no Android screenshot (blocker 36).
- **Chrome**: the Store build's sign-in has never been seen, and the tagged publish is held by the
  Google sign-in binding and the store's broad-host warning (blocker 35).
- **CLI and VS Code**: the published CLI 0.0.1 lacks the never-run fix and should not be announced;
  VS Code installs that CLI (blocker 14). No ledger record holds a turn on a real local runtime; a
  Local chat on VS Code Marketplace 0.0.1 on 2026-11-30 is reported only in
  `knowledge-base/30-surfaces/vscode.md` (opening table), without a record.
- **Product gaps** still open from the definition's P0 list, among them the Local-to-own-key fork,
  connectors with OAuth and custom MCP, and UI verification on all six surfaces (blocker 30).
- **Deep Research** (row 45) works but the local stack has no search provider, so its sources are
  thin; demo it only with a configured search provider. Not on Free.
- **Work tasks** (row 27): the sandbox holds its whole planned run up front and can refuse a small
  task near the end of a usage window.
- **Connectors, Cloud code and voice** (rows 29 to 31) are blocked locally; voice has never run
  with a real microphone (S48.02 web partial).
- **Images** (J5) wait on approved image spend and are not on Free (`demo-readiness.md`).
- **Live production demos**: backup and restore, incident response, rollback, business continuity
  and breach response each have open gaps (blockers 31 to 34 and 37), so no demo runs against
  production.

## Recordings

| Journey | Last recorded                      | Build                               | Evidence                                                                                                                                                 |
| ------- | ---------------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| J1      | 2026-11-28 (Claude and GPT models) | Local build                         | S22.19 records (both models): plan card leads, grouped by day; Claude model 24 s, GPT model 38 s; earlier S22.12 and S108.33 records on the qa-web build |
| J2      | 2026-11-28 (GPT model)             | Local build with that round's fixes | S29.39, S25.08 records: workbook 59 s, deck 110 s with two approvals, Word file 33 s; files survive reload; three earlier takes failed and were fixed    |
| J3      | 2026-11-28 (Claude model)          | Local build with that round's fixes | S22.31, S22.32, S22.08 records: about 22 s per step; the quiz follow-up still disowns the quiz                                                           |
| J4      | 2026-11-28 (GPT model)             | Local build with that round's fixes | S4.10, S4.09, S85.05, S39.04 records: project answer 79 s with three approvals; memory recalled in a new chat                                            |
| J5      | 2026-11-28 (Claude model)          | Local build with that round's fixes | S76.14, S76.15 records: poster 27 s, edit 33 s, versions 2/2 to 1/2 survive reload                                                                       |
| J6      | 2026-11-28 (GPT model)             | Local build with that round's fixes | S41.01, S39.28, S41.02 records: absent from Recents, memory and the database after reload                                                                |
