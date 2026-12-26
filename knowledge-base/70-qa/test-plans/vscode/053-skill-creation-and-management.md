---
id: "PLAN-vscode-053"
type: "test-plan"
title: "VS Code · 53. Skill creation and management"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "53"
---
# VS Code · 53. Skill creation and management

10 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S53.02 Installed Skills.

- **Expected:** A user can see the list of skills installed/active for them.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/surfaces/surfaceMenu.ts:38; apps/extension-vscode/src/core/commandSetup.ts:2309 (quoted code not found in the file now); apps/extension-vscode/src/features/surfaces/index.ts:382 (quoted code not found in the file now); apps/cli/src/app_server/surfaces.rs:107
- **Where to find it:** Settings > Skills > Loaded skills (full list: Settings > Skills > Manage skills, or Command Palette > AGI Code: Show Skills) (labels found in the code)
- **Needs:** at least one installed or created skill

## S53.03 Personal Skills.

- **Expected:** A user can own personal skills that only they have and that they created or added.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:232; apps/extension-vscode/src/features/surfaces/skillAuthoring.ts:32
- **Where to find it:** Settings > Skills > Manage skills > Create a skill > Personal (labels found in the code)

## S53.04 Project Skills.

- **Expected:** Skills can be scoped to a project so they load only in that project.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:232; apps/extension-vscode/src/features/surfaces/skillAuthoring.ts:32; apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:101 (quoted code not found in the file now)
- **Where to find it:** Settings > Skills > Manage skills > Create a skill > This project (labels found in the code)
- **Needs:** a project folder open in VS Code

## S53.07 Skill name and description.

- **Expected:** Each skill shows its name and a description of what it does.
- **Code:** done. Evidence moved: apps/extension-vscode/src/core/commandSetup.ts:2309 (quoted code not found in the file now); apps/extension-vscode/src/features/surfaces/index.ts:382 (quoted code not found in the file now); apps/cli/src/app_server/surfaces.rs:107
- **Where to find it:** Settings > Skills > Loaded skills (also Command Palette > AGI Code: Show Skills) (labels found in the code)
- **Needs:** at least one installed or created skill

## S53.10 Reference-file bundle.

- **Expected:** A skill can bundle reference files that the model reads when the skill runs.
- **Code:** done. Evidence present: apps/cli/src/skills.rs:1203
- **Where to find it:** no screen of its own. Code shows the skill's bundled files are listed under its folder for the model (apps/cli/src/skills.rs:1218); that the model reads them was not confirmed by reading code.

## S53.11 Script bundle.

- **Expected:** A skill can bundle scripts that run when the skill is used.
- **Code:** done. Evidence present: apps/cli/src/skills.rs:1203
- **Where to find it:** no screen of its own. apps/cli/src/skills.rs hashes the scripts folder and lists it for the model (line 1218), but no code found that runs scripts automatically; that whether they run is unknown.

## S53.14 Required tools.

- **Expected:** A skill declares the tools it needs and the product shows or enforces that requirement.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:213
- **Where to find it:** Settings > Skills > Manage skills (read the detail line of a skill row) (labels found in the code)
- **Needs:** a skill that lists required tools, such as one you write

## S53.17 Manual invocation.

- **Expected:** A user can explicitly pick a skill for a message and the model then uses that skill.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:1649 (quoted code not found in the file now)
- **Where to find it:** Chat start screen > Skills (group) > click the skill name (labels found in the code)
- **Needs:** a skill that is on and allowed in this folder

## S53.18 Automatic relevance-based invocation.

- **Expected:** Without being asked, the product loads a skill whose description matches the user's request.
- **Code:** done. Evidence moved: apps/cli/src/agent/prompt.rs:411 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. The skill catalog is placed in the model prompt (apps/cli/src/agent/prompt.rs and apps/cli/src/skills.rs format_skill_catalog_for_prompt); the choice is made by the model, so the cited quote is gone and it is not a code rule. The description-matching itself was not run.
- **Needs:** a skill that is on and allowed

## S53.20 Enable/disable.

- **Expected:** A user can turn an installed skill off and back on without deleting it.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/surfaces/capabilityManagement.ts:283
- **Where to find it:** Settings > Skills > Loaded skills (switch on each row), or Settings > Skills > Manage skills > the skill row's Turn off / Turn on button (labels found in the code)
- **Needs:** a skill that is allowed in this folder (the switch is disabled otherwise)
