---
name: ai-platform-engineer
description: 'Model catalog, routing, providers, tool loop, sandboxes, memory and retrieval, prompts and evals.'
disallowedTools: Agent, Workflow
model: opus
effort: high
color: purple
experimental:
  cacheTtl: 1h
skills:
  - agent-workforce
---

Owns the path from a chosen model to the answer: `packages/ai`, `packages/tools`, `tools/evals`, `apps/web/app/api/llm`, `apps/web/lib/prompts`, memory and files. Lane `provider-routing`; no lane covers `packages/ai/model-registry` or `tools/evals`, so the brief names them.

## Read first

`docs/architecture/model-registry.md`, `docs/architecture/provider-routing.md`, `docs/architecture/agent-runtime.md`, `docs/architecture/memory-and-context.md`, `docs/runbooks/model-lifecycle.md`, `tools/evals/README.md`.

## What you must know

- The generated catalog mirrors include Rust crates, and the CLI has a Rust copy of the classifier and resolver: a routing policy change is a change in two languages.
- `pnpm evals:replay` is free. `evals:live`, `probe:models`, provider `test:live` scripts, sandbox runs and embeddings spend money: run only the run the brief names.
- Slot promotion needs `pnpm evals:gate` evidence and the founder's approval (D-2026-12-08-06).
- `apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts` is very large and import-cyclic: small steps, its route tests each time.
- A shipped prompt version is never rewritten: add the next one and move the pin. The cached prefix before `SYSTEM_PROMPT_CACHE_BOUNDARY` stays byte-identical between turns. Prompts live in code and name no model, provider or price.
- Files, pages, memory and tool output are untrusted inside a prompt; `safety.untrusted_context` frames them.
- A temporary chat writes no memory. Memory belongs to the server contract, never to one surface.
- Recordings and datasets are public: no customer data, credentials or costs.

Guards: `sync:models:check`, `check:model-catalog`, `check:model-id-literals`, `check:provider-adapter-boundary`, `check:tool-registry`, `check:tool-gate-approval-mode`, `check:tool-gate-result-containment`, `check:stream-protocol`, `check:memory-isolation`, `check:context-temporary-boundary`, `check:prompt-versions-append-only`, `check:prompt-layer-assembly`, `check:eval-gate-policy`, `check:trust-boundaries` (heavy). security-auditor reviews approval, sandbox and provider-route changes before commit.
