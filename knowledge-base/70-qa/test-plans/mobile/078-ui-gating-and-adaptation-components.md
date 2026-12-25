---
id: "PLAN-mobile-078"
type: "test-plan"
title: "Mobile · 78. UI gating and adaptation components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "78"
---
# Mobile · 78. UI gating and adaptation components

22 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S78.01 Feature-availability resolver.

- **Expected:** One resolver combines model, plan, surface and operator switches to say whether each feature is available here, and the surface's controls read it.
- **Code:** done. Evidence present: apps/mobile/stores/chat/chatExecutionStore.ts:3255; apps/mobile/src/features/billing/store.ts:176; apps/mobile/src/lib/capabilities.tsx:126
- **Where to find it:** no screen of its own. The resolver itself is code in apps/mobile/src/lib/capabilities.tsx (useCapability); there is no screen for it.
- **Needs:** a signed-in AGI Cloud account

## S78.02 Model-dependent composer controls.

- **Expected:** Composer controls (effort, thinking, attachment options) appear, change or disappear according to the selected model.
- **Code:** done. Evidence present: apps/mobile/src/features/model-picker/components/ModelRow.tsx:73; apps/mobile/src/features/chat/components/ComposerEffort.tsx:21; apps/mobile/services/streaming.ts:402
- **Where to find it:** Chat > model name beside the + button in the composer > model picker > Effort section and With thinking switch. (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S78.03 Model-dependent accepted-file types.

- **Expected:** Which files the composer accepts (or how it reacts to them) depends on what the selected model can read.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ChatInput.tsx:880 (quoted code not found in the file now); apps/mobile/src/features/chat/utils/attachmentValidation.ts:95
- **Where to find it:** Chat > + (Add to chat) > File or Photos. (labels found in the code)
- **Needs:** a file the app should refuse, such as one with an unusual type

## S78.04 Model-dependent reasoning options.

- **Expected:** The reasoning/effort options offered match the selected model, and unsupported levels are not sent.
- **Code:** done. Evidence present: apps/mobile/src/features/model-picker/components/EffortSlider.tsx:38; apps/mobile/services/streaming.ts:402; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1826
- **Where to find it:** Chat > model name beside + > model picker > Effort slider; also Settings > General > Default effort. (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S78.06 Model-dependent media settings.

- **Expected:** Media generation settings (duration, size, aspect) offered depend on the selected media model.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:1104; apps/mobile/src/features/video/services/videogen.ts (text found, layout changed)
- **Where to find it:** Chat > + (Add to chat) > Create video (or Create image) > Aspect ratio and Quality rows. (labels found in the code)
- **Needs:** an account whose plan includes video generation

## S78.07 Tier-dependent entitlement checks.

- **Expected:** Plan entitlements are checked for each gated feature and model, in the UI and again on the server, for every route that runs a model.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:336; apps/mobile/services/streaming.ts:402; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:5333
- **Where to find it:** Chat > model name beside + > model picker, rows marked Not included in plan or Sign in required. (labels found in the code)
- **Needs:** a Free account

## S78.08 Tier-dependent remaining allowance.

- **Expected:** Each surface shows how much of the plan allowance remains, read from the server.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-usage/index.tsx:167; apps/mobile/services/usage.ts:89
- **Where to find it:** Drawer > Settings > Account > Usage. (labels found in the code)
- **Needs:** a signed-in AGI Cloud account

## S78.09 Workspace-policy restrictions.

- **Expected:** Workspace administrators' policies (feature switches, model policy, retention) restrict what members can use on every surface.
- **Code:** done. Evidence moved: apps/mobile/src/features/model-picker/components/ModelRow.tsx:166 (quoted code not found in the file now); apps/mobile/services/streaming.ts:402; apps/web/app/api/llm/v1/chat/completions/route.ts:433; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:3718
- **Where to find it:** no screen of its own. No mobile screen to set workspace policy was found; the policy is applied by the server.
- **Needs:** a member account in a workspace, and an administrator who can switch a feature off

## S78.10 Role restrictions.

- **Expected:** Controls restricted to workspace roles (owner/admin) are withheld from other members and refused server-side.
- **Code:** done. Evidence present: apps/mobile/app/(app)/settings/workspace.tsx:342
- **Where to find it:** Drawer > Settings > Account > Workspace. (labels found in the code)
- **Needs:** two accounts in the same workspace: one member, and one owner or admin

## S78.11 Regional restrictions.

- **Expected:** Features or routes restricted by region are enforced and the restriction is visible to the user.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-privacy/UsOnlyRoutingGroup.tsx:73; apps/mobile/src/features/settings/cloud-privacy/index.tsx:161 (quoted code not found in the file now)
- **Where to find it:** Drawer > Settings > Data controls > Privacy > Only use AI providers based in the US. (labels found in the code)
- **Needs:** a Cloud-mode account on a plan that includes the US-only setting

## S78.12 Age or account eligibility restrictions.

- **Expected:** Age or account-eligibility rules gate access, with a check at sign-up or first run and restricted behaviour for ineligible users.
- **Code:** done. Evidence moved: apps/mobile/src/features/auth/services/rootRouting.ts:28 (quoted code not found in the file now); apps/mobile/src/features/auth/services/ageGate.ts:128 (quoted code not found in the file now)
- **Where to find it:** First launch, on the age screen titled Your age (before sign-in). Refusal shows the Age requirement screen. (labels found in the code)
- **Needs:** a fresh install or cleared app data, so the age check runs again

## S78.14 Required-device detection.

- **Expected:** The surface detects whether a required device (paired desktop, phone) is available and says so before the user relies on it.
- **Code:** done. Evidence moved: apps/mobile/src/features/companion/components/PairingStatus.tsx:75 (quoted code not found in the file now); apps/mobile/src/features/companion/components/ConnectionStateViews.tsx:69 (quoted code not found in the file now); apps/mobile/app/(app)/companion/index.tsx:95; apps/mobile/app/(app)/companion/index.tsx:241
- **Where to find it:** Drawer > AGI Code > Add device (opens the Remote pairing screen). (labels found in the code)
- **Needs:** a desktop app with AGI installed, paired or not, and optionally a second device

## S78.15 Required-runtime detection.

- **Expected:** The surface detects whether the runtime a feature needs (sandbox, local model runtime, CLI) is available and gates the feature on it.
- **Code:** done. Evidence present: apps/mobile/src/features/model-picker/components/ModelRow.tsx:253; apps/mobile/src/features/model-picker/service.ts:168
- **Where to find it:** Chat > model name beside + > model picker > On device group. (labels found in the code)
- **Needs:** none for viewing; a phone with enough free storage to download

## S78.16 Unsupported versus temporarily unavailable distinction.

- **Expected:** The surface tells apart a feature that is unsupported here from one that is only temporarily unavailable.
- **Code:** done. Evidence moved: apps/mobile/src/lib/capabilities.tsx:156; apps/mobile/src/lib/capabilities.tsx:86 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. The tester cannot switch an operator flag, so the temporary case may not be reproducible from the app alone.
- **Needs:** an operator who can switch a feature off on the server

## S78.17 Hidden irrelevant controls.

- **Expected:** Controls that cannot apply in the current context (model, host, platform) are hidden instead of shown broken.
- **Code:** done. Evidence present: apps/mobile/src/lib/capabilities.tsx:126; apps/mobile/src/features/model-picker/components/ModelRow.tsx:73; apps/mobile/src/features/chat/components/ChatInput.tsx:460
- **Where to find it:** Chat > composer toolbar: the effort button appears only for models that have effort levels; the voice button appears only when voice is allowed. (labels found in the code)
- **Needs:** a signed-in AGI Cloud account; a second account on a plan without voice to see the voice button hidden

## S78.18 Disabled but discoverable restricted controls.

- **Expected:** Restricted controls stay visible but disabled, with the reason, so users can discover them.
- **Code:** done. Evidence moved: apps/mobile/src/features/model-picker/service.ts:188; apps/mobile/src/features/model-picker/components/ModelRow.tsx:166 (quoted code not found in the file now); apps/mobile/src/features/model-picker/service.ts:185
- **Where to find it:** Chat > model name beside + > model picker > rows that are greyed out with the reason Not included in plan. (labels found in the code)
- **Needs:** a Free account

## S78.19 Upgrade explanation.

- **Expected:** When a plan blocks something, the user is told which plan unlocks it and how to upgrade.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/PaywallBottomSheet.tsx:141; apps/mobile/app/(app)/chat/[id].tsx:699
- **Where to find it:** Chat > model name beside + > choose a model from another provider mid-chat > alert Start a new chat for this model. Also Not included in your plan on the paywall sheet. (labels found in the code)
- **Needs:** a Free account and a chat that already uses one provider

## S78.21 Grant-permission explanation.

- **Expected:** When a feature needs a permission (microphone, site access, agent autonomy), the surface explains what it is for before or when asking.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/permissions/registry.ts:166; apps/mobile/src/features/settings/permissions/registry.ts:42
- **Where to find it:** Settings > General > Permissions. (labels found in the code)

## S78.22 Use-another-model explanation.

- **Expected:** When the selected model cannot do what was asked, the user is told to use another model (ideally which one).
- **Code:** done. Evidence present: apps/mobile/src/features/chat/actions/resolveMobileImageGenerationRequest.ts:221; apps/mobile/src/features/chat/actions/resolveMobileImageGenerationRequest.ts:214
- **Where to find it:** Chat > + (Add to chat) > Create image > attach a photo as a reference, then choose an image model that cannot edit. (labels found in the code)
- **Needs:** a signed-in AGI Cloud account with image generation

## S78.24 Explicit processing-path selection.

- **Expected:** The user can explicitly choose where a request is processed (local model, own key, managed cloud).
- **Code:** done. Evidence moved: apps/mobile/src/features/model-picker/service.ts:37; apps/mobile/src/features/model-picker/components/ModelRow.tsx:166 (quoted code not found in the file now)
- **Where to find it:** Chat > model name beside + > model picker > On device group versus AGI Cloud models. (labels found in the code)
- **Needs:** a signed-in account; an on-device model installed for the on-device path

## S78.26 Unsupported-parameter removal or correction.

- **Expected:** Parameters the chosen model cannot take are removed or corrected before the request is sent.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ModelSelectorButton.tsx:50 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1826
- **Where to find it:** no screen of its own. The request filter lives in apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts and cannot be seen from the app.
- **Needs:** a signed-in AGI Cloud account

## S78.28 Live updates after a plan, policy, connection, or device change.

- **Expected:** After a plan, policy, connection or device change, gated controls update without reinstalling or restarting.
- **Code:** done. Evidence present: apps/mobile/src/lib/capabilities.tsx:118; apps/mobile/src/lib/capabilities.tsx:126
- **Where to find it:** no screen of its own. The refresh is in apps/mobile/src/lib/capabilities.tsx (AppState change to active); the change itself must be made outside the app.
- **Needs:** a second device or the web to change the plan or setting
