---
id: "PLAN-desktop-078"
type: "test-plan"
title: "Desktop · 78. UI gating and adaptation components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "78"
---
# Desktop · 78. UI gating and adaptation components

26 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S78.01 Feature-availability resolver.

- **Expected:** One resolver combines model, plan, surface and operator switches to say whether each feature is available here, and the surface's controls read it.
- **Code:** done. Evidence present: apps/web/features/settings/components/WebSettingsModal.tsx:243
- **Where to find it:** no screen of its own. The code cited at WebSettingsModal.tsx:243 is a per-feature capability-decision hook (useCapabilityDecision), not one resolver found by name.

## S78.02 Model-dependent composer controls.

- **Expected:** Composer controls (effort, thinking, attachment options) appear, change or disappear according to the selected model.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:289; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5445; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1826
- **Where to find it:** Composer > model button > choose a model with reasoning > Reasoning effort button beside the composer (labels found in the code)

## S78.03 Model-dependent accepted-file types.

- **Expected:** Which files the composer accepts (or how it reacts to them) depends on what the selected model can read.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5445; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5477; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:5108
- **Where to find it:** Composer > plus menu > Add photos & files, then the model picker (labels found in the code)
- **Needs:** a file to upload; a model on your plan that cannot read the file

## S78.04 Model-dependent reasoning options.

- **Expected:** The reasoning/effort options offered match the selected model, and unsupported levels are not sent.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1313; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1826
- **Where to find it:** Composer > Reasoning effort button > slider popover (labels found in the code)

## S78.06 Model-dependent media settings.

- **Expected:** Media generation settings (duration, size, aspect) offered depend on the selected media model.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6645; apps/web/app/api/media/video/generate/route.ts:454
- **Where to find it:** Composer > plus menu > Create video, then the video controls in the composer (labels found in the code)
- **Needs:** a paid account (video generation is gated by plan)

## S78.07 Tier-dependent entitlement checks.

- **Expected:** Plan entitlements are checked for each gated feature and model, in the UI and again on the server, for every route that runs a model.
- **Code:** done. Evidence present: apps/web/app/api/code/sessions/[sessionId]/agent/route.ts:164
- **Where to find it:** Sidebar > Code (the Code page) (some labels not found in the code; trust the screen)
- **Needs:** a Free account and a paid account

## S78.08 Tier-dependent remaining allowance.

- **Expected:** Each surface shows how much of the plan allowance remains, read from the server.
- **Code:** done. Evidence present: apps/web/features/settings/sections/UsageSection.tsx:343; apps/web/lib/hooks/useManagedUsageSummary.ts:73
- **Where to find it:** Settings window > Usage (labels found in the code)
- **Needs:** a paid account with some usage (or a Free account)

## S78.09 Workspace-policy restrictions.

- **Expected:** Workspace administrators' policies (feature switches, model policy, retention) restrict what members can use on every surface.
- **Code:** done. Evidence present: apps/web/features/settings/sections/WorkspacePolicySection.tsx:668; apps/web/app/api/llm/v1/chat/completions/route.ts:433; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:3718
- **Where to find it:** Settings > Workspace > Workspace administration > Policy (labels found in the code)
- **Needs:** an admin account in a workspace and a second account in the same workspace

## S78.10 Role restrictions.

- **Expected:** Controls restricted to workspace roles (owner/admin) are withheld from other members and refused server-side.
- **Code:** done. Evidence present: apps/web/features/settings/sections/TeamSection.tsx:428; apps/web/app/api/settings/team/route.ts:162
- **Where to find it:** Settings > Workspace (labels found in the code)
- **Needs:** an admin account and a member account in the same workspace

## S78.11 Regional restrictions.

- **Expected:** Features or routes restricted by region are enforced and the restriction is visible to the user.
- **Code:** done. Evidence present: apps/web/features/settings/sections/PrivacySection.tsx:589; apps/web/features/settings/components/UsOnlyRoutingPanel.tsx:173
- **Where to find it:** Settings > Privacy > Only use AI providers based in the US (some labels not found in the code; trust the screen)

## S78.12 Age or account eligibility restrictions.

- **Expected:** Age or account-eligibility rules gate access, with a check at sign-up or first run and restricted behaviour for ineligible users.
- **Code:** done. Evidence moved: apps/web/app/signup/complete/RecordTermsAcceptance.tsx:84 (quoted code not found in the file now); apps/web/app/signup/complete/RecordTermsAcceptance.tsx:106 (quoted code not found in the file now); apps/web/lib/identity/client.ts:81 (quoted code not found in the file now)
- **Where to find it:** Sign-up > Confirm your age step (labels found in the code)
- **Needs:** a new account to sign up

## S78.13 Required-connection detection.

- **Expected:** The product detects when a feature needs an account connection that is missing and says which one.
- **Code:** done. Evidence moved: apps/web/app/plugins/[id]/page.tsx:346; apps/web/app/plugins/[id]/ConnectorChecklist.tsx:75; apps/web/features/connectors/hooks/use-connectors.ts:93 (quoted code not found in the file now)
- **Where to find it:** Plugins (composer plus menu) > a plugin page (/plugins/<id>) > Required connectors (labels found in the code)
- **Needs:** an account where some connectors are not connected yet

## S78.14 Required-device detection.

- **Expected:** The surface detects whether a required device (paired desktop, phone) is available and says so before the user relies on it.
- **Code:** done. Evidence present: apps/web/features/desktop-host/components/ContinueOnDesktop.tsx:30; apps/web/features/desktop-host/components/BrowserToolsDialog.tsx:315
- **Where to find it:** Code page > the Code more menu > Work with local code (Desktop app) (some labels not found in the code; trust the screen)
- **Needs:** a Desktop app signed in to the same account (to see online or offline status)

## S78.15 Required-runtime detection.

- **Expected:** The surface detects whether the runtime a feature needs (sandbox, local model runtime, CLI) is available and gates the feature on it.
- **Code:** done. Evidence present: apps/web/features/code/CloudCodePage.tsx:687; apps/web/app/api/code/sessions/route.ts:61
- **Where to find it:** Sidebar > Code (labels found in the code)
- **Needs:** a Free account (to see the plan notice)

## S78.16 Unsupported versus temporarily unavailable distinction.

- **Expected:** The surface tells apart a feature that is unsupported here from one that is only temporarily unavailable.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:41; apps/web/features/chat/components/Composer/ModelCatalogue.tsx:319; apps/web/app/api/llm/v1/models/route.ts:157
- **Where to find it:** Composer > model button > Models picker (labels found in the code)
- **Needs:** none (a provider outage must be present for the Temporarily unavailable row)

## S78.17 Hidden irrelevant controls.

- **Expected:** Controls that cannot apply in the current context (model, host, platform) are hidden instead of shown broken.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1077; apps/web/features/chat/components/Composer/ComposerFooter.tsx:289; apps/web/features/chat/components/Composer/ComposerFooter.tsx:289
- **Where to find it:** Composer > plus menu > Use the browser (Desktop app only) (labels found in the code)
- **Needs:** the Desktop app on a Mac, and the web app in a browser

## S78.18 Disabled but discoverable restricted controls.

- **Expected:** Restricted controls stay visible but disabled, with the reason, so users can discover them.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:214; apps/web/features/chat/components/Composer/ComposerFooter.tsx:654; apps/web/features/chat/components/Composer/ComposerFooter.tsx:323 (quoted code not found in the file now)
- **Where to find it:** Composer > model button > Models picker > a locked row (labels found in the code)
- **Needs:** a Free account

## S78.19 Upgrade explanation.

- **Expected:** When a plan blocks something, the user is told which plan unlocks it and how to upgrade.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2631; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:3657 (quoted code not found in the file now)
- **Where to find it:** Composer > model button > Models picker > locked row > Upgrade to use, and the link What each plan includes (labels found in the code)
- **Needs:** a Free account

## S78.20 Connect-account explanation.

- **Expected:** When a feature needs an account connection, the user is told which account to connect and given a way to connect it.
- **Code:** done. Evidence moved: apps/web/app/plugins/[id]/ConnectorChecklist.tsx:92; apps/web/app/plugins/[id]/ConnectorChecklist.tsx:75; apps/web/features/connectors/hooks/use-connectors.ts:93 (quoted code not found in the file now)
- **Where to find it:** Plugins page for a plugin (/plugins/<id>) > Required connectors > Connect (labels found in the code)
- **Needs:** an outside account (such as Google or GitHub) to finish connecting

## S78.21 Grant-permission explanation.

- **Expected:** When a feature needs a permission (microphone, site access, agent autonomy), the surface explains what it is for before or when asking.
- **Code:** done. Evidence moved: apps/web/features/chat/hooks/use-dictation.ts:78 (quoted code not found in the file now)
- **Where to find it:** Composer > plus menu > Use the browser (Desktop app) (labels found in the code)
- **Needs:** the Desktop app; a Chrome extension paired for the browser text; a microphone for the Voice settings

## S78.22 Use-another-model explanation.

- **Expected:** When the selected model cannot do what was asked, the user is told to use another model (ideally which one).
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5445; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5477; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:5108
- **Where to find it:** Composer > plus menu > Add photos & files, then the model picker (labels found in the code)
- **Needs:** an image file; a model on your plan that cannot read images

## S78.23 Continue-on-another-device action.

- **Expected:** When work fits another device or app better, the surface offers an action that continues it there.
- **Code:** done. Evidence present: apps/web/features/desktop-host/lib/deep-links.ts:45; packages/contracts/local-runtime/src/host-bridge.ts:10
- **Where to find it:** Code page > Work with local code (Desktop app) (some labels not found in the code; trust the screen)
- **Needs:** a Desktop app signed in to the same account

## S78.24 Explicit processing-path selection.

- **Expected:** The user can explicitly choose where a request is processed (local model, own key, managed cloud).
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:195; apps/web/features/desktop-host/lib/runtime-client.ts:638; apps/desktop/electron/runtime/dispatcher.ts:799 (quoted code not found in the file now); apps/desktop/electron/preload.ts:145 (quoted code not found in the file now)
- **Where to find it:** Composer > model button > On this device (local models); workspace owners set Your own keys and Cloud in Workspace administration > Policy (labels found in the code)
- **Needs:** a local model runtime (Ollama or LM Studio) for the On this device section; a workspace admin account for the Policy modes

## S78.25 Attachment-preservation choice after model change.

- **Expected:** After switching to a model that cannot use the current attachments, the user chooses to keep them (by switching model) or remove them.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5445; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5258; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1511
- **Where to find it:** Composer > attach a file > switch model > attachment warning with Remove attachments and Choose a compatible model (labels found in the code)
- **Needs:** a file to upload; a model on your plan that cannot read it

## S78.26 Unsupported-parameter removal or correction.

- **Expected:** Parameters the chosen model cannot take are removed or corrected before the request is sent.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1313; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1826
- **Where to find it:** Composer > Reasoning effort button > Fast mode switch (labels found in the code)
- **Needs:** a paid account (Fast mode is plan-dependent; not verified)

## S78.28 Live updates after a plan, policy, connection, or device change.

- **Expected:** After a plan, policy, connection or device change, gated controls update without reinstalling or restarting.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1067; apps/web/features/billing/hooks/use-billing-queries.ts:108
- **Where to find it:** no screen of its own. The Code line cites ChatComposerNew.tsx:1067 and use-billing-queries.ts:108; the effect is inner behaviour (billing data is refetched with staleTime 0 and refetchOnWindowFocus true), so the tester only sees it through the controls above. The Desktop shell is Electron showing the hosted web app, so these are the same web screens. I did not confirm the plus button's visible label or the Desktop-only path for plan changes.
- **Needs:** a Free account and a paid plan change it can make (Stripe checkout), in the same workspace
