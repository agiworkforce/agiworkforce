---
id: "PLAN-mobile-022"
type: "test-plan"
title: "Mobile · 22. Rich answers and structured result widgets"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "22"
---
# Mobile · 22. Rich answers and structured result widgets

13 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S22.01 Citation chips.

- **Expected:** Answers grounded in sources show citation chips that identify and open the source.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:1008 (quoted code not found in the file now); apps/mobile/src/features/chat/components/CitationChip.tsx:20 (quoted code not found in the file now)
- **Where to find it:** Chat > '+' button > turn on 'Web search' > ask a question > teal [1], [2] markers in the answer (labels found in the code)
- **Needs:** A signed-in account that is allowed web search (the 'Web search' row is hidden otherwise), and a network connection

## S22.02 Source-preview cards.

- **Expected:** Hovering/tapping a citation shows a preview card (title, site, snippet/date) before opening it.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/CitationChip.tsx:12 (quoted code not found in the file now)
- **Where to find it:** Chat > answer with web search > tap a teal [n] marker > preview alert (labels found in the code)
- **Needs:** A signed-in account with web search on, and a network connection

## S22.03 Search-result lists.

- **Expected:** Web-search results are listed (title, site, link, optional snippet) and can be opened.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:1017 (quoted code not found in the file now); apps/mobile/src/features/chat/components/CollapsibleSources.tsx:119 (quoted code not found in the file now)
- **Where to find it:** Chat > answer made with web search > tap the 'Sources' pill under the answer (labels found in the code)
- **Needs:** A signed-in account with web search on, and a network connection

## S22.08 Interactive charts.

- **Expected:** Charts in answers render interactively (hover/tap values, legend).
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ReportChart.tsx:1
- **Where to find it:** Chat > ask for a chart > the chart in the answer (labels found in the code)
- **Needs:** None beyond sign-in. The model must return a chart, so ask for one; the app has no button that makes a chart

## S22.09 Inspectable chart data.

- **Expected:** The data behind a chart can be inspected (values on hover, source table/JSON view or download).
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ReportChart.tsx:1
- **Where to find it:** Chat > chart in an answer > 'Show data' button under the chart (labels found in the code)
- **Needs:** None beyond sign-in; the answer must contain a chart

## S22.10 Geographic maps.

- **Expected:** Location answers render an interactive map with markers.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** production-state
- **Where to find it:** Chat (Cloud mode) > ask about places > map in the answer > 'Full screen map' control (labels found in the code)
- **Needs:** A managed Cloud account with map tiles available. This depends on production state and is not verified here

## S22.28 Approval forms.

- **Expected:** Actions needing consent render an approval form (what will happen, approve/deny).
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/CloudToolApprovalControls.tsx:226 (quoted code not found in the file now); apps/mobile/src/features/chat/components/CloudToolApprovalControls.tsx:372; apps/mobile/src/features/chat/components/AgentActivityTimeline.tsx:526
- **Where to find it:** Chat (Cloud mode) > a task where the agent asks to use a tool > approval card in the activity timeline with 'Allow once', 'Allow for this chat', 'Always allow', 'Deny' (labels found in the code)
- **Needs:** A Cloud account with a tool or connector that needs approval; the UI does not let the tester choose when it asks

## S22.30 Decision/comparison tables.

- **Expected:** Decision/comparison answers render as a readable comparison table.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:660 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageContentRenderer.tsx:306 (quoted code not found in the file now)
- **Where to find it:** Chat > ask for a comparison table > the table in the answer > 'Expand table' (labels found in the code)
- **Needs:** None beyond sign-in; the answer must contain a table

## S22.31 Mind maps.

- **Expected:** Mind-map answers render as a drawn mind map.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageContentRenderer.tsx:643 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MermaidDiagramBlock.tsx:123; apps/mobile/src/features/chat/components/sandboxedArtifactHtml.ts:47 (quoted code not found in the file now)
- **Where to find it:** Chat > ask for a mind map > the 'Diagram' bar under the drawing > 'Expand diagram' or 'Show source' (labels found in the code)
- **Needs:** None beyond sign-in; the answer must contain a mermaid block

## S22.32 Flowcharts.

- **Expected:** Flowchart answers render as a drawn flowchart diagram.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageContentRenderer.tsx:643 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MermaidDiagramBlock.tsx:123; apps/mobile/src/features/chat/components/sandboxedArtifactHtml.ts:47 (quoted code not found in the file now)
- **Where to find it:** Chat > ask for a flowchart > the 'Diagram' bar under the drawing > 'Expand diagram' or 'Show source' (labels found in the code)
- **Needs:** None beyond sign-in; the answer must contain a mermaid block

## S22.33 Timelines.

- **Expected:** Timeline answers render as a drawn timeline.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageContentRenderer.tsx:643 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MermaidDiagramBlock.tsx:123; apps/mobile/src/features/chat/components/sandboxedArtifactHtml.ts:47 (quoted code not found in the file now)
- **Where to find it:** Chat > ask for a timeline > the 'Timeline' panel in the answer (numbered steps with status labels) (labels found in the code)
- **Needs:** None beyond sign-in; the answer must contain a timeline block

## S22.36 Interactive demonstrations.

- **Expected:** Interactive demonstrations (HTML/JS/React) run live and interactively inside the answer or panel.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:639 (quoted code not found in the file now); apps/mobile/src/features/chat/components/SafeArtifactPreview.tsx:26 (quoted code not found in the file now)
- **Where to find it:** Chat > ask for an interactive HTML page > html code card > 'Preview HTML' (labels found in the code)
- **Needs:** None beyond sign-in; the answer must contain an html block

## S22.38 Generated application previews.

- **Expected:** Generated apps/sites render as a live preview that can be opened or expanded.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ArtifactFullScreen.tsx:639 (quoted code not found in the file now); apps/mobile/src/features/chat/components/SafeArtifactPreview.tsx:26 (quoted code not found in the file now)
- **Where to find it:** Chat > ask for a small web app > artifact card in the answer > tap it > 'Preview' tab (and 'Open in Safari' when published) (labels found in the code)
- **Needs:** None beyond sign-in; the answer must generate an app or page (the tester cannot force it)
