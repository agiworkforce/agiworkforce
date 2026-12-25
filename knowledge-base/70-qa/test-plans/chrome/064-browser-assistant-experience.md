---
id: "PLAN-chrome-064"
type: "test-plan"
title: "Chrome · 64. Browser-assistant experience"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "64"
---
# Chrome · 64. Browser-assistant experience

21 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S64.01 Current-page context.

- **Expected:** The assistant reads the page open in the user's browser and answers with it as context.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:6544; apps/extension/src/side_panel.ts:10565; apps/extension/src/features/cloud-bridge/managedChatHandler.ts:461
- **Where to find it:** Chat tab > + (Add attachment) > Add the browser page (labels found in the code)
- **Needs:** a normal website tab open

## S64.02 Selected-text context.

- **Expected:** Text the user highlights on a web page reaches the assistant as context for a question.
- **Code:** done. Evidence moved: apps/extension/src/background.ts:7455; apps/extension/src/background.ts:7608; apps/extension/src/side_panel.ts:10950 (quoted code not found in the file now)
- **Where to find it:** Chat tab > + (Add attachment) > Add selected text (labels found in the code)
- **Needs:** a normal website and the site approved in Extension settings

## S64.05 Page summary.

- **Expected:** One action summarizes the page the user is viewing.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6869 (quoted code not found in the file now); apps/extension/src/side_panel.ts:4556 (quoted code not found in the file now); apps/extension/src/side_panel.ts:10565
- **Where to find it:** Right-click page background > Summarize this page (labels found in the code)
- **Needs:** a normal website tab

## S64.06 Question about page.

- **Expected:** The user asks a free-form question and the answer uses the current page's content.
- **Code:** done. Evidence present: apps/extension/src/features/content/in-page-panel/panel.ts:565; apps/extension/src/side_panel.ts:6544; apps/extension/src/features/cloud-bridge/managedChatHandler.ts:461
- **Where to find it:** Website tab > Ask AGI launcher (round button at the edge of the page) > text box 'Ask one question about this page…' (labels found in the code)
- **Needs:** an approved website and the Page assistant overlay setting on

## S64.07 Question about video/transcript.

- **Expected:** The assistant answers questions about a video on the page using its transcript.
- **Code:** done. Evidence present: apps/extension/src/features/content/in-page-panel/youtubeTranscript.ts:290; apps/extension/src/features/content/in-page-panel/youtubeTranscript.ts:164; apps/extension/src/features/content/in-page-panel/youtubeTranscript.ts:270; apps/extension/src/features/content/in-page-panel/panel.ts:537; apps/extension/src/features/content/in-page-panel/panel.ts:518
- **Where to find it:** YouTube watch page > Ask AGI launcher > Summarize video, Key timestamps or Q&A (labels found in the code)
- **Needs:** a YouTube video with captions

## S64.08 Browser side conversation.

- **Expected:** A chat sits beside the page in the browser and keeps its own conversation while the user browses.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:4802 (quoted code not found in the file now); apps/extension/manifest.json:84; apps/extension/src/side_panel.ts:6861 (quoted code not found in the file now)
- **Where to find it:** Toolbar AGI icon (or Open AGI side panel shortcut) > Chat tab (labels found in the code)
- **Needs:** a signed-in AGI account

## S64.10 Open URL.

- **Expected:** The assistant opens a web address in the browser for the user.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/computerUsePanel.ts:1597; apps/extension/src/side_panel.ts:14042; apps/extension/src/features/computer-use/agentLoop.ts:871
- **Where to find it:** Computer Use tab > Task > Start (labels found in the code)
- **Needs:** a signed-in AGI account and an approved site

## S64.14 Website search.

- **Expected:** The assistant runs a search on a website and reads the results back.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/computerUsePanel.ts:1597; apps/extension/src/side_panel.ts:13949; apps/extension/src/background.ts:6700
- **Where to find it:** Computer Use tab > Task > Start (labels found in the code)
- **Needs:** a signed-in AGI account and an approved site

## S64.15 Form filling.

- **Expected:** The assistant fills in a web form on the user's behalf.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:14042; apps/extension/src/background.ts:6700
- **Where to find it:** Computer Use tab > Run Autofill (job application pages), or Computer Use tab > Task > Start (other forms) (labels found in the code)
- **Needs:** a web form and a signed-in AGI account

## S64.16 Multi-step website task.

- **Expected:** The user gives a goal and the assistant carries it out over several steps on websites.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/computerUsePanel.ts:1655; apps/extension/src/side_panel.ts:13949
- **Where to find it:** Computer Use tab > Task > Start (labels found in the code)
- **Needs:** a signed-in AGI account and an approved site

## S64.17 Structured site-tool invocation.

- **Expected:** The assistant calls tools a website declares (e.g. WebMCP) instead of clicking through the page.
- **Code:** done. Evidence moved: apps/extension/src/background.ts:1379 (quoted code not found in the file now); apps/extension/src/background.ts:4271 (quoted code not found in the file now); apps/extension/src/features/computer-use/agentLoop.ts:525 (quoted code not found in the file now)
- **Where to find it:** Computer Use tab > Task > Start, on a website that declares its own tools (labels found in the code)
- **Needs:** a website that declares WebMCP tools

## S64.18 Visible action timeline.

- **Expected:** Each browser action the assistant takes is listed for the user as it happens.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:14042; apps/extension/src/features/side-panel/computerUsePanel.ts:1932
- **Where to find it:** Computer Use tab > Assistant steps (labels found in the code)
- **Needs:** a signed-in AGI account and an approved site

## S64.19 Live browser preview.

- **Expected:** The user can watch the browser the assistant is driving while it works.
- **Code:** done. Evidence present: apps/extension/src/features/computer-use/agentLoop.ts:179; apps/extension/src/features/side-panel/computerUsePanel.ts:1837
- **Where to find it:** Computer Use tab > Assistant steps > Screenshot captured (labels found in the code)
- **Needs:** a signed-in AGI account and an approved site

## S64.20 Active-tab indicator.

- **Expected:** A visible marker shows which tab the assistant is working in.
- **Code:** done. Evidence moved: apps/extension/src/background.ts:1426 (quoted code not found in the file now); apps/extension/src/background.ts:6794; apps/extension/src/content.ts:1846 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. A tab already in a Chrome tab group is not regrouped (apps/extension/src/background.ts markComputerUseTab). The right-click item Add Tab to AGI Group is a separate manual control.

## S64.21 Login handoff.

- **Expected:** When a site needs the user to sign in, the assistant pauses, lets them sign in, then continues.
- **Code:** done. Evidence present: apps/extension/src/features/computer-use/agentLoop.ts:1129; apps/extension/src/features/computer-use/agentLoop.ts:1476; apps/extension/src/background.ts:1066; apps/extension/src/features/side-panel/computerUsePanel.ts:1322
- **Where to find it:** Computer Use tab > Task > Start, on a site that asks you to sign in during the task (labels found in the code)
- **Needs:** a site that asks you to sign in during a task, a signed-in AGI account, an approved site

## S64.22 Human verification handoff.

- **Expected:** When a site shows a CAPTCHA or human check, the assistant hands it to the user and resumes after.
- **Code:** done. Evidence moved: apps/extension/src/features/computer-use/agentLoop.ts:1129; apps/extension/src/background.ts:4480 (quoted code not found in the file now)
- **Where to find it:** Computer Use tab > Task > Start, on a page that shows a CAPTCHA or human check (labels found in the code)
- **Needs:** a page that shows a CAPTCHA or human check, a signed-in AGI account, an approved site

## S64.25 Pause/stop.

- **Expected:** The user can pause or stop the assistant's browser task at any moment.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/computerUsePanel.ts:1224; apps/extension/src/features/side-panel/computerUsePanel.ts:1337; apps/extension/src/background.ts:4480 (quoted code not found in the file now)
- **Where to find it:** Computer Use tab > Stop (shown while a run is active), or Take over (labels found in the code)
- **Needs:** a signed-in AGI account and an approved site

## S64.26 Download review.

- **Expected:** Files the assistant downloads are approved and listed so the user can review them.
- **Code:** done. Evidence present: apps/extension/src/features/computer-use/approvalPolicy.ts:358; apps/extension/src/features/computer-use/agentLoop.ts:939; apps/extension/src/side_panel.ts:14042
- **Where to find it:** Computer Use tab > Task > Start, on a page that offers a file to download (labels found in the code)
- **Needs:** a page that offers a file to download

## S64.27 Upload review.

- **Expected:** Before the assistant uploads a file to a website the user reviews and approves it.
- **Code:** done. Evidence present: apps/extension/src/features/computer-use/approvalPolicy.ts:359; apps/extension/src/side_panel.ts:14042
- **Where to find it:** Computer Use tab > Task > Start, on a page with a file upload control (labels found in the code)
- **Needs:** a file to upload

## S64.28 Website permission controls.

- **Expected:** The user decides which websites the assistant may read or act on.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:7640 (quoted code not found in the file now); apps/extension/src/features/options/site-permission-policy.ts:236 (quoted code not found in the file now); apps/extension/src/features/site-policy/store.ts:27
- **Where to find it:** More > Extension settings > Permissions (labels found in the code)
- **Needs:** a normal website tab to test with

## S64.32 Browser-task result summary.

- **Expected:** When a browser task ends the assistant reports what it did and what still needs the user.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/computerUsePanel.ts:1932; apps/extension/src/side_panel.ts:14042
- **Where to find it:** Computer Use tab > Assistant steps > Agent finished (labels found in the code)
- **Needs:** a signed-in AGI account and an approved site
