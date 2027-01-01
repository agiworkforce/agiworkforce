import 'server-only';

import {
  chargeMicrousdForProviderCost,
  clampEffortToEntitlement,
  getModelEffortOptions,
  getModelMetadataById,
  resolveTurnOutputTokens,
  SANDBOX_MINIMUM_FUNDED_RUN_MS,
  type Effort,
} from '@agiworkforce/types';
import { estimateTokens } from '@agiworkforce/routing';

import { withDenseScriptFloor } from '@/app/api/llm/v1/chat/completions/lib/context-window';
import { getSandboxComputeMicrousdPerSecond } from '@/lib/e2b/compute-metering';
import { LLMCostCalculator } from '@/lib/services/llm-cost-calculator';
import { priceServerToolUsage } from '@/lib/services/managed-usage-accounting-service';
import { perplexitySearchChargeMicrousd } from '@/lib/web-search/perplexity-search-cost';

import type { CouncilPricing } from './planner';
import { buildCouncilPrompt, type CouncilPrompt } from './prompts';
import {
  agentById,
  agentsWith,
  currentAnswer,
  type CouncilState,
  type CouncilTaskState,
} from './state';

/** The most provider steps one call with tools may take, and the least that is useful. */
export const COUNCIL_TOOL_STEPS = { most: 6, least: 2 } as const;

/** What the tool results of a step add to the prompt of the next one. */
const TOOL_RESULT_TOKENS = 8_000;
/** A provider that searches by itself reads what it finds inside the same step. */
const SEARCHES_PER_STEP = 2;
const SEARCH_RESULT_TOKENS = 6_000;
const MESSAGE_OVERHEAD_TOKENS = 32;
/** The least room that still gives an answer worth paying for, and to think before it. */
const LEAST_ANSWER_TOKENS = 1_500;
const LEAST_THINKING_TOKENS = 4_000;
/** What answers and reviews that do not exist yet will add to the decision, each. */
const EXPECTED_ANSWER_TOKENS = 2_500;
const EXPECTED_REVIEW_TOKENS = 1_200;
/** Below this a provider keeps no prompt, so asking it to would only cost the write rate. */
const DEFAULT_CACHE_MINIMUM_TOKENS = 1_024;
const CACHE_WRITE_RATE = 1.25;

export interface CouncilCallShape {
  effort: Effort | undefined;
  promptTokens: number;
  /** The output cap with room to think, before the call's allowance is applied. */
  maxTokens: number;
  tools: boolean;
  /** Whether one of the tools runs code, which holds a sandbox while it works. */
  code: boolean;
  /** Whether the opening of the prompt is written to the provider's cache. */
  cacheable: boolean;
}

function promptText(prompt: CouncilPrompt): string {
  return [prompt.system, ...prompt.messages.map((message) => message.content)].join('\n');
}

export function listCostMicrousd(model: string, input: number, output: number): number {
  const provider = getModelMetadataById(model)?.provider ?? '';
  return (
    LLMCostCalculator.estimateListCostMicrousd(model, input, output) ??
    LLMCostCalculator.estimateCostMicrousd(provider, model, input, output)
  );
}

export function callEffort(model: string, wanted: Effort, planTier: string): Effort | undefined {
  const options = getModelEffortOptions(model);
  if (options.length === 0) return undefined;
  const allowed = options.includes(wanted)
    ? wanted
    : wanted === 'medium' && options.includes('low')
      ? 'low'
      : options.includes('high')
        ? 'high'
        : options[0];
  return allowed ? clampEffortToEntitlement(model, allowed, planTier) : undefined;
}

/**
 * Whether the whole of this prompt is sent to this model again soon: by an author
 * who may be asked to revise, or by the next step of a call with tools. Another
 * agent on the same model does not count. Its message ends differently, so it
 * would find nothing kept, and keeping it costs more than reading it once.
 */
function opensAgain(state: CouncilState, task: CouncilTaskState, tools: boolean): boolean {
  const mayRevise =
    task.kind === 'respond' && state.round < state.config.limits.reviewRounds && !state.wrapUp;
  return tools || mayRevise || task.kind === 'revise';
}

/** Tokens of a prompt. A script without spaces has about one for each character. */
export function promptTokens(text: string, model?: string): number {
  return withDenseScriptFloor(estimateTokens(text, model), text);
}

export function shapeOf(
  state: CouncilState,
  task: CouncilTaskState,
  planTier: string,
  prompt: CouncilPrompt = buildCouncilPrompt(state, task),
): CouncilCallShape {
  const model = agentById(state, task.agentId)?.model ?? '';
  const effort = callEffort(model, prompt.effort, planTier);
  const opening = promptTokens(`${prompt.system}\n${state.objective}\n${state.contextText}`, model);
  const tools = prompt.tools.web || prompt.tools.code;
  const minimum =
    getModelMetadataById(model)?.promptCacheMinimumTokens ?? DEFAULT_CACHE_MINIMUM_TOKENS;
  return {
    effort,
    promptTokens: promptTokens(promptText(prompt), model) + MESSAGE_OVERHEAD_TOKENS,
    maxTokens: resolveTurnOutputTokens(model, prompt.answerTokens, { effort }),
    tools,
    code: prompt.tools.code,
    cacheable: opening >= minimum && opensAgain(state, task, tools),
  };
}

/** The most one provider step of a call can cost with this much room to answer. */
export function stepCeilingMicrousd(
  model: string,
  shape: Pick<CouncilCallShape, 'promptTokens' | 'tools' | 'code' | 'cacheable'>,
  maxTokens: number,
  step: number,
): number {
  const input = shape.promptTokens + (shape.tools ? step * TOOL_RESULT_TOKENS : 0);
  const written = shape.cacheable ? Math.ceil(input * CACHE_WRITE_RATE) : input;
  if (!shape.tools) return listCostMicrousd(model, written, maxTokens);
  const provider = getModelMetadataById(model)?.provider ?? '';
  const search = Math.max(
    perplexitySearchChargeMicrousd(),
    priceServerToolUsage({ provider, webSearchRequests: 1 }).chargeMicrousd,
  );
  // One sandbox serves the whole call, so it is counted with the first step.
  const sandbox = shape.code && step === 0 ? sandboxRunMicrousd() : 0;
  return (
    listCostMicrousd(model, written + SEARCHES_PER_STEP * SEARCH_RESULT_TOKENS, maxTokens) +
    SEARCHES_PER_STEP * search +
    sandbox
  );
}

function sandboxRunMicrousd(): number {
  const seconds = SANDBOX_MINIMUM_FUNDED_RUN_MS / 1_000;
  return chargeMicrousdForProviderCost(seconds * getSandboxComputeMicrousdPerSecond());
}

function callCeiling(
  model: string,
  shape: Parameters<typeof stepCeilingMicrousd>[1],
  maxTokens: number,
  steps: number,
) {
  let total = 0;
  for (let step = 0; step < steps; step += 1) {
    total += stepCeilingMicrousd(model, shape, maxTokens, step);
  }
  return total;
}

/** What one agent needs to search or run code at all, or to do so for as long as it may. */
export function toolWorkMicrousd(
  model: string,
  promptTokens: number,
  code: boolean,
  steps: number,
): number {
  const maxTokens = LEAST_ANSWER_TOKENS + LEAST_THINKING_TOKENS;
  return callCeiling(model, { promptTokens, tools: true, code, cacheable: true }, maxTokens, steps);
}

function leastTokens(prompt: CouncilPrompt, shape: CouncilCallShape): number {
  const thinking = Math.max(0, shape.maxTokens - prompt.answerTokens);
  return Math.min(
    shape.maxTokens,
    Math.min(prompt.answerTokens, LEAST_ANSWER_TOKENS) + Math.min(thinking, LEAST_THINKING_TOKENS),
  );
}

/** What the decision will read that nobody has written yet. */
function unwrittenTokens(state: CouncilState): number {
  const answers = agentsWith(state, 'responder').filter(
    (agent) => agent.control !== 'cancelled' && !currentAnswer(state, agent.id),
  ).length;
  const reviewed = state.tasks.some(
    (task) => task.kind === 'review' && task.status === 'completed',
  );
  const reviews = reviewed ? 0 : agentsWith(state, 'reviewer').length;
  return answers * EXPECTED_ANSWER_TOKENS + reviews * EXPECTED_REVIEW_TOKENS;
}

export function councilPricing(planTier: string): CouncilPricing {
  return {
    ceiling(state, task) {
      const model = agentById(state, task.agentId)?.model ?? '';
      const shape = shapeOf(state, task, planTier);
      return callCeiling(model, shape, shape.maxTokens, shape.tools ? COUNCIL_TOOL_STEPS.most : 1);
    },
    minimum(state, task) {
      const model = agentById(state, task.agentId)?.model ?? '';
      const prompt = buildCouncilPrompt(state, task);
      const shape = shapeOf(state, task, planTier, prompt);
      const ahead = task.kind === 'decide' ? unwrittenTokens(state) : 0;
      return callCeiling(
        model,
        { ...shape, promptTokens: shape.promptTokens + ahead },
        leastTokens(prompt, shape),
        shape.tools ? COUNCIL_TOOL_STEPS.least : 1,
      );
    },
  };
}

export interface CouncilCallRoom {
  maxTokens: number;
  steps: number;
  holdMicrousd: number;
}

/**
 * How long an answer may be, and how many tool steps it may take, so that the
 * call cannot cost more than its allowance. Null when nothing useful fits.
 */
export function roomWithin(
  model: string,
  prompt: Pick<CouncilPrompt, 'answerTokens'>,
  shape: CouncilCallShape,
  allowanceMicrousd: number,
): CouncilCallRoom | null {
  const least = leastTokens(prompt as CouncilPrompt, shape);
  if (!shape.tools) {
    const base = stepCeilingMicrousd(model, shape, 0, 0);
    const full = stepCeilingMicrousd(model, shape, shape.maxTokens, 0);
    if (full <= allowanceMicrousd) {
      return { maxTokens: shape.maxTokens, steps: 1, holdMicrousd: full };
    }
    const perToken = (full - base) / shape.maxTokens;
    const maxTokens = perToken > 0 ? Math.floor((allowanceMicrousd - base) / perToken) : 0;
    if (maxTokens < least) return null;
    return { maxTokens, steps: 1, holdMicrousd: allowanceMicrousd };
  }
  for (const maxTokens of [
    shape.maxTokens,
    Math.max(least, Math.floor(shape.maxTokens / 2)),
    least,
  ]) {
    for (let steps = COUNCIL_TOOL_STEPS.most; steps >= COUNCIL_TOOL_STEPS.least; steps -= 1) {
      const cost = callCeiling(model, shape, maxTokens, steps);
      if (cost <= allowanceMicrousd) {
        // The loop adds each later step to the hold itself.
        return {
          maxTokens,
          steps,
          holdMicrousd: stepCeilingMicrousd(model, shape, maxTokens, 0),
        };
      }
    }
  }
  return null;
}
