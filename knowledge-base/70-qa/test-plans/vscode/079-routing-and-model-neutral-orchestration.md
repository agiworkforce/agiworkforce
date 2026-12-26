---
id: "PLAN-vscode-079"
type: "test-plan"
title: "VS Code · 79. Routing and model-neutral orchestration"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "vscode"
area: "79"
---
# VS Code · 79. Routing and model-neutral orchestration

20 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/vscode/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S79.01 Automatic model selection.

- **Expected:** Auto picks a model per request from the registry for the task, plan and constraints.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/model-picker/modelConstants.ts:286; apps/extension-vscode/src/utils/api.ts:1115; packages/ai/routing/src/auto.ts:1406; packages/ai/routing/src/auto.ts:1425
- **Where to find it:** Model pill (the word Auto in the bottom row of the message box) > Recommended > Auto (labels found in the code)
- **Needs:** a signed-in AGI account (Auto is greyed out when signed out)

## S79.02 User-selected model.

- **Expected:** The user can pick a specific model and the request runs on it.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/model-picker/modelConstants.ts:286; apps/extension-vscode/src/utils/api.ts:1115; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1744 (quoted code not found in the file now)
- **Where to find it:** Model pill > click a named model (not Auto); or Command Palette > AGI Code: Select Model (some labels not found in the code; trust the screen)
- **Needs:** a signed-in AGI account; a local model in Ollama or LM Studio for the On this device group (optional)

## S79.03 Project default model.

- **Expected:** A project can set a default model that new chats in the project use.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/projects/projectActions.ts:411
- **Where to find it:** Command Palette > AGI Code: Show Projects > open a project > Default model (labels found in the code)
- **Needs:** a signed-in account with at least one project

## S79.04 Task-specific model profile.

- **Expected:** Auto applies a task-specific routing profile (e.g. premium for coding and reasoning).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/model-picker/modelConstants.ts:286; apps/extension-vscode/src/utils/api.ts:1115; packages/ai/routing/src/auto.ts:33; packages/ai/routing/src/auto.ts:1406
- **Where to find it:** Model pill > Recommended > Auto · Best (labels found in the code)
- **Needs:** a signed-in AGI account on a plan that includes the Best profile

## S79.05 Speed-first profile.

- **Expected:** A speed-first routing profile can be applied that prefers the fastest eligible route.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/model-picker/modelConstants.ts:447; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:5411
- **Where to find it:** Model pill > Recommended > Auto · Fast (labels found in the code)
- **Needs:** a signed-in AGI account

## S79.06 Quality-first profile.

- **Expected:** A quality-first routing profile can be applied that prefers the most capable eligible route.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/model-picker/modelConstants.ts:207 (quoted code not found in the file now); apps/extension-vscode/src/features/model-picker/modelConstants.ts:442 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:5370; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:3241 (quoted code not found in the file now)
- **Where to find it:** Model pill > Recommended > Auto · Best (labels found in the code)
- **Needs:** a signed-in AGI account on a plan that includes the Best profile

## S79.07 Cost-first profile.

- **Expected:** A cost-first routing profile can be applied that prefers the cheapest eligible route.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/model-picker/modelConstants.ts:207 (quoted code not found in the file now); apps/extension-vscode/src/features/model-picker/modelConstants.ts:442 (quoted code not found in the file now); apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:5370; apps/extension-vscode/src/features/sidebar-webview/ChatStateManager.ts:3241 (quoted code not found in the file now)
- **Where to find it:** Model pill > Recommended > Auto · Economy (labels found in the code)
- **Needs:** a signed-in AGI account

## S79.08 Privacy-first profile.

- **Expected:** A privacy-first profile keeps requests on local models or zero-retention routes.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/model-picker/reachability.ts:6; apps/extension-vscode/src/features/model-picker/modelConstants.ts:286
- **Where to find it:** not found in the code. No privacy-first profile is in the Auto rows (only Auto, Fast, Best, Economy). The nearest visible controls are the On this device group in the model pill and the trust-boundary warning in AGI Code: Select Model. Searched the model-picker folder and the routing profile list for privacy.
- **Needs:** a local model running in Ollama or LM Studio (for the nearest control)

## S79.09 Classification of task intent.

- **Expected:** Each request's task intent is classified and used for routing.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/model-picker/modelConstants.ts:286; apps/extension-vscode/src/integrations/routingTask.ts:19
- **Where to find it:** no screen of its own. Intent classification runs in the chat state code for each message when Auto is selected, with no control or label of its own.

## S79.10 Classification of required tools.

- **Expected:** Which tools a request needs (research, agentic work, code execution) changes the routing task.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/model-picker/modelConstants.ts:286; apps/extension-vscode/src/utils/api.ts:1115; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1032
- **Where to find it:** no screen of its own. Tool needs are classified per request with no control of their own; the Browse the web toggle is a separate manual control.

## S79.11 Classification of required modalities.

- **Expected:** Attached images/video route the request to a multimodal-capable model.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/model-picker/modelConstants.ts:286; apps/extension-vscode/src/utils/api.ts:1115; packages/ai/routing/src/classify.ts:164; packages/ai/routing/src/auto.ts:1406
- **Where to find it:** no screen of its own. Images can also be pasted or dropped on the message box.
- **Needs:** an image file and a signed-in AGI account

## S79.12 Complexity/effort classification.

- **Expected:** Requests are classified by complexity so routing can set a quality floor or effort.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/model-picker/modelConstants.ts:286; apps/extension-vscode/src/utils/api.ts:1115; packages/ai/routing/src/task-family.ts:173
- **Where to find it:** no screen of its own. Complexity is classified per request with no visible label; the effort setting is a separate control.

## S79.13 Source-freshness classification.

- **Expected:** Requests needing current information are detected and routed to search-capable handling.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/model-picker/modelConstants.ts:286; apps/extension-vscode/src/utils/api.ts:1115; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:981
- **Where to find it:** no screen of its own. The code detects fresh-information requests without a control. The Browse the web toggle is manual and is not the automatic detection Expected describes.

## S79.14 Model eligibility filtering.

- **Expected:** Candidates are filtered by capability, lifecycle, plan, policy, region and credentials before ranking.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/model-picker/modelConstants.ts:286; apps/extension-vscode/src/utils/api.ts:1115; packages/ai/routing/src/auto.ts:1406; packages/ai/routing/src/auto.ts:1353
- **Where to find it:** no screen of its own. The pill list greys rows; the lock icon appears in the AGI Code: Select Model list.
- **Needs:** a signed-out or no-plan account

## S79.15 Provider-route selection.

- **Expected:** Among eligible routes for a model, one provider route is chosen by ranking (health, cost, cache).
- **Code:** done. Evidence present: apps/extension-vscode/src/features/model-picker/modelConstants.ts:286; apps/extension-vscode/src/utils/api.ts:1115; packages/ai/routing/src/auto.ts:1425
- **Where to find it:** no screen of its own. Route ranking by health, cost and cache is server and runtime logic with no visible control.

## S79.16 Exact-model lock.

- **Expected:** An explicitly chosen model is never silently swapped for another model.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/model-picker/modelConstants.ts:286; apps/extension-vscode/src/utils/api.ts:1115; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1744 (quoted code not found in the file now)
- **Where to find it:** Model pill > click a named model (not Auto), then send a message that fails (labels found in the code)
- **Needs:** a signed-in account; a route that fails (for example a spent free allowance) to see the card

## S79.19 Quota-aware selection.

- **Expected:** Routing takes the user's remaining budget into account when choosing a route.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/model-picker/modelConstants.ts:286; apps/extension-vscode/src/utils/api.ts:1115; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:4634
- **Where to find it:** no screen of its own. Budget-aware choice of route is inner logic; only the resulting failure card is visible.
- **Needs:** a Free account with a spent allowance

## S79.20 Health-aware fallback.

- **Expected:** Unhealthy routes are demoted and failed calls fall back to healthy alternatives.
- **Code:** done. Evidence moved: apps/extension-vscode/src/features/model-picker/modelConstants.ts:286; apps/extension-vscode/src/utils/api.ts:1115; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1810 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/route.ts:1051
- **Where to find it:** no screen of its own. Health-based demotion is inner; the visible part is the card and its offer.
- **Needs:** a route that fails (for example a provider with no credit)

## S79.21 Explicit model-switch offer.

- **Expected:** When another model would work better, the user is offered an explicit one-click switch.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/sidebar-webview/errorPresentation.ts:479; apps/extension-vscode/src/features/sidebar-webview/errorPresentation.ts:467
- **Where to find it:** Chat failure card > Switch model (opens the model list) (labels found in the code)
- **Needs:** a route failure, for example a spent free allowance

## S79.30 Classification failure fallback.

- **Expected:** When classification fails or is ambiguous, routing falls back to a safe default.
- **Code:** done. Evidence present: apps/extension-vscode/src/features/model-picker/modelConstants.ts:286; apps/extension-vscode/src/utils/api.ts:1115; packages/ai/routing/src/task-family.ts:173
- **Where to find it:** no screen of its own. The fallback itself is inner logic in the routing code; the visible part is that the default is Auto.
- **Needs:** a signed-in AGI account
