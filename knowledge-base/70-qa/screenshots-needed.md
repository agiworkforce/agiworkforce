---
id: "DOC-70-qa-screenshots-needed"
type: "qa-method"
title: "Reference screenshots needed from ChatGPT and Claude"
last_reviewed: "2026-12-12"
revision: "deb9293924"
---
# Reference screenshots needed from ChatGPT and Claude

Leader references for fixing AGI Workforce. Existing captures live in `~/agiworkforce-archive/screenshots/ClaudeDesktopScreenshots` (49), `~/agiworkforce-archive/screenshots/ChatGPTDesktopScreenshots` (105) and `~/agiworkforce-archive/screenshots/competitor_mobile_pics` (229, named `product.area.state`). Numbered contact sheets and number-to-file indexes are in `evidence/references/` (`claude-desktop-sheet-*.jpg`, `chatgpt-desktop-sheet-*.jpg`, `*-index.txt`). Save new captures in the matching product folder and set the row to Available with its path.

## Checked 2026-12-12

The folders named above (`~/agiworkforce-archive/screenshots/...`) are not on this machine, and `70-qa/evidence/` is git-ignored, so which rows are still Needed could not be checked from the repository; the capture statuses below are the owner's and keep their 2026-11-25 values. What was checked: the AGI issues the rows inform still exist as features (share, project, usage limit, file cards, model picker), and the commits named (`102969308d`, `256e00b1cc`) are on `origin/main`. The leader study of 2026-12-07 (`50-competitors/`) holds evidence addresses for Claude, ChatGPT and Gemini, not captures, so it does not close any row. This page is not a build output.

## Already available

| Product and surface | Covers | Use for | Path |
|---|---|---|---|
| Claude for Mac | Sign-in and Google hand-off | S3 sign-in screens | ClaudeDesktopScreenshots #1-6 |
| Claude for Mac | Home, composer, + menu, connectors, skills, projects, plugins submenus | Composer, + menu, greeting | ClaudeDesktopScreenshots #7-16 |
| Claude for Mac | Code sessions, environment, terminal, simulator | Code surface | ClaudeDesktopScreenshots #17-30 |
| Claude for Mac | Settings panes (general, account, privacy, billing, usage, capabilities, memory, design systems, extensions, developer, skills, connectors, plugins) | Settings layout and copy length | ClaudeDesktopScreenshots #31-49 |
| ChatGPT for Mac | Home Chat/Work, Codex, Scheduled, Library, Plugins, Projects, account menu | Home, sidebar, library | ChatGPTDesktopScreenshots #1-20 |
| ChatGPT for Mac | Settings panes including Usage & billing analytics, Data controls, Storage | Settings, W-19 usage | ChatGPTDesktopScreenshots #21-71 |
| ChatGPT for Mac | One chat rendering every content type: markdown, tables, charts, checklists, galleries, maps, email draft, editable document, code blocks with preview, JSON, diff, logs, SQL, math, citations, status labels, follow-ups, file cards, transcript, timeline | Content rendering (areas 20-22) | ChatGPTDesktopScreenshots #72-105 |
| ChatGPT and Claude iOS | Projects, library, voice, billing and limits (incl. weekly limit used), settings, composer, add menu, model picker, code | Mobile and W-19 limit copy | competitor_mobile_pics (by name) |

## Still needed

Each row: product and app; what to inspect and the AGI issue it informs; the exact prompt; the UI steps; what must be visible; status and path.

| # | Product and surface | Feature, and AGI issue it helps | Exact prompt | UI steps | Capture requirements | Status and location |
|---|---|---|---|---|---|---|
| 1 | Claude for Mac (or claude.ai) | Artifact panel header and version control; AGI artifact header (fixed in 102969308d, compare density, version and action placement) | Create an HTML artifact: a small calculator with two labeled number inputs, prefilled 17 and 19, that shows their sum live. | Send. Click the artifact card to open the panel. Then send: Change the second input default to 20. Open the version selector. Narrow the window to about 900 px wide. | Panel header with title, Preview/Code toggle, version selector open showing two versions, all header actions; one capture wide, one narrow | Needed |
| 2 | ChatGPT for Mac | Canvas header, version history, code preview; same AGI issue as row 1 | Open a canvas and write a small HTML calculator with two labeled number inputs, prefilled 17 and 19, showing their sum live. | Send. Open the canvas. Send: Change the second input default to 20. Open version history. Toggle preview/code. | Canvas toolbar, title, preview and code views, version history list | Needed |
| 3 | Claude for Mac | Message actions, edit-and-branch, stop and retry; AGI W-3 (edit branches, Stop, regenerate) | Our test parcel code is VELA-74. | Send. Hover the user message, click Edit, change to VELA-75, save. Ask: What is our test parcel code? Then ask: Write a 900-word story about a lighthouse keeper, and press Stop halfway. Click Retry. | Hover action row on user and assistant turns, branch counter (1/2), stopped-response state, retry result with its counter | Needed |
| 4 | ChatGPT for Mac | Same as row 3 | Same as row 3 | Same as row 3 | Same as row 3 | Needed |
| 5 | Claude for Mac | Attachment chips in composer and sent message; AGI W-4 (chip layout, remove control, previews) | Which station does the parcel in the PDF go to, and how many shapes are in the image? | Attach `knowledge-base/70-qa/results/basics/fixtures/route-brief.pdf` and `tiles.png` before sending; capture before and after send; open the image preview. | Staged chips with remove controls, sent message with file cards and thumbnail, image preview viewer | Needed |
| 6 | ChatGPT for Mac | Same as row 5 | Same as row 5 | Same as row 5 | Same as row 5 | Needed |
| 7 | Claude for Mac | Web search answer with citations and sources list; AGI W-5 (citation chip, sources panel) | Search the web: who publishes the HTML Living Standard? Cite the official source. | Turn on web search if off. Send. Open the sources list. | Answer with inline citations, sources panel or list | Needed |
| 8 | ChatGPT for Mac | Same as row 7 | Same as row 7 | Same as row 7 | Same as row 7 | Needed |
| 9 | Claude for Mac | Model picker open; AGI W-6 (picker grouping, Free with no Auto) | (none) | Click the model selector in the composer. | Full open picker with all groups and descriptions | Needed |
| 10 | ChatGPT for Mac | Same as row 9 | (none) | Click the model selector. | Same as row 9 | Needed (ChatGPTDesktopScreenshots #4 shows only part of a menu) |
| 11 | Claude for Mac | Share chat dialog and the signed-out shared page; AGI W-14 | Write a two-line haiku about parcels. | Send. Open Share, create a link. Open the link in a private window. | Share dialog with visibility choices, shared page signed out | Needed |
| 12 | ChatGPT for Mac | Same as row 11 | Same as row 11 | Same as row 11 | Same as row 11 | Needed |
| 13 | Claude for Mac | Sidebar chat row menu (rename, star, project, delete) and delete confirmation; AGI W-13 | (none) | Hover a chat in the sidebar, open its menu, choose Delete but do not confirm. | Row menu open, delete confirmation dialog text | Needed |
| 14 | ChatGPT for Mac | Same as row 13, plus archive | (none) | Same as row 13, include Archive | Same as row 13 | Needed |
| 15 | Claude for Mac | Word, Excel and PowerPoint file outputs and their cards; AGI W-9 | Create a Word document, an Excel spreadsheet and a PowerPoint deck, each summarizing 2 red units and 3 blue units, total 5. The spreadsheet must compute the total with a formula. | Send. Wait for all files. | File cards for each output with names and actions; a failed-file state if one occurs | Needed |
| 16 | ChatGPT for Mac | Same as row 15 | Same as row 15 | Same as row 15 | Same as row 15 (ChatGPTDesktopScreenshots #101 shows a file card only) | Partial |
| 17 | ChatGPT for Mac | Image generation and edit, with version navigation; AGI W-7 | A blue circle above a yellow square on a plain white background, flat simple shapes. | Send. Then: Make only the circle red. | Generated image, edit result, any version navigation under the image | Needed |
| 18 | Claude for Mac | Usage limit reached in a chat and the upgrade path; AGI W-19 (limit banner, upgrade dialog) | (none) | Only when the account is already at a limit; open the upgrade option shown. | Limit message in the composer area, upgrade dialog or page | Needed (iOS limit state available: competitor_mobile_pics chatgpt.billing.usage-and-limits.weekly-limit-used) |
| 19 | Claude for Mac | Project page with instructions and files, chat inside a project; AGI W-11 | Finish answers with END-42. (as project instructions) | Create a project, add the instruction and route-brief.pdf, start a chat: Which station does the parcel go to? | Project page, instructions field, files list, in-project chat answer | Needed on desktop (iOS available: competitor_mobile_pics claude.projects.*) |
| 20 | ChatGPT for Mac | Notification and background completion for a long reply; AGI agent-run notice change (256e00b1cc) | Write a 1500-word story about a lighthouse keeper. | Send and switch to another app until it finishes. | Any notification or badge shown for an ordinary reply | Needed |
