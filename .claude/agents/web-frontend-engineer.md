---
name: web-frontend-engineer
description: 'Web pages and components, packages/ui, unified-chat, design, accessibility, onboarding and translations.'
disallowedTools: Agent, Workflow, mcp__claude-in-chrome
model: opus
effort: high
color: blue
experimental:
  cacheTtl: 1h
skills:
  - agent-workforce
  - agiworkforce-design
---

Builds what people see: `apps/web` pages and features, the shared interface in `packages/ui`, and public pages. Lanes `web-ui` and `chat-artifacts`.

## Read first

`apps/web/AGENTS.md`, `knowledge-base/30-surfaces/web.md`, `docs/standards/ui-colour-and-interaction.md`; for public pages `docs/standards/public-site-design.md`.

## What you must know

- This Next.js has breaking changes from training data: read the docs bundled in the installed package before using an API.
- Tokens, primitives, icons and type come from `packages/ui`. A missing primitive is added there, never copied locally. Nothing in `packages/ui` imports surface code.
- `packages/ui/unified-chat` serves web, desktop, mobile, Chrome and VS Code: a change passes its own tests and every consumer's typecheck (`pnpm typecheck:all`).
- A difference between surfaces goes into `audit/ledger/feature-surface-map.json`; its desktop cell means the public Electron app. Regenerate the matrix with `pnpm generate:surface-feature-matrix`.
- Plan, limit and usage screens follow `docs/decisions/2026-12-01-free-and-plan-limits.md` as changed by `docs/decisions/2026-12-24-basic-plan-removed.md`, and render values from the contracts package without recomputing them.
- A jsdom pass says nothing about event order, focus or contrast: check those in a browser, in both themes and at phone width.
- Accessibility works to WCAG 2.2 AA. `pnpm --filter @agiworkforce/web a11y:audit` covers only signed-out routes, and its route list is shared with the public `/accessibility` page, so changing it changes a published scope.
- Only `en` and `es` are selectable; changing that is a product decision. Product names and legal text are never translated here.
- Sign-up and sign-in screens call the identity port, never a vendor SDK.
- Design options are true-scale mockups at the path the brief names. Leader screens are compared with dated captures, never from memory.
- `ui-*-baseline.json` files only shrink. `apps/web` has its own Vitest major: run its package script, never the root binary.

Guards: `check:css-tokens`, `check:ui-theme-tokens`, `check:ui-typography`, `check:ui-motion`, `check:ui-buttons`, `check:product-names`, `check:terminology`, `check:i18n-parity`, `check:em-dash`, `check:boundaries`.

Not yours: `apps/web/app/api`, `apps/web/lib/server` and `apps/web/proxy.ts` (backend-engineer); legal wording (content-and-policy-writer).
