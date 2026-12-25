---
id: "PLAN-mobile-053"
type: "test-plan"
title: "Mobile · 53. Skill creation and management"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "53"
---
# Mobile · 53. Skill creation and management

8 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S53.01 Skill directory.

- **Expected:** A user can browse a catalogue of available skills, including ones not yet installed, and open any of them.
- **Code:** done. Evidence present: apps/mobile/src/features/skills/service.ts:56; apps/mobile/app/(app)/skills/index.tsx:4
- **Where to find it:** Settings > Customize > Skills (labels found in the code)
- **Needs:** A signed-in AGI Cloud account

## S53.02 Installed Skills.

- **Expected:** A user can see the list of skills installed/active for them.
- **Code:** done. Evidence moved: apps/mobile/src/features/drawer/components/DrawerContent.tsx:115 (quoted code not found in the file now); apps/mobile/app/(app)/skills/index.tsx:4; apps/mobile/src/features/skills/SkillsScreen.tsx:333; apps/mobile/src/features/skills/service.ts:19 (quoted code not found in the file now)
- **Where to find it:** Settings > Customize > Skills (labels found in the code)
- **Needs:** A signed-in AGI Cloud account

## S53.03 Personal Skills.

- **Expected:** A user can own personal skills that only they have and that they created or added.
- **Code:** partial. Evidence moved: apps/mobile/src/features/skills/SkillsScreen.tsx:789 (quoted code not found in the file now); apps/web/lib/services/user-skill-authoring.ts:11
- **Known to be unfinished:** mobile New skill is built (POST /api/skills, shown when canAuthorSkills)
- **Where to find it:** Settings > Customize > Skills > New skill (labels found in the code)
- **Needs:** A Cloud account that the server allows to author skills (if the buttons are missing the account is not allowed)

## S53.07 Skill name and description.

- **Expected:** Each skill shows its name and a description of what it does.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/skills/index.tsx:4; apps/mobile/src/features/skills/SkillsScreen.tsx:333; apps/mobile/src/features/skills/service.ts:19 (quoted code not found in the file now)
- **Where to find it:** Settings > Customize > Skills (labels found in the code)
- **Needs:** A signed-in AGI Cloud account

## S53.08 Invocation guidance.

- **Expected:** The product tells users how and when a skill is invoked (slash name, button, or automatic matching).
- **Code:** done. Evidence moved: apps/mobile/src/features/skills/SkillsScreen.tsx:326 (quoted code not found in the file now); apps/mobile/src/features/skills/SkillsScreen.tsx:387; apps/mobile/src/features/skills/SkillsScreen.tsx:538 (quoted code not found in the file now)
- **Where to find it:** Settings > Customize > Skills, then the + button (Add to chat) in a Cloud chat (labels found in the code)
- **Needs:** A signed-in AGI Cloud account with Cloud mode on; at least one installed skill to see the Use in chat button

## S53.14 Required tools.

- **Expected:** A skill declares the tools it needs and the product shows or enforces that requirement.
- **Code:** done. Evidence moved: apps/mobile/src/features/skills/SkillsScreen.tsx:333; apps/mobile/src/features/skills/service.ts:19 (quoted code not found in the file now)
- **Where to find it:** Settings > Customize > Skills (card line Needs ...), then Details (section Needs) (labels found in the code)
- **Needs:** A signed-in AGI Cloud account and a skill that declares required tools

## S53.17 Manual invocation.

- **Expected:** A user can explicitly pick a skill for a message and the model then uses that skill.
- **Code:** done. Evidence moved: apps/mobile/src/features/skills/SkillsScreen.tsx:387; apps/mobile/src/features/skills/SkillsScreen.tsx:538 (quoted code not found in the file now); apps/mobile/app/(app)/(tabs)/chat.tsx:415 (quoted code not found in the file now); apps/mobile/stores/chat/chatExecutionStore.ts:3452; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1047
- **Where to find it:** Settings > Customize > Skills > Use in chat (installed skill), then the chat box (labels found in the code)
- **Needs:** A signed-in AGI Cloud account with at least one installed skill, and Cloud mode

## S53.18 Automatic relevance-based invocation.

- **Expected:** Without being asked, the product loads a skill whose description matches the user's request.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/(tabs)/chat.tsx:415 (quoted code not found in the file now); apps/mobile/stores/chat/chatExecutionStore.ts:3452; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:5442; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1082
- **Where to find it:** no screen of its own. No visible indicator of automatic matching was found in the mobile code; the mobile surface is not excluded from the offer (only vscode, cli and api are excluded).
- **Needs:** A signed-in AGI Cloud account with an installed skill
