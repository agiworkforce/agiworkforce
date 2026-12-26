# Your own key and open-model providers

Status: Current
Owner: Provider/platform
Last updated: 2026-12-26

How AGI works with a person's own provider key, with companies that host open-weight models, and with
model servers on the person's computer. The first part holds the rules in force. The last part is
research from November 2026: it explains what was considered and it decides nothing.

This page does not cover which app offers which mode ([`trust-boundaries.md`](trust-boundaries.md)),
how a route is chosen, limited or moved ([`provider-routing.md`](provider-routing.md)), what a model
change does on each app ([`model-selection.md`](model-selection.md)) or the steps to add a provider
([`model-lifecycle.md`](../runbooks/model-lifecycle.md)).

## The name people see

People read **Your key** (D-2026-12-24-09). It is the label in every app and language, in sentence
case, beside Cloud and Local. "BYOK" ("bring your own key") stays only where it is the subject: the
`/byok` page and its search text, the help answer that explains it, and legal documents. Code names,
routes, environment variables and stored values keep `byok`. The label comes from
`PRIVACY_MODE_DISPLAY` in `packages/contracts/types/src/suite-contracts.ts`.

## Rules in force

### Where it works

The CLI takes a person's own key and local models: Implemented on main. VS Code manages keys through
the CLI on the same computer; its own profile is still marked `unwired` in
`packages/ai/model-registry/catalog/harnesses.json` (`vscode/byok-chat`), so treat the extension as
Partially implemented. A local coding session in the desktop app runs the CLI and reaches both through
it. Chat on the public desktop app is Cloud only and refuses a model on the computer
(`LOCAL_INFERENCE_UNSUPPORTED` in `apps/desktop/electron/runtime/dispatcher.ts`). Web, mobile and
Chrome take no provider key.

### What must hold

1. **The request goes straight to the person's provider.** It does not pass through AGI Cloud, and AGI
   does not charge for it. The provider is always named on screen.
2. **Nothing moves by itself.** A Local chat goes to the person's key or to Cloud only as a new, agreed
   continuation. A request on the person's key never falls back to AGI's account.
3. **The model's name is not enough.** Describe a route by all of these:

   ```text
   provider + endpoint class + model id + capabilities + price + data claim + health now
   ```

   Two providers of the same open-weight model can differ in context size, output size, tools,
   schemas, thinking controls, image and file input, speed, price, filtering and data use.

4. **The key stays with the person.** The CLI keeps it in the operating system's key store, or in an
   owner-only file where there is none. It never goes to AGI's servers, a log or a crash report.
5. **Say only what is true for that route.** Do not show tools for a model that cannot call them. Do
   not accept an image the route cannot read. If a provider's data policy was not verified, say it is
   unknown. Label a route that goes through a gateway.
6. **A local server that is off or too small gets help, not a switch to Cloud.** Say what to install,
   start or change.
7. **Excluded providers stay out** of provider lists, setup screens, adapters and labels. The list is
   held by `packages/contracts/types/src/__tests__/banned-provider-policy.test.ts`.
8. **MiniMax is for managed Cloud only**, through an authorised provider, never through a person's own
   key (D-2026-11-30-09). The code does not follow this yet: the CLI key list and the `/byok` page
   offer it (`CLI_KEY_PROVIDERS` in `apps/web/lib/byok-providers.ts`), and the catalog compiles routes
   for it.

### The three kinds of route

| Kind                      | What it is                                          | Where the list is                                                                                    |
| ------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| A provider's own API      | The company that made the model answers             | `CLI_KEY_PROVIDERS` in `apps/web/lib/byok-providers.ts`; the `byok-text` group of `harnesses.json`   |
| A host of open models     | A gateway or host answers with someone else's model | The same lists; plus any OpenAI-compatible address the person sets in the CLI's `[providers.<name>]` |
| A server on this computer | Ollama, LM Studio, llama.cpp or vLLM answers        | The `local-text` group of `harnesses.json`                                                           |

A self-hosted server that speaks an OpenAI protocol works through the CLI's custom address, after the
address check in `apps/cli/src/models/endpoint.rs`. A TypeScript adapter exists for each directory of
`packages/ai/providers/`. The CLI has its own Rust adapters in `apps/cli/src/models/` and
`crates/agiworkforce-llm`.

Not implemented, although older text or a catalog row names them: Bedrock, Hugging Face, Replicate and
Mistral. Bedrock is a catalog entry with no model and no adapter. Mistral has a harness row that names
an adapter package which does not exist. None of the four may be shown to a person as supported.

### What an adapter must know about its provider

Do not assume that every OpenAI-compatible address supports the same parameters. For each provider,
the adapter and its harness entry state how it handles tools and parallel tools, schema answers,
thinking controls, images, audio and files, prompt caching, server-side storage, the stream format,
usage counts and data claims. The harness fields are explained in
[`model-registry.md`](model-registry.md).

### Provider SDK rules

Read the provider's current documentation before you wire tools, files, thinking, audio, images, code
execution, computer use or stored state. Add an SDK only when a code path uses it, never to be ready.

| Provider                            | Rule                                                                                                   | In the repository on 2026-12-26                                                                                                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OpenAI                              | The official `openai` SDK, for Responses and Chat Completions                                          | `packages/ai/providers/openai`. The allowed thinking levels come from each model's `supportedEfforts` in the catalog (`packages/ai/provider-protocol/src/openai-reasoning-effort.ts`) |
| Anthropic                           | The official `@anthropic-ai/sdk`, for Messages, tools and replayed thinking                            | `packages/ai/providers/anthropic`. Do not write a second Anthropic client in an app                                                                                                   |
| Google                              | Plain HTTPS is fine for chat, tools and thinking. Add `@google/genai` only for a feature that needs it | `packages/ai/providers/google` uses plain HTTPS, and so does video generation (`apps/web/app/api/media/video/generate/route.ts`)                                                      |
| OpenAI-compatible hosts             | The `openai` SDK as a transport, with only the parameters that host documents                          | OpenRouter, xAI, DeepSeek, Qwen, Moonshot, Zhipu, MiniMax, LM Studio and the Vercel gateway                                                                                           |
| A framework that wraps many of them | Not a replacement for a provider's own SDK where a tool or file has its own rules                      | No workspace package depends on `ai` or `@ai-sdk/*`                                                                                                                                   |

A provider SDK may be imported only inside `packages/ai/providers/`;
`pnpm check:provider-adapter-boundary` holds that.

### What the model list should show

For a route on the person's own key or computer, the list should show the provider, the kind of route,
the model, its context and output size, what it can read, whether it can call tools and answer in a
schema, the price when known, whether it answers now, and where the data claim comes from. When the
same model is reachable through two providers, say so. Grouping the lists in the CLI and VS Code by
the three kinds above is Planned; what they show today is in [`model-selection.md`](model-selection.md).

## How this is tested

- `apps/cli/src/models/` holds the tests for provider choice, addresses and requests, beside the code.
- `packages/contracts/types/src/__tests__/provider-contract.test.ts` checks that a provider for the
  person's own key is never classed as managed.
- The `trust-boundary.test.ts` files in the apps check that modes do not cross.
- No recorded result covers each provider with a real key. Treat a provider as Unverified until one
  does.

## Research from November 2026

**These are notes, not decisions.** Written on 2026-11-10. The pages were not read again, so any
number, model list or ranking in them may be out of date.

What was considered, and where it stands:

| Provider                                         | Why it was considered                                    | Today                                                |
| ------------------------------------------------ | -------------------------------------------------------- | ---------------------------------------------------- |
| OpenRouter, Groq                                 | Many open models with one key; low latency               | Adapter Implemented on main                          |
| NVIDIA NIM                                       | Hosted and self-hosted open models for companies         | Adapter Implemented on main; own key only            |
| Novita                                           | Hosted open models                                       | Gateway harness only; its routes serve nothing today |
| Hugging Face Inference Providers, Replicate      | Many hosts behind one key; image, video and audio models | Not implemented                                      |
| Baseten, Nebius, Hyperbolic, Fal, Lambda, Chutes | Dedicated or low-cost hosting; media models              | Not implemented as direct providers                  |

What the research concluded about choosing open models, and still useful as a method:

- Do not choose from one leaderboard. Look at real usage, quality, speed, price, context, licence, tool
  calling, schema answers and whether at least two good hosts serve it.
- A third party's score is a reason to look, never a reason to admit. A model is admitted from the
  provider's own current pages, an implemented harness and an evaluation.
- Image and video models belong in the media features, not in the chat model list.

Sources, as listed on 2026-11-10:

- OpenAI: https://developers.openai.com/api/docs/guides/tools and https://github.com/openai/openai-node
- Anthropic: https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview and
  https://github.com/anthropics/anthropic-sdk-typescript
- Google: https://ai.google.dev/gemini-api/docs and https://github.com/googleapis/js-genai
- OpenRouter: https://openrouter.ai/docs/api/api-reference/models/get-models
- NVIDIA NIM: https://docs.api.nvidia.com/nim/reference/llm-apis
- Groq: https://console.groq.com/docs/models
- Hugging Face: https://huggingface.co/docs/inference-providers/en/index
- Replicate: https://replicate.com/docs/topics/models/official-models
- DeepSeek: https://api-docs.deepseek.com/quick_start/pricing
- Alibaba Cloud Model Studio: https://www.alibabacloud.com/help/en/model-studio/models
- Moonshot: https://platform.kimi.ai/docs/models
- Z.ai: https://docs.z.ai/guides/overview/overview
- Mistral: https://docs.mistral.ai/models/overview
- Comparison site: https://artificialanalysis.ai/models/open-source
