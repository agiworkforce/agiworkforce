---
id: "PLAN-mobile-079"
type: "test-plan"
title: "Mobile · 79. Routing and model-neutral orchestration"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "79"
---
# Mobile · 79. Routing and model-neutral orchestration

21 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S79.01 Automatic model selection.

- **Expected:** Auto picks a model per request from the registry for the task, plan and constraints.
- **Code:** done. Evidence moved: apps/mobile/src/features/model-picker/components/ModelRow.tsx:166 (quoted code not found in the file now); apps/mobile/services/streaming.ts:402; packages/ai/routing/src/auto.ts:1406; packages/ai/routing/src/auto.ts:1425
- **Where to find it:** Open navigation drawer > Settings > General > Models > Auto (labels found in the code)

## S79.02 User-selected model.

- **Expected:** The user can pick a specific model and the request runs on it.
- **Code:** done. Evidence moved: apps/mobile/src/features/model-picker/components/ModelRow.tsx:166 (quoted code not found in the file now); apps/mobile/services/streaming.ts:402; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1744 (quoted code not found in the file now)
- **Where to find it:** Open navigation drawer > Settings > General > Models > pick a specific model row (labels found in the code)
- **Needs:** a Cloud account for cloud models (a Free account can choose Free models)

## S79.03 Project default model.

- **Expected:** A project can set a default model that new chats in the project use.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/(tabs)/chat.tsx:218 (quoted code not found in the file now); apps/mobile/stores/projects/cloudProjectStore.ts:149
- **Where to find it:** Open navigation drawer > Projects > tap a project > Default model: (labels found in the code)
- **Needs:** a Cloud account and a project whose default model was set on the web app

## S79.04 Task-specific model profile.

- **Expected:** Auto applies a task-specific routing profile (e.g. premium for coding and reasoning).
- **Code:** done. Evidence moved: apps/mobile/src/features/model-picker/components/ModelRow.tsx:166 (quoted code not found in the file now); apps/mobile/services/streaming.ts:402; packages/ai/routing/src/auto.ts:33; packages/ai/routing/src/auto.ts:1406
- **Where to find it:** no screen of its own. The task-specific profile is set in the routing registry (autoProfileByTask, coding maps to premium); no mobile control sets it. The line appears only when the answering model differs from the requested one.
- **Needs:** a Cloud account

## S79.08 Privacy-first profile.

- **Expected:** A privacy-first profile keeps requests on local models or zero-retention routes.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/capabilities/index.tsx:102; apps/mobile/src/features/model-picker/service.ts:37
- **Where to find it:** not found in the code. No privacy-first profile control found in apps/mobile. Searched for zero retention, retention and privacy profile. Nearest controls: the Local / Cloud switch in the drawer (ModeToggle, accessibility label Local Mode, apps/mobile/src/features/chat/components/ModeToggle.tsx) and Settings > Data controls > Privacy > Data retention (apps/mobile/src/features/settings/cloud-privacy/index.tsx).

## S79.09 Classification of task intent.

- **Expected:** Each request's task intent is classified and used for routing.
- **Code:** done. Evidence moved: apps/mobile/src/features/model-picker/components/ModelRow.tsx:166 (quoted code not found in the file now); apps/mobile/services/streaming.ts:402; packages/ai/routing/src/classify.ts:137
- **Where to find it:** no screen of its own. Intent classification has no control; the code is in packages/ai/routing/src/classify.ts.
- **Needs:** a Cloud account

## S79.10 Classification of required tools.

- **Expected:** Which tools a request needs (research, agentic work, code execution) changes the routing task.
- **Code:** done. Evidence moved: apps/mobile/src/features/model-picker/components/ModelRow.tsx:166 (quoted code not found in the file now); apps/mobile/services/streaming.ts:402; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1032
- **Where to find it:** no screen of its own. The tool control is shown as Active chat tools in apps/mobile/src/features/chat/components/ChatInput.tsx (accessibility label only), so the label is not a visible word.
- **Needs:** a Cloud account

## S79.11 Classification of required modalities.

- **Expected:** Attached images/video route the request to a multimodal-capable model.
- **Code:** done. Evidence moved: apps/mobile/src/features/model-picker/components/ModelRow.tsx:166 (quoted code not found in the file now); apps/mobile/services/streaming.ts:402; packages/ai/routing/src/classify.ts:164; packages/ai/routing/src/auto.ts:1406
- **Where to find it:** no screen of its own. Modality classification is in packages/ai/routing/src/classify.ts and has no control of its own.
- **Needs:** a photo to attach and a Cloud account

## S79.12 Complexity/effort classification.

- **Expected:** Requests are classified by complexity so routing can set a quality floor or effort.
- **Code:** done. Evidence moved: apps/mobile/src/features/model-picker/components/ModelRow.tsx:166 (quoted code not found in the file now); apps/mobile/services/streaming.ts:402; packages/ai/routing/src/task-family.ts:173
- **Where to find it:** no screen of its own. The effort controls in the picker are chosen by the user and are not the routing classification.
- **Needs:** a Cloud account

## S79.13 Source-freshness classification.

- **Expected:** Requests needing current information are detected and routed to search-capable handling.
- **Code:** done. Evidence moved: apps/mobile/src/features/model-picker/components/ModelRow.tsx:166 (quoted code not found in the file now); apps/mobile/services/streaming.ts:402; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:981
- **Where to find it:** no screen of its own. Freshness detection has no visible control; the routing code is in apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts.
- **Needs:** a Cloud account and an internet connection

## S79.14 Model eligibility filtering.

- **Expected:** Candidates are filtered by capability, lifecycle, plan, policy, region and credentials before ranking.
- **Code:** done. Evidence moved: apps/mobile/src/features/model-picker/components/ModelRow.tsx:166 (quoted code not found in the file now); apps/mobile/services/streaming.ts:402; packages/ai/routing/src/auto.ts:1406; packages/ai/routing/src/auto.ts:1353
- **Where to find it:** no screen of its own. The locked-row message is an accessibility hint in apps/mobile/src/features/model-picker/components/ModelRow.tsx, not visible text, so no exact visible label was found.
- **Needs:** a Free account, to see locked rows

## S79.15 Provider-route selection.

- **Expected:** Among eligible routes for a model, one provider route is chosen by ranking (health, cost, cache).
- **Code:** done. Evidence moved: apps/mobile/src/features/model-picker/components/ModelRow.tsx:166 (quoted code not found in the file now); apps/mobile/services/streaming.ts:402; packages/ai/routing/src/auto.ts:1425
- **Where to find it:** no screen of its own. Only the model is shown in the footer under each answer, not the provider route.

## S79.16 Exact-model lock.

- **Expected:** An explicitly chosen model is never silently swapped for another model.
- **Code:** done. Evidence moved: apps/mobile/src/features/model-picker/components/ModelRow.tsx:166 (quoted code not found in the file now); apps/mobile/services/streaming.ts:402; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1744 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. The server-side lock is in apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts.
- **Needs:** a Cloud account

## S79.19 Quota-aware selection.

- **Expected:** Routing takes the user's remaining budget into account when choosing a route.
- **Code:** done. Evidence moved: apps/mobile/src/features/model-picker/components/ModelRow.tsx:166 (quoted code not found in the file now); apps/mobile/services/streaming.ts:402; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:4634
- **Where to find it:** no screen of its own. The quota text is the description of a Free quota model; the budget check itself is not shown to the user.
- **Needs:** a Free account or a Cloud account with a limited plan

## S79.20 Health-aware fallback.

- **Expected:** Unhealthy routes are demoted and failed calls fall back to healthy alternatives.
- **Code:** done. Evidence moved: apps/mobile/src/features/model-picker/components/ModelRow.tsx:166 (quoted code not found in the file now); apps/mobile/services/streaming.ts:402; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1810 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/route.ts:1051
- **Where to find it:** no screen of its own. The fallback runs in apps/web/app/api/llm/v1/chat/completions/route.ts; it cannot be forced from the app, so reproduction is not dependable.
- **Needs:** a Cloud account

## S79.21 Explicit model-switch offer.

- **Expected:** When another model would work better, the user is offered an explicit one-click switch.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/actions/alertBlockedImageRequest.ts:16; apps/mobile/app/(app)/chat/[id].tsx:742
- **Where to find it:** Chat composer > Add to chat (attach an image) > send an image edit request with an image model that cannot edit it > Use <model name> in the alert (labels found in the code)
- **Needs:** a Cloud account, a photo to attach, and an image model that cannot edit

## S79.24 Multi-model comparison.

- **Expected:** One prompt can be sent to several models and the answers compared.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/ChatInput.tsx:1577; apps/mobile/src/features/compare/index.tsx:274
- **Where to find it:** Chat (Cloud mode) > message box > type / > compare (Compare model responses) > Compare Models (labels found in the code)
- **Needs:** a signed-in Cloud account

## S79.26 User-visible routing explanation.

- **Expected:** The user can see why Auto chose (or moved to) a model.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageBubble.tsx:820
- **Where to find it:** Chat > ask a question > read the line under the answer that starts Auto chose (labels found in the code)
- **Needs:** a Cloud account

## S79.27 Actual-model attribution.

- **Expected:** Each answer shows which model actually produced it.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:1129; apps/mobile/src/features/chat/components/MessageBubble.tsx:189 (quoted code not found in the file now)
- **Where to find it:** Chat > send a message > read the footer under the answer (provider · model) (labels found in the code)

## S79.28 Routing-policy versioning.

- **Expected:** Routing policies are versioned and each decision can be traced to the policy version that made it.
- **Code:** done. Evidence present: packages/ai/routing/src/routing-trace.ts:154; apps/web/lib/services/model-rollout/routing-decision-trace-service.ts:73
- **Where to find it:** no screen of its own. Searched apps/mobile for routing policy version and trace; only the server-side trace in packages/ai/routing/src/routing-trace.ts and apps/web/lib/services/model-rollout/routing-decision-trace-service.ts exist.

## S79.30 Classification failure fallback.

- **Expected:** When classification fails or is ambiguous, routing falls back to a safe default.
- **Code:** done. Evidence moved: apps/mobile/src/features/model-picker/components/ModelRow.tsx:166 (quoted code not found in the file now); apps/mobile/services/streaming.ts:402; packages/ai/routing/src/task-family.ts:173
- **Where to find it:** no screen of its own. A failed classification cannot be forced from the app, so the effect is hard to reproduce on demand.
- **Needs:** a Cloud account
