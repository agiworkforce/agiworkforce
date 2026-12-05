# Video briefs and formats

Status: Current
Owner: Product marketing
Last updated: 2026-12-05

Eight candidate briefs for the strongest features with evidence, and the formats they feed. None
passes the claims gate in [README.md](README.md) today: the Free briefs wait on the Free entry gate
and the paid briefs on fresh records ([demo-readiness.md](demo-readiness.md), Stale records); each
brief names its own gate. Readiness and environment are in [demo-readiness.md](demo-readiness.md);
the journeys J1 to J6 and their pass bar are owned by `docs/product/demo-journeys.md`. Every take
is recorded unedited on the seeded accounts, and each accepted take is recorded as evidence with
`pnpm evidence:record` (method `runtime`) by the wave's register writer.

Common to every brief:

- **Brand in narration:** the company site name from
  `packages/contracts/types/src/product-names.ts` (`COMPANY_SITE_NAME`); product names from
  `PRODUCT_NAMES` at production time.
- **Model:** picked in the picker on screen, never typed or spoken by name. Anthropic models until
  the founder allows OpenAI spend.
- **Accounts:** `free` for Free briefs, `ultra` for paid briefs (the plan the records ran on).
- **Call to action:** Free briefs: "Try it free on the web", published only after the Free entry
  gate in [demo-readiness.md](demo-readiness.md) passes. Paid briefs: a short paraphrase of
  `POSITIONING.cloudInvite` (`apps/web/lib/marketing-constants.ts:45-46`), such as "Paid plans
  start from the pricing page, where you can join the upgrade waitlist". This is a paraphrase, not
  the constant's text; on-screen text that quotes the product uses the constant's own wording.
  No launch date, no price spoken; prices are read from the pricing page at the time of the cut.
- **Expected result** is what the cited record saw. A take that does not reach it is a defect for
  the owning engineer, not an edit.

## V1 Ask anything, keep everything (Free)

- **Objective:** show a Free account getting a full answer and finding it again.
- **Audience:** people who have never paid for an assistant.
- **Problem and frustration:** answers vanish when a tab closes, or sit behind a paywall.
- **Scenario:** a Free account asks a practical question, reloads, opens a fresh tab.
- **Required state:** `free` seeded account, signed in, synthetic display name, empty Recents.
- **Sequence and shots:** (1) home composer, wide; (2) open the picker, pick a model, close-up on
  the picker label; (3) type "Explain compound interest with a worked example: 1,000 dollars at 5
  percent a year for 10 years, shown as a table."; (4) answer streams, hold on the settled answer;
  (5) reload, same transcript; (6) new tab, same chat from Recents.
- **Expected result:** the answer streams and settles, and survives reload and a fresh tab
  (S17.02, S5.10, on a hand-picked model).
- **Gate:** the Free entry gate (a first turn on the default selection on the released build).
  Once it has passed, this take may still pick a model on screen.
- **Narration:** "Ask in plain words, and pick from the models your plan includes. The answer is
  saved to your history, so it is still here after a reload, and in a new tab."
- **Hook:** "A free account. A real answer. Still there after a reload."
- **Call to action:** try it free on the web.

## V2 Ask your PDF (Free)

- **Objective:** show a file answered from its contents.
- **Audience:** students and office workers.
- **Problem and frustration:** hunting through a document for one fact.
- **Scenario:** upload the synthetic route brief and ask for two facts in it.
- **Required state:** `free` account; loopback storage set (demo-readiness, Storage);
  `knowledge-base/70-qa/results/basics/fixtures/route-brief.pdf`.
- **Sequence and shots:** (1) attach the PDF, chip visible; (2) ask "Which station and parcel code
  does this brief name?"; (3) settled answer, close-up on the two facts.
- **Expected result:** the answer names the station and the parcel code from the PDF (S14.01).
- **Narration:** "Drop in a PDF and ask. The answer comes from what the file says."
- **Hook:** "Stop scrolling a PDF for one line."
- **Call to action:** try it free on the web. Do not mention an upload count.

## V3 Projects keep your context (Free cut, paid long cut)

- **Objective:** show work grouped in a project, and a project answer that uses its instruction and
  file.
- **Audience:** people who return to the same topic every week.
- **Problem and frustration:** repeating the same background in every new chat.
- **Scenario:** Free cut: create a project, chat inside it (S4.08). Paid long cut: J4 steps 1 and 2
  (S4.10, S4.09) on an Anthropic model.
- **Required state:** `free` account for the Free cut; `ultra` account, loopback storage and the
  synthetic garden PDF for the long cut (fixture gap in demo-readiness). The long cut's records
  ran on an OpenAI model only, so it needs a new take on an Anthropic model.
- **Free cut shots:** (1) New project, name it; (2) ask a question inside it; (3) the chat listed
  under the project. Expected: the project is created and answers (S4.08). No instruction or file.
- **Long cut shots:** (1) New project with the J4 instruction; (2) add the PDF; (3) ask the J4
  question; (4) approval cards shown and approved on screen, uncut; (5) settled answer with the
  PDF citation. Expected: the answer follows the instruction and cites the PDF, after three
  approvals (S4.10, S4.09).
- **Narration, Free cut:** "Keep a topic's chats together in a project."
- **Narration, long cut:** "Give a project instructions and files, and its chats use them. When a
  private file is in play, searching the web asks you first."
- **Hook:** "Explain it once."
- **Call to action:** Free cut, try it free; long cut, paid plans with the waitlist.

## V4 Temporary chat: not saved to your history, search or memory

- **Objective:** show a temporary chat that is not kept.
- **Audience:** privacy-minded people and business leads.
- **Problem and frustration:** not wanting a sensitive question in history or memory.
- **Scenario:** J6 as written.
- **Required state:** `ultra` account; a Free take first if the video says Free. Its records ran on
  an OpenAI model only, so the take uses an Anthropic model.
- **Sequence and shots:** (1) + menu, Temporary chat; (2) the one-line notice, close-up; (3) ask;
  (4) answer; (5) reload, the chat is not in Recents.
- **Expected result:** absent from Recents after reload and no memory saved (S41.01, S39.28,
  S41.02). The header shows a Personalized pill in temporary mode and whether temporary chats use
  memory is undecided (S41.01 limitations), so nothing claims more than the notice.
- **Narration:** "Turn on a temporary chat. It is not saved to your history, search or memory."
  (the notice as S41.01 recorded it: "Temporary chat, Not saved to your history, search or
  memory").
- **Hook:** "Some questions should not stay."
- **Call to action:** by plan of the take.

## V5 A trip plan you can use (J1, paid)

- **Objective:** show an answer built of cards, not only text.
- **Audience:** people switching from another assistant.
- **Problem and frustration:** a wall of text when a plan is wanted.
- **Scenario:** J1 steps 1 and 2 on an Anthropic model.
- **Required state:** `ultra` account, Anthropic model; no places key, so no map is promised.
- **Sequence and shots:** (1) the J1 prompt; (2) day-plan card leads, grouped by day; (3) weather
  and currency cards if the model fetched them; (4) a cited source opened; (5) the follow-up.
- **Expected result:** set by a fresh record before the take. S22.19 and S22.12 (2026-11-28) saw
  the day-plan card first and cited sources, but the card has changed since (it now shows "Stops
  not checked against live place data."), so those records are stale. A weather card is not
  promised in narration, because one run did not fetch weather.
- **Narration:** "Ask for a plan and get one: days, stops and sources you can open."
- **Hook:** "Three days in Lisbon, planned in one message."
- **Call to action:** paid plans with the waitlist.

## V6 See it explained (J3, paid)

- **Objective:** show diagrams, a quiz card and a chart drawn in the answer.
- **Audience:** learners and technology creators.
- **Problem and frustration:** abstract explanations with no picture.
- **Scenario:** J3 steps 1 to 3; the take ends after the chart. The follow-up about the quiz failed
  in the records (WEB-HISTORY-DROPS-TOOL-CALLS-01); the defect was fixed in code on 2026-11-30 but
  has not been re-seen in J3, so the follow-up stays out until a new record shows it working.
- **Gate:** a fresh J3 record on the current build; the records' dependencies changed after them.
- **Required state:** `ultra` account, Anthropic model.
- **Sequence and shots:** (1) flowchart drawn; (2) mind map drawn; (3) quiz card, answer one
  question; (4) bar chart with its data table.
- **Expected result:** S22.31, S22.32, S22.08. Retake if the mind map arrives as a plain text tree
  (S22.31 correction). Keep the window wide enough that the mind map does not clip.
- **Narration:** "Ask for a flowchart, a mind map, a quiz or a chart, and it is drawn right in the
  answer."
- **Hook:** "How does DNS work? Watch."
- **Call to action:** paid plans with the waitlist.

## V7 Images that iterate (J5, paid)

- **Objective:** show an image, a new version, and stepping back.
- **Audience:** creators.
- **Problem and frustration:** losing the first version after an edit.
- **Scenario:** J5, using the card's New version (a chat follow-up makes a separate image).
- **Required state:** `ultra` account, loopback storage. **Gate:** blocked until the founder
  approves image spend for the provider the take uses. The recorded edit step ran on an OpenAI
  image model; if the take uses a different image provider, that provider needs its own passing
  record first.
- **Sequence and shots:** (1) poster prompt; (2) generated poster; (3) New version with the edit;
  (4) Previous version shows 1 of 2; (5) reload, both versions remain.
- **Expected result:** S76.14, S76.15.
- **Narration:** "Make an image, ask for a change, and keep both versions."
- **Hook:** "Version two, without losing version one."
- **Call to action:** paid plans with the waitlist. Image generation is not on Free.

## V8 It remembers what you told it (memory, paid)

- **Objective:** show a saved preference used in a new chat.
- **Audience:** people who live in one assistant.
- **Problem and frustration:** restating preferences every time.
- **Scenario:** J4 step 3.
- **Required state:** `ultra` account, memory turned on in Settings before the take. Its records ran
  on an OpenAI model only, so the take uses an Anthropic model.
- **Sequence and shots:** (1) "Remember that I only buy peat-free, organic garden products.";
  (2) Settings, Personalization, the saved item; (3) new chat, "What compost should I buy?";
  (4) the answer uses the preference.
- **Expected result:** S85.05, S39.04, S39.11.
- **Narration:** "Tell it once. What it saved is listed in your Settings, and a new chat uses it."
- **Hook:** "It remembered."
- **Call to action:** paid plans with the waitlist until a Free memory take exists.

Held, not briefed: workbook, deck and Word file (J2) until the blank inputs and double approval are
fixed; Chrome side panel until a Store-build record passes; the CLI until blocker 14 closes (its
own-key turn, S15.28, ran on an unreleased local build, and no local-model turn has run); desktop and
mobile until released with evidence; VS Code until blocker 14 closes and its partial records (S15.28,
S78.19) pass.

## Formats

Every format follows one frame: **hook, problem, existing frustration, solution, real demo,
outcome, call to action**. The frustration is the viewer's own experience in general words; it
names no competitor and states no fact about one. The real demo is an unedited take from a brief.

| Format            | Length and frame                                                              | Briefs                  | Basis and rules                                                                                                                                                                                    |
| ----------------- | ----------------------------------------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| YouTube Shorts    | Up to 3 minutes, square or vertical                                           | V1, V2, V4, V5, V7      | YouTube Help, support.google.com/youtube/answer/15424877, read 2026-12-04. Vertical from the 390-wide pass                                                                                         |
| Instagram Reels   | Vertical 9:16. Unconfirmed: aspect 1.91:1 to 9:16, at least 30 fps and 720 px | V1, V2, V4, V7          | Search summary of help.instagram.com/1038071743007909, 2026-12-04; the page body did not load, and the summaries disagreed on length, so length is unknown. Confirm on the page before export      |
| TikTok            | Vertical. Unconfirmed: MP4 or WebM, at least 720 by 1280, under 10 GB         | V1, V2, V4, V7          | Search summary of TikTok Support creator-tools page, 2026-12-04; the page body did not load, and the summaries disagreed on length (30 or 60 minutes), so length is unknown. Confirm before export |
| YouTube long form | 16:9 from the 1440 by 900 capture; 4 to 8 minutes is a guideline, inferred    | V3 long cut, V5, V6, V8 | Chapters per brief; the approvals stay on screen                                                                                                                                                   |
| Tutorials         | 16:9, one task per video                                                      | V2, V3, V4, V8          | Steps as on screen; titles "How to ..."; no claims beyond the brief                                                                                                                                |
| Comparisons       | Held; 16:9                                                                    | none yet                | Leader takes are never published and no win claim is supported. Unlock: competitor-researcher's dated, sourced facts and legal-policy-writer review                                                |
| Founder-led       | Founder on camera, then screen segments from briefs; 16:9 or vertical         | any                     | The founder's own words; product claims only from this folder; no costs, revenue or user counts                                                                                                    |
| Enterprise        | Held; 16:9                                                                    | none yet                | Unlock: a ledger record for workspace administration and single sign-on on the released build, the first-policy-save decision closed, and sales open (nothing is sold before 2027-01-01)           |

Short formats show only steps that finish in real time (V1, V2, V4, V5, V7). Steps that run a minute
or more (V3 long cut, the J2 deck) stay in long form.

### Beats on the frame

| Beat                 | Shorts, Reels, TikTok                                               | YouTube long form                         | Tutorial                         | Comparison (when unlocked)                                           | Founder-led                                | Enterprise (when unlocked)                   |
| -------------------- | ------------------------------------------------------------------- | ----------------------------------------- | -------------------------------- | -------------------------------------------------------------------- | ------------------------------------------ | -------------------------------------------- |
| Hook                 | The brief's hook as on-screen text over the first frame of the take | Hook plus the finished result shown first | "How to" plus the result         | The task both tools are asked to do                                  | The founder states the problem in one line | The business task, in business words         |
| Problem              | One line                                                            | The everyday situation                    | The task                         | Why people switch                                                    | Why the company exists                     | The team's situation                         |
| Existing frustration | One line, no competitor named                                       | General experience, no competitor named   | Skipped                          | Only sourced, dated facts about the other product, never its footage | Personal experience                        | Only what the buyer told us, with permission |
| Solution             | The feature name                                                    | The feature and where it lives            | Where to click                   | Our workflow for the same task                                       | What was built                             | The admin or policy control                  |
| Real demo            | The unedited take, real time                                        | Unedited takes, chapters                  | Unedited take with step captions | Our unedited take only                                               | Screen segments from accepted takes        | Unedited take on the `team` account          |
| Outcome              | The settled result, held                                            | Settled result and reload                 | The result                       | The finished result                                                  | What a viewer can do today                 | What the team gets                           |
| Call to action       | Per brief                                                           | Per brief                                 | Per brief                        | Per brief                                                            | Per brief                                  | Contact route set by the founder             |

## Open question for the founder

May a short cut use a labelled time skip ("1 minute later") over a long step? `demo-journeys.md`
forbids edited timings; a visible label may or may not count. Until decided, no time skips.
