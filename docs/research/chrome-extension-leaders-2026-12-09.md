# In-browser assistants: leaders versus AGI Extension, December 2026

Status: Current research snapshot
Owner: Product research
Last updated: 2026-12-08
Verified: 2026-12-08 (official pages read on that date unless a row carries another date)
Coverage: Claude in Chrome, ChatGPT in the browser (the Chrome extension and the desktop and cloud browsers; Atlas is gone), Gemini in Chrome, plus Perplexity Comet, Microsoft Copilot in Edge, Manus Browser Operator and Tsenta.

This updates `browser-assistants-2026-10-25.md` and does not repeat it. Read that note for the full October matrix; read the two
`*-chrome-ui-reference-2026-10-13.md` notes for the screenshots. It records what products do and what AGI Extension does today
so engineers can build equal or better from the principle. It is not a product decision (that belongs to product-manager).

## How to read this

Status words per claim: **documented** (an official page, read on the date given), **observed** (seen in the October screenshots of one
account, not exercised by this research), **inferred** (search snippet, press, a third-party report, or reasoning from code),
**unknown** (not found; not proof of absence). Statements about AGI Extension are **code read, not driven** unless stated.

Instrument note: the fetch tool returns a summary written by a small model, not raw HTML. Names and wordings below (mode names,
button labels) passed through that summary and must be checked on the live page before they become product copy. Several pages
show no date, or a relative date such as "Updated over 3 weeks ago". No product was driven; nothing here is a live test.
Competitor text is paraphrased; the few quoted phrases are one short phrase each.

## 1. What changed since 2026-10-25

| Area                           | October note                                                               | Now (read 2026-12-08)                                                                                                                                                                                                                                                                                           | Status                    | Source                                                                                                                                                                                   |
| ------------------------------ | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude plans                   | Pro, Max, Team, Enterprise                                                 | The getting-started page also names Ultra; the page shows an update date of 2026-10-30                                                                                                                                                                                                                          | documented                | https://support.claude.com/en/articles/12012173-getting-started-with-claude-in-chrome                                                                                                    |
| Claude site prompt             | One wording: Allow this action, Always allow actions on this site, Decline | The permissions guide now gives two sets: that one for the "New permissions required" prompt, and "Allow all for this website", "Allow this time only", "Deny" for the Cowork panel. Which one ships to a given user is unknown                                                                                 | documented, conflict kept | https://support.claude.com/en/articles/12902446-claude-in-chrome-permissions-guide                                                                                                       |
| Claude mode names              | Manually approve, Automatically approve, Skip all approvals (observed)     | Same three, now documented; older names were Ask before acting and Act without asking                                                                                                                                                                                                                           | documented                | same page                                                                                                                                                                                |
| Claude blocked categories      | Adult and pirated blocked; financial asks                                  | The safe-use page repeats that and says financial sites are not blocked. The troubleshooting page lists banking, crypto exchanges and adult content among blocked categories. The two Anthropic pages disagree                                                                                                  | documented, conflict kept | https://support.claude.com/en/articles/12902428-use-claude-in-chrome-safely ; https://support.claude.com/en/articles/12902405-claude-in-chrome-troubleshooting                           |
| Claude purchases               | Conflict (blocked vs waits for approval)                                   | Still both: the permissions guide lists purchases and financial transactions as prohibited regardless of permission; the product page says purchases wait for approval                                                                                                                                          | documented, conflict kept | permissions guide ; https://claude.com/claude-in-chrome                                                                                                                                  |
| Claude injection               | Two classifiers, no figure recorded                                        | Safe-use page now cites a vendor-measured attack success rate tied to one named model and says the risk is not zero. Not recorded as a product fact here                                                                                                                                                        | documented (vendor claim) | safe-use page                                                                                                                                                                            |
| Claude built-in browser        | Cowork desktop pane                                                        | Product page says Chrome stays the default if the extension is already used; setting is a Preferred browser choice                                                                                                                                                                                              | documented                | product page                                                                                                                                                                             |
| Gemini auto browse eligibility | US only, Pro or Ultra, limits 20 and 200 requests a day                    | The help page now says age 18 or older, US or India, English device language, Google AI Plus, Pro or Ultra, and lists no per-day numbers. The ai-innovations page says "select markets" in one place and Pro and Ultra in the US in its FAQ. Pages disagree; the October daily limits could not be re-confirmed | documented, conflict kept | https://support.google.com/chrome/answer/16821166 ; https://www.google.com/chrome/ai-innovations/                                                                                        |
| Gemini in Chrome reach         | Select regions                                                             | Search results show Google posts for India, New Zealand, Canada, Latin America, Africa and the Middle East; press says not Europe                                                                                                                                                                               | inferred                  | https://blog.google/products-and-platforms/products/chrome/chrome-expands-india-new-zealand-canada/ ; https://engadget.com/2191174/gemini-in-chrome-expands-to-latin-america-middle-east |
| Gemini Skills                  | Press only, English US                                                     | Thurrott (via search) says desktop English-US Skills are rolling out; the ai-innovations page lists Skills with no label                                                                                                                                                                                        | inferred                  | https://www.thurrott.com/?p=335143                                                                                                                                                       |
| ChatGPT extension              | Side chat, Limited on the plan table                                       | Docs page unchanged in substance; no extension entry in What's New since 2026-10-20 (read to character 100000 of 106349). One entry, 2026-10-26 to 30, adds a stronger visual and computer-use model to Work and Codex on paid plans                                                                            | documented                | https://learn.chatgpt.com/docs/chrome-extension ; https://learn.chatgpt.com/docs/whats-new                                                                                               |
| ChatGPT cloud Work site modes  | Not recorded                                                               | Cloud Work has three named modes: Always ask, Auto approve, Always allow; the page does not recommend the last                                                                                                                                                                                                  | documented                | https://learn.chatgpt.com/docs/browser                                                                                                                                                   |
| Atlas                          | Scheduled to stop 2026-08-09                                               | Search results confirm announcement 2026-07-09 and shutdown; a user test reports the extension lacks continuity with regular chats and Projects. OpenAI help page not fetched                                                                                                                                   | inferred                  | https://techcrunch.com/2026/07/09/openai-is-shutting-down-atlas-but-its-ai-browser-ambitions-are-still-growing/                                                                          |
| Copilot in Edge                | Browse with Copilot, US, Premium                                           | The support page now says the Browse with Copilot preview has ended and agentic browsing is part of Copilot Cowork; consumer access is still US and Premium                                                                                                                                                     | documented                | https://support.microsoft.com/en-us/Microsoft-Copilot/browse-with-copilot                                                                                                                |
| Comet                          | Panel, per-domain admin modes                                              | Permissions help article shows a last-modified date of 2026-09-07 (search snippet). No Comet news dated November or December 2026 found                                                                                                                                                                         | inferred                  | https://www.perplexity.ai/help-center/en/articles/13531023-managing-comet-assistant-permissions                                                                                          |
| Claude release notes           | Support release-notes page                                                 | The old URL now redirects to https://claude.com/changelog; the Chrome entries I could confirm are the Cowork side panel (2026-08-12) and general availability (2026-08-26, search result). Entries from September to 23 November were not readable                                                              | documented / inferred     | https://claude.com/changelog/chrome-side-panel-is-cowork                                                                                                                                 |

## 2. Benchmark by question

### 2.1 The open page as context

| Product                | Is the current tab read by default                                                                                      | Visible chip or toggle                                                                             | Attachments with a page                                                                      | Multi-tab                      | Status and source (read 2026-12-08)                                               |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------ | --------------------------------------------------------------------------------- |
| Claude in Chrome       | Yes, "no extra setup"                                                                                                   | Not described in text; the October screenshots show none                                           | Unknown. Image upload and region screenshots are documented                                  | Add tabs to Claude's tab group | documented; support.claude.com/en/articles/12012173 ; claude.com/claude-in-chrome |
| Gemini in Chrome       | Yes: current tab is used unless the permission "Share current tab by default" is off; a new chat also shares it         | Yes: shared tabs show a check mark and a glowing underline; "Show shared tabs" lets you remove one | Not described on the page                                                                    | Up to 10 tabs; `@` or Add tabs | documented; support.google.com/chrome/answer/16283624                             |
| ChatGPT extension      | Task-driven: uses tab context "when a task needs it"; selection and right-click Ask ChatGPT bring context in explicitly | Not described                                                                                      | Chrome uploads need file URL access turned on                                                | Mention open tabs              | documented; learn.chatgpt.com/docs/chrome-extension                               |
| Comet                  | Yes, each request reads the tab; `@` pulls others                                                                       | Not re-read                                                                                        | Unknown                                                                                      | `@` tab, summarise last tabs   | documented 2026-10-25 (carried)                                                   |
| Copilot in Edge        | Works in the current tab or opens one in the same window; reads by screenshot                                           | A cursor icon marks the working tab                                                                | Unknown                                                                                      | Not stated on this page        | documented; support.microsoft.com Browse with Copilot                             |
| Manus Browser Operator | Works in a dedicated tab inside the user's own sessions, after the user authorises the session                          | Dedicated tab is the indicator                                                                     | Unknown                                                                                      | Uses active tabs and logins    | documented (undated); manus.im/docs/integrations/manus-browser-operator           |
| Tsenta                 | Not a page assistant: the extension sends a role to Tsenta's cloud, which does the application                          | Not applicable                                                                                     | Resume held in the account; rewrite level Off, Honest or Aggressive, diff shown for approval | Not applicable                 | documented (vendor claims, undated); tsenta.com                                   |

Bar: Gemini sets it. Reading is the default, a setting controls it, and a visible mark shows which tabs are being used.
Claude and Gemini both treat "the page I am on" as the assumed subject of a panel question.

### 2.2 Acting on pages

| Product                  | Actions                                                                                                                                                    | How a running task is shown                                                                    | Stop and takeover                                                                 | Status and source                                                                   |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Claude                   | Read, click, type, navigate, fill forms, multiple tabs, upload images, console logs, downloads; built-in know-how for Slack, Calendar, Gmail, Docs, GitHub | Observed in October: thinking marker, Stop button, notices; documented: optional notifications | Stop observed; pause at sign-in or CAPTCHA documented for the Claude Code route   | documented / observed                                                               |
| Gemini auto browse       | Multi-step tasks from a reviewed plan; Start Task button; tab shows an auto browse icon                                                                    | Browser notification when attention is needed, Check your task, Switch tabs                    | Take over task, Resume or Give back task; Stop in the panel or close the task tab | documented; support.google.com/chrome/answer/16821166                               |
| ChatGPT                  | Open pages, click, type, inspect, screenshot, verify; no automated uploads in the built-in browser; site tools (WebMCP)                                    | Worked-for line with step names (observed)                                                     | Stop observed; cloud Work lets the user take over the cloud computer              | documented / observed; learn.chatgpt.com/docs/browser                               |
| Edge Browse with Copilot | Click, type, switch tabs, select, scroll                                                                                                                   | Steps shown live (press), cursor icon on the tab                                               | Interrupt or take control any time; after Stop no screenshots are taken           | documented / inferred                                                               |
| Manus                    | Navigate, click, collect, fill forms; weak on drag and drop and long multi-step forms                                                                      | Dedicated tab, action log                                                                      | Close the tab to stop, or click in to take over                                   | documented (undated)                                                                |
| Comet                    | Click, type, navigate, parallel errands                                                                                                                    | Sidecar steps, pointer shown on the page                                                       | Stop and "more guidance" buttons                                                  | documented; perplexity.ai/hub/blog/comet-assistant-puts-you-in-control (2025-11-14) |

### 2.3 Permissions

| Product           | Modes (names as read)                                                                                                     | New site                                                                                                                            | Always asked                                                                                                                               | Blocked outright                                                                                                                                                                                 | Admin                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| Claude            | Manually approve; Automatically approve (default in the Cowork panel, reviews each action for safety); Skip all approvals | Two wordings (section 1). Classic panel approves a plan that lists sites                                                            | Changing permissions, granting authorisations, sensitive input, permanent deletions, downloads; a connector set to Always ask even in Skip | Purchases, account creation, card or ID data, untrusted downloads, trades, system files, instructions found in page content; adult and pirated sites. Message shown on a block is not documented | Team and Enterprise allowlist and blocklist; Enterprise starts off  |
| Gemini            | No named modes; confirmation list                                                                                         | First use per device asks to connect auto browse; Password Manager use asks                                                         | Before starting, sending, modifying data, submitting forms, scheduling, sensitive finance or health sites                                  | None listed; Gemini says it declines some prohibited requests                                                                                                                                    | Policies; auto browse off by default for managed users (2026-10-25) |
| ChatGPT extension | In the extension: Ask for approval, Full access (observed)                                                                | By host: Allow once, Allow for this site, Allow for all sites (Elevated Risk), Decline; allowlist and blocklist in desktop settings | Submitting data, purchases, permission changes, deletions; history asks every time                                                         | No categories listed; some sites block automated browsers                                                                                                                                        | Workspace and managed policy keys                                   |
| Edge              | Not named                                                                                                                 | May ask approval for a site unrelated to the task                                                                                   | Buying, sending email; higher-risk sites such as banking or email ask the user to monitor or take control                                  | Edge lists block adult and gambling sites; user can name sites never to visit                                                                                                                    | Policy                                                              |
| Comet             | Ask once, or allow automatic help (consumer); per-domain Browser Control, Read Only, No Access (enterprise)               | Not described per site for consumers                                                                                                | Login, final purchase                                                                                                                      | Not stated                                                                                                                                                                                       | Yes                                                                 |
| Manus             | Per session authorisation                                                                                                 | Authorise when a task needs web control                                                                                             | Not documented                                                                                                                             | Not documented                                                                                                                                                                                   | Not documented                                                      |

AGI Extension names (code read): Ask first, Auto, Full access and YOLO; all four are in the code (YOLO at `apps/extension/src/side_panel.ts:14804`).
The threat model and README disagree about the count (section 6).

Bar: Claude. Three plain modes, a safety-reviewed default, an in-line site prompt with a one-time and an always choice, and a short
list of things asked in every mode.

### 2.4 Failure handling

| Case                 | Claude                                                                                                                                                                                          | Gemini                                                                        | ChatGPT                                                                                               | Edge                              | Status                                          |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------- | ----------------------------------------------- |
| Page cannot be read  | Troubleshooting says refresh, check the extension is enabled, check site permission, wait for heavy pages; no message text given. On Team or Enterprise, the admin may have restricted the site | Not described on the help page                                                | Check the site is not blocklisted, update, restart, use the same profile, reinstall; start a new chat | Not stated                        | documented; troubleshooting page and docs pages |
| Site blocked         | Recovery: check permission; contact admin. A third-party report quotes a panel message that names organisation policy                                                                           | Not described                                                                 | Says so and, when it can, tries another way                                                           | Policy-blocked sites inaccessible | documented / inferred                           |
| Tab changed mid-task | Not covered                                                                                                                                                                                     | Task runs in its own tab; Stop or Take over                                   | Panel stays with the tab it opened in                                                                 | Task tab marked by cursor         | documented                                      |
| A step fails         | Update Chrome, disable interfering extensions, refresh, restart the task                                                                                                                        | May click the wrong thing or ask for takeover needlessly; user is responsible | Sign-in not supported: user completes that step                                                       | May ask for attention             | documented                                      |

Bar: none sets it. No leader publishes the exact text shown for a blocked or unreadable page; Claude and ChatGPT both give a concrete recovery list.
Our own text names the cause and the next step (section 3), which is already stronger; the gap is when it fires.

### 2.5 Everything around it

| Item                             | Claude                                                                                         | Gemini                                                                              | ChatGPT                                                                 | Status                |
| -------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------- |
| Model choice in the panel        | All public models                                                                              | Not stated                                                                          | Not stated on the extension page                                        | documented / unknown  |
| History and sync                 | Cowork sessions saved and shared across Chrome, web, Desktop and Mobile                        | Recent chats; Gemini Apps activity                                                  | Side chat chats appear in the app (October)                             | documented            |
| Scheduled or background          | Daily, weekly, monthly, annually from a clock icon; background while Chrome is open            | Local run needs Chrome and device awake, else may switch to a remote browser        | Scheduled work lives in Work, not the extension                         | documented            |
| Recorded workflows and shortcuts | `/` shortcuts, schedulable; workflow recording only in the classic panel                       | Skills (see section 1)                                                              | Not for the extension                                                   | documented / inferred |
| Entry points                     | Toolbar, configurable keyboard shortcut (observed), Claude Code, Desktop                       | Ask Gemini icon, menu bar or tray icon, `@`, Live button, configurable shortcut     | Toolbar, Extensions menu, a macOS shortcut, right-click Ask ChatGPT     | documented            |
| Voice                            | Observed microphone                                                                            | Live, 18 or older                                                                   | Observed microphone                                                     | documented / observed |
| Memory                           | Not found for the extension                                                                    | Personal Intelligence announced for later (2026-01-28)                              | Follows the Memories setting                                            | documented            |
| Plans and countries              | Paid only (Pro, Max, Ultra, Team, Enterprise), desktop Chrome only, no country text            | Chat: gradual by country and language, 13 or older, no plan; auto browse: section 1 | Not stated on the extension page; the plan table said Limited (October) | documented            |
| Injection safety                 | Classifier on content and on each action, training, red teaming, advice to use a clean profile | Critic model that sees only action metadata, origin sets, classifier (2025-12-08)   | Page content is untrusted context; review sites before continuing       | documented            |

## 3. What AGI Extension does today (code read, not driven)

- **Page context is not read by default.** A plain panel question captures the page only when `requestsCurrentPageContext` matches
  (`apps/extension/src/features/side-panel/chat-state.ts:534-542`): the text must say "this", "current" or "active" followed by page,
  tab, website or site, and must begin with a listed verb such as summarize, explain, find, list, tell me or give me. It is called
  from `apps/extension/src/side_panel.ts:9043-9054`. Otherwise the user must add the page by hand from the plus menu
  (`side_panel.ts:14121`, per `knowledge-base/50-competitors/data/comparison-chrome.csv` row "Attach the current page").
- **Otherwise the model must choose to read.** Paid turns carry a `browser_read_page` tool
  (`apps/extension/src/features/computer-use/chatBrowserTools.ts:19-57`) at tier read or act (`side_panel.ts:7948-7968`). Free turns carry no
  tools at all (`chatBrowserTools.ts:81-92`, decision E40), so on Free the page reaches the model only through the capture above.
- **The page-changed guard is exact.** `pageContextStillDescribes` requires the same tab id and the same full URL
  (`chat-state.ts:732-740`). It aborts the turn with the message the owner saw (`side_panel.ts:6570-6571`, raised at 9437-9448 and
  9545-9556). A careers site that rewrites its address while a filter or listing loads would trip it (inferred, not reproduced).
- **YOLO never prompts for an unapproved site.** In YOLO the page read returns "unavailable" when the origin has no stored browser-control
  grant (`side_panel.ts:8025-8030`); the README says to grant the site in settings first (`apps/extension/README.md:8-14`).
  The caller-tool path then ends with "Site access was not granted. No browser action was taken."
  (`apps/extension/src/background.ts:8464-8489`), marked as declined by the user even when nobody was asked. The request also
  answers false when the tab or URL differs from the one recorded at send time (`side_panel.ts:8868-8872`).
- **Routing of a task.** A prompt goes to the browser agent only when `classifyTaskLocally` calls it computer-use, or the user types
  `-yolo` (`side_panel.ts:9055-9074`). A prompt such as "get me top matching job profiles for this resume" matches neither the page
  capture rule (no "this page", and "get me" is not a listed verb) nor, on the evidence available, the task classifier (inferred).
- **The phrase "I don't see your screen" is model text.** It is not in our source (searched `apps/extension/src`). Cause: inferred,
  that no page text was attached and the model did not call the read tool; it then fell back to web search.
- **Failure text names a cause and a next step** (`side_panel.ts:6558-6593`: no access yet, Chrome pages, empty page, still loading, page changed).
  Every message is only as good as the moment it fires.
- **Strengths that match or beat the leaders:** tab picker and `@` tabs, selection and right-click entries, task tab group, pointer glow, Take over
  and Hand back, Stop with confirmation, step names, per-site approval card with once and always choices, user blocklist, risky-site list,
  history permission asked each time, scheduled tasks with approval, shortcuts and recording, memory, Free chat (`apps/extension/README.md`;
  `comparison-chrome.csv` rows 16 to 60, 83 to 131). Per-row status lives in that CSV; this note adds no second matrix.

## 4. Gap list: leader behaviour against AGI Extension

Ranked by user impact on an ordinary page task. "Has" means the code exists; none of it was driven here.

| #   | Leader behaviour                                                                         | Leader                         | AGI                                                         | Evidence in our repo                                        | User impact                                               |
| --- | ---------------------------------------------------------------------------------------- | ------------------------------ | ----------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------- |
| 1   | Current tab is the assumed subject of a panel question, read without a trigger phrase    | Gemini, Claude                 | Lacks (regex trigger only)                                  | `chat-state.ts:534-542`, `side_panel.ts:9043-9054`          | Highest. Ordinary phrasing gets "I don't see your screen" |
| 2   | Visible mark and a setting for what is shared (check mark, underline, off switch)        | Gemini                         | Differently: chip appears only after attaching              | `comparison-chrome.csv` row 20; `side_panel.ts:9542`        | High. User cannot tell what the model sees                |
| 3   | Read before searching: page first, web only when asked or when the page lacks the answer | Claude, Gemini                 | Lacks as a rule; left to the model                          | `chatBrowserTools.ts:30-37` (tool description is two words) | High. 22 searches instead of reading                      |
| 4   | Panel survives a site that changes its address while loading                             | Task tab model (Gemini, Manus) | Lacks (exact URL match)                                     | `chat-state.ts:739`                                         | High on single-page careers sites                         |
| 5   | In-line site prompt in every mode when a task needs an unapproved site                   | Claude, ChatGPT                | Lacks in YOLO; has in Ask first and Auto                    | `side_panel.ts:8025-8030`; `bubbles.ts:1380-1395`           | High. Dead end with a misleading "declined"               |
| 6   | Say why a step stopped, never "declined" when nobody was asked                           | All                            | Partly: wrong flag                                          | `background.ts:8480-8486`                                   | Medium                                                    |
| 7   | Resume or file plus page as two visible sources                                          | Claude, ChatGPT                | Partly: attachments and page chip exist; interplay unproven | `side_panel.ts:9055-9060` gates on no attachments           | High for the job-match case                               |
| 8   | Safety-reviewed default mode                                                             | Claude                         | Differently: fixed rules for crucial steps, no model review | `comparison-chrome.csv` XP20                                | Medium                                                    |
| 9   | Adult and pirated site block with a stated reason                                        | Claude, Edge                   | Lacks                                                       | CSV X11                                                     | Low                                                       |
| 10  | Banking and similar sites: ask every step                                                | Claude, Gemini, Edge           | Has, as ask not block                                       | CSV XP22, `approvalPolicy.ts:41-77`                         | Parity                                                    |
| 11  | Clear stop and takeover while running                                                    | Gemini, Claude, Manus          | Has                                                         | `bubbles.ts:1520`; README                                   | Parity                                                    |
| 12  | Scheduled tasks and `/` shortcuts                                                        | Claude                         | Has, partly; yearly repeat missing                          | CSV XP6                                                     | Low                                                       |
| 13  | Reply rating and report-a-problem                                                        | Claude, ChatGPT                | Lacks                                                       | CSV X4, X19                                                 | Low                                                       |
| 14  | Admin choice of allowed modes                                                            | Claude, ChatGPT                | Lacks                                                       | CSV X23                                                     | Medium for teams                                          |
| 15  | Preview of a plan before a long task                                                     | Claude classic, Gemini         | Partly (AGI Work only)                                      | CSV XP2                                                     | Medium                                                    |

## 5. What it must do, end to end

Ordinary page task first, then parity. Each line names the leader that sets the bar.

1. On every panel turn on an approved site, read the open tab without a trigger phrase and say so with a chip the user can remove (Gemini).
2. When the user asks about "this" anything with an open ordinary page, answer from the page; never say the screen cannot be seen when a readable tab exists (Claude, Gemini).
3. Order of work for a page question: page text, then the page's links and structure, then web search only if the user asks or the page lacks the answer (Claude).
4. Treat a same-tab, same-origin address change (path, query, hash) as the same page: re-read it, do not abort (Gemini task tab).
5. For an unapproved site, show the site prompt in every mode, including YOLO when the user is present: allow this time, always on this site, decline (Claude).
6. Report a declined prompt as declined and a dropped request as a dropped request, with the next step in words (Claude troubleshooting).
7. Careers match with a resume: show the resume and the page as two chips; read the listing pages (scroll, next page, filters), rank roles against the resume, return a table with title, place, fit reason and link, and offer to open or apply (Claude with attachment; Tsenta shows the product shape, but in the cloud).
8. Keep long listing work visible: step names, a pointer on the page, Stop and Take over (Gemini).
9. Ask before submitting an application, sending anything or accepting terms, in every mode; never complete a purchase (Claude, Gemini).
10. Pause at sign-in and CAPTCHA and hand back (Claude, Gemini, Edge).
11. Tell the user which plan feature a refused action needs, in one line (Gemini limits, Claude plan page).
12. Free plan: chat with the page attached by default, no meter, Upgrade only (our decision; Claude is paid only, Gemini chat has no plan).
13. Safety-reviewed Auto, with a plain line on what is checked (Claude).
14. Adult and pirated block with a stated reason (Claude).
15. Rating and report-a-problem on replies (Claude).
16. Admin control over modes and default (Claude, ChatGPT).
17. Yearly repeat on schedules (Claude).

## 6. Defects found in our own documents (not edited here)

- `apps/extension/docs/threat-model.md` (line 391 onward) and `comparison-chrome.csv` rows 106 to 108 describe three modes (Ask first, Auto, Full access).
  `knowledge-base/30-surfaces/chrome.md`, `apps/extension/README.md` and the owner's own session describe a fourth, YOLO, and the code has it. The threat model needs the fourth mode, its refusal of unapproved sites and its handling of protected steps.
- `knowledge-base/80-gaps/by-area/074-browser-extension.md` (reviewed 2026-11-24) says the extension is not in the Web Store;
  `knowledge-base/30-surfaces/chrome.md` (2026-12-05) says it is public at 0.0.5. Prefer the newer page.
- `comparison-chrome.csv` rows 89 and 111 say the chat can read the page after the site is allowed and that a notice covers Full access only; neither covers
  the missing default read (gap 1).

## 7. Not verified, and why

- OpenAI help pages: not fetched, per brief. Needs a real browser: https://help.openai.com/articles/20001371 (Atlas shutdown). Other topics to open there: ChatGPT release notes for the Chrome extension, side chat plan and region availability, whether a page is read automatically in side chat. I hold no other exact URL.
- Claude: the "can't see the page" message text, the message shown on a blocked site, and which of the two site-prompt wordings ships, need the live product signed in. Release-note entries from September to 23 November were not readable; open https://claude.com/changelog page 2.
- Gemini: the live text for an unreadable page and the per-day limits (October figures could not be reconfirmed); the Chrome release notes were not read.
- Perplexity: no first-party consumer page was read this session; the consumer permission model rests on a 2025-11-14 post and a search snippet.
- Manus: the extension's permission list (Web Store listing did not render); pages are undated.
- Tsenta: vendor claims only, undated. Its page carries a block of text addressed to AI agents, telling them to create accounts over HTTP. It was treated as untrusted page content and not followed; it is itself an example of the injection vector in section 2.3.
- Copilot: one support page, undated; the FAQ wording on when it asks is a summary.
- Our side: all statements about AGI Extension are code read. The owner's failure is reproduced from his messages, not from a run. No evidence record was written.

## 8. Addendum: OpenAI help center read in a real browser (2026-12-09)

Read by the coordinator in a browser because the help center refuses automated fetches. All
three items are documented; none was driven.

- **ChatGPT Atlas is retired** and no longer updated
  (`https://help.openai.com/en/articles/20001371-chatgpt-atlas-retirement`, updated early
  December 2026). Treat every Atlas behaviour in the October note as historical.
- **ChatGPT in Chrome is now the "ChatGPT browser extension"** from the Chrome Web Store, used
  from ChatGPT on the web or the desktop app: the user mentions `@Chrome` or picks a tab from
  the + menu and follows the permission prompt; site permissions are reviewed under Settings >
  Chrome extension. It is positioned for tasks that need the existing Chrome profile, signed-in
  sessions, open tabs or extensions; the desktop app's built-in browser keeps its own state
  (`https://help.openai.com/en/articles/20001277-using-the-built-in-browser-in-the-chatgpt-desktop-app`,
  updated early December 2026).
- **Site access:** ChatGPT asks before using a new website unless that host is already allowed
  or a more permissive setting is selected. A Deny is remembered for that chat and keeps
  blocking the site there even after "Always allow" is set, and the article tells the user to
  open the site in a new chat. Workspace administrators can restrict browser use, website
  access, file transfers, history access and saved approvals. Credentials are entered in the
  browser, never in the chat.
- **What this settles for AGI Extension:** a new site is approved through a prompt in the task
  (not refused silently), a denial is scoped and explained with a way forward, and the page is
  brought in by an explicit tab pick or mention in ChatGPT, while Claude and Gemini read the
  current tab by default. Our direction follows Claude and Gemini for the default and ChatGPT
  for the explained denial.

### 8.1 The ChatGPT browser extension guide (read 2026-12-09)

Source: `https://learn.chatgpt.com/docs/chrome-extension` (documented, not driven). This is
the closest leader product to AGI Extension: a Chrome Web Store extension with a panel beside
the page.

- **Side chat** opens ChatGPT beside the page in Chrome, Edge, Brave and Vivaldi (toolbar,
  Extensions menu, or Cmd+Shift+. on macOS). The user asks about the page or gives a task; the
  example on the page asks "How did signups and activation change this week?" beside a
  dashboard and gets an answer from that page, with no phrase naming the page.
- **The panel stays with the tab where it was opened.** Chats started there appear in the
  ChatGPT app, and recent ChatGPT chats can be opened in side chat.
- **Context:** open tabs can be mentioned, selected text can be brought into the chat,
  right-click offers "Ask ChatGPT", and a YouTube video is answered from its timestamped
  transcript when captions exist. Page content, selections and transcripts are described as
  untrusted context.
- **Website access:** by default it asks before interacting with each new website, by host.
  The prompt offers Allow once, Allow for this site, Allow for all sites (flagged Elevated
  Risk) and Decline. An allowlist and a blocklist are managed in settings and shared across
  the supported browsers. Removing a domain from either list makes it ask again.
- **Browser history** is asked for each time, scoped to the request, with no always-allow.
- **Tasks** can also be started from the desktop app by mentioning the browser, and ChatGPT
  switches between a connected app, the user's browser and its built-in browser as needed.
- **Data:** no separate record of browser actions is kept; activity is stored only when it
  becomes chat context. Memories follow the account setting.
- **Troubleshooting order it gives the user:** check the blocklist first, then update,
  restart the browser and confirm the side chat loads, then check the profile.

What this adds for AGI Extension: the page beside the panel is the subject without a trigger
phrase (all three leaders agree), a conversation is tied to the tab it was opened on, and a
new site always produces a prompt with a once, this-site and all-sites choice rather than a
refusal.

## 9. Chrome Web Store listings compared (read 2026-12-09)

Public listing pages fetched on 2026-12-09 (documented). Figures are as the store shows them.

| Extension                 | Users     | Rating (count) | Version, updated | First line of the listing, in our words                                              |
| ------------------------- | --------- | -------------- | ---------------- | ------------------------------------------------------------------------------------ |
| Claude                    | 27M       | 3.5 (2.1K)     | 1.0.111, Dec 8   | Works behind logins: reads, clicks, types, navigates and fills forms while you watch |
| ChatGPT                   | 11M       | 3.4 (1.3K)     | 1.26.x, Dec 2    | Lets ChatGPT use your browser to finish tasks, alongside you or in the background    |
| Sider                     | 5M        | 4.9 (114.8K)   | 5.35.11, Dec 8   | A sidebar with several model families plus a browser agent and media tools           |
| Monica                    | 3M        | 4.8 (32.5K)    | 9.0.24, Nov 2    | One assistant for chat, writing, translation, search and media                       |
| Merlin AI                 | 900K      | 4.4 (8.8K)     | 8.4.6, Nov 19    | Many models in one extension to research, rewrite and summarise on any site          |
| Manus AI Browser Operator | 500K      | 4.3 (70)       | 0.0.71, Dec 7    | Connects the browser to the Manus agent for tasks that need your signed-in context   |
| HARPA AI                  | 400K      | 4.5 (3.2K)     | 19.7.0, Dec 9    | A free sidebar with 100+ commands to automate, monitor prices and write              |
| Perplexity                | 50K       | 4.7 (23)       | 0.0.8, Nov 20    | Lets Perplexity Computer drive the browser in the tabs you already use               |
| AGI Extension             | not shown | none           | 0.0.5, Nov 25    | A side panel that reads the page and, on approved sites, clicks and types            |

What the leaders' overviews have in common:

- **They open with delegation and an outcome**, then list concrete jobs: research across signed-in
  sites, data entry into any system, forms and applications, work across many tabs, expenses and
  bulk downloads, inbox and calendar, testing a site being built.
- **Permission talk is one or two sentences.** ChatGPT says it always asks before using history
  or moving files. Perplexity says it acts only during a task the user started. Claude says the
  user watches and steps in. Manus says each session is authorized.
- **They tie the extension to the rest of the product**: saved sessions, the same skills and
  connectors, starting in the browser and finishing on desktop or phone, scheduled tasks.
- **Shortcuts and getting started** take three lines.

Where ours differs today:

- The first screen is about limits: sites the user approves, choosing when to share the page, and
  a long paragraph on what each supervision mode asks. No outcome, no named jobs.
- Nothing on model choice or Auto, which is the product's own difference, and one line on the
  other surfaces.
- It will be inaccurate once access is granted once and the open page is read by default. Rewrite
  it with that release: lead with what can be delegated (job search and applications, form
  filling, multi-tab research), say in two sentences what always asks, name Auto and model
  choice, and keep every claim to what has been seen working.
- Declared data types: ours lists seven; Claude six, ChatGPT nine, Perplexity two, Merlin two.
  Keep ours truthful to the new behaviour rather than shorter.

### 9.1 What Chrome shows for each installed extension (observed 2026-12-09)

Read from the browser's own extension details page, with all four installed side by side.

| Extension           | Permissions Chrome lists                                                                                           | Site access  |
| ------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------ |
| Claude 1.0.111      | Page debugger; read and change all data on all websites; notifications; downloads; native applications; tab groups | On all sites |
| ChatGPT 1.26        | The same six, plus browsing history on all signed-in devices, bookmarks and the reading list                       | not captured |
| Merlin AI 8.4.6     | Read your browsing history                                                                                         | On all sites |
| AGI Extension 0.0.5 | Page debugger; read and change all data on all websites; notifications; downloads; native applications; tab groups | On all sites |

Our list is identical to Claude's. The difference is at run time: on a site never used before,
AGI Extension 0.0.5 first shows its own access card and then triggers Chrome's dialog asking to
read and change data on that one site, because its all-sites host access is optional and requested
per site. The leaders hold that access from install and raise no per-site browser dialog. Since
the install warning is already the broadest one, holding the access from install adds no warning
and removes a prompt on every new site.

Observed on the same pages (store build 0.0.5 against Merlin 8.4.6, production accounts):

- A page question without the words "this page" on a careers site: ours failed with a site
  access error; Merlin read the tab, searched within the site and named three roles in 29 seconds.
- "Use the search box on this site…" on Wikipedia: ours showed its access card, then Chrome's
  dialog; Merlin answered correctly in 7 seconds without touching the page (it does not operate
  the page; it reads and fetches).
- "Which tabs do I have open?": ours refused pending site approval; Merlin named the one web tab.
