# Provider Packages

Status: Current
Owner role: Provider/platform owner
Last updated: 2026-12-26
Kind: provider-package
Criticality: high

## Purpose

`packages/ai/providers` contains provider-specific adapters for model APIs and local runtimes. These packages translate vendor/local provider behavior into AGI-owned schemas and event contracts.

## Consumers

- Web and services for BYOK/Managed provider calls.
- Desktop and CLI-adjacent runtime code where direct local/BYOK provider access is supported through shared contracts.
- Routing and runtime packages.

## Public API / Exports

Each provider leaf package owns its own `package.json#exports`, usually
`./src/index.ts`. Cross-provider deployables construct adapters through
`@agiworkforce/providers-factory`; provider-specific implementation packages
may depend on another leaf's public API for protocol compatibility.

Current leaf packages:

- `anthropic`
- `deepseek`
- `google`
- `groq`
- `lmstudio`
- `minimax`
- `moonshot`
- `nvidia`
- `ollama`
- `openai`
- `openrouter`
- `perplexity`
- `qwen`
- `vercel-gateway`
- `workers-ai`
- `xai`
- `zhipu`

Composition package:

- `factory`: maps canonical provider IDs to leaf constructors while leaving
  credentials, endpoint policy, routing, and product modes in each deployable.

Do not import provider leaf internals from apps. Apps and multi-provider services
use the aggregate factory; provider-specific code uses leaf package public exports.

## The adapter contract

An adapter is the only code that knows a provider's wire format. It implements
`ProviderAdapter` in `packages/contracts/types/src/provider-adapter.ts`:

- `id`, `label`, `auth` and `config`: who it is and which key it needs. Keys and
  addresses are passed in; an adapter never reads the environment by itself.
- `catalog()`: the models it can serve, taken from the registry.
- `stream(request, signal)`: one request in, a stream of `StreamChunk` out. It
  must stop when `signal` aborts. What a stop cannot undo is listed in
  `PROVIDER_STREAM_CANCELLATION`.
- `traits`: what it can do, from `PROVIDER_TRAITS`. An undeclared trait means
  no. Other code asks for the trait and never for the provider's name.
- Optional hooks for replaying earlier turns, shaping tool schemas and wrapping
  the stream.

What an adapter has to translate:

| From the provider    | Into                                                                          | Why it matters                                                                                  |
| -------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Errors               | A category that `classifyError` in `packages/ai/provider-runtime` understands | Retry, failover and breakers decide by category. An empty account is not a rejected key         |
| Usage                | Input, output, cache read, cache write by lifetime, reasoning                 | Billing and cost. Providers disagree on whether cached or reasoning tokens are inside the total |
| Tool calls           | The shared tool call shape, with complete arguments                           | A half-sent call must not run                                                                   |
| Why it stopped       | The shared finish reason, a safety refusal included                           | A refusal is an answer, not an error, and is never retried elsewhere                            |
| Images and files     | The provider's own parts, or an `unsupported_input` error                     | Auto can then move to a route that reads the file                                               |
| Prompt cache markers | The provider's own dialect                                                    | See Prompt caching by route in `docs/architecture/provider-routing.md`                          |

## Adding a provider

1. Decide whether you need a package. A provider that speaks an OpenAI or
   Anthropic protocol without quirks needs only a catalog entry
   (`docs/development/add-a-gateway.md`).
2. Record its terms, account and approvals first
   (`docs/runbooks/model-lifecycle.md`, Add a provider).
3. Create the leaf package beside the others and implement the contract. Use the
   provider's official SDK only when it earns its place
   (`docs/architecture/byok-provider-strategy.md`, Provider SDK rules).
4. Add its constructor to `factory/src/index.ts`: `PROVIDER_ADAPTER_IDS`, the
   config map and the factory table.
5. Add its harness in `packages/ai/model-registry/catalog/harnesses.json`. Mark a
   feature `implemented` only when this adapter sends it.
6. Test translation, streaming, tools, usage, stopping and each error with
   recorded responses, never with real customer content.
7. The CLI and the retained Tauri app use a separate Rust stack,
   `crates/agiworkforce-llm`. A provider they need has to be added there too
   (`ARCH-PROVIDER-TRANSPORT-TWO-STACKS-01`).

Guards: `pnpm check:provider-adapter-boundary` fails when a provider SDK is
imported outside these packages, and `pnpm check:provider-contracts` checks that
every provider in the catalog has one trust surface and a real default model.

## What Belongs Here

- Provider transport/client adapters.
- Provider-specific request/response normalization.
- Capability metadata and model-provider behavior.
- BYOK-safe defaults and provider error mapping.

## What Does Not Belong Here

- AGI-owned provider interface definitions; those belong in `packages/contracts/types`.
- Cross-provider routing decisions; those belong in `packages/ai/routing`.
- UI code.
- Billing/credit ledger logic.
- Managed gateway defaults for Local or strict BYOK.

## Key Files

- `<provider>/src/index.ts` - public adapter export.
- `<provider>/package.json` - package boundary and commands.
- `factory/src/index.ts` - cross-deployable adapter-construction registry.
- Shared provider strategy: `docs/architecture/byok-provider-strategy.md`. (The root `audit/` directory is live again as the evidence-ledger and triage root; treat its entries as claims to verify against provider code, never as proof that work is done.)

## Commands

- `pnpm --filter @agiworkforce/providers-openai test`
- `pnpm --filter @agiworkforce/providers-anthropic test`
- `pnpm --filter @agiworkforce/providers-google test`
- `pnpm --filter './packages/ai/providers/*' --if-present typecheck`

## Environment / Secrets

Provider API keys must come from user BYOK config, local env, or managed-secret stores depending on provider mode. Never commit API keys, live provider test keys, OAuth tokens, or captured provider payloads.

## Security, Privacy, Data Boundaries

Security/privacy review is required for request payload construction, file upload, storage/retention flags, provider base URLs, model routing, tool calls, streaming, error logging, and Managed gateway paths.

Local and BYOK should default to minimum provider retention. Managed paths must be explicitly labeled and gated.

## Tests Required For Changes

- Adapter change: add/update normalization tests and negative error tests.
- Provider SDK upgrade: verify streaming, tool calls, files, and storage flags.
- Live tests must stay opt-in behind `AGIWORKFORCE_LIVE_TEST=1`.

## Release / Deployment Notes

Provider behavior affects trust. Release notes should call out provider-mode, retention, tool, file, and model-routing changes.

## Known Caveats

- The OpenAI adapter defaults to the Responses API for catalog-known, streamable text and chat models on the native OpenAI route, with server-side `store` off unless `responsesStore` is enabled. OpenAI-compatible proxies, unknown models and non-chat media models stay on Chat Completions.

## CODEOWNERS

Primary: Provider/platform owner.
Secondary: security/privacy for keys, payloads, retention, base URLs, files, tools, and Managed gateway paths.
