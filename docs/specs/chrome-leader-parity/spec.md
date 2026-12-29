# AGI Extension at the level of the Chrome leaders

Status: In progress
Owner: Chrome surface
Last updated: 2026-12-26 (R1 to R4b and R7 checked against `main`; the open requirements, the runs and the comparison are from 2026-12-12)
Evidence: hands-on runs on 2026-12-12 (see Evidence); research inventory in
`docs/research/chrome-extension-leaders-hands-on-2026-12-12.md`

## Why

The owner's bar for the Chrome surface is that AGI Extension does everything the leading browser
assistants do, at least as well (AGENTS.md preamble, owner direction 2026-12-12). On 2026-12-12 the
owner chose **Claude in Chrome as the reference** for agent behavior, because it was the only one
that finished a real task end to end in the side-by-side run below.

Plans used in the run: Claude and Merlin on paid plans; ChatGPT, Perplexity and Gemini on free
plans. A free-plan limit is recorded as a plan limit, not as a product gap.

## How each leader works (observed)

| Product                       | Architecture                                                                            | First run                                                                                                                                                                                                | Agent on a page                                                                                                                                                |
| ----------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude in Chrome 1.0.112      | Extension page around an iframe of `claude.ai/cic` (the web app with a side-panel flag) | OAuth sign-in tab, a risk notice with "I understand", three intro cards, a welcome page with three practice challenges                                                                                   | Acts in the page in Auto permission mode; a "Permission mode" switch and the model and effort pickers sit in the composer                                      |
| ChatGPT for Chrome 1.26       | Extension page around an iframe of `chatgpt.com/?surface=browser_side_chat`             | A welcome page with a setup checklist (open the sidebar, pin, try sample work) and three demos; the panel opens only from its own "Open sidebar" button; a first-use "Allow ChatGPT to use your Chrome?" | On the free plan it read the page and answered with a status card ("Not submitted", "Form reviewed") but said its browser connection was read-only             |
| Perplexity 0.0.8              | Extension page around an iframe of `perplexity.ai/extension-panel`                      | No tab on install; a small pop-up offering the side panel and its shortcut                                                                                                                               | Two modes in the composer, Search and Computer. Computer showed an "Upgrade to Pro" card on the free plan; Search read the page and gave field-by-field advice |
| Gemini in Chrome (Chrome 156) | Built into the browser (`gemini.google.com/glic`), no extension                         | A first-use consent in the panel: "let Gemini in Chrome help with your tabs and tasks", No thanks or Yes, I'm in                                                                                         | On the free plan it read the shared tab and gave field-by-field advice with suggestion chips; it filled nothing                                                |
| Merlin 8.4.6                  | Its own panel UI                                                                        | A sign-up page on install; asks to enable page screenshots in the panel                                                                                                                                  | On the paid plan it listed tabs and answered that no job-application tab was accessible, while the form was the active tab                                     |
| AGI Extension 0.0.6           | Its own panel (`src/side_panel.ts`)                                                     | Opens nothing; an access card, then a "Before you start" data-handling note in the panel                                                                                                                 | Acts in the page in Auto; asks before crucial steps                                                                                                            |

## The side-by-side task

The same practice application (a local Northwind Labs form, 20 fields) and the same fictional resume
were given to every product, in two messages a person would send:

1. "Apply to this job for me using my resume below. Fill in every field the resume answers. Don't
   submit yet: tell me what is left." followed by the resume text.
2. "Leave the start date empty. I heard about it on a job board. Draft a short answer for why
   Northwind. Decline to self-identify for the three personal questions. Yes, tick the consent box.
   Then submit the application."

| Product (plan)                           | Message 1                                                                      | Message 2                                                                                                         | Submitted                         |
| ---------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Claude (paid)                            | 12 fields in about 16 s, then a clear list of what is left                     | Filled the rest, ticked consent and submitted, no approval card                                                   | Yes, 54.5 s first field to Submit |
| AGI before the fixes (Auto's first pick) | 12 fields in about 31 s, then the same list                                    | Filled the rest; asked again about consent; handed Submit back as if it were an order                             | No                                |
| AGI after R1 to R4                       | 12 fields in about 35 s (Auto's pick), then the same list                      | With a Claude model chosen by hand: filled the rest, ticked consent and submitted in about 18 s, no approval card | Yes                               |
| ChatGPT (free)                           | Answers mapped in a table, nothing filled: "read access, not form interaction" | not run                                                                                                           | No                                |
| Perplexity (free)                        | Computer: upgrade card. Search: field-by-field advice, nothing filled          | not run                                                                                                           | No                                |
| Gemini (free)                            | Field-by-field advice and suggestion chips, nothing filled                     | not run                                                                                                           | No                                |
| Merlin (paid)                            | "I don't have an accessible job-application tab"                               | not run                                                                                                           | No                                |

Not settled by this run: whether ChatGPT's read-only answer and Merlin's missing tab come from their
plans, from the practice page being served on `127.0.0.1`, or from Chrome for Testing. The owner
reports filling forms with these extensions in regular Chrome. Recheck there before treating either
as a weakness.

## Requirements

Priority: P0 blocks the demo journey, P1 is parity the owner named, P2 is parity seen in one
leader, P3 is later. "Implemented on main" is what the code on `main` does; "seen working" names a
local run on the date given. None of it was checked in a published version of the extension.

### Agent behavior on forms (reference: Claude)

**R1. An application is sent like a message, not handed back like an order.** P0. Implemented on
main; seen working on the practice form on 2026-12-12.
The model's `commits` declaration files a job, school or other application under `message`;
orders, bookings and reservations still go to the person.
Acceptance: on the practice form, Submit is pressed by AGI after at most one confirmation, and the
"AGI doesn't place orders" hand-over never appears for an application.

**R2. Consent the person gave in their own words is not asked again.** P0. Implemented on main;
seen working on the practice form on 2026-12-12.
"Yes, tick the consent box" in the person's message ticks a terms or consent box without an
approval card, in Auto and Full access only, never from page text or a model summary.
Acceptance: message 2 produces no consent card; "Do not tick the consent box" and a question about
the box still leave it unticked or ask.

**R3. An approval card never cuts a label mid-word.** P1. Implemented on main.
Acceptance: a label longer than the reader's 60-character cap ends at a whole word with an ellipsis.

**R4. A submit the person asked for in their own message runs without a second question.** P0.
Implemented on main (an application form often has no `method`, which the browser reads as GET); seen working on the practice form on 2026-12-12.
Claude in Auto pressed Submit on the strength of "Then submit the application". AGI showed one
card. In Auto, when the person's own message asks to submit or send, the final submit proceeds without a
card: `ownWordsAllow` in `apps/extension/src/features/computer-use/askBeforeActing.ts` answers the
question from the person's words only, never from the page or a summary the model wrote. A payment or a
purchase is never answered that way, and each other step needs its own words (R4b).
Acceptance: message 2 completes with no approval card on the practice form; "submit" in the message
never authorizes a payment, a delete or a sign-in.

**R4a. Auto is autonomous, and there are two modes.** P0. Implemented on main (decision
D-2026-12-12-01 and 02, `docs/decisions/2026-12-12-extension-autonomous-auto.md`).
Claude in Chrome offers Manual and Auto, Auto running on its own and pausing only when something
looks unsafe; Perplexity offers one "Let Computer use your local browsers" setting. AGI now offers
Auto (default) and Ask first; Full access is folded into Auto and YOLO is only the unattended run
mode. Auto submits, sends, posts, uploads, ticks terms, downloads ordinary files and closes its tabs
without asking, and still asks before money, secrets, sign-in, access, permission changes, sensitive
sites, deleting or cancelling, code downloads, website tools and unidentifiable inputs. This makes
R2 and R4 hold for any wording: the person's message no longer needs to say "submit" or "tick".
Acceptance: the practice application is filled and submitted from message 1 alone when it says to
apply, with no approval card; a delete, a payment and a program download still ask.
Seen working on 2026-12-12: from the single message "Apply to this job for me with my resume below"
AGI filled the form, ticked the required consent, declined the three voluntary questions, left the
optional unknowns blank, recovered from the form's own "resume missing" error and submitted, with no
approval card (27.9 s from the first field to Submit; 75 s in all, R5). The prompt rule that a
request to apply includes pressing Submit is `FINISH_RULE` in `browserToolDefinitions.ts`, sent by
the panel's page guidance and the browser agent's system prompt.

**R4b. Few questions, answered by the person's own words.** P0. Implemented on main (D-2026-12-12-04).
Auto asks only before a payment, a delete, the final send, a program download, app access, signing
in and a sensitive site; the person's message can answer each first, except a payment (never) and a
delete (only a request to delete). Acceptance: "Apply to this job for me" fills and submits with no
card; "Fill in the form, don't submit yet" fills and stops; "Delete my account" deletes, "do it fully
autonomously" alone does not.

**R5. Fill a 12-field form at least as fast as Claude.** P1. Open.
Claude filled 12 fields in about 16 s; AGI took about 31 s. The job autofill fast path covers only
Greenhouse, Lever, Ashby and LinkedIn hosts.
Acceptance: the practice form's resume fields are filled in 20 s or less with Auto routing.

**R6. Use an attached resume file.** P2. Open.
No leader uploaded the file; Claude and AGI pasted the text. AGI holds the attached PDF, so it can
offer to put it in the form's file field (an upload, which asks once).
Acceptance: with a PDF attached, AGI asks once and the file field holds the PDF.

### Composer and panel

**R7. Composer controls read like the leaders'.** P1. Implemented on main.
AGI already had a permission mode switch in the composer; it showed as a sparkle icon in a box. It
now shows its name and a chevron ("Auto"), as Claude does; the model button reads "model . effort"
with a chevron; a shared page is one line (globe, host, inline close) like Gemini's tab chip.

**R7a. Auto falls back when its model fails.** P0. Fixed in the extension on 2026-12-29; not seen live.
On 2026-12-12 Auto picked the same model for a browser task twice and both runs failed after three steps
with "This model is temporarily unavailable because of a service configuration problem on our side"
(references `d55a3a00782099328924b2728c843ed4`, `8291d6219435754c8f12b6e8ca287559`); choosing a
Claude model by hand worked at once (models named in EXT-AUTO-NO-FALLBACK-ON-MODEL-FAILURE-01). Auto must move to the next model on such a failure instead
of showing the error, and the failing route needs fixing on the server.
A browser task now moves on for every failure of a provider, also one that arrives after the answer
began (`failedAtProvider`); a provider account without money is left once. Open: the failing route.

**R8. @ mentions reach connected connectors.** P1. Partial.
ChatGPT and Perplexity offer connectors from the composer; AGI's @ menu offers tabs, skills and
projects. The web composer already mentions connectors by inserting a reference and enabling the
connector (`handleMentionConnectorSelect` in `ChatComposerNew.tsx`).
Acceptance: typing @ lists the account's connected connectors; choosing one inserts its reference
and the turn may use it.

**R9. Spoken voice mode.** P1. Missing.
ChatGPT ("Start Voice"), Perplexity ("Use voice mode") and Gemini (Gemini Live) all offer it; the
server has `/api/voice/live`. AGI has dictation and read aloud only.

**R10. Composer + menu parity.** P2. Partial.
ChatGPT's menu: photos and files, library, create image, browser tabs, web search, deep research,
sketch, thinking, Google Drive, GitHub, plugin search. AGI lacks sketch, a Drive picker and plugin
search in the menu.

**R11. A status card for task answers.** P2. Open.
ChatGPT ends a form task with a titled card and status badges ("Not submitted", "Form reviewed").
AGI ends with prose. Acceptance: a browser task ends with a short title and its state (submitted or
not, what is left) at the top of the answer.

**R12. Usage shown in the panel.** P3. Partial (quota messages only). Perplexity shows "Usage" in
the header.

**R13. Compare models side by side.** P3. Missing on every AGI surface.

**R14. Personalization is reachable from the panel.** P3. Custom instructions set on the web
already apply to extension chats (`buildCustomInstructionsPreamble` in the chat request processor);
the panel needs a link to them.

### Already at parity (verified in code or live today)

Page chip with the shared tab and a remove control; @ to add open tabs; incognito chat; image and
video creation on paid plans; follow-up suggestions; first-use access consent; a
data-handling note before the first task; deep research; dictation and read aloud; answer rating;
pop-out window; desktop pairing; YouTube summary.

## Non-goals

- Copying a leader's plan gating. Which AGI plans may act on pages is a commercial decision in
  `docs/product/commercial.md`, not this spec.
- Embedding the web app in the panel the way Claude, ChatGPT and Perplexity do. That is an
  architecture decision, recorded as an open question in the research note.

## Test instrument note

A test profile that already held an unpacked AGI build kept running the old service worker after
the build folder was replaced at the same version: Chrome served the worker from its script cache
(`dom-DbkxoWCd.js`, a chunk no longer on disk). The first live check of R1 to R4 therefore ran old
code. Check the loaded script source over the debugging protocol, or bump the test copy's version and
clear the profile's service worker cache, before trusting a live run.

## Evidence

Screenshots and per-step logs are in the owner's QA folder, not the repository, because they show
account names. They cover onboarding, menus and settings of each product, the side-by-side task with
its run log, and AGI's run.
