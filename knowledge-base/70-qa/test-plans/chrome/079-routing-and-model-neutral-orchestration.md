---
id: "PLAN-chrome-079"
type: "test-plan"
title: "Chrome · 79. Routing and model-neutral orchestration"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "79"
---
# Chrome · 79. Routing and model-neutral orchestration

17 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S79.01 Automatic model selection.

- **Expected:** Auto picks a model per request from the registry for the task, plan and constraints.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6168 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:112; packages/ai/routing/src/auto.ts:1406; packages/ai/routing/src/auto.ts:1425
- **Where to find it:** Composer model button (reads "Auto" by default) > first row "Auto" in the menu (labels found in the code)
- **Needs:** a signed-in account

## S79.02 User-selected model.

- **Expected:** The user can pick a specific model and the request runs on it.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6168 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:112; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1744 (quoted code not found in the file now)
- **Where to find it:** Composer model button > "Recommended" list > click a model name, or "All models ($COUNT$)" for the full list (labels found in the code)
- **Needs:** a signed-in account

## S79.04 Task-specific model profile.

- **Expected:** Auto applies a task-specific routing profile (e.g. premium for coding and reasoning).
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6168 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:112; packages/ai/routing/src/auto.ts:33; packages/ai/routing/src/auto.ts:1406
- **Where to find it:** no screen of its own. The task-to-profile map is in packages/ai/model-registry/catalog/routing-policies.json (autoProfileByTask). The premium profile has no menu row of its own (auto-premium is not selectable), so it is seen only through the answering model.
- **Needs:** a signed-in account

## S79.07 Cost-first profile.

- **Expected:** A cost-first routing profile can be applied that prefers the cheapest eligible route.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6071 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/managedChatHandler.ts:418 (quoted code not found in the file now)
- **Where to find it:** Composer model button (with "Auto" selected) > "Quick" toggle below the "Effort" section (labels found in the code)
- **Needs:** a signed-in account whose plan includes the cheapest Auto route (the toggle is greyed out otherwise)

## S79.09 Classification of task intent.

- **Expected:** Each request's task intent is classified and used for routing.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6168 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:112; packages/ai/routing/src/classify.ts:137
- **Where to find it:** no screen of its own. Classification runs on the server (packages/ai/routing/src/classify.ts). Not visible directly.
- **Needs:** a signed-in account

## S79.10 Classification of required tools.

- **Expected:** Which tools a request needs (research, agentic work, code execution) changes the routing task.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6168 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:112; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1032
- **Where to find it:** no screen of its own. The tool classification code cited (apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts) is outside apps/extension, so it was not confirmed in the extension.
- **Needs:** a signed-in account

## S79.11 Classification of required modalities.

- **Expected:** Attached images/video route the request to a multimodal-capable model.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6168 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:112; packages/ai/routing/src/classify.ts:164; packages/ai/routing/src/auto.ts:1406
- **Where to find it:** no screen of its own. The attach menu item is in apps/extension/src/side_panel.ts; the trigger button's visible text was not confirmed.
- **Needs:** a file to upload (an image) and a signed-in account

## S79.12 Complexity/effort classification.

- **Expected:** Requests are classified by complexity so routing can set a quality floor or effort.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6168 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:112; packages/ai/routing/src/task-family.ts:173
- **Where to find it:** no screen of its own. The classification is inner logic in packages/ai/routing/src/task-family.ts. The effort badge only shows once a model is resolved.
- **Needs:** a signed-in account

## S79.13 Source-freshness classification.

- **Expected:** Requests needing current information are detected and routed to search-capable handling.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6168 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:112; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:981
- **Where to find it:** no screen of its own. Freshness detection is in apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts, outside apps/extension.
- **Needs:** a signed-in account

## S79.14 Model eligibility filtering.

- **Expected:** Candidates are filtered by capability, lifecycle, plan, policy, region and credentials before ranking.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6168 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:112; packages/ai/routing/src/auto.ts:1406; packages/ai/routing/src/auto.ts:1353
- **Where to find it:** Composer model button > "All models ($COUNT$)" (labels found in the code)
- **Needs:** a Free account, and a paid account to compare

## S79.15 Provider-route selection.

- **Expected:** Among eligible routes for a model, one provider route is chosen by ranking (health, cost, cache).
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6168 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:112; packages/ai/routing/src/auto.ts:1425
- **Where to find it:** no screen of its own. The answer footer shows the model, not the provider route, so the health, cost and cache ranking cannot be seen from the UI. Ranking is in packages/ai/routing/src/auto.ts.

## S79.16 Exact-model lock.

- **Expected:** An explicitly chosen model is never silently swapped for another model.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6168 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:112; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1744 (quoted code not found in the file now)
- **Where to find it:** Composer model button > pick a model under "Recommended" or "All models ($COUNT$)" (labels found in the code)
- **Needs:** a signed-in account

## S79.19 Quota-aware selection.

- **Expected:** Routing takes the user's remaining budget into account when choosing a route.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6168 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:112; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:4634
- **Where to find it:** no screen of its own. Quota-aware choice is in apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts. No visible effect could be confirmed from the extension UI.

## S79.20 Health-aware fallback.

- **Expected:** Unhealthy routes are demoted and failed calls fall back to healthy alternatives.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6168 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:112; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1810 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/route.ts:1051
- **Where to find it:** no screen of its own. Health fallback is in apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts and route.ts. The reason phrase for it is in packages/contracts/types/src/auto-route-explanation.ts.
- **Needs:** a signed-in account; a route outage cannot be forced from the UI

## S79.26 User-visible routing explanation.

- **Expected:** The user can see why Auto chose (or moved to) a model.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:1038; apps/extension/src/features/side-panel/bubbles.ts:471; apps/extension/src/features/side-panel/bubbles.ts:619; apps/extension/src/features/background/conversation-history.ts:394
- **Where to find it:** Chat answer > "Moved to" line under the answer; hover the model name in the answer footer (labels found in the code)
- **Needs:** a signed-in account; the "Moved to" line appears only when the model changes

## S79.27 Actual-model attribution.

- **Expected:** Each answer shows which model actually produced it.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:9891; apps/extension/src/side_panel.ts:628 (quoted code not found in the file now)
- **Where to find it:** Answer footer under each reply (model name · duration) (path not confirmed in the code; trust the screen)
- **Needs:** a signed-in account

## S79.30 Classification failure fallback.

- **Expected:** When classification fails or is ambiguous, routing falls back to a safe default.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6168 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/freeTrialClient.ts:112; packages/ai/routing/src/task-family.ts:173
- **Where to find it:** no screen of its own. Fallback on ambiguous classification is in packages/ai/routing/src/task-family.ts and the classification code; no visible control or message for it was found in the extension.
