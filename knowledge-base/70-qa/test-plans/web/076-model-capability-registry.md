---
id: "PLAN-web-076"
type: "test-plan"
title: "Web · 76. Model-capability registry"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "76"
---
# Web · 76. Model-capability registry

26 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S76.01 Text input.

- **Expected:** The registry records text input per model and routing only admits models that accept text for every chat task, on each surface that sends chat.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:310; packages/ai/routing/src/auto.ts:1406; packages/ai/model-registry/catalog/routing-policies.json:693
- **Where to find it:** Model name button in the composer footer > More models > info button on a model row > Capabilities (labels found in the code)

## S76.02 Text output.

- **Expected:** The registry records text output per model and routing only admits models that produce text for chat tasks.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:310; packages/ai/routing/src/auto.ts:1406; packages/ai/model-registry/catalog/routing-policies.json:693
- **Where to find it:** no screen of its own. No screen shows a text-output value. The only related word is "Text only" (apps/web/features/chat/components/Composer/ModelCatalogue.tsx), which describes capability chips, not output.

## S76.03 Image understanding.

- **Expected:** The registry records image input per model; the product shows it and refuses or reroutes image turns to models that cannot read images.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:129; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:5108; packages/ai/routing/src/auto.ts:1406
- **Where to find it:** Model name button in the composer footer > More models > Vision chip under Filter by capability (labels found in the code)
- **Needs:** a photo file (PNG or JPEG) and a chat with a model that cannot read images

## S76.04 Multiple-image input.

- **Expected:** The registry records whether (and how many) images a model accepts in one request, and requests are checked against it.
- **Code:** done. Evidence moved: packages/ai/model-registry/catalog/harnesses.json:35; packages/ai/model-registry/catalog/models.curation.json:1465 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/lib/media-input.ts:60; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:5131
- **Where to find it:** Round + button at the left of the composer > Add photos & files, then send (labels found in the code)
- **Needs:** several image files and a model with an image limit (the limit is not shown on screen)

## S76.06 Native PDF/document input.

- **Expected:** The registry records native PDF input per model and PDFs go natively to models that accept them.
- **Code:** done. Evidence moved: packages/ai/model-registry/catalog/models.curation.json:1465 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/lib/chat-attachment-hydration.ts:725; apps/web/app/api/llm/v1/chat/completions/lib/media-input.ts:80; apps/web/app/api/llm/v1/chat/completions/lib/canonical-request.ts:178; packages/ai/providers/openai/src/translate.ts:60
- **Where to find it:** Round + button at the left of the composer > Add photos & files, then send a question about the PDF (labels found in the code)
- **Needs:** a PDF file and a chat model

## S76.07 Audio understanding.

- **Expected:** The registry records audio input per model and the product uses it to show or gate audio understanding.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:153
- **Where to find it:** Model name button in the composer footer > More models > Audio in chip (labels found in the code)

## S76.08 Audio transcription.

- **Expected:** The registry names the transcription model(s) and dictation/transcription requests use that registry choice.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:2048; apps/web/features/chat/stores/voice-input-store.ts:11
- **Where to find it:** Composer microphone button labelled Start voice input (labels found in the code)
- **Needs:** a microphone and a browser that allows microphone access (the app suggests Chrome or Edge)

## S76.09 Realtime audio input.

- **Expected:** The registry names the realtime audio-input model and live voice sessions start on that registry model.
- **Code:** done. Evidence present: apps/web/features/chat/components/Voice/VoiceModeSurface.tsx:179; apps/web/app/api/voice/live/sessions/route.ts:189
- **Where to find it:** Composer button labelled Start voice mode (labels found in the code)
- **Needs:** a microphone

## S76.10 Speech output.

- **Expected:** The registry records which models produce speech and spoken output uses a registry-chosen model.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/ChatMessageList.tsx:1169 (quoted code not found in the file now); apps/web/lib/hooks/useTTS.ts:31 (quoted code not found in the file now); apps/web/app/api/voice/speech/route.ts:102; apps/web/app/api/voice/speech/route.ts:183
- **Where to find it:** Read message aloud button under an assistant reply (labels found in the code)
- **Needs:** speakers or headphones

## S76.11 Realtime speech-to-speech.

- **Expected:** The registry names the realtime speech-to-speech model/route and live voice uses it for spoken replies.
- **Code:** done. Evidence present: apps/web/features/chat/components/Voice/VoiceModeSurface.tsx:179; apps/web/app/api/voice/live/sessions/route.ts:189
- **Where to find it:** Composer button labelled Start voice mode, then ask a question out loud (labels found in the code)
- **Needs:** a microphone and speakers or headphones

## S76.14 Image generation.

- **Expected:** The registry records image-generation models and image requests are admitted only for models that generate images.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:144; apps/web/app/api/media/image/generate/route.ts:423 (quoted code not found in the file now)
- **Where to find it:** Round + button at the left of the composer > Create image (labels found in the code)
- **Needs:** none (plan limits, if any, were not checked)

## S76.15 Image editing.

- **Expected:** The registry determines which image models accept a source image, and edit requests are refused for models that cannot edit.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1371; apps/web/app/api/media/image/generate/route.ts:698 (quoted code not found in the file now)
- **Where to find it:** Round + button > Add photos & files (attach a picture) > Create image > Image model menu > Attached image action menu (labels found in the code)
- **Needs:** a picture file; a model list that includes an edit-capable model

## S76.17 Video generation.

- **Expected:** The registry records video-generation models and their durations/sizes, and video requests are validated against them.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:149; apps/web/features/media/services/media-api-service.ts:195 (quoted code not found in the file now); apps/web/app/api/media/video/generate/route.ts:454
- **Where to find it:** Round + button at the left of the composer > Create video (labels found in the code)
- **Needs:** none (plan limits, if any, were not checked)

## S76.19 Generated video audio.

- **Expected:** The registry records whether a video model generates audio, and generated videos include audio only where the model supports it.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:149; apps/web/features/media/services/media-api-service.ts:195 (quoted code not found in the file now); apps/web/app/api/media/video/generate/route.ts:1208; apps/web/app/api/media/video/generate/route.ts:469
- **Where to find it:** no screen of its own. I found no audio switch in apps/web/features. The server decides generateAudio from the model or the request (apps/web/app/api/media/video/generate/route.ts, line 1208).
- **Needs:** a generated video and speakers or headphones

## S76.21 Function/tool calling.

- **Expected:** The registry records tool calling per model; tool-dependent turns are refused or routed only to tool-capable models.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:135; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:5406; packages/ai/routing/src/auto.ts:1406
- **Where to find it:** Model name button in the composer footer > More models > Tools chip under Filter by capability (labels found in the code)

## S76.22 Parallel tool calls.

- **Expected:** The registry records whether a model supports parallel tool calls and the tool loop uses it.
- **Code:** done. Evidence present: packages/ai/model-registry/catalog/harnesses.json:39; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts:5400; apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts (text found, layout changed)
- **Where to find it:** no screen of its own. No control or label shows parallel tool support. It is set in the registry (packages/ai/model-registry/catalog/harnesses.json) and used in apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts.
- **Needs:** tools connected to the account

## S76.23 Multi-round tool use.

- **Expected:** The registry records agentic (multi-round tool) capability and the request path uses it.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:135; packages/ai/providers/openai/src/index.ts:167
- **Where to find it:** no screen of its own. No screen says agentic or multi-round. The closest visible word is the Tools chip (apps/web/features/chat/components/Composer/ModelCatalogue.tsx), which only shows tool calling.
- **Needs:** tools connected to the account

## S76.26 Reasoning-effort controls.

- **Expected:** The registry records per-model reasoning-effort levels and each surface offers and sends only those levels.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1313; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1826
- **Where to find it:** Model name button in the composer footer > Reasoning effort panel (some labels not found in the code; trust the screen)
- **Needs:** a paid account to see levels marked "not included"

## S76.28 Context-window limit.

- **Expected:** The registry records each model context window; the product shows it and trims or refuses over-long requests accordingly.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:185 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/lib/context-window.ts:330; packages/ai/routing/src/auto.ts:1417
- **Where to find it:** Model name button in the composer footer > More models > info button on a model row > Context ceiling (labels found in the code)

## S76.29 Output-token limit.

- **Expected:** The registry records each model output-token limit; requests are capped by it and it is shown.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:189 (quoted code not found in the file now); apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:5874
- **Where to find it:** Model name button in the composer footer > More models > info button on a model row > Output ceiling (labels found in the code)

## S76.31 Streaming capabilities.

- **Expected:** The registry records streaming support per model and the request path picks a transport accordingly.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1571; packages/ai/providers/openai/src/index.ts:167
- **Where to find it:** no screen of its own. No streaming control or label appears on screen. The transport is chosen in the provider code.

## S76.32 Cache capabilities.

- **Expected:** The registry records prompt-cache capability and route cache class, and routing/caching decisions use them.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1571; packages/ai/routing/src/auto.ts:1169; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:2822
- **Where to find it:** Model name button in the composer footer, in a chat that already has replies > choose a different model (labels found in the code)
- **Needs:** an existing chat with earlier replies

## S76.34 Regional route availability.

- **Expected:** The registry records model and provider residency regions and routing refuses routes outside the required region.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1571; packages/ai/routing/src/auto.ts:1055
- **Where to find it:** no screen of its own. I searched ModelCatalogue, ComposerFooter, ChatComposerNew and packages/ui/unified-chat for region or residency wording and found nothing per model. Public pages such as apps/web/app/data-use/page.tsx are general, not per model.

## S76.35 Retention/data-use constraints.

- **Expected:** The registry records provider/route data retention and routing honours zero-retention requirements.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1571; packages/ai/routing/src/auto.ts:1099
- **Where to find it:** no screen of its own. I searched the picker and settings for retention wording and found no per-model retention label. Routing uses retention in apps/web/features/chat/components/Composer/ComposerFooter.tsx and packages/ai/routing/src/auto.ts; effects are not visible on screen.

## S76.37 Model lifecycle and retirement.

- **Expected:** The registry records lifecycle stage, deprecation and retirement, and pickers/routing exclude or label models accordingly.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ModelCatalogue.tsx:193 (quoted code not found in the file now); packages/ai/routing/src/auto.ts:1353
- **Where to find it:** Model name button in the composer footer > More models, then look at row tags and the "Leaving" note (labels found in the code)
- **Needs:** none (a model in its last 30 days before retirement may not exist)

## S76.38 Route-specific differences.

- **Expected:** The registry records route-dependent capabilities, cache class, retention and price per provider route, and routing ranks routes by them.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ComposerFooter.tsx:1571; packages/ai/routing/src/auto.ts:1099; packages/ai/routing/src/auto.ts:1169
- **Where to find it:** Open the /operator page (platform admin account only), then click the tab labelled Routes (the tab text is lowercase "routes" and is shown capitalised). The heading on the panel reads Routes. (labels found in the code)
- **Needs:** a platform admin account (not a normal Free or paid account)
