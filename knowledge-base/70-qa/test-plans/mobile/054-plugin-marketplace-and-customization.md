---
id: "PLAN-mobile-054"
type: "test-plan"
title: "Mobile · 54. Plugin marketplace and customization"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "54"
---
# Mobile · 54. Plugin marketplace and customization

2 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S54.03 Skills tab.

- **Expected:** A Skills section sits beside plugins in the customization area.
- **Code:** done. Evidence moved: apps/mobile/src/features/drawer/components/DrawerContent.tsx:115 (quoted code not found in the file now); apps/mobile/src/features/skills/service.ts:19 (quoted code not found in the file now)
- **Where to find it:** Settings > Customize > Skills (labels found in the code)
- **Needs:** a signed-in AGI Cloud account (without sign-in the Account and Security and login rows show Sign in)

## S54.04 Connectors tab.

- **Expected:** A Connectors section sits in the customization area.
- **Code:** done. Evidence present: apps/mobile/app/(app)/connectors/index.tsx:4; apps/mobile/services/connectors.ts:141
- **Where to find it:** Settings > Customize > Connectors (labels found in the code)
- **Needs:** a signed-in AGI Cloud account (without sign-in the Account and Security and login rows show Sign in)
