---
id: "PLAN-mobile-107"
type: "test-plan"
title: "Mobile · 107. Discovery, social, and public-content products"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "107"
---
# Mobile · 107. Discovery, social, and public-content products

1 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S107.15 Content reporting.

- **Expected:** A viewer can report a public page or an AI answer as harmful or infringing, and the report reaches the operators.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:1128 (quoted code not found in the file now); apps/mobile/services/contentReport.ts:140 (quoted code not found in the file now); apps/web/app/api/mobile/content-report/route.ts:95
- **Where to find it:** Chat: open a conversation > long-press the AI answer > Report… > choose a reason > Save report. Public page: Sites (drawer entry, shown as "Sites") > Shared with you > More options for <site name> > Report > choose a reason > Save report. (some labels not found in the code; trust the screen)
- **Needs:** a signed-in account; an AI answer in a chat; for the Sites path, a site shared with you by a second account and an outside account is not needed
