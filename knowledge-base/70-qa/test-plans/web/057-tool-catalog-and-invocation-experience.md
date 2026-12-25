---
id: "PLAN-web-057"
type: "test-plan"
title: "Web · 57. Tool catalog and invocation experience"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "57"
---
# Web · 57. Tool catalog and invocation experience

28 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S57.01 Search tool.

- **Expected:** The assistant can call a web-search tool during a turn and the searches and their sources are shown to the user.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3409; apps/web/lib/hooks/useChatStream.ts:3511 (quoted code not found in the file now); apps/web/lib/web-search/web-search-tool.ts:61; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:2767; apps/web/features/chat/components/messages/ToolTimeline.tsx:490
- **Where to find it:** Chat screen > message box > type /search latest AI news > Send. The web search also runs on its own when the model decides it needs current information. (labels found in the code)

## S57.02 Fetch-page tool.

- **Expected:** The assistant can call a tool that fetches a given web page and reads its content, with the fetch shown in the transcript.
- **Code:** done. Evidence present: apps/web/lib/url-fetch/url-fetch-tool.ts:60; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:2734; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:989; apps/web/features/chat/components/messages/ToolTimeline.tsx:490
- **Where to find it:** Chat screen > message box > paste a page address (https://...) and ask 'read this page and tell me what it says' > Send. (labels found in the code)

## S57.03 Source-reader tool.

- **Expected:** The assistant can call a tool that opens a cited source or document (PDF, Office file or page) by reference and reads its text.
- **Code:** partial. Evidence present: apps/web/lib/prompts/prompt-manifest.ts:147; packages/ai/model-registry/catalog/routing-policies.json:161
- **Known to be unfinished:** switch-on (lead): advance tool.url_fetch_description@2 from internal to canary with an eval quality signal (packages/ai/model-registry/catalog/routing-policies.json:161)
- **Where to find it:** not found in the code. The plan says this is unfinished (switch-on of the url-fetch description in routing-policies.json is pending) and I found no user control for opening a cited PDF, Office file or page by reference; searched apps/web for the fetch tool name and the source-reader wording and found only the fetch tool.

## S57.04 File-search tool.

- **Expected:** The assistant can call a tool that searches the user's files (by name or content) and returns matching paths or snippets.
- **Code:** done. Evidence present: apps/web/lib/server/tools/file-search-tool.ts:417; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1154; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:2505
- **Where to find it:** Chat screen > + (Add attachments and tools) > Add photos & files > attach two or more files > message box: ask which file mentions a word > Send. (labels found in the code)
- **Needs:** a file to upload

## S57.05 File-read tool.

- **Expected:** The assistant can call a tool that reads the contents of a file it names (in a sandbox or on the user's machine).
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** not found in the code. The plan says the sandbox file-read tool is switched off until AGI_E2B_EXECUTION and E2B_API_KEY are set in production; I found the gate in apps/web/lib/e2b/gate.ts but no user control that reads a named file.

## S57.06 File-write tool.

- **Expected:** The assistant can call a tool that creates or overwrites a file it names (in a sandbox or on the user's machine).
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** not found in the code. The plan says the sandbox file-write tool is switched off until AGI_E2B_EXECUTION and E2B_API_KEY are set in production; I found the gate in apps/web/lib/e2b/gate.ts but no user control that writes a named file.

## S57.07 Spreadsheet tool.

- **Expected:** The assistant can call a tool that creates a spreadsheet file (xlsx) the user can open or download.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2639 (quoted code not found in the file now); apps/web/lib/hooks/useChatStream.ts:4641; apps/web/lib/services/managed-office-file-service.ts:151; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:1875 (quoted code not found in the file now)
- **Where to find it:** Chat screen > + (Add attachments and tools) > Output > Spreadsheet, then ask for a spreadsheet and press Send. (labels found in the code)

## S57.08 Document tool.

- **Expected:** The assistant can call a tool that creates a document file (docx) the user can open or download.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2639 (quoted code not found in the file now); apps/web/lib/hooks/useChatStream.ts:4641; apps/web/lib/services/managed-office-file-service.ts:129; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:1875 (quoted code not found in the file now)
- **Where to find it:** Chat screen > + (Add attachments and tools) > Output > Document, then ask for a document and press Send. (labels found in the code)

## S57.09 Presentation tool.

- **Expected:** The assistant can call a tool that creates a presentation file (pptx) the user can open or download.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2639 (quoted code not found in the file now); apps/web/lib/hooks/useChatStream.ts:4641; apps/web/lib/services/managed-office-file-service.ts:142; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:1875 (quoted code not found in the file now)
- **Where to find it:** Chat screen > + (Add attachments and tools) > Output > Presentation, then ask for a presentation and press Send. (labels found in the code)

## S57.10 Code-execution tool.

- **Expected:** The assistant can call a tool that runs code it wrote and returns the output in the transcript.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3411; apps/web/lib/hooks/useChatStream.ts:4640; apps/web/lib/e2b/execution-tools.ts:216; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:6419
- **Where to find it:** Chat screen > message box > type /code chart the first 20 prime numbers > Send. (labels found in the code)

## S57.11 Shell tool.

- **Expected:** The assistant can call a tool that runs a shell command and returns its output and exit code.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** not found in the code. The plan says the sandbox shell tool is switched off until the production E2B switch is set; the + menu has a 'Run a local command' row (ComposerPlusMenu.tsx) that may be a desktop-only shell, not verified.

## S57.12 Patch/edit tool.

- **Expected:** The assistant can call a tool that edits part of an existing file (targeted replace or patch) rather than rewriting it.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** not found in the code. The plan says the sandbox patch tool is switched off until the production E2B switch is set; I found no user control for targeted edits of an existing file.

## S57.16 Image-generation tool.

- **Expected:** The assistant can call an image-generation tool during a turn and the generated image appears in the transcript.
- **Code:** done. Evidence moved: apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:5041 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:2676; apps/web/app/api/media/image/lib/image-chat-tools.ts:352; apps/web/app/api/media/image/lib/image-chat-tools.ts:419; apps/web/app/api/media/image/lib/managed-image-generation.ts:150; apps/web/features/chat/components/messages/InteractiveCardBlock.tsx:45
- **Where to find it:** Chat screen > + (Add attachments and tools) > Create image, then type a picture description > Send. Or type /image a futuristic city at dusk > Send. (labels found in the code)

## S57.17 Image-editing tool.

- **Expected:** The assistant can call a tool that edits a supplied image (edit, inpaint, variation) and shows the result.
- **Code:** done. Evidence moved: apps/web/app/api/media/image/lib/image-chat-tools.ts:353 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:5601; apps/web/app/api/media/image/lib/managed-image-generation.ts:150; apps/web/features/chat/components/messages/InteractiveCardBlock.tsx:45
- **Where to find it:** Chat screen > + (Add attachments and tools) > Add photos & files > attach one image > click the button 'What to do with the attached image' > choose Edit > type a change > Send. (labels found in the code)
- **Needs:** a file to upload

## S57.21 Memory tool.

- **Expected:** The assistant can call a memory tool to save, recall or delete a remembered fact during a turn.
- **Code:** done. Evidence present: apps/web/lib/server/tools/memory-tools.ts:257; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1123; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:2524
- **Where to find it:** Chat screen > message box > type 'remember that I like short answers' > Send. Then Settings > Personalization > Persistent memory. (labels found in the code)

## S57.22 Calendar tool.

- **Expected:** The assistant can call a calendar tool to read or create events in the user's calendar.
- **Code:** partial. Evidence present: apps/web/lib/connectors/mcp-endpoints.ts:183
- **Known to be unfinished:** owner: create the Google Calendar OAuth client and add the google-calendar entry with its client pair to CONNECTOR_OAUTH_PROVIDERS_JSON in Vercel; tools are declared in lib/connectors/directory/sources/first-party.json; Outlook calendar needs the Microsoft OAuth app credentials (microsoft-graph.ts:360 is wired)
- **Needs:** production-state
- **Where to find it:** Settings > Plugins > Connectors > Google Calendar (connect it), then chat: ask what is on my calendar today. (labels found in the code)
- **Needs:** an outside account (Google)

## S57.23 Messaging tool.

- **Expected:** The assistant can call a messaging tool to read or send messages on a connected service (e.g. Slack) after approval.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/ToolTimeline.tsx:490; apps/web/lib/connectors/mcp-endpoints.ts:165; apps/web/app/api/llm/v1/chat/completions/route.ts:847
- **Where to find it:** Settings > Plugins > Connectors > Slack (connect it), then chat: ask the assistant to send a message to a channel and approve it when asked. (labels found in the code)
- **Needs:** an outside account (Slack)

## S57.24 Scheduling tool.

- **Expected:** The assistant can call a tool that creates, lists or deletes a scheduled task for the user.
- **Code:** done. Evidence present: apps/web/lib/server/tools/schedule-tool.ts:116; apps/web/lib/server/tools/schedule-tool.ts:154; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1198; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:2482
- **Where to find it:** Tasks > New task (scheduled page), or chat: type 'remind me every day at 9am to check the report' > Send. (labels found in the code)

## S57.26 Clarification/input tool.

- **Expected:** The assistant can call a tool that asks the user a clarifying question (with choices) and waits for the answer.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/InteractiveCardBlock.tsx:42; apps/web/lib/hooks/useChatStream.ts:1336; apps/web/lib/services/clarify-tool-service.ts:12; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:1935 (quoted code not found in the file now)
- **Where to find it:** Chat screen > message box > send a vague request such as 'plan my trip' > look for the question card with the 'Send answers' button. (labels found in the code)

## S57.28 Tool discovery.

- **Expected:** When more tools are connected than fit in a turn, the model is told which others exist and can load them on demand.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/ToolTimeline.tsx:490; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:3938; apps/web/app/api/llm/v1/chat/completions/lib/tool-schema-loader.ts:173
- **Where to find it:** Settings > Capabilities > Tool access > On demand, then chat with a connected app and ask for a task that needs its tools. (labels found in the code)
- **Needs:** a connected app (Connectors)

## S57.29 Tool search.

- **Expected:** The model or user can search the available tools by keyword and get matching tools with their descriptions.
- **Code:** done. Evidence moved: apps/web/lib/connectors/tool-search.ts:35; apps/web/app/api/llm/v1/chat/completions/lib/tool-schema-loader.ts:190; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:3156 (quoted code not found in the file now); apps/web/public/openapi.json:946
- **Where to find it:** no screen of its own. No search box was found in the UI; the keyword search runs inside the model's load call (apps/web/lib/connectors/tool-search.ts), so the tester sees only its results.
- **Needs:** a connected app (Connectors)

## S57.30 Tool descriptions and schemas.

- **Expected:** Each tool carries a readable description and typed parameter schema that the model uses and the user can inspect.
- **Code:** done. Evidence present: apps/web/features/connectors/components/ConnectorCapabilitiesPanel.tsx:270; apps/web/app/api/connectors/[connectorId]/capabilities/route.ts:90
- **Where to find it:** Settings > Plugins > Connectors > [a connected connector] > capabilities panel > click a name under Tools. (labels found in the code)
- **Needs:** a connected app (Connectors)

## S57.31 Tool argument preview.

- **Expected:** Each tool call in the transcript shows the arguments it was called with (command, file, query or JSON).
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:461; apps/web/features/chat/components/messages/ToolTimeline.tsx:490; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:3833
- **Where to find it:** Chat screen > send a message that uses a tool (for example /search latest AI news) > click the tool row to expand it > look under Request. (labels found in the code)

## S57.32 Tool-call progress.

- **Expected:** While a tool runs the transcript shows it as running (with elapsed time), then completed or failed.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/ToolTimeline.tsx:560; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:5846
- **Where to find it:** Chat screen > send a message that uses a tool > watch the tool timeline while it runs and after it finishes. (labels found in the code)

## S57.33 Tool result preview.

- **Expected:** A finished tool call shows a short preview of its result in the transcript.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/ToolCallCard.tsx:482; apps/web/features/chat/components/messages/ToolTimeline.tsx:490; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:3833
- **Where to find it:** Chat screen > send a message that uses a tool > open the finished tool row and read the Response block. (labels found in the code)

## S57.34 Tool result expansion.

- **Expected:** The user can expand a tool call to see its full arguments and result, and collapse it again.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/ToolTimeline.tsx:597; packages/ui/unified-chat/src/components/ToolCallCard.tsx:482; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:3833
- **Where to find it:** Chat > a reply that used tools > the tool summary line (for example "Tool run complete") > click one tool row (labels found in the code)
- **Needs:** a chat where the assistant has used a tool

## S57.36 Large-result references.

- **Expected:** An oversized tool result is stored in full and replaced in context by a reference the model or user can open later.
- **Code:** done. Evidence moved: apps/web/app/api/llm/v1/chat/completions/lib/tool-result-store.ts:109; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:3964; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:3406 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. No control for the user was found. The stored copy is read back by the assistant through the read_tool_result tool (apps/web/app/api/llm/v1/chat/completions/lib/tool-result-store.ts); the Expected phrase that the user can open it later is not confirmed by the code. Stored copies are kept for 24 hours.
- **Needs:** a chat where a tool returns a very long result

## S57.37 Tool receipt.

- **Expected:** After tool calls run, the user can later review a record of which tool ran, with what input, and its outcome.
- **Code:** done. Evidence present: apps/web/features/connectors/components/ToolPermissionsPanel.tsx:377; apps/web/app/api/connectors/calls/route.ts:34; packages/ui/unified-chat/src/components/ToolCallCard.tsx:461
- **Where to find it:** Settings > Plugins > Connectors > [a connected connector] > Tool permissions > Recent calls (labels found in the code)
- **Needs:** a connected connector that the assistant has already called
