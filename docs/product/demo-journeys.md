# Demo journeys

Status: Current
Owner: Product
Last updated: 2026-11-30

The journeys we show to influencers, reviewers, investors and buyers (D-2026-11-28-33, CAP-095).
Each is built only from capabilities a person has already seen working on the web app
(`knowledge-base/70-qa/results/web/coverage.md`, rows cited below), and each
recording is evidence: record it with `pnpm evidence:record` (method `runtime`) so it is reused, not
re-shot, until the code, model entry or prompt under it changes. Nothing in a demo is staged: no
canned answers, no faked progress, no edited timings. A step that fails during a recording is
fixed in the product, not cut from the video.

## Common setup

- App: the compiled local web build on `http://localhost:3000` with the local database and seeded
  accounts (`docs/development/local-test-accounts.md`); use the Max 20x account for paid journeys
  so a usage window never interrupts a take, and a fresh chat per take.
- Models: one GPT model and one Claude model from the picker, named on screen by the picker itself
  (family slots in `packages/ai/model-registry/catalog/model-families.json`); never type a model
  name into the prompt.
- Data: only synthetic fixtures (as described in `knowledge-base/70-qa/setup/`) or files generated
  in the take. No real names, emails or customer data.
- Capture: 1440 by 900, light theme, then one 390-wide pass for mobile web; screen video plus a
  still of the settled answer, kept in the local capture folder (`~/.cache/agi-audit/demo-captures/<date>`),
  never in the repository. The leader's take of the same prompt is captured beside ours for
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
BYOK journeys follow when the desktop and mobile apps are verified (D-2026-11-28-36).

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

## Not yet demo-ready

- Deep Research (row 45) works but the local stack has no search provider, so its sources are
  thin; demo it only with a configured search provider.
- Work tasks (row 27): the sandbox holds its whole planned run up front and can refuse a small
  task near the end of a usage window.
- Connectors, Cloud code and voice (rows 29 to 31) are blocked locally.

## Recordings

| Journey | Last recorded                      | Build                                                   | Evidence                                                                                                                                                 |
| ------- | ---------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| J1      | 2026-11-28 (Claude and GPT models) | main working tree on 82e1eb720b                         | S22.19 records (both models): plan card leads, grouped by day; Claude model 24 s, GPT model 38 s; earlier S22.12 and S108.33 records on the qa-web build |
| J2      | 2026-11-28 (GPT model)             | main working tree on 8c944dbac4 plus this round's fixes | S29.39, S25.08 records: workbook 59 s, deck 110 s with two approvals, Word file 33 s; files survive reload; three earlier takes failed and were fixed    |
| J3      | 2026-11-28 (Claude model)          | main working tree on 8c944dbac4 plus this round's fixes | S22.31, S22.32, S22.08 records: about 22 s per step; the quiz follow-up still disowns the quiz                                                           |
| J4      | 2026-11-28 (GPT model)             | main working tree on 8c944dbac4 plus this round's fixes | S4.10, S4.09, S85.05, S39.04 records: project answer 79 s with three approvals; memory recalled in a new chat                                            |
| J5      | 2026-11-28 (Claude model)          | main working tree on 8c944dbac4 plus this round's fixes | S76.14, S76.15 records: poster 27 s, edit 33 s, versions 2/2 to 1/2 survive reload                                                                       |
| J6      | 2026-11-28 (GPT model)             | main working tree on 8c944dbac4 plus this round's fixes | S41.01, S39.28, S41.02 records: absent from Recents, memory and the database after reload                                                                |
