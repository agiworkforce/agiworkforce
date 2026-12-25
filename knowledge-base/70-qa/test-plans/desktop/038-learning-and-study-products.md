---
id: "PLAN-desktop-038"
type: "test-plan"
title: "Desktop · 38. Learning and study products"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "38"
---
# Desktop · 38. Learning and study products

4 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S38.01 Study-mode entry.

- **Expected:** A Study entry point starts a tutoring session that changes how the model teaches.
- **Code:** done. Evidence moved: apps/web/features/study/components/StudyPage.tsx:56; apps/web/features/study/services/study-api.ts:46; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:2892 (quoted code not found in the file now)
- **Where to find it:** Sidebar > Study (also Composer + menu > Study) (labels found in the code)
- **Needs:** a Free account or a paid account

## S38.02 Learning-goal setup.

- **Expected:** The user states what they want to learn before a session starts.
- **Code:** done. Evidence moved: apps/web/features/study/components/StudyPage.tsx:56; apps/web/features/study/services/study-api.ts:46; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:2892 (quoted code not found in the file now)
- **Where to find it:** Sidebar > Study > "What are you studying?" and "How" (labels found in the code)

## S38.03 Subject selection.

- **Expected:** The user picks the subject to study.
- **Code:** done. Evidence moved: apps/web/features/study/components/StudyPage.tsx:56; apps/web/features/study/services/study-api.ts:46; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:2892 (quoted code not found in the file now)
- **Where to find it:** Sidebar > Study > "What are you studying?" (and "Course material" when projects exist) (labels found in the code)
- **Needs:** none (a project is needed to see the Course material menu)

## S38.04 Level or background selection.

- **Expected:** The user sets their level or background and the tutor adapts to it.
- **Code:** done. Evidence moved: apps/web/features/study/components/StudyPage.tsx:56; apps/web/features/study/services/study-api.ts:46; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:2892 (quoted code not found in the file now)
- **Where to find it:** Sidebar > Study > "Where you are with it" (labels found in the code)
