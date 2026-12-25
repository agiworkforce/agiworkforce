---
id: "PLAN-mobile-002"
type: "test-plan"
title: "Mobile · 2. Public website and acquisition screens"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "2"
---
# Mobile · 2. Public website and acquisition screens

2 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S2.34 About and company information.

- **Expected:** An About view gives product and company information.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/about.tsx:333; apps/mobile/src/features/settings/index.tsx:623 (quoted code not found in the file now)
- **Where to find it:** Open the side menu, tap Settings, tap the info button (top right), tap About (shows v + version) (labels found in the code)

## S2.35 Contact and support page.

- **Expected:** A contact / support page lets a visitor reach the company.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/about.tsx:283 (quoted code not found in the file now); apps/mobile/app/(app)/about.tsx:135
- **Where to find it:** Settings > info button > About > Support section: Email Support (always), Contact Support (only when signed in and in Cloud mode), Help Center and Service Status (web pages) (labels found in the code)
- **Needs:** Email Support needs a mail app on the device; Contact Support needs a signed-in AGI Cloud account in Cloud mode
