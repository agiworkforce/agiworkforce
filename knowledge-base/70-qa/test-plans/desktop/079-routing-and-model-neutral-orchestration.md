---
id: "PLAN-desktop-079"
type: "test-plan"
title: "Desktop · 79. Routing and model-neutral orchestration"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "79"
---
# Desktop · 79. Routing and model-neutral orchestration

24 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S79.01 Automatic model selection.

- **Expected:** Auto picks a model per request from the registry for the task, plan and constraints.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:278 (quoted code not found in the file now); packages/ai/routing/src/auto.ts:1406; packages/ai/routing/src/auto.ts:1425
- **Where to find it:** Composer model picker > Auto (labels found in the code)
- **Needs:** a paid account

## S79.02 User-selected model.

- **Expected:** The user can pick a specific model and the request runs on it.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1148; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1744 (quoted code not found in the file now)
- **Where to find it:** Composer model button > More models > a model row (labels found in the code)
- **Needs:** a paid account

## S79.03 Project default model.

- **Expected:** A project can set a default model that new chats in the project use.
- **Code:** done. Evidence present: apps/web/features/projects/components/ProjectDefaultModelField.tsx:53; apps/web/features/projects/components/ProjectSettingsDialog.tsx:336; apps/web/features/projects/components/ProjectSettingsDialog.tsx:83; apps/web/features/chat/pages/WebChatPage.tsx:2141
- **Where to find it:** Projects > open a project > Project settings > Default model (labels found in the code)
- **Needs:** a paid account, a project

## S79.04 Task-specific model profile.

- **Expected:** Auto applies a task-specific routing profile (e.g. premium for coding and reasoning).
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:278 (quoted code not found in the file now); packages/ai/routing/src/auto.ts:33; packages/ai/routing/src/auto.ts:1406
- **Where to find it:** Composer model button > the "Auto" and "Fast" rows (labels found in the code)
- **Needs:** a paid account

## S79.05 Speed-first profile.

- **Expected:** A speed-first routing profile can be applied that prefers the fastest eligible route.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1661; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:4769; apps/web/lib/hooks/useChatStream.ts:4646
- **Where to find it:** Composer model button > "Fast" row (under "Auto") (labels found in the code)
- **Needs:** a paid account

## S79.06 Quality-first profile.

- **Expected:** A quality-first routing profile can be applied that prefers the most capable eligible route.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1661; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:3635
- **Where to find it:** not found in the code. Best is no longer a row of the web picker (D-2026-12-02-25). A choice stored before still routes on the premium band and shows as Best on the model button; to test it, set it through the API routing_profile 'quality' or open a chat saved on the Best alias.
- **Needs:** a paid account

## S79.07 Cost-first profile.

- **Expected:** A cost-first routing profile can be applied that prefers the cheapest eligible route.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1661; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:3635
- **Where to find it:** not found in the code. Economy is no longer a row of the web picker (D-2026-12-02-25). A choice stored before still routes on the economy band and shows as Economy on the model button; to test it, set it through the API routing_profile 'cost' or open a chat saved on the Economy alias.
- **Needs:** a paid account

## S79.08 Privacy-first profile.

- **Expected:** A privacy-first profile keeps requests on local models or zero-retention routes.
- **Code:** done. Evidence present: apps/web/features/settings/sections/WorkspacePolicySection.tsx:668; packages/ai/routing/src/auto.ts:1099
- **Where to find it:** Workspace policy > Default privacy mode (labels found in the code)
- **Needs:** a workspace admin account

## S79.09 Classification of task intent.

- **Expected:** Each request's task intent is classified and used for routing.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:278 (quoted code not found in the file now); packages/ai/routing/src/classify.ts:137
- **Where to find it:** no screen of its own. Intent classification is server-side inner behaviour; its effect shows only through model changes.

## S79.10 Classification of required tools.

- **Expected:** Which tools a request needs (research, agentic work, code execution) changes the routing task.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:278 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1032
- **Where to find it:** no screen of its own. Tool classification is server-side (request-processor); no direct control found.

## S79.11 Classification of required modalities.

- **Expected:** Attached images/video route the request to a multimodal-capable model.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:278 (quoted code not found in the file now); packages/ai/routing/src/classify.ts:164; packages/ai/routing/src/auto.ts:1406
- **Where to find it:** Chat composer > attach an image > Choose a compatible model (labels found in the code)
- **Needs:** a file to upload (an image)

## S79.12 Complexity/effort classification.

- **Expected:** Requests are classified by complexity so routing can set a quality floor or effort.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:278 (quoted code not found in the file now); packages/ai/routing/src/task-family.ts:173
- **Where to find it:** no screen of its own. Complexity classification is internal; no visible setting found.

## S79.13 Source-freshness classification.

- **Expected:** Requests needing current information are detected and routed to search-capable handling.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:278 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:981
- **Where to find it:** no screen of its own. Freshness detection is server-side (request-processor); I did not verify the exact visible result.

## S79.14 Model eligibility filtering.

- **Expected:** Candidates are filtered by capability, lifecycle, plan, policy, region and credentials before ranking.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:278 (quoted code not found in the file now); packages/ai/routing/src/auto.ts:1406; packages/ai/routing/src/auto.ts:1353
- **Where to find it:** no screen of its own. Filtering is applied before ranking; the effect is seen as a different model list per plan.
- **Needs:** a Free account and a paid account

## S79.15 Provider-route selection.

- **Expected:** Among eligible routes for a model, one provider route is chosen by ranking (health, cost, cache).
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:278 (quoted code not found in the file now); packages/ai/routing/src/auto.ts:1425
- **Where to find it:** no screen of its own. Provider-route choice has no visible control; it is server-side ranking.

## S79.16 Exact-model lock.

- **Expected:** An explicitly chosen model is never silently swapped for another model.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1148; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1744 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. The lock is behaviour; visible proof is the absence of the "Moved to" line.
- **Needs:** a paid account

## S79.19 Quota-aware selection.

- **Expected:** Routing takes the user's remaining budget into account when choosing a route.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:278 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:4634
- **Where to find it:** no screen of its own. Quota-aware selection is in request-processor; the exact limit message was not verified.
- **Needs:** a Free account

## S79.20 Health-aware fallback.

- **Expected:** Unhealthy routes are demoted and failed calls fall back to healthy alternatives.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:278 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1810 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/route.ts:1051
- **Where to find it:** no screen of its own. Fallback notice text was not read; the failure cannot be forced from the UI.

## S79.21 Explicit model-switch offer.

- **Expected:** When another model would work better, the user is offered an explicit one-click switch.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5477; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1511
- **Where to find it:** not found in the code. Only the attachment conflict switch (Choose a compatible model, ChatComposerNew.tsx) was found; no general better-model one-click offer was found in the code read.
- **Needs:** a file to upload (an image)

## S79.24 Multi-model comparison.

- **Expected:** One prompt can be sent to several models and the answers compared.
- **Code:** done. Evidence present: apps/web/features/models/components/ModelCatalogueBrowser.tsx:314; apps/web/app/models/compare/page.tsx:24; apps/web/features/models/lib/use-compare-answers.ts:116; apps/web/features/models/lib/compare-answer-stream.ts:140; apps/web/features/models/components/CompareAnswersPage.tsx:345
- **Where to find it:** Models catalogue > select models > Compare (labels found in the code)

## S79.26 User-visible routing explanation.

- **Expected:** The user can see why Auto chose (or moved to) a model.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/lib/modelEscalation.ts:58; packages/contracts/types/src/auto-route-explanation.ts:13
- **Where to find it:** Chat answer > line under the answer that starts "Moved to" (labels found in the code)
- **Needs:** a paid account

## S79.27 Actual-model attribution.

- **Expected:** Each answer shows which model actually produced it.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3513; packages/ui/unified-chat/src/lib/modelEscalation.ts:38
- **Where to find it:** not found in the code. The receipt line under an answer (MessageBubble.tsx) appears only when a model escalation happened; a general model label on every answer was not found.

## S79.28 Routing-policy versioning.

- **Expected:** Routing policies are versioned and each decision can be traced to the policy version that made it.
- **Code:** done. Evidence present: packages/ai/routing/src/routing-trace.ts:154; apps/web/lib/services/model-rollout/routing-decision-trace-service.ts:73
- **Where to find it:** no screen of its own. Policy versioning is server-side (routing-trace.ts, routing-decision-trace-service.ts); no visible control found.

## S79.30 Classification failure fallback.

- **Expected:** When classification fails or is ambiguous, routing falls back to a safe default.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ComposerFooter.tsx:278 (quoted code not found in the file now); packages/ai/routing/src/task-family.ts:173
- **Where to find it:** no screen of its own. Fallback to a safe default is server-side (task-family.ts); visible effect is a normal answer.
- **Needs:** a paid account
