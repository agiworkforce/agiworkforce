---
id: "PLAN-desktop-030"
type: "test-plan"
title: "Desktop · 30. Presentation workspace"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "30"
---
# Desktop · 30. Presentation workspace

1 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S30.28 Export to PPTX.

- **Expected:** The user can download the deck as a .pptx file.
- **Code:** done. Evidence moved: apps/web/lib/services/managed-office-file-service.ts:162 (quoted code not found in the file now)
- **Where to find it:** New chat > ask the assistant for a PowerPoint deck (for example "Make a 3-slide PowerPoint deck about our release plan") > on the generated file card under the reply, click Download (labels found in the code)
- **Needs:** a Free account or a paid account (office files are on every cloud plan, Free included, D-2026-12-07-04)
