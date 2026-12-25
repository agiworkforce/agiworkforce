---
id: "PLAN-mobile-029"
type: "test-plan"
title: "Mobile · 29. Spreadsheet and data-analysis workspace"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "29"
---
# Mobile · 29. Spreadsheet and data-analysis workspace

3 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S29.27 Python analysis panel.

- **Expected:** A panel lets the user run Python analysis on data and see code, output and charts.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ToolCallTimeline.tsx:438 (quoted code not found in the file now)
- **Where to find it:** Chat screen > send a message asking for Python analysis of some data > under the assistant's reply, the block titled "Code Execution" (status "Running Python…"); tap it to expand "Output"; the run's code is in the tool row, where "Run again" re-runs it (labels found in the code)
- **Needs:** a Free or paid account; the run may ask for approval first (plan requirement not verified in the code); a phone or Mac with the app signed in

## S29.35 Export CSV.

- **Expected:** The user can download tabular data as a CSV file.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageContentRenderer.tsx:394 (quoted code not found in the file now)
- **Where to find it:** Chat screen > an assistant answer that contains a table > tap the table's "Download table as CSV" button (an icon; its label is that text), then the share sheet opens. Or open a CSV/spreadsheet file in the answer's artifact view and tap the share icon labeled "Share as CSV" (labels found in the code)
- **Needs:** a signed-in account and a chat that contains a table; a phone or Mac to see the share sheet

## S29.36 Export chart.

- **Expected:** The user can export a chart as an image or file.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ReportChart.tsx:823; apps/mobile/src/features/chat/components/ReportChart.tsx (text found, layout changed); apps/mobile/src/features/chat/components/ReportChart.tsx:922; apps/mobile/services/fileCreation.ts:269
- **Where to find it:** Chat screen > an assistant answer that shows a chart > tap "Show data" to see the numbers, and tap "Save image" at the bottom of the chart to save it as a picture through the share sheet (labels found in the code)
- **Needs:** a signed-in account and a chat answer that contains a chart; a phone or Mac to see the share sheet
