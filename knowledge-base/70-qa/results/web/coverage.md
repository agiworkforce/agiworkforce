---
id: "DOC-70-qa-results-web-coverage"
type: "results"
title: "Web coverage record"
last_reviewed: "2026-11-25"
revision: "deb9293924"
---
# Web coverage record

Screens and states of the Web app, checked by hand on the compiled local build (`qa/web` worktree, isolated database `agi_qa_web_1125`). Status: Not inspected, In progress, Fixing, Verified, Blocked. Evidence paths are under `knowledge-base/70-qa/evidence/web/`. Item results are in `results.csv`; defects in `../../defects/found-by-testing.csv`.

**Count:** 45 of 51 Verified, 1 In progress, 5 Blocked, 0 Not inspected.

| # | Screen or state | Conditions | Checked | Defect and fix | Status | Evidence |
|---|---|---|---|---|---|---|
| 1 | Login, email and code | light 1280, dark 390 | sign-in, wrong code, sign out, signed-out redirect | none | Verified | 2026-11-24-W-1-free, -subscribed |
| 2 | Age and terms steps | 1280 | empty submit, 34 accepted, terms gate | none | Verified | 2026-11-24-W-1-free |
| 3 | Public sign-up form | any | (human check cannot be completed by the automated browser) | | Blocked | |
| 4 | Chat home greeting and account row | 1280, 390 | first-time account name | email-derived name saved; 6ce7ca0d4d | Verified | 2026-11-24-W-1-free |
| 5 | Chat send and answer | 1280, 390, dark | correctness, timing, reload | none | Verified | 2026-11-24-W-2-free |
| 6 | Composer offline and reconnect | 1280 | draft kept, notice, send after reconnect | stale offline notice; 1be60b87df | Verified | 2026-11-24-W-2-free |
| 7 | Edit message and branches | 1280 | edit, versions, reload | none | Verified | 2026-11-25-W-3-free |
| 8 | Stop and regenerate | 1280 | stop mid-stream, Try again, reload | none | Verified | 2026-11-25-W-3-free |
| 9 | Notification bell | 1280 | ordinary chat reply; badge colour | agent-run notice per reply 256e00b1cc; amber badge now blue 3d06c1a1f0 | Verified | 2026-11-25-notice-fix, 2026-11-25-accent-blue |
| 10 | Attachments in composer and message | 1280, 390, touch | stage, remove, send, preview, PDF open | chip overlap f2adc4fd79; pill dots 0276bf12a9 | Verified | 2026-11-25-W-4-free |
| 11 | Web search and citations | 1280 | answer, citation opens official page | none | Verified | 2026-11-25-W-5-free |
| 12 | Model picker | Free and Premium 1440 | choice used, persists, Auto attribution | Free has no Auto (open product choice) | Verified | 2026-11-25-W-6-* |
| 13 | Image generation and edit | Premium 1280 | generate, edit, versions, reload | version counter wrapped; 4315c4bfea | Verified | 2026-11-25-W-7-subscribed |
| 14 | Artifact panel | 1440 (400 px panel), 390, touch 360, light and dark | open, preview/source, long title, rename, More, notice dismiss, download and reopen file | kind label 349b643e3e; header and notice 102969308d; touch targets 4af83eb847 | Verified | 2026-11-25-W-8-subscribed, -artifact-panel, -touch-rule |
| 15 | Sidebar New chat | 1440 | label, opens new chat | label case; cf03f4fc40 | Verified | 2026-11-25-W-8-subscribed |
| 16 | Office files (Word, PowerPoint) | Premium | create, download, open | duplicate Word title; 71b8706d91 | Verified | 2026-11-25-W-9-subscribed |
| 17 | Office files (Excel) | Premium, retested 26 Nov on Max 20x | create | values-only workbook created and read back (1200, 400.5, 1600.5). A SUM formula was refused while the local kit had no office template (xlsx-formula-local); with AGI_E2B_CHAT_TEMPLATE set to the owner's existing template, budget.xlsx was made in 23 s and B4 reads back SUM(B2:B3) = 1600.5. Production needs the same variable (owner) | Verified (local, by configuration) | 2026-11-25-W-9-subscribed |
| 18 | Usage limit reached | Premium 1440 | banner, reset time, send disabled | none | Verified | 2026-11-25-W-19-subscribed |
| 19 | Upgrade dialog and Get Max | Premium 1440 | plan cards, no checkout | for a plan granted by hand, Get Max shows a toast ('…Contact support to change it.') and opens Billing, which carries the same sentence and a Contact support link. That is the designed end (useUpgradePlanFlow, manual source); no defect | Verified | 2026-11-25-W-19-subscribed |
| 20 | Settings > Appearance | 1280 | theme switch persists | none | Verified | 2026-11-24-W-1-free |
| 21 | Settings > General name | 1280 | save, greeting uses it | none | Verified | 2026-11-24-W-1-free |
| 22 | Opening another account's chat | 1440 | open /chat/<id> of another account | none: toast "This conversation is unavailable. It may have been deleted." for about 8 s, same as a deleted chat, then /chat. An earlier "silent" note was a timing error in the check and is withdrawn | Verified | 2026-11-25-W-14 |
| 23 | Recents row menu: rename, pin, mark unread, archive, restore, delete | 1440 | each action, database row checked, toast and Undo | rename field had no accessible name; archived toggle was a lone unlabeled icon in an empty band; delete dialog said "conversation" beside "chat" everywhere else | Verified | 2026-11-25-W-13 |
| 24 | Sharing a chat and signed-out link | 1440, second signed-out browser | create link, open signed out, revoke, reopen | any chat with a generated Word, Excel or PowerPoint file could not be shared ("changes that are not saved"); dialog copy said conversation and padded options | Verified | 2026-11-25-W-14 |
| 25 | Projects with instructions and files | 1440 | create, instruction, PDF source indexed, in-project chat used both, Chat and Work toggle, mode kept after send | title guessed an answer c248b71d37; long approvals notice 610fb11c3d; no Chat/Work toggle on the project composer e0146ad79a; a Chat turn was relabelled Work on arrival b87acac0dc, 618ff40281 | Verified | 2026-11-25-W-11 |
| 26 | Memory | 1440 | turn on, save from chat, recall in new chat, manage, delete with confirmation | none in function; the turn after turning memory on rebuilt the prompt cache (8.17 credits, about 9% of the Premium window, once); later turns back to about 0.6 | Verified | 2026-11-25-memory |
| 27 | Work tasks | 1440 Premium | plan, start, file output, code step | raw error code in the panel (fixed); sandbox refusal worded as an empty budget (fixed). Open: the code sandbox holds its whole planned run up front, so at 81% on the meter it was refused as 'limit reached'; one tiny CSV task moved the meter 59% to 81%; panel shows 2/2 ticked before work starts; panel title repeats the prompt | In progress | 2026-11-25-work |
| 28 | Scheduled tasks | 1440 Premium | create one-time task on (model name), local clock sweep, run succeeded, card after run | title case across form and card 7b34e2f719; finished task shown as Paused and mixed monospace 02f4ee55a5. Open: React hydration error #418 on /chat/schedules load | Verified | 2026-11-25-scheduled |
| 29 | Connectors | 1440 Premium | directory, search, filters, detail, Add menu | bare padlock as the connect control (labelled, pending rebuild check); Add menu holds only Browse connectors while browsing; OAuth connect needs HTTPS locally | Blocked (connect flow) | 2026-11-25-connectors |
| 30 | Cloud code | 1440 Premium | Code home, usage card, entry points | none on the home screen; a session needs the GitHub App (not set up locally) and a sandbox hold larger than the 9.4 credits left | Blocked (GitHub App, usage window) | 2026-11-25-code |
| 31 | Voice | 1440 Premium, fake microphone | dictation start and stop | blocked: getUserMedia never resolves with the kit's fake audio file in Chrome 157, so no audio reaches transcription. Found on the way: Stop while the mic is pending says only 'Recording discarded' | Blocked | |
| 32 | Library | 1440 Premium | storage line, tabs, search, open CSV viewer, delete, Recently deleted, restore | a CSV asked for with 1.20 was written as 1.2: the file tool's example used JSON numbers (74f6a9f4ee). Note: an edited image keeps the original prompt as its name | Verified | 2026-11-25-library |
| 33 | Sites | 1440 Premium | empty state, publish artifact, listed card, visit link, paging | paging note and buttons shown with one page (07301e92f5, a33439c658). Open: Publish makes an artifact public in one click without a confirmation | Verified | 2026-11-25-sites |
| 34 | Study | 1440 Premium | start a Learn session, study bar, composer | the new session opened on a generic greeting and placeholder with nothing to start from (88396df2a9: placeholder now "Ask about eigenvalues, or say where to start"). Open: British and American spelling mixed across the product (Practise, colour, Customise beside Personalization); native selects use larger text than their labels | Verified | 2026-11-25-study |
| 35 | Live artifacts | 1440 Premium | empty state | unclear empty-state copy (071c1da111, verified); creating one needs a connector, which is Coming soon locally | Blocked (connectors) | 2026-11-25-live-artifacts |
| 36 | Agents | 1440 Premium | create an agent with instructions, chat with it | none; the agent followed its instruction | Verified | 2026-11-25-agents |
| 37 | Code (home switch) | 1440 Premium | Home to Code switch, Code home, usage card, composer controls, no console errors | none new. The visible 'Skip' approval label and the serif 'Code' title (Newsreader, not the design system's Geist) are held for the design review (R-3) | Verified | 2026-11-25-W-37-code |
| 38 | Search (sidebar) | 1440 Premium | open, type, Enter, categories, result labels | raw role values and 'Title' as result badges, 'Sessions' for chats (fixed). The Ctrl hint was the test browser's Android user agent, not a defect | Verified | 2026-11-25-W-38-search |
| 39 | Settings: other panes | 1440 Premium | all 20 remaining panes opened, no console errors; Reflect recap refreshed | Reflect copy, plural and chart width (fixed); duplicate Workspace administration entry (open, needs decision) | Verified | 2026-11-25-W-39-settings |
| 40 | Billing and Usage pages | 1440 Premium | plan, status, price, credit history; window, week and top-model limits match the 41.7 of 50 used | none. No purchase path exercised (manual plan) | Verified | 2026-11-25-W-39-settings |
| 41 | Workspace admin pages | 1440 Team owner (agi-dev-team) | all 15 console pages opened read-only, no console errors | raw provider ids, duplicate Members title, 'a owner' (fixed); first policy save would turn Cloud off (open, owner decision); audit table scrolls sideways at 1440 | Verified | 2026-11-25-W-41-workspace |
| 42 | Public pages (home, pricing, legal) | 1440 signed out | home, pricing, terms, privacy load with titles and headings | pricing line joined by a semicolon (fixed); home has no visible headline (open, Fable and owner) | Verified | 2026-11-25-W-42-public |
| 43 | Content rendering: tables, code, math, diagrams | 1440 Premium, (model name) | table, code block, inline and display math, mermaid | all render; typed '-->' drawn as an arrow, uneven diagram caption, Title Case titles (all fixed) | Verified | 2026-11-25-W-43-rendering |
| 44 | Temporary (incognito) chat | 1440 Premium | turn on from + menu, send, sidebar, database | message text in the tab title, 'for this turn' note (fixed). The database keeps only an empty placeholder row. Locales need the new note; naming Incognito vs Temporary chat is an owner decision | Verified | 2026-11-25-W-44-temporary |
| 45 | Deep Research | 1440 Team owner, (model name) | + menu Deep Research, plan with cost estimate, Start research, report with cited python.org sources and follow-ups | works. The local stack has no search provider, which the report states; two noisy failed requests in the console (open) | Verified | 2026-11-25-W-45-deep-research |
| 46 | Keyboard navigation and focus across the shell | 1440 Premium | Tab from page start to composer, arrow keys in chat list, focus ring on every stop | every row's More options was a tab stop (fixed); token-budget label (fixed); two targets under 44 px (open) | Verified | 2026-11-25-W-46-keyboard |
| 47 | Fast input into an empty project composer | 1440 | 75 and 140-character bursts after reload | a character was lost when the draft first wrapped: the wrap measurement ran as a passive effect and caused a concurrent re-render (fixed with layout effects) | Verified | 2026-11-25-W-11 |
| 48 | Automated accessibility (axe, WCAG 2.1 AA) | 1440 light and dark, 390 phone, Max 20x | every main page, all Settings panes, Share, Export, model picker, search, attachments, project Sources, mobile drawer and panels | export and share muted text contrast a9658d70a3; project sources list 93a69b8fd1; usage balance dl f481c1fd71; artifact list 2f0e54266f; transcript rows 914d41c476. Reviewed, unchanged: modal Radix menus hide the page with aria-hidden (owner decision) | Verified | 2026-11-26-W-axe |
| 49 | Side-by-side pass against the two leaders on the same models | 1440 Max 20x | flowchart and mind map, spreadsheet panel (styles, frozen rows and columns), search sources and favicons, effort popover, composer drafts, a long Excel turn, skill loading for a diagram | flowchart restyled; mind map fits the column and loads no skill; sheet draws the workbook styles, and a frozen column keeps its letter when scrolled; one source count with favicons; a draft restored on load no longer overwrites typing and empty drafts no longer pile up; a turn cut by the 210 s run budget gets one fresh run and its own notice. Open: raise the run budget or build background mode, and prompt 19 against its gate (owner decisions); leader tabs signed out, so later rounds paused | Verified | 2026-11-26-parity-sol |
| 50 | Second side-by-side pass against ChatGPT on the same model and effort | 1440 Max 20x | translation, Word document (page open and page left mid-turn), search with sources, code, bar chart, comparison table | translations now one call and compact rows; a file made after the person leaves is kept with a working link; citation chips open the source the model cited; charts drawn without a card with round ticks and a title; code shows -> as typed and names the language; closing menus no longer take clicks; a Word document takes 100 s (was 128 s). Open: Word still slower than ChatGPT's 26 s, a turn finished while away keeps no steps or sources, sources not listed in text when asked to cite (prompt), code Run button (owner) | Verified | 2026-11-26-parity-sol |
| 51 | Third side-by-side pass against ChatGPT, plus a sweep of in-product notices | 1440 Max 20x | maths, weather and a follow-up, slides, image, Excel, email, currency, world time, itinerary, page summary, explanation, regenerate | weather card with icon, hourly strip, wind and sunset; slides fitted in one scroll with Present; workbook templates draw their empty formatted rows, list marks and tab; several currencies as one table; a search answer finished after leaving keeps its sources and steps; in-product notices cut to one line. Open: slides 108 s and Excel 202 s, the image model follows its own route rather than the chat model's provider, a regenerate can turn a chat into Work, no inline place images or illustrations (owner decisions) | Verified | 2026-11-26-parity-sol |

## Handoff

Current app: Web. Rows 1 to 48 are done; the last pass was the accessibility sweep (row 48, d4e67c5d31). Row 17 is verified locally with the office template set; production needs AGI_E2B_CHAT_TEMPLATE and AGI_E2B_EXECUTION=1 (owner). Next: the other surfaces. Pre-existing failure in the base commit: ChatComposerNew.focusRing.test.tsx (2 tests), not from this lane. Kit scripts now default to the checkout they live in; never run them against ~/Desktop/agiworkforce. Account state: Premium reset 2026-11-25 01:54; Free accounts agi-qa-web-free1125, agi-qa-web-free1125b. Run kit: `~/.cache/agi-audit/qa-web/` (signin.sh, send.sh, shot.sh, probe scripts, rec.py, scorecard.py).

## Final pass, 2026-11-26 (evening)

Rebuilt from `qa/web` at 743a53a914 and checked in the running app (evidence `2026-11-26-final`).

| Check | Result |
|---|---|
| Format skills load per file type | Pass: deck, Word, workbook with a total formula, PDF all made; the matching skill loads first on each turn |
| Reload mid-answer | Failed, fixed (2fcd8875f2), verified: the full answer returns without a second reload and the false "no response" banner is gone |
| Stop during an artifact | Raw HTML showed after Stop and reload; fixed (0288a2a4d9), verified. Still open: the card is not marked partial |
| Free asks for an image | "Could not be checked, please retry" dead end; fixed (7c92d7335c), verified: the Upgrade dialog opens |
| Lapsed paid plan notice | Client mapping added (743a53a914), unit-tested; not seen in the app |
| Stop during web search | Pass: no amber Partial rows, "Response stopped." |
| Work task (row 27) | Pass: no plan gate, meter unchanged at 13%, CSV made. Open: panel title repeats the prompt |
| Schedules page (row 28) | Hydration error #418 not reproduced |
| Browser use | Pass: opened example.com and read its heading |
| Free: Work access | Open: no Work switch and no upgrade message |
| Voice with microphone denied | Open: nothing happens at all |
| After Stop, screen reader text | Open: says "Response cancelled" while the screen says "Response stopped", and repeats the answer |

Prompts for every open item: `../../frontend-audit/CLAUDE_CODE_PROMPTS.md`.

## Recheck rounds E to K, 2026-11-28

Rebuilt from the `qa/web` working tree on top of `16bb58ce3b` (builds 01:40, 02:42, 03:52, 04:32, 05:25, 06:03 and 06:39) and checked in the running app; per-row results are in `verifications.csv` (ids `R28:` are new rows).

| Check | Result |
|---|---|
| Rounds E to K (159 rows: 108 earlier, 51 new) | 133 verified, 14 still failing (`failed_recheck`) and 2 not_fixed pending a prompt release (B128, B133), 10 not run (`needs_setup`). Evidence: `evidence/web/2026-11-28-recheck-E` to `2026-11-28-recheck-K` (also `2026-11-27-recheck-2316` for rounds C and D) |
| The Sol model against ChatGPT (2026-11-28, 10 prompts at 5 matched efforts, blind-judged) | AGI won 15, ChatGPT won 5, 30 ties. ChatGPT's wins came from two prompt rules: no illustrative detail in requested writing, and a "could not verify" line after a search. Chat prompt v25 fixes both and is in the gate. The table toolbar covering text was fixed in `MarkdownTable.tsx` and seen fixed. Evidence: `evidence/web/2026-11-28-sol-compare`. Answers and judge files are in the lead scratch `reconcile/sol-compare` |
| Free plan on the Free default model at Direct, chat prompt v24 (recheck L) | 8 of 9 replies say the plan needs Upgrade, with no tool words and no question card. Reminder run 2 said only "not available here", because scheduled tasks were missing from Free's plan list (the search-cost policy dropped them). Fixed in `request-processor.ts`; not yet rechecked in the app. Evidence: `evidence/web/2026-11-28-recheck-L` |
| Response rendering and interactive UI against ChatGPT and Claude (2026-11-28, rechecks V, W and X) | Seen working on web: weather source date and zone, day-plan "not checked" line, map pins and attribution at 390, chart bar labels, quiz progress after a tab switch, shared page cards with no pre-tool narration, the calculator's key figures and chart with four sliders that recompute, math with an escaped dollar, mind maps with 0 overlapping node pairs (41 and 25 nodes, desktop and 390) that scroll with an edge cue, "Prepared map" on a finished map step, Free replies on scheduled tasks with no repeated sentence. Not fixed for certain: a reply stored twice from two OpenAI message items. The adapter now drops commentary that a final answer follows and the log counts message phases, but the reruns only produced single final_answer messages, so the cause is unconfirmed (WEB-REPLY-DOUBLED-TWO-MESSAGES-01). After the change the Sol model's weather and calculator turns logged a commentary message before each tool call, still shown as the status note, with the answer intact and no repeat (recheck Y). Not seen: desktop, mobile, Chrome, VS Code and CLI; an email send with a placeholder. Evidence: `evidence/web/2026-11-28-recheck-V`, `-W`, `-X`, `-Y`; report in the lead scratch `reconcile/render-audit/REPORT.md` |
| The Sol model against ChatGPT chat mode, round 2 (2026-11-28, 14 everyday prompts at Medium/Balanced and Instant/Quick, blind-judged) | ChatGPT won 15, AGI won 9. ChatGPT's answers were deeper and added unasked visuals (growth chart, sequence diagram, trip map and checklist). Answer-widget triggers were retuned (seen in W-CALC); chat prompt v27 for depth and visuals is in its gate. Evidence: `evidence/web/2026-11-28-sol-compare-r2` |
