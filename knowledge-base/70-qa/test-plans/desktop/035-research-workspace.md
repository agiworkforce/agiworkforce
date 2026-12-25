---
id: "PLAN-desktop-035"
type: "test-plan"
title: "Desktop · 35. Research workspace"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "35"
---
# Desktop · 35. Research workspace

26 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S35.01 Research-task creation.

- **Expected:** The user can start a Deep Research task from the product and it runs as a research run.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6107; apps/web/lib/hooks/useChatStream.ts:4600; apps/web/app/api/llm/v1/chat/completions/route.ts:568
- **Where to find it:** Composer "More composer options" (+ button) > Deep Research, then type a question and press "Send message" (labels found in the code)
- **Needs:** a paid plan (a Free trial account sees "Upgrade to use Deep Research" and cannot turn it on)

## S35.02 Objective and deliverable selection.

- **Expected:** Before a research run starts, the user states the objective and chooses the deliverable (e.g. summary vs full report, format).
- **Code:** done. Evidence present: apps/web/features/chat/components/research/ResearchPlan.tsx:219; apps/web/features/chat/pages/WebChatPage.tsx:6265; apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:1420
- **Where to find it:** After sending with Deep Research: "Research plan" card > "Deliverable" section (labels found in the code)
- **Needs:** a paid plan with Deep Research on

## S35.04 Editable research plan.

- **Expected:** The research plan is shown before searching and the user can edit its steps (add/remove/reword) before approving.
- **Code:** done. Evidence present: apps/web/features/chat/components/research/ResearchPlan.tsx:121; apps/web/features/chat/components/research/ResearchActivity.tsx:799; apps/web/features/chat/pages/WebChatPage.tsx:6231; apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:3106
- **Where to find it:** "Research plan" card after sending a Deep Research question (status "Review the plan to start searching") (labels found in the code)
- **Needs:** a paid plan with Deep Research on

## S35.05 Source-selection panel.

- **Expected:** A panel lets the user choose which sources (web, sites, files, connected apps) a research run may use.
- **Code:** done. Evidence present: apps/web/features/chat/pages/WebChatPage.tsx:6175; apps/web/features/chat/components/research/ResearchActivity.tsx:739; apps/web/features/chat/pages/WebChatPage.tsx:6278; apps/web/lib/hooks/useChatStream.ts:4612; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:732
- **Where to find it:** "Research plan" card > "Add a source" dropdown (the line above it says "Searching the whole web. Add a source to narrow it.") (labels found in the code)
- **Needs:** none for web sites; a connected app account for the "Connected app" option

## S35.06 Website restrictions.

- **Expected:** The user can restrict a research run to (or away from) chosen websites, and the run respects it.
- **Code:** done. Evidence moved: apps/web/features/chat/components/research/ResearchActivity.tsx:200; apps/web/app/api/llm/v1/chat/completions/route.ts:538 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:637 (quoted code not found in the file now)
- **Where to find it:** "Research plan" card > "Add a source" > "Only this site" or "Never this site", then type in the "Site to add" box (labels found in the code)
- **Needs:** a paid plan with Deep Research on

## S35.07 Uploaded source intake.

- **Expected:** The user can add their own uploaded files as sources for a research run.
- **Code:** done. Evidence present: apps/web/features/chat/components/research/ResearchActivity.tsx:202; apps/web/app/api/llm/v1/chat/completions/route.ts:624; apps/web/lib/services/research-file-source-service.ts:7
- **Where to find it:** "Research plan" card > "Add a source" > "My files", then "Add" (labels found in the code)
- **Needs:** a file to upload

## S35.08 Connected source intake.

- **Expected:** The user can add connected work apps (Drive, Slack...) as sources for a research run.
- **Code:** done. Evidence moved: apps/web/app/api/llm/v1/chat/completions/route.ts:661 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:3175; apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:2818; apps/web/lib/services/research-connector-source-service.ts:125; apps/web/lib/services/research-connector-source-service.ts:138; apps/web/app/api/llm/v1/chat/completions/lib/research-sources.ts:216; apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:2864
- **Where to find it:** "Research plan" card > "Add a source" > "Connected app" > "Choose an app" (labels found in the code)
- **Needs:** a connected work app account (for example one connected under Settings > Plugins > Connectors)

## S35.09 Research-progress view.

- **Expected:** While research runs, a progress view shows phase, counts (searches, sources) and elapsed time.
- **Code:** done. Evidence moved: apps/web/features/chat/components/research/ResearchActivity.tsx:482; apps/web/features/chat/components/research/ResearchActivity.tsx:199 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:2241
- **Where to find it:** Activity bar above the answer after pressing "Start research" (labelled "Deep research: ...") (labels found in the code)
- **Needs:** a research run in progress

## S35.10 Search activity timeline.

- **Expected:** The run shows a timeline of the searches/steps it performs with their status.
- **Code:** done. Evidence present: apps/web/features/chat/components/research/ResearchActivity.tsx:824; apps/web/features/chat/components/research/ResearchActivity.tsx:142; apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:3093
- **Where to find it:** The plan list under the activity bar once the run is approved (labelled "Research plan") (labels found in the code)
- **Needs:** a research run in progress

## S35.11 Visited-source list.

- **Expected:** The user can see the list of sources the research visited/used.
- **Code:** done. Evidence present: apps/web/features/chat/components/research/ResearchPanel.tsx:503; apps/web/features/chat/components/messages/MessageBubble.tsx:2510; apps/web/features/chat/components/research/ResearchReportView.tsx:613
- **Where to find it:** "Sources" button under the answer > side panel "Sources" tab > "Citations" and "More" lists (labels found in the code)
- **Needs:** a finished research run

## S35.12 Evidence collection.

- **Expected:** The run gathers evidence (sources with excerpts) into a collection the report is built from and the user can inspect.
- **Code:** done. Evidence moved: apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:1378 (quoted code not found in the file now); apps/web/features/chat/components/research/ResearchReportView.tsx:613; apps/web/lib/services/research-report-service.ts:212
- **Where to find it:** "Sources" button under the answer > side panel "Sources" tab (each source row) and "Report" tab (labels found in the code)
- **Needs:** a finished research run

## S35.13 Findings grouped by question.

- **Expected:** The report or run view groups findings under each research question/plan step.
- **Code:** done. Evidence present: apps/web/features/chat/components/research/ResearchReportView.tsx:547; apps/web/lib/services/research-report-service.ts:176
- **Where to find it:** Research panel > "Report" tab > "Planned questions" section of the report (labels found in the code)
- **Needs:** a finished research report with planned questions

## S35.15 Research steering.

- **Expected:** While research runs, the user can steer it (add guidance, change focus) and the run adapts.
- **Code:** done. Evidence moved: apps/web/features/chat/components/research/ResearchActivity.tsx:517; apps/web/features/chat/components/research/ResearchActivity.tsx:582; apps/web/features/chat/pages/WebChatPage.tsx:6133; apps/web/features/chat/pages/WebChatPage.tsx:4983 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:774; apps/web/app/api/llm/v1/chat/completions/route.ts:503; apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:2906; apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:3024; apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:3016
- **Where to find it:** Activity bar > "Steer" (while the run is planning or searching), then type in the guidance box and click "Send" (labels found in the code)
- **Needs:** a research run in progress

## S35.17 Pause and resume.

- **Expected:** The user can pause a running research task and resume it later from where it stopped.
- **Code:** done. Evidence moved: apps/web/features/chat/components/research/ResearchActivity.tsx:527; apps/web/features/chat/pages/WebChatPage.tsx:6051; apps/web/app/api/llm/v1/chat/completions/route.ts:663 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:3171; apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:2092; apps/web/app/api/llm/v1/chat/completions/lib/assistant-turn-research.ts:51; apps/web/lib/hooks/useChatStream.ts:3351; apps/web/features/chat/components/research/ResearchActivity.tsx:655; apps/web/features/chat/pages/WebChatPage.tsx:6018; apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:1896; apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:3020
- **Where to find it:** Activity bar > "Pause" while running, then "Resume" (labels found in the code)
- **Needs:** a research run in progress

## S35.18 Cancel research.

- **Expected:** The user can cancel a research run; it stops and records that it was cancelled.
- **Code:** done. Evidence present: apps/web/features/chat/components/research/ResearchActivity.tsx:504; apps/web/features/chat/pages/WebChatPage.tsx:6225; apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:2044
- **Where to find it:** While a run is searching, the "Stop the current response" button in the composer; during the plan card, the "Cancel" button (labels found in the code)
- **Needs:** a research run in progress

## S35.19 Partial report.

- **Expected:** If a run is stopped or cut short, a partial report from gathered material is produced and labelled as partial.
- **Code:** done. Evidence moved: apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:3314; apps/web/features/chat/components/research/ResearchReportView.tsx:584 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:3595
- **Where to find it:** Stop a running research, then open the "Report" tab in the research side panel and read the banner at the top of the report (labels found in the code)
- **Needs:** a research run you can stop mid-way

## S35.20 Full report reader.

- **Expected:** A finished report opens in a dedicated reader (title, summary, body, sources).
- **Code:** done. Evidence moved: apps/web/features/chat/components/research/ResearchReportView.tsx:599; apps/web/features/chat/components/research/ResearchPanel.tsx:261; apps/web/app/api/research/reports/route.ts:48 (quoted code not found in the file now)
- **Where to find it:** "Sources" button under the answer > side panel "Report" tab (or "Library" tab > click a report) (some labels not found in the code; trust the screen)
- **Needs:** a finished research run

## S35.21 Report outline.

- **Expected:** The report reader shows an outline of its sections the user can navigate.
- **Code:** done. Evidence present: apps/web/features/chat/components/research/ResearchReportView.tsx:566; apps/web/features/chat/components/research/ResearchReportView.tsx:254
- **Where to find it:** Research panel > "Report" tab > "Contents" box above the report body (labels found in the code)
- **Needs:** a finished report with three or more headings

## S35.22 Linked citations.

- **Expected:** Citations in the report link to their sources.
- **Code:** done. Evidence present: apps/web/features/chat/components/research/ResearchReportView.tsx:213; apps/web/features/chat/components/research/ResearchReportView.tsx:70; apps/web/features/chat/components/research/ResearchReportView.tsx:601
- **Where to find it:** Research panel > "Report" tab > numbered citation markers in the report body, then the "Sources" list at the bottom (labels found in the code)
- **Needs:** a finished report with citations

## S35.23 Tables and charts.

- **Expected:** Reports can include tables and charts that render in the reader.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:1437; apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:1479; packages/ui/unified-chat/src/components/markdown/CodeBlock.tsx:312; apps/web/features/chat/components/research/ResearchReportView.tsx:601
- **Where to find it:** "Research plan" card > "Format" > "Prose with comparison tables" (tables); charts appear in the report body when sources give comparable figures (labels found in the code)
- **Needs:** a paid plan with Deep Research on; a question whose sources include comparable figures for charts

## S35.25 Research-history list.

- **Expected:** The user can browse a list of past research reports and reopen one.
- **Code:** done. Evidence moved: apps/web/features/chat/components/research/ResearchReportsGallery.tsx:142; apps/web/features/chat/components/research/ResearchPanel.tsx:475; apps/web/app/api/research/reports/route.ts:48 (quoted code not found in the file now)
- **Where to find it:** Research sources button (title "Research sources") or a "Sources" button under an answer > side panel "Library" tab (labels found in the code)
- **Needs:** at least one saved research report; if none, the tab shows "No reports yet"

## S35.26 Refresh or rerun research.

- **Expected:** The user can refresh or rerun a finished research report to get updated results.
- **Code:** done. Evidence present: apps/web/features/chat/components/research/ResearchReportView.tsx:359; apps/web/features/chat/pages/WebChatPage.tsx:6208
- **Where to find it:** Research panel > "Report" tab > "Run again" in the report header (labels found in the code)
- **Needs:** a finished report that has its question saved

## S35.28 Export report.

- **Expected:** The user can export a research report (e.g. PDF, Word, Markdown).
- **Code:** done. Evidence present: apps/web/features/chat/components/research/ResearchReportView.tsx:134; apps/web/features/chat/components/research/ResearchReportView.tsx:264
- **Where to find it:** Research panel > "Report" tab > "Markdown", "PDF" or "Word" buttons in the report header (labels found in the code)
- **Needs:** a finished report

## S35.31 Convert report to interactive page.

- **Expected:** The user can convert a research report into an interactive web page/app.
- **Code:** done. Evidence present: apps/web/features/chat/lib/visual-intent.ts:104; apps/web/features/chat/lib/visual-intent.ts:104; apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:986
- **Where to find it:** Research panel > "Report" tab > "Artifact" button in the report header; or type a request in "Ask a follow-up about this report" (labels found in the code)
- **Needs:** a finished report

## S35.33 Notify on completion.

- **Expected:** When a research run finishes (or fails) the user is notified (in-app and/or push).
- **Code:** done. Evidence moved: apps/web/shared/components/layout/SidebarBrandRow.tsx:10; apps/web/lib/services/agent-notification-service.ts:209; apps/web/app/api/llm/v1/chat/completions/route.ts:573 (quoted code not found in the file now); apps/web/lib/services/notification-service.ts:74
- **Where to find it:** Bell icon at the top of the sidebar (label "Notifications") for results; the footer under the running research for the browser prompt (labels found in the code)
- **Needs:** a browser that allows notifications; a finished or failed research run

## S35.34 Remaining research allowance.

- **Expected:** The user can see how much research allowance (runs/credits) remains before starting.
- **Code:** done. Evidence present: apps/web/features/chat/components/research/ResearchActivity.tsx:805
- **Where to find it:** Chat > attachment menu > Research > send a research question > read the line that starts "Estimated cost" on the research plan card, just above "Start research" (some labels not found in the code; trust the screen)
- **Needs:** a signed-in account; the "You have ... available right now" line appears only when usage data loads, and a line saying the estimate is not available appears for models with no estimate
