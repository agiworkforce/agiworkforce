---
id: "PLAN-mobile-035"
type: "test-plan"
title: "Mobile · 35. Research workspace"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "35"
---
# Mobile · 35. Research workspace

17 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S35.01 Research-task creation.

- **Expected:** The user can start a Deep Research task from the product and it runs as a research run.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:555; apps/mobile/stores/chat/chatExecutionStore.ts:3395; apps/web/app/api/llm/v1/chat/completions/route.ts:568
- **Where to find it:** Chat screen > Add to chat (button beside the message box) > Deep research (labels found in the code)
- **Needs:** a Managed Cloud account on a plan granted Deep Research, and a research-capable model

## S35.04 Editable research plan.

- **Expected:** The research plan is shown before searching and the user can edit its steps (add/remove/reword) before approving.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/research/ResearchRunCard.tsx:372; apps/mobile/src/features/chat/components/research/ResearchRunCard.tsx:393; apps/mobile/stores/chat/chatExecutionStore.ts:3402
- **Where to find it:** Chat screen > Deep research card in the reply > plan editor (phase Review the plan to start searching) (labels found in the code)
- **Needs:** a Managed Cloud account with Deep Research and a run that stops at plan approval

## S35.09 Research-progress view.

- **Expected:** While research runs, a progress view shows phase, counts (searches, sources) and elapsed time.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/research/ResearchRunCard.tsx:477; apps/mobile/src/features/chat/utils/researchRunState.ts:351
- **Where to find it:** Chat screen > Deep research card in the reply, while the run is going (labels found in the code)
- **Needs:** a Managed Cloud account with Deep Research and a run that is still going

## S35.10 Search activity timeline.

- **Expected:** The run shows a timeline of the searches/steps it performs with their status.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/research/ResearchRunCard.tsx:204; apps/mobile/src/features/chat/components/MessageBubble.tsx:2363; apps/mobile/stores/chat/chatExecutionStore.ts:3753
- **Where to find it:** Chat screen > Deep research card in the reply > Research plan list (after plan approval) (labels found in the code)
- **Needs:** a Managed Cloud account with Deep Research

## S35.11 Visited-source list.

- **Expected:** The user can see the list of sources the research visited/used.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/research/ResearchSourcesAppendix.tsx:66; apps/mobile/src/features/chat/components/MessageBubble.tsx:969
- **Where to find it:** Chat screen > Deep research card or reply > Sources list (labels found in the code)
- **Needs:** a finished Deep Research run that used web sources

## S35.12 Evidence collection.

- **Expected:** The run gathers evidence (sources with excerpts) into a collection the report is built from and the user can inspect.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/research/ResearchSourcesAppendix.tsx:66; apps/mobile/src/features/research/service.ts:121
- **Where to find it:** Reports > open a finished report > Sources list at the end of the report (labels found in the code)
- **Needs:** a Managed Cloud account with at least one finished report

## S35.13 Findings grouped by question.

- **Expected:** The report or run view groups findings under each research question/plan step.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/utils/researchRunState.ts:150; apps/mobile/src/features/chat/utils/researchRunState.ts:216; apps/mobile/src/features/chat/components/research/ResearchRunCard.tsx:571; apps/mobile/src/features/chat/components/research/ResearchRunCard.tsx:595
- **Where to find it:** not found in the code. Searched research files for findings and question grouping. The report shows one flat Key findings list (ReportsScreen.tsx) and Sections grouped by report headings (ResearchReportSections.tsx); no view grouping findings under each question was found.
- **Needs:** a finished report with key findings and plan questions

## S35.17 Pause and resume.

- **Expected:** The user can pause a running research task and resume it later from where it stopped.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/research/ResearchRunCard.tsx:655; apps/mobile/app/(app)/chat/[id].tsx:1094; apps/mobile/app/(app)/chat/[id].tsx:2624
- **Where to find it:** Chat screen > Deep research card in the reply > Pause, then Resume (labels found in the code)
- **Needs:** a Managed Cloud account with a research run that is still running

## S35.18 Cancel research.

- **Expected:** The user can cancel a research run; it stops and records that it was cancelled.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/research/ResearchRunCard.tsx:663; apps/mobile/app/(app)/chat/[id].tsx:2623; apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:2034
- **Where to find it:** Chat screen > Deep research card in the reply > Stop (during a run) or Cancel (at plan approval) (labels found in the code)
- **Needs:** a Managed Cloud account with a running research task

## S35.19 Partial report.

- **Expected:** If a run is stopped or cut short, a partial report from gathered material is produced and labelled as partial.
- **Code:** done. Evidence present: apps/mobile/src/features/research/ReportsScreen.tsx:391; apps/mobile/src/features/research/service.ts:121
- **Where to find it:** Reports > open a report from a run that was stopped or failed (labels found in the code)
- **Needs:** a Managed Cloud account with a run that was stopped or failed

## S35.20 Full report reader.

- **Expected:** A finished report opens in a dedicated reader (title, summary, body, sources).
- **Code:** done. Evidence moved: apps/mobile/src/features/research/ReportsScreen.tsx:380; apps/mobile/src/features/research/ReportsScreen.tsx:214 (quoted code not found in the file now); apps/mobile/src/features/research/service.ts:121
- **Where to find it:** Sidebar > Reports > tap a report row (labels found in the code)
- **Needs:** a Managed Cloud account with at least one finished report

## S35.21 Report outline.

- **Expected:** The report reader shows an outline of its sections the user can navigate.
- **Code:** done. Evidence present: apps/mobile/src/features/research/ReportsScreen.tsx:452; apps/mobile/src/features/chat/components/MessageContentRenderer.tsx:833
- **Where to find it:** Reports > open a report > Sections box (shown when the report has three or more headings) (labels found in the code)
- **Needs:** a Managed Cloud account with a report that has three or more headings

## S35.22 Linked citations.

- **Expected:** Citations in the report link to their sources.
- **Code:** done. Evidence moved: apps/mobile/src/features/research/ReportsScreen.tsx:482; apps/mobile/src/features/chat/components/MessageContentRenderer.tsx:218 (quoted code not found in the file now)
- **Where to find it:** Reports > open a report > tap a source chip under Sources, then Open page (labels found in the code)
- **Needs:** a Managed Cloud account with a report that has citations

## S35.23 Tables and charts.

- **Expected:** Reports can include tables and charts that render in the reader.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageContentRenderer.tsx:495 (quoted code not found in the file now); apps/mobile/src/features/chat/utils/mermaidChart.ts:156; apps/mobile/src/features/chat/components/ReportChart.tsx:811; apps/mobile/src/features/research/ReportsScreen.tsx:214 (quoted code not found in the file now)
- **Where to find it:** Reports > open a report (tables and charts appear in the body) (labels found in the code)
- **Needs:** a report that contains a table or a chart; the code does not say which reports do

## S35.25 Research-history list.

- **Expected:** The user can browse a list of past research reports and reopen one.
- **Code:** done. Evidence present: apps/mobile/src/features/research/ReportsScreen.tsx:517; apps/mobile/src/features/research/service.ts:134; apps/mobile/src/features/drawer/components/DrawerContent.tsx:160
- **Where to find it:** Sidebar > Reports (labels found in the code)
- **Needs:** a Managed Cloud account; an empty list or one with past reports

## S35.26 Refresh or rerun research.

- **Expected:** The user can refresh or rerun a finished research report to get updated results.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/research/ResearchRunCard.tsx:679; apps/mobile/app/(app)/chat/[id].tsx:1080
- **Where to find it:** Chat screen > Deep research card in a finished run > Run again (labels found in the code)
- **Needs:** a Managed Cloud account with a finished research run

## S35.33 Notify on completion.

- **Expected:** When a research run finishes (or fails) the user is notified (in-app and/or push).
- **Code:** done. Evidence present: apps/web/lib/services/agent-notification-service.ts:201; apps/mobile/src/features/drawer/components/DrawerContent.tsx:163
- **Where to find it:** Settings > Notifications > Research complete (labels found in the code)
- **Needs:** a phone with notifications allowed for the app and a Deep Research run
