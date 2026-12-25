---
id: "PLAN-chrome-078"
type: "test-plan"
title: "Chrome · 78. UI gating and adaptation components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "78"
---
# Chrome · 78. UI gating and adaptation components

16 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S78.01 Feature-availability resolver.

- **Expected:** One resolver combines model, plan, surface and operator switches to say whether each feature is available here, and the surface's controls read it.
- **Code:** done. Evidence moved: apps/extension/src/features/cloud-bridge/capabilityDocument.ts:15 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/capabilityDocument.ts:36 (quoted code not found in the file now); apps/extension/src/side_panel.ts:15241; apps/extension/src/features/cloud-bridge/managedChatHandler.ts:781
- **Where to find it:** no screen of its own. The resolver itself is in apps/extension/src/features/cloud-bridge/capabilityDocument.ts (the quoted lines at :15 and :36 no longer match). The controls read it through applyCapabilityGates in src/side_panel.ts.
- **Needs:** A Free account and a paid account

## S78.02 Model-dependent composer controls.

- **Expected:** Composer controls (effort, thinking, attachment options) appear, change or disappear according to the selected model.
- **Code:** done. Evidence present: apps/extension/src/features/cloud-bridge/managedModelPicker.ts:333; apps/extension/src/features/cloud-bridge/freeTrialClient.ts:112
- **Where to find it:** Composer > model button (shows the model name) > Effort and Extended thinking rows; composer + > Upload from device (path not confirmed in the code; trust the screen)
- **Needs:** A Free account and a paid account, to compare

## S78.04 Model-dependent reasoning options.

- **Expected:** The reasoning/effort options offered match the selected model, and unsupported levels are not sent.
- **Code:** done. Evidence present: apps/extension/src/features/cloud-bridge/managedModelPicker.ts:333; apps/extension/src/features/cloud-bridge/freeTrialClient.ts:112; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1826
- **Where to find it:** Composer > model button > Effort heading (path not confirmed in the code; trust the screen)
- **Needs:** A paid account (some levels are gated)

## S78.07 Tier-dependent entitlement checks.

- **Expected:** Plan entitlements are checked for each gated feature and model, in the UI and again on the server, for every route that runs a model.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:13443; apps/extension/src/features/cloud-bridge/managedChatHandler.ts:647
- **Where to find it:** Composer > model button > locked model row (plan name on the right) and Effort rows with a plan name (path not confirmed in the code; trust the screen)
- **Needs:** A Free account

## S78.08 Tier-dependent remaining allowance.

- **Expected:** Each surface shows how much of the plan allowance remains, read from the server.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:13443; apps/extension/src/features/cloud-bridge/freeTrialClient.ts:269
- **Where to find it:** More (the three-dot button at the top right of the side panel) > Usage (path not confirmed in the code; trust the screen)
- **Needs:** A signed-in account with some usage

## S78.09 Workspace-policy restrictions.

- **Expected:** Workspace administrators' policies (feature switches, model policy, retention) restrict what members can use on every surface.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6168 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:112; apps/web/app/api/llm/v1/chat/completions/route.ts:433; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:3718
- **Where to find it:** not found in the code. Searched apps/extension/src and apps/extension/_locales for admin, organization, workspace, policy and retention text. Found no workspace policy screen. The only denial gate found is connectors coming soon in src/features/cloud-bridge/capabilityDocument.ts. The cited src/side_panel.ts:6168 quote is gone.
- **Needs:** A workspace member account and a workspace administrator policy

## S78.12 Age or account eligibility restrictions.

- **Expected:** Age or account-eligibility rules gate access, with a check at sign-up or first run and restricted behaviour for ineligible users.
- **Code:** done. Evidence gone: apps/web/app/auth/device/page.tsx:127 (quoted code not found in the file now); apps/cli/src/oauth.rs:75; apps/extension-vscode/src/features/account-auth/deviceAuth.ts:137 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/clerkAuth.ts:72; apps/web/features/auth/AuthSwitchLine.tsx:37 (file no longer exists)
- **Where to find it:** not found in the code. Searched apps/extension/src and _locales for age, 18, eligib and adult text. No age or eligibility check was found. The cited sign-in files are in apps/web or apps/extension-vscode, and apps/web/features/auth/AuthSwitchLine.tsx no longer exists.
- **Needs:** An account that is not eligible by age or account rules

## S78.14 Required-device detection.

- **Expected:** The surface detects whether a required device (paired desktop, phone) is available and says so before the user relies on it.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:4246; apps/extension/src/features/background/page-capture.ts:53
- **Where to find it:** Side panel > notice above the composer: Desktop tools are optional and currently disconnected. (path not confirmed in the code; trust the screen)
- **Needs:** The AGI Desktop app installed on the Mac, and an account

## S78.17 Hidden irrelevant controls.

- **Expected:** Controls that cannot apply in the current context (model, host, platform) are hidden instead of shown broken.
- **Code:** done. Evidence present: apps/extension/src/features/cloud-bridge/managedModelPicker.ts:333; apps/extension/src/features/cloud-bridge/managedModelPicker.ts:308
- **Where to find it:** Composer > model button (Extended thinking row) and composer + (Upload from device) (path not confirmed in the code; trust the screen)
- **Needs:** A Free account and a paid account, to compare

## S78.18 Disabled but discoverable restricted controls.

- **Expected:** Restricted controls stay visible but disabled, with the reason, so users can discover them.
- **Code:** done. Evidence present: apps/extension/src/features/cloud-bridge/managedModelPicker.ts:130
- **Where to find it:** Composer > model button > locked model row (plan name on the right) and Effort row with a plan name (path not confirmed in the code; trust the screen)
- **Needs:** A Free account

## S78.19 Upgrade explanation.

- **Expected:** When a plan blocks something, the user is told which plan unlocks it and how to upgrade.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:8360 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/managedChatHandler.ts:647
- **Where to find it:** Composer > + > Create a video · Upgrade (shown when the plan does not include video) (path not confirmed in the code; trust the screen)
- **Needs:** A Free account

## S78.21 Grant-permission explanation.

- **Expected:** When a feature needs a permission (microphone, site access, agent autonomy), the surface explains what it is for before or when asking.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:7645 (quoted code not found in the file now); apps/extension/src/features/options/site-allowlist.ts:86
- **Where to find it:** Side panel > an AGI task that needs to read or act on a site you have not approved yet (card titled AGI needs access to the site) (path not confirmed in the code; trust the screen)
- **Needs:** A website not yet on your approved sites

## S78.22 Use-another-model explanation.

- **Expected:** When the selected model cannot do what was asked, the user is told to use another model (ideally which one).
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:13416; apps/extension/src/features/side-panel/bubbles.ts:319
- **Where to find it:** Side panel > a failed reply > Switch model button (path not confirmed in the code; trust the screen)
- **Needs:** An account and a model that returns a plan or quota error

## S78.23 Continue-on-another-device action.

- **Expected:** When work fits another device or app better, the surface offers an action that continues it there.
- **Code:** done. Evidence present: apps/extension/src/background.ts:5188; apps/extension/src/features/context-handoff/index.ts:25
- **Where to find it:** Right-click selected text on a web page > Send selected text to a local app… (dialog Send selected context?). Second path: side panel history item More > Continue on phone (cloud chats only). (path not confirmed in the code; trust the screen)
- **Needs:** A web page with text, and optionally a cloud chat for the phone path

## S78.26 Unsupported-parameter removal or correction.

- **Expected:** Parameters the chosen model cannot take are removed or corrected before the request is sent.
- **Code:** done. Evidence present: apps/extension/src/features/cloud-bridge/managedModelPicker.ts:275; apps/extension/src/features/cloud-bridge/managedModelPicker.ts:333
- **Where to find it:** no screen of its own. Whether unsupported parameters are removed from the request before sending was not checked in the UI. The code is in src/features/cloud-bridge/managedModelPicker.ts.
- **Needs:** A paid account, to see several models

## S78.28 Live updates after a plan, policy, connection, or device change.

- **Expected:** After a plan, policy, connection or device change, gated controls update without reinstalling or restarting.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:16387 (quoted code not found in the file now); apps/extension/src/side_panel.ts:13275
- **Where to find it:** no screen of its own. The refresh code is in src/side_panel.ts around lines 13275 and 16387. Whether the side panel refreshes on its own without a reload was not run.
- **Needs:** A paid account that can change plan, and a second browser tab
