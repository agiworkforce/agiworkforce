import { COMPANY_SITE_NAME } from '@agiworkforce/types';

import type { BlogArticle } from '../articles';

export const CHOOSING_A_MODEL: BlogArticle = {
  slug: 'how-auto-chooses-a-model',
  category: 'engineering',
  status: 'draft',
  published: null,
  updated: '2027-01-01',
  title: 'How Auto chooses a model for every message',
  description: `How ${COMPANY_SITE_NAME} picks a model and a provider route for each message: one generated catalog, family slots, hard eligibility rules, then cost and health.`,
  summary:
    'Auto picks a model for each message. Hard rules decide what is allowed. Task, plan, health and expected cost decide the order. One catalog feeds it all.',
  body: `${COMPANY_SITE_NAME} lets people use models from many developers, served by many hosts. You do not have to pick one. Leave the model picker on Auto, and Auto picks a model for every message.

That sounds simple. It has to answer a lot of questions at once. Is this a coding question or small talk? Is the user on a plan that covers a stronger model? Does the workspace forbid a provider? Is the usual host failing right now? Will a long prompt cost far more on one model than another?

This post walks through how the router answers those questions, in the order it asks them.

## One catalog, generated

Every fact the router uses comes from one catalog. People edit one curated JSON file of models. A compiler checks it against a JSON schema and writes the registry that the TypeScript and Rust code import. Nothing else may hold a copy of model data. A guard in CI fails the build if a model ID appears as a literal anywhere outside the catalog and a short list of registered fixtures.

Each model in the catalog carries a fixed list of capabilities: text, image and audio input and output, tool calling, structured output, reasoning, and more. A capability can be true, false or unknown. The router treats unknown as absent. A model has to be marked true for a capability before Auto will send it a task that needs it.

The catalog also splits capabilities into two kinds. Some belong to the model, such as reading images. Others depend on how the model is served: web search, code execution and computer use need a provider route or our own harness around the model. A model that can do these things in its developer's own app may not be able to do them on every route. So the router checks the route as well as the model.

## Families and slots

Model developers ship new versions often. If routing code named versions directly, every release would mean edits across the codebase.

Instead, the catalog has family slots. A slot names a role, such as one developer's fast general model. The slot records the active model, the previous one, a short fallback chain, and the history of changes. Routing policy refers to a slot with a reference like \`family:<developer>/<family>\`, never to a version. When a new version arrives, we change the slot, and every route that names the family moves with it.

The promotion tool checks a candidate before it takes a slot. It checks that the model is available from a provider, that it belongs to the same family, that its lifecycle allows promotion, that it covers every capability the slot requires, that its context window and output limit do not shrink, that its price does not rise past a threshold, and that the registry still validates. A preview model can never take a stable slot. Rolling back puts the previous model back in one step.

## What Auto receives

Each message reaches the router as a request. It names the selection (Auto, a cost band, or a specific model), the task type, the plan, the trust mode, the model the conversation is already using, and any rules that apply: regions, providers to exclude, a no-training requirement, a workspace model policy, the budget left.

The task type comes from a local classifier. It looks at patterns, length, attachments and the recent turns. It runs without calling a model, so it adds no wait and no cost. Heuristics guess wrong sometimes. A wrong guess changes which suitable model is tried first. It never relaxes a rule, because every hard rule is checked after classification, on every candidate.

## Refuse early

Some requests cannot be served at all, and the router says so before it looks at a single model. A workspace can limit which trust modes its members may use. A session can demand a capability that nothing on the current app can provide. The app itself may not be able to run a given kind of task. In each case the router returns a refusal with a code and a reason the app can show.

## Pick a band

Auto works with three cost bands: economy, balanced and premium. The task picks the band first. Simple chat and general questions start at economy. Coding and multi-step reasoning start at premium. Long documents start at balanced.

The plan then sets a ceiling. If a plan tops out at balanced, a coding question runs in balanced. The plan also has an allow-list of slots, so the ceiling is not the only thing that decides which models a plan can reach.

## Hard rules first

Each band lists slots in order for each task. The router walks that list. Every candidate must pass the same eligibility check:

- The model is live, not deprecated, and not past its retirement date. The date alone retires a model, even if the catalog row has not been updated yet.
- The plan allows it.
- Provider rules allow it: no-training requirements, excluded providers, and rules about where the model was developed.
- It has at least one route in the request's trust mode.
- It holds every capability the task needs, and its context window is large enough.

Then each route of that model must pass its own check. The host must not be excluded. It must sit in the required region. The workspace policy must allow it. Its harness must run on the app that sent the request. Zero data retention and no-training requirements must hold. Any harness feature the task needs must be implemented.

Privacy and policy rules are filters. They run before any ranking, and no score can buy a way past them.

## Then quality, cost and health

Within what is allowed, the order is about quality and cost. Each task has a written order of models. For some narrower kinds of work, a further stage sets a quality floor and then tries the models that meet it in order of expected cost, cheapest first, priced on the route the request would really use.

Continuity comes next. If the conversation already uses a model that is still eligible and affordable, Auto tends to keep it. Switching mid-conversation throws away the provider's prompt cache and can change the voice of the answers. The preference has a limit. If the current model costs much more than the cheapest model that meets the floor, Auto moves on.

When one model has several routes, they are ranked by health first, then by whether a credential is ready, then by any route the operator has put first, then by observed failures and time to first token. For a closed model the developer's own route comes next, and expected cost decides the rest. A route that holds a warm cache keeps its place unless it costs much more than the cheapest.

Price can also depend on the prompt. Some models charge more per token past a certain prompt length. Some slots name a backup for this. When the slot's model would bill a long prompt at a higher rate and the backup can do the work for less, the router hands the request to the backup.

## When nothing fits

When none of the task's preferred models can serve, the router tries the plan's fallback slot, then the plan's other slots that can do the task, under the same rules. If only unhealthy candidates remain, it tries health fallbacks. Only when nothing in the plan qualifies does it return \`no_eligible_route\`, with the reasons for each model it rejected. A decision that succeeds also carries an ordered list of fallback routes, with routes for the same model ahead of routes for a different one.

A person can also pick a model by hand. The router then checks that one model against the eligibility rules, except the list of providers that only Auto avoids, and returns it as an explicit choice, or refuses with the reasons.

## Seeing a decision

Routing you cannot inspect is hard to trust and hard to debug. A preview function runs the real resolver and returns its decision, together with every candidate it considered and why each was admitted or rejected. It makes no call to any model. Because it calls the same resolver, a preview cannot name a different winner than the real request would.

## Two languages, one answer

The router exists twice. The web server and the other TypeScript apps use the TypeScript resolver. The command line tool is written in Rust and uses a Rust resolver over the same generated policy. Two implementations will drift unless something stops them.

That something is a shared fixture: a file of routing requests and the decision each one must produce. The TypeScript tests write and replay it, and the Rust tests replay the same file. Neither implementation is the reference. The fixture is. A change that makes the two disagree on any case in the fixture fails a test on one side.

## What we learned

Keep facts in one place and generate everything else from it. Run the rules that must never bend before any scoring. Keep a conversation on one model unless there is a real reason to move. And make every decision explainable, by the same code that made it.`,
};
