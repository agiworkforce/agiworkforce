---
id: "PLAN-desktop-053"
type: "test-plan"
title: "Desktop · 53. Skill creation and management"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "53"
---
# Desktop · 53. Skill creation and management

17 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S53.01 Skill directory.

- **Expected:** A user can browse a catalogue of available skills, including ones not yet installed, and open any of them.
- **Code:** done. Evidence present: packages/ui/ui/src/settings-nav.ts:376; packages/ui/ui/src/settings-modal/SettingsModal.tsx:2250; apps/web/features/directory/hooks/useDirectoryAdapter.ts:475; apps/web/features/directory/services/skills-directory.ts:269; apps/web/app/api/skills/route.ts:141
- **Where to find it:** Settings > Plugins > Skills > Browse (labels found in the code)

## S53.02 Installed Skills.

- **Expected:** A user can see the list of skills installed/active for them.
- **Code:** done. Evidence present: packages/ui/ui/src/settings-nav.ts:376; packages/ui/ui/src/settings-modal/SettingsModal.tsx:2250; apps/web/features/directory/services/skills-directory.ts:216; apps/web/features/directory/hooks/useDirectoryAdapter.ts:475; apps/web/app/api/skills/route.ts:141
- **Where to find it:** Settings > Plugins > Skills (labels found in the code)

## S53.03 Personal Skills.

- **Expected:** A user can own personal skills that only they have and that they created or added.
- **Code:** done. Evidence present: apps/web/lib/services/user-skill-authoring.ts:11
- **Where to find it:** Settings > Plugins > Skills > Add > Create a skill (labels found in the code)
- **Needs:** a signed-in account that can create skills

## S53.06 Skill detail page.

- **Expected:** A user can open a skill detail view showing its description, instructions and files.
- **Code:** done. Evidence present: packages/ui/ui/src/directory/SkillDetailView.tsx:210; packages/ui/ui/src/directory/SkillDetailView.tsx:256; apps/web/features/directory/services/skills-directory.ts:369
- **Where to find it:** Settings > Plugins > Skills > click a skill name (labels found in the code)

## S53.07 Skill name and description.

- **Expected:** Each skill shows its name and a description of what it does.
- **Code:** done. Evidence present: packages/ui/ui/src/settings-modal/SettingsModal.tsx:2250; apps/web/features/directory/services/skills-directory.ts:141; apps/web/app/api/skills/route.ts:141
- **Where to find it:** Settings > Plugins > Skills (labels found in the code)

## S53.08 Invocation guidance.

- **Expected:** The product tells users how and when a skill is invoked (slash name, button, or automatic matching).
- **Code:** done. Evidence moved: apps/web/features/directory/services/skills-directory.ts:141; packages/ui/ui/src/directory/SkillDetailView.tsx:248; apps/web/features/directory/hooks/useDirectoryAdapter.ts:1333 (quoted code not found in the file now); apps/web/features/chat/components/Composer/SlashCommandMenu.tsx:225
- **Where to find it:** Settings > Plugins > Skills > open an installed skill > Try in chat; or type / in the chat box (labels found in the code)
- **Needs:** an installed skill

## S53.09 Instruction editor.

- **Expected:** A user can write and edit a skill's instructions in an editor in the product.
- **Code:** done. Evidence present: apps/web/lib/services/user-skill-authoring.ts:11
- **Where to find it:** Settings > Plugins > Skills > Add > Create a skill (or open an existing skill and click its edit control) (labels found in the code)
- **Needs:** a personal skill you can edit

## S53.10 Reference-file bundle.

- **Expected:** A skill can bundle reference files that the model reads when the skill runs.
- **Code:** done. Evidence moved: apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:1982 (quoted code not found in the file now); apps/web/features/plugins/server/directory/installed-skills.ts:322; apps/web/features/plugins/server/directory/skill-companions.ts:99; apps/web/features/plugins/server/directory/skill-companions.ts:200; apps/web/lib/services/user-skill-service.ts:368; apps/web/app/api/skills/[name]/files/route.ts:34
- **Where to find it:** Settings > Plugins > Skills > open a skill > Skill files (labels found in the code)
- **Needs:** a skill with reference files

## S53.11 Script bundle.

- **Expected:** A skill can bundle scripts that run when the skill is used.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:2253; apps/web/lib/e2b/skill-staging.ts:80; apps/web/lib/e2b/skill-staging.ts:94; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:3759
- **Where to find it:** no screen of its own. Script execution is in apps/web/lib/e2b/skill-staging.ts and the tool loop; the UI only shows the files.
- **Needs:** a skill with a script bundle

## S53.14 Required tools.

- **Expected:** A skill declares the tools it needs and the product shows or enforces that requirement.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/SlashCommandMenu.tsx:225; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3016; apps/web/app/api/skills/route.ts:190
- **Where to find it:** Settings > Plugins > Skills > open a skill > Source and access > Needs tools (labels found in the code)
- **Needs:** a skill that declares required tools

## S53.15 Required connections.

- **Expected:** A skill declares the connectors/MCP servers it needs and the product shows or enforces it.
- **Code:** done. Evidence present: packages/ui/ui/src/directory/SkillDetailView.tsx:101; apps/web/features/directory/services/skills-directory.ts:385; apps/web/app/api/skills/route.ts:193; packages/tools/skills/src/tool.ts:188
- **Where to find it:** Settings > Plugins > Skills > open a skill > Source and access > Needs connectors (labels found in the code)
- **Needs:** a skill that declares required connectors; an outside account if the connector needs sign-in

## S53.17 Manual invocation.

- **Expected:** A user can explicitly pick a skill for a message and the model then uses that skill.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:1360; apps/web/features/chat/components/Composer/SlashCommandMenu.tsx:225; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3925; apps/web/lib/hooks/useChatStream.ts:4643; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1047
- **Where to find it:** Chat box > Add attachments and tools (+) > Skills > pick a skill; or type / in the chat box (labels found in the code)
- **Needs:** an installed skill; a model that supports tools

## S53.18 Automatic relevance-based invocation.

- **Expected:** Without being asked, the product loads a skill whose description matches the user's request.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:1360; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:5442; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1082; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:1831 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. The offer is applied server-side in apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts (applyImplicitManagedSkillOffer) and skips some surfaces and any request with a tool choice.
- **Needs:** an installed skill; a model that supports tools

## S53.20 Enable/disable.

- **Expected:** A user can turn an installed skill off and back on without deleting it.
- **Code:** done. Evidence present: packages/ui/ui/src/directory/SkillDetailView.tsx:235; apps/web/features/directory/hooks/useDirectoryAdapter.ts:1407; apps/web/lib/services/skill-install-service.ts:89
- **Where to find it:** Settings > Plugins > Skills > Browse > open an installed skill > Enable skill (labels found in the code)
- **Needs:** an installed catalogue skill

## S53.21 Upload/import.

- **Expected:** A user can upload or import a skill file/package and use it.
- **Code:** done. Evidence present: apps/web/lib/services/user-skill-authoring.ts:11
- **Where to find it:** Settings > Plugins > Skills > Add > Upload a skill; or Settings > Plugins > Skills > Add > Create a skill > Import a SKILL.md (labels found in the code)
- **Needs:** a file to upload (a .zip with SKILL.md inside, a .skill file, or a SKILL.md)

## S53.22 Export.

- **Expected:** A user can export/download a skill.
- **Code:** done. Evidence moved: packages/ui/ui/src/directory/SkillFileViewer.tsx:186; apps/web/features/directory/hooks/useDirectoryAdapter.ts:1131 (quoted code not found in the file now); apps/web/app/api/skills/[name]/files/[...path]/route.ts:61 (quoted code not found in the file now)
- **Where to find it:** Settings > Plugins > Skills > open a skill > click a file in Skill files > Download file (labels found in the code)
- **Needs:** a skill with files

## S53.36 Permission and provenance summary.

- **Expected:** A skill shows a summary of the permissions it uses and where it came from.
- **Code:** done. Evidence present: packages/ui/ui/src/directory/SkillDetailView.tsx:64; apps/web/features/directory/services/skills-directory.ts:385
- **Where to find it:** Settings > Plugins > Skills > open a skill > Source and access (labels found in the code)
