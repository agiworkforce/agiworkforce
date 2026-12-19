# Chrome extension leaders, driven hands-on, December 2026

Status: Current research snapshot
Owner: Product research
Last updated: 2026-12-12
Verified: 2026-12-12, by driving each store build in a separate test browser
Coverage: Claude in Chrome 1.0.112, ChatGPT 1.26.1207.11233, Perplexity 0.0.8 and Merlin 8.4.6, installed from the Chrome Web Store packages.

This complements `chrome-extension-leaders-2026-12-09.md`, which was read from official pages and never drove a product. Here
every row was **observed**: the store package was installed with its real extension id in Chrome for Testing 156, the owner signed
in to each account, and the onboarding, every panel menu, the settings pages and one real task were walked. Statements about AGI
Extension are **code read** from `apps/extension` unless marked otherwise. Screenshots and per-step text are in the owner's QA
evidence folder (`competitor-extensions/`), not in the repository, because they show account data.

Instrument note: the side panels were opened by a trusted click inside each extension's own page (the side panel API needs a user
gesture) and read through the Chrome DevTools protocol. Panels embedded as cross-origin frames were read in the frame. One task per
product was run, on a public MDN page in dark mode, except Merlin, whose task never reached a page.

## 1. The structural finding

Claude, ChatGPT and Perplexity no longer build a separate side-panel app. Each panel is a thin extension page around an iframe of
the product's own web app with a surface flag: `claude.ai/cic/new?surface=cic_sidepanel`, `chatgpt.com/?surface=browser_side_chat`
and `www.perplexity.ai/extension-panel`. The extension keeps only browser control, permissions, shortcuts and onboarding. The result
is that every web feature (projects, library, plugins, images, voice, history) appears in the panel the day it ships on the web.
Merlin is the only one with its own panel UI.

AGI Extension builds its own panel (`src/side_panel.ts`), so each web feature must be rebuilt there. Whether to move to the
embedded model is an architecture decision, recorded as an open question, not decided here.

## 2. First run

|            | On install                                                                           | First panel screen                     | Onboarding                                                                                                                                                                                                                                                                                                 |
| ---------- | ------------------------------------------------------------------------------------ | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude     | Opens a claude.ai OAuth sign-in tab                                                  | Paid-plan notice and Log in            | Risk notice with "I understand", then three cards: background multi-step work, tab-group access, skills through `/`. Welcome page with three sandbox challenges (inbox, cart, booking form)                                                                                                                |
| ChatGPT    | Opens `chatgpt.com/work/extension/installed`                                         | Log in to ChatGPT                      | Setup card (open sidebar, pin, try sample work) beside a stage that follows the step; demos open sample content and pre-fill the prompt; first browser use asks "Allow ChatGPT to use your Chrome?" (Deny Esc, Allow Enter). First panel load showed a branded error, "ChatGPT hit a snag", with Try again |
| Perplexity | Opens nothing; shows a small pop-up offering the side panel and its shortcut (Alt+A) | Blank until signed in                  | None beyond the pop-up                                                                                                                                                                                                                                                                                     |
| Merlin     | Opens a sign-up page with an onboarding flag                                         | Feature carousel and Login with Merlin | Shortcut hint; asks for page-screenshot permission on demand                                                                                                                                                                                                                                               |
| AGI        | Opens nothing (owner decision, 2026-12-12)                                           | Before you start note in the panel     | Data-handling notes with Got it and Read the details, then the tab and shortcut tour, then the pin prompt                                                                                                                                                                                                  |

Gemini in Chrome is built into the browser and opens no page either. Its marketing page
(gemini.google/overview/gemini-in-chrome) shows one looping product video per capability: a
plain browser window, the side panel opening beside a real-looking page, the prompt typed in the
composer, and the answer streaming in. Claude's Chrome page and store listing, and Merlin's
listing, use the same pattern. ChatGPT and Perplexity publish no video. Frames of every video,
sampled every 2 to 6 seconds: `~/agi-qa/evidence/competitor-videos/index.html`.

## 3. Capabilities seen, and AGI Extension today

Status for AGI: **has** (found in code and strings), **partial**, **missing**.

| Capability                                                         | Who has it                                            | AGI Extension                                                                                          |
| ------------------------------------------------------------------ | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Chat about the open page, page context chip                        | all four                                              | has                                                                                                    |
| Browser agent: click, type, navigate, fill forms                   | Claude, ChatGPT, Perplexity (Computer)                | has                                                                                                    |
| Runs in a background tab without taking the screen                 | Claude, ChatGPT                                       | partial: on branch `fix/extension-open-site-journey`, not released                                     |
| Permission mode in the composer (Manual / Auto)                    | Claude                                                | partial: site approvals and browser-control consent exist; no composer mode switch                     |
| Per-site always / never allow                                      | Perplexity                                            | has (site permission policy)                                                                           |
| First-use "allow to use your browser" consent                      | ChatGPT                                               | has (browser-control consent)                                                                          |
| Model picker across providers, with effort                         | all four (Merlin and Perplexity list 15 to 30 models) | has (catalog-driven picker and effort)                                                                 |
| Recent chats, rename, archive, delete                              | all                                                   | has                                                                                                    |
| Pin a chat                                                         | ChatGPT                                               | has (history menu, synced `pinned`)                                                                    |
| Move chat to project, projects                                     | ChatGPT, Claude, Perplexity                           | has projects                                                                                           |
| Temporary / incognito chat                                         | ChatGPT, Perplexity                                   | has                                                                                                    |
| File upload                                                        | all                                                   | has                                                                                                    |
| Cloud file picker (Google Drive) in the composer                   | Claude, Perplexity                                    | missing                                                                                                |
| Connectors and plugins catalog                                     | Claude, ChatGPT, Perplexity                           | has connectors and MCP                                                                                 |
| @-mention a connector in the composer                              | Perplexity, ChatGPT                                   | partial: the @ menu offers open tabs, skills and projects (2026-12-12); connectors are not offered yet |
| Skills through `/`                                                 | Claude, Perplexity                                    | partial: page slash commands and skills exist; check `/` reaches skills                                |
| Saved prompts library                                              | Claude, Merlin                                        | has                                                                                                    |
| Workflow recording, schedules, automations                         | Claude, Perplexity                                    | has                                                                                                    |
| Deep Research mode                                                 | Claude, Perplexity, ChatGPT                           | has (model-menu mode behind `canUseDeepResearch`, 2026-12-12)                                          |
| Image generation                                                   | ChatGPT, Merlin                                       | has on paid plans (image cards in managed chat, `ae31410507`)                                          |
| Dictation                                                          | all                                                   | has                                                                                                    |
| Spoken voice mode                                                  | ChatGPT, Perplexity                                   | missing in the extension (server has `/api/voice/live`)                                                |
| Read aloud                                                         | Claude, ChatGPT                                       | has                                                                                                    |
| Answer rating (thumbs up and down)                                 | all four                                              | has (managed-cloud answers, shared response-rating contract, 2026-12-12)                               |
| Copy, retry, edit, share, fork                                     | all                                                   | has                                                                                                    |
| Citations and follow-up suggestions                                | Perplexity, ChatGPT                                   | has                                                                                                    |
| Usage meter and limit banner                                       | Claude, Perplexity, Merlin                            | has quota messages                                                                                     |
| Task-complete notifications                                        | Claude, Perplexity                                    | has                                                                                                    |
| Keyboard commands: open panel, focus panel, stop the agent         | Claude                                                | has (Stop AGI and Move focus to the side panel commands, 2026-12-12)                                   |
| Keep keyboard focus in the panel while the agent acts              | Claude                                                | partial: background branch keeps focus by not activating tabs                                          |
| Pop-out window mode                                                | Claude                                                | has                                                                                                    |
| Pairing with the desktop app                                       | Claude                                                | has                                                                                                    |
| YouTube summary and transcript                                     | Merlin                                                | has (in-page panel)                                                                                    |
| Writing help on Gmail, LinkedIn, X, Facebook; grammar while typing | Merlin                                                | partial: selection rewrite and site content scripts; check per-site compose buttons                    |
| Floating quick-access icon on every page                           | Merlin                                                | has (in-page launcher)                                                                                 |
| Visual Q&A from a page screenshot                                  | Merlin, Claude                                        | has (capture page)                                                                                     |
| Personalization: role, traits, custom instructions                 | Perplexity, Merlin                                    | missing in the extension (memory exists)                                                               |
| Memory                                                             | Perplexity, Merlin                                    | has                                                                                                    |
| Compare models side by side ("Model Council")                      | Perplexity                                            | missing on every AGI surface                                                                           |
| Persistent agents ("Teammates")                                    | Perplexity                                            | partial: schedules                                                                                     |
| Branded error page                                                 | ChatGPT                                               | has for a panel or settings page that cannot start (2026-12-12)                                        |

## 4. Weaknesses seen in the leaders

- ChatGPT's panel failed on first open ("hit a snag") and needed Try again.
- ChatGPT's locked demo cards and one highlighted row in its sample report have low contrast.
- Merlin's usage line showed `NaN%`, and its only task answered that no page was open while one was.
- Claude needs a paid plan before anything works; the panel says so instead of offering a free path.

## 5. The same task in every product

On 2026-12-12 every product was given the same practice job application and resume. Claude (paid)
filled and submitted it; ChatGPT, Perplexity and Gemini (free plans) only advised; Merlin (paid)
found no accessible tab. Results and the requirements they set are in
`docs/specs/chrome-leader-parity/spec.md`.

## 6. What this note does not settle

- Whether AGI's panel should embed the web app like the three leaders (architecture decision).
- Plan gating for Deep Research, voice mode and image generation on the extension (product decision).
