---
id: "PLAN-vscode-040"
type: "test-plan"
title: "VS Code · 40. Instructions, preferences, and personal style"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "40"
---
# VS Code · 40. Instructions, preferences, and personal style

17 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S40.01 Preferred name or form of address.

- **Expected:** The user can tell the assistant what to call them, and replies address them that way.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/personalization/personalization.ts:134 (quoted code not found in the file now); apps/extension-vscode/src/features/personalization/personalization.ts:264 (quoted code not found in the file now); apps/extension-vscode/src/core/commandSetup.ts:2667
- **Where to find it:** Sidebar > More > Customize > Personalization > What should AGI call you? (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S40.02 Background information.

- **Expected:** The user can give the assistant background about themselves that it keeps in mind.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/personalization/personalization.ts:139 (quoted code not found in the file now); apps/extension-vscode/src/features/personalization/personalization.ts:264 (quoted code not found in the file now); apps/extension-vscode/src/core/commandSetup.ts:2667
- **Where to find it:** Sidebar > More > Customize > Personalization > What do you do? (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S40.03 Role or profession.

- **Expected:** The user can state their role or profession and replies are tailored to it.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/personalization/personalization.ts:139 (quoted code not found in the file now); apps/extension-vscode/src/features/personalization/personalization.ts:264 (quoted code not found in the file now); apps/extension-vscode/src/core/commandSetup.ts:2667
- **Where to find it:** Sidebar > More > Customize > Personalization > What do you do? (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S40.05 Desired response style.

- **Expected:** The user can choose the response style they want, and replies follow that one choice.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/personalization/personalization.ts:145; apps/extension-vscode/src/features/personalization/personalization.ts:264 (quoted code not found in the file now); apps/extension-vscode/src/core/commandSetup.ts:2667
- **Where to find it:** Sidebar > More > Customize > Personalization > Style (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S40.07 Formality preference.

- **Expected:** The user can choose a more or less formal register and replies follow it.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/personalization/personalization.ts:145; apps/extension-vscode/src/features/personalization/personalization.ts:264 (quoted code not found in the file now); apps/extension-vscode/src/core/commandSetup.ts:2667
- **Where to find it:** Sidebar > More > Customize > Personalization > Style > Formal (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S40.08 Tone presets.

- **Expected:** The user can pick from named tone/style presets, and one chosen preset governs replies.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/personalization/personalization.ts:145; apps/extension-vscode/src/features/personalization/personalization.ts:264 (quoted code not found in the file now); apps/extension-vscode/src/core/commandSetup.ts:2667
- **Where to find it:** Sidebar > More > Customize > Personalization > Style (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S40.09 Warmth preference.

- **Expected:** The user can ask for warmer or cooler tone and replies follow it.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/personalization/personalization.ts:65; apps/extension-vscode/src/features/personalization/personalization.ts:264 (quoted code not found in the file now); apps/extension-vscode/src/core/commandSetup.ts:2667
- **Where to find it:** Sidebar > More > Customize > Personalization > Tone > Warmth (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S40.10 Enthusiasm preference.

- **Expected:** The user can ask for more or less enthusiasm and replies follow it.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/personalization/personalization.ts:66; apps/extension-vscode/src/features/personalization/personalization.ts:264 (quoted code not found in the file now); apps/extension-vscode/src/core/commandSetup.ts:2667
- **Where to find it:** Sidebar > More > Customize > Personalization > Tone > Enthusiasm (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S40.11 Heading/list preference.

- **Expected:** The user can say whether replies should use headings and lists or prose, and replies follow it.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/personalization/personalization.ts:68; apps/extension-vscode/src/features/personalization/personalization.ts:264 (quoted code not found in the file now); apps/extension-vscode/src/core/commandSetup.ts:2667
- **Where to find it:** Sidebar > More > Customize > Personalization > Formatting (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S40.12 Emoji preference.

- **Expected:** The user can ask for more or less emoji and replies follow it.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/personalization/personalization.ts:73; apps/extension-vscode/src/features/personalization/personalization.ts:264 (quoted code not found in the file now); apps/extension-vscode/src/core/commandSetup.ts:2667
- **Where to find it:** Sidebar > More > Customize > Personalization > Tone > Emoji (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S40.13 Technical-depth preference.

- **Expected:** The user can set how technical replies should be, and replies follow it.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/personalization/personalization.ts:159; apps/extension-vscode/src/features/personalization/personalization.ts:264 (quoted code not found in the file now); apps/extension-vscode/src/core/commandSetup.ts:2667
- **Where to find it:** Sidebar > More > Customize > Personalization > Technical level (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S40.14 Language preference.

- **Expected:** The user can set the language replies are written in (separate from the interface language), and replies follow it.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/personalization/personalization.ts:200; apps/extension-vscode/src/features/personalization/personalization.ts:264 (quoted code not found in the file now); apps/extension-vscode/src/core/commandSetup.ts:2667
- **Where to find it:** Sidebar > More > Customize > Personalization > Language (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S40.16 Persistent custom instructions.

- **Expected:** The user can save standing custom instructions that apply to every new chat, and switch them off without deleting them.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:1675; apps/extension-vscode/src/core/commandSetup.ts:741 (quoted code not found in the file now); apps/extension-vscode/src/features/instructions/customInstructions.ts:105; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:2648 (quoted code not found in the file now)
- **Where to find it:** Settings > Instructions & editor > Custom instructions > Host default (labels found in the code)

## S40.17 Project instructions.

- **Expected:** The user can give a project its own instructions that apply to every chat in that project.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:1702; apps/extension-vscode/src/core/commandSetup.ts:741 (quoted code not found in the file now); apps/extension-vscode/src/features/instructions/customInstructions.ts:85 (quoted code not found in the file now); apps/extension-vscode/src/data/projectInstructions.ts:4 (quoted code not found in the file now)
- **Where to find it:** Sidebar > More > Projects > (select a project) > Edit > Instructions (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with at least one project

## S40.24 Explanatory output style.

- **Expected:** The user can choose an explanatory style that explains reasoning and context, and replies follow it.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/personalization/personalization.ts:145; apps/extension-vscode/src/features/personalization/personalization.ts:264 (quoted code not found in the file now); apps/extension-vscode/src/core/commandSetup.ts:2667
- **Where to find it:** Sidebar > More > Customize > Personalization > Style > Explanatory (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S40.26 Concise output style.

- **Expected:** The user can choose a concise style and replies are short and direct.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/personalization/personalization.ts:145; apps/extension-vscode/src/features/personalization/personalization.ts:264 (quoted code not found in the file now); apps/extension-vscode/src/core/commandSetup.ts:2667
- **Where to find it:** Sidebar > More > Customize > Personalization > Style > Concise (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S40.28 Effective-instruction explanation where useful.

- **Expected:** The user can see which instructions and preferences are currently in effect and where each comes from.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/settings/settingsWebviewContent.ts:1727; apps/extension-vscode/src/core/commandSetup.ts:741 (quoted code not found in the file now); apps/extension-vscode/src/features/settings/SettingsPanel.ts:274
- **Where to find it:** Settings > Instructions & editor > Effective turn prelude (labels found in the code)
