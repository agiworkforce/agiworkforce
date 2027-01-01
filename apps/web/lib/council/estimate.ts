import 'server-only';

import type {
  CouncilAmount,
  CouncilConfig,
  CouncilEstimate,
  CouncilFunction,
  CouncilResolvedSeat,
  CouncilSpendLimit,
  CouncilTokens,
} from '@agiworkforce/cloud-contracts';
import {
  chargeCreditsForMicrousd,
  creditsFromMicrousd,
  isFlagshipModel,
  MICROUSD_PER_CREDIT,
  modelDisplayNameById,
} from '@agiworkforce/types';

import { planSharePercent } from '@/lib/services/usage-funding';

import type { CouncilModel } from './lineup';
import { callEffort, COUNCIL_TOOL_STEPS, listCostMicrousd, toolWorkMicrousd } from './pricing';
import { answerTokensFor, effortFor } from './prompts';
import type { CouncilState, CouncilTaskState } from './state';

type Kind = CouncilTaskState['kind'];

/**
 * What a call of each kind usually writes, thinking included, at the effort the
 * council uses. These are expectations, not measurements of the person’s request.
 */
const TYPICAL_OUTPUT: Readonly<Record<Kind, number>> = {
  plan: 1_500,
  challenge: 1_000,
  finalize_plan: 1_500,
  work: 3_500,
  lead: 3_500,
  replan: 800,
  respond: 3_500,
  review: 2_500,
  revise: 3_500,
  decide: 5_000,
  verify: 2_000,
  correct: 5_000,
  follow_up: 3_500,
};

const TYPICAL_ANSWER_TOKENS = 1_800;
const TYPICAL_REVIEW_TOKENS = 1_000;
const TYPICAL_WORK_TOKENS = 1_800;
const INSTRUCTION_TOKENS = 1_200;
/** A call with tools reads its prompt again with what each step found. */
const TOOL_STEPS = 3;
const TOOL_RESULT_TOKENS = 4_000;
/** About half of all answers draw an objection that matters. */
const REVISED_SHARE = 0.5;
/** How far above the usual cost the limit is set when the person sets none. */
const HEADROOM = 2.5;

interface PlannedCall {
  seatId: string;
  model: string;
  kind: Kind;
  input: number;
  output: number;
  /** How likely the call is to be made: one for calls every council makes. */
  weight: number;
  necessary: boolean;
}

function kindOf(fn: CouncilFunction): Kind {
  switch (fn) {
    case 'architect':
      return 'plan';
    case 'challenger':
      return 'challenge';
    case 'specialist':
      return 'work';
    case 'responder':
      return 'respond';
    case 'reviewer':
      return 'review';
    case 'adjudicator':
      return 'decide';
    case 'verifier':
      return 'verify';
  }
}

function plannedCalls(
  config: CouncilConfig,
  seats: readonly CouncilResolvedSeat[],
  sharedTokens: number,
): PlannedCall[] {
  const count = (fn: CouncilFunction) => seats.filter((seat) => seat.function === fn).length;
  const answers = count('responder') * TYPICAL_ANSWER_TOKENS;
  const material = count('specialist') * TYPICAL_WORK_TOKENS;
  const base = sharedTokens + INSTRUCTION_TOKENS;
  const calls: PlannedCall[] = [];
  for (const seat of seats) {
    if (!seat.model) continue;
    const kind = kindOf(seat.function);
    const add = (over: Partial<PlannedCall> & Pick<PlannedCall, 'kind' | 'input'>) =>
      calls.push({
        seatId: seat.seatId,
        model: seat.model ?? '',
        output: TYPICAL_OUTPUT[over.kind],
        weight: 1,
        necessary: false,
        ...over,
      });
    switch (seat.function) {
      case 'architect':
        add({ kind, input: base, necessary: true });
        if (count('challenger') > 0)
          add({ kind: 'finalize_plan', input: base + 2_000, weight: 0.5 });
        break;
      case 'challenger':
        add({ kind, input: base + 1_000 });
        break;
      case 'specialist':
      case 'verifier': {
        const read = base + (seat.function === 'verifier' ? TYPICAL_ANSWER_TOKENS : 0);
        const tools = config.webResearch || config.codeExecution;
        const steps = tools ? TOOL_STEPS : 1;
        const grown = steps * read + (tools ? TOOL_RESULT_TOKENS * 3 : 0);
        add({ kind, input: grown });
        break;
      }
      case 'responder':
        add({ kind, input: base + material, necessary: true });
        if (config.limits.reviewRounds > 0) {
          add({
            kind: 'revise',
            input: base + material + TYPICAL_ANSWER_TOKENS + 800,
            weight: REVISED_SHARE,
          });
        }
        break;
      case 'reviewer':
        add({ kind, input: base + material + answers, necessary: true });
        if (config.limits.reviewRounds > 1) {
          add({ kind, input: base + answers * REVISED_SHARE, weight: REVISED_SHARE });
        }
        break;
      case 'adjudicator':
        add({
          kind,
          input: base + material + answers + count('reviewer') * TYPICAL_REVIEW_TOKENS,
          necessary: true,
        });
        break;
    }
  }
  return calls;
}

export interface CouncilCost {
  typicalMicrousd: number;
  /** What this configuration could use if every call ran to its full length. */
  mostMicrousd: number;
  necessaryMicrousd: number;
  /** What no council of this make-up can do without, by the seat that does it. */
  necessaryBySeat: Map<string, number>;
  /**
   * What its workers, and every agent it may still add, need at least to search or
   * run code. The usual cost counts words, and on a cheap model the searches cost
   * more than the words.
   */
  toolRoomMicrousd: number;
  /** The part of the usual cost that proprietary models take. */
  proprietaryMicrousd: number;
  unpriced: string[];
  calls: PlannedCall[];
  costs: number[];
}

export function priceCouncil(input: {
  config: CouncilConfig;
  seats: readonly CouncilResolvedSeat[];
  sharedTokens: number;
  planTier: string;
  maxEffort: CouncilState['maxEffort'];
  /** Prices an agent the council may add. */
  added: CouncilModel | null;
}): CouncilCost {
  const { config, seats } = input;
  const calls = plannedCalls(config, seats, input.sharedTokens);
  const unpriced = new Set<string>();
  const price = (model: string, read: number, written: number): number => {
    try {
      return listCostMicrousd(model, Math.ceil(read), Math.ceil(written));
    } catch {
      unpriced.add(model);
      return 0;
    }
  };
  const costs = calls.map((call) => price(call.model, call.input, call.output) * call.weight);
  const effortOf = (seatId: string, kind: Kind) => {
    const seat = config.seats.find((entry) => entry.id === seatId);
    return effortFor(
      { config, maxEffort: input.maxEffort },
      { effort: seat?.effort ?? null },
      kind,
    );
  };
  let most = calls.reduce((total, call) => {
    const thinking = callEffort(call.model, effortOf(call.seatId, call.kind), input.planTier);
    const room = answerTokensFor(call.kind) * (thinking ? 3 : 1);
    return total + price(call.model, call.input * 1.5, room);
  }, 0);
  const necessaryBySeat = new Map<string, number>();
  calls.forEach((call, index) => {
    if (!call.necessary) return;
    necessaryBySeat.set(call.seatId, (necessaryBySeat.get(call.seatId) ?? 0) + (costs[index] ?? 0));
  });
  const addable = config.delegation ? Math.max(0, config.limits.maxAgents - seats.length) : 0;
  const read = input.sharedTokens + INSTRUCTION_TOKENS;
  if (input.added) most += addable * price(input.added.id, read * TOOL_STEPS * 2, 12_000);
  const workers =
    config.webResearch || config.codeExecution
      ? [
          ...seats
            .filter((seat) => seat.function === 'specialist' || seat.function === 'verifier')
            .flatMap((seat) => seat.model ?? []),
          ...(input.added ? Array<string>(addable).fill(input.added.id) : []),
        ]
      : [];
  const toolWork = (model: string, steps: number) => {
    try {
      return toolWorkMicrousd(model, read, config.codeExecution, steps);
    } catch {
      unpriced.add(model);
      return 0;
    }
  };
  const toolRoom = workers.reduce(
    (total, model) => total + toolWork(model, COUNCIL_TOOL_STEPS.least),
    0,
  );
  most += workers.reduce((total, model) => total + toolWork(model, COUNCIL_TOOL_STEPS.most), 0);
  return {
    typicalMicrousd: Math.round(costs.reduce((total, cost) => total + cost, 0)),
    mostMicrousd: Math.round(most),
    necessaryMicrousd: Math.round(
      calls.reduce((total, call, index) => total + (call.necessary ? (costs[index] ?? 0) : 0), 0),
    ),
    necessaryBySeat,
    toolRoomMicrousd: Math.round(toolRoom),
    proprietaryMicrousd: Math.round(
      calls.reduce(
        (total, call, index) => total + (isFlagshipModel(call.model) ? (costs[index] ?? 0) : 0),
        0,
      ),
    ),
    unpriced: [...unpriced],
    calls,
    costs,
  };
}

/** The payer of a council, and what an amount is measured against. */
export interface CouncilPayer {
  funding: 'plan' | 'credits';
  weeklyBudgetMicrousd: number | null;
}

/** An amount in the unit its payer may see. A plan’s cost is never stated in credits. */
export function amountOf(microusd: number, payer: CouncilPayer): CouncilAmount {
  return payer.funding === 'credits'
    ? { planPercent: null, credits: chargeCreditsForMicrousd(microusd) }
    : { planPercent: planSharePercent(microusd, payer.weeklyBudgetMicrousd), credits: null };
}

export function limitToMicrousd(limit: CouncilSpendLimit, payer: CouncilPayer): number | null {
  if (limit.unit === 'credits') return Math.round(limit.value * MICROUSD_PER_CREDIT);
  if (!payer.weeklyBudgetMicrousd) return null;
  return Math.round((payer.weeklyBudgetMicrousd * limit.value) / 100);
}

/** Rounded up, but not for what is left over from rounding to whole units before. */
function wholeAbove(value: number): number {
  return Math.max(1, Math.ceil(Math.round(value * 100) / 100));
}

function limitFrom(microusd: number, payer: CouncilPayer): CouncilSpendLimit | null {
  if (payer.funding === 'credits') {
    return { unit: 'credits', value: wholeAbove(creditsFromMicrousd(microusd)) };
  }
  if (!payer.weeklyBudgetMicrousd) return null;
  const percent = wholeAbove((microusd / payer.weeklyBudgetMicrousd) * 100);
  return { unit: 'plan_percent', value: Math.min(100, percent) };
}

/** The most a council may use, as its payer sees it. Rounded down it would be a promise it breaks. */
export function limitAmount(microusd: number, payer: CouncilPayer): CouncilAmount {
  const limit = limitFrom(microusd, payer);
  return {
    planPercent: limit?.unit === 'plan_percent' ? limit.value : null,
    credits: limit?.unit === 'credits' ? limit.value : null,
  };
}

/**
 * What the council stops at when the person sets nothing: room above the usual cost and for the
 * searches it plans, within bounds. A plan’s week is one of them: more than all of it cannot be stated or promised.
 */
export function defaultLimitMicrousd(
  cost: CouncilCost,
  runCeilingMicrousd: number,
  payer: CouncilPayer,
): number {
  const ceilingMicrousd = Math.min(
    runCeilingMicrousd,
    payer.funding === 'plan'
      ? (payer.weeklyBudgetMicrousd ?? runCeilingMicrousd)
      : runCeilingMicrousd,
  );
  const wanted =
    Math.max(cost.typicalMicrousd * HEADROOM, cost.necessaryMicrousd * 2) + cost.toolRoomMicrousd;
  return Math.max(
    1,
    Math.round(
      Math.min(
        ceilingMicrousd,
        Math.max(cost.typicalMicrousd, Math.min(wanted, cost.mostMicrousd)),
      ),
    ),
  );
}

export function councilEstimate(input: {
  config: CouncilConfig;
  seats: readonly CouncilResolvedSeat[];
  cost: CouncilCost;
  limitMicrousd: number;
  payer: CouncilPayer;
  shortfall: string | null;
}): CouncilEstimate {
  const { cost, seats, payer, config } = input;
  const priced = cost.unpriced.length === 0 && seats.every((seat) => seat.model !== null);
  const none: CouncilAmount = { planPercent: null, credits: null };
  const share = (part: number) =>
    cost.typicalMicrousd > 0 ? Math.round((part / cost.typicalMicrousd) * 1_000) / 10 : 0;
  const tokens = (calls: ReadonlyArray<PlannedCall>): CouncilTokens => ({
    input: Math.round(calls.reduce((total, call) => total + call.input * call.weight, 0)),
    output: Math.round(calls.reduce((total, call) => total + call.output * call.weight, 0)),
    cachedInput: 0,
  });
  const models = new Map<string, { cost: number; makerName: string }>();
  cost.calls.forEach((call, index) => {
    const known = models.get(call.model);
    const seat = seats.find((entry) => entry.seatId === call.seatId);
    models.set(call.model, {
      cost: (known?.cost ?? 0) + (cost.costs[index] ?? 0),
      makerName: known?.makerName ?? seat?.makerName ?? '',
    });
  });
  const addable = config.delegation ? Math.max(0, config.limits.maxAgents - seats.length) : 0;
  return {
    priced,
    unpricedModels: cost.unpriced.map((model) => modelDisplayNameById(model) ?? model),
    funding: payer.funding,
    typical: priced ? amountOf(cost.typicalMicrousd, payer) : none,
    ceiling: priced ? limitAmount(input.limitMicrousd, payer) : none,
    typicalTokens: tokens(cost.calls),
    ceilingTokens: {
      input: Math.round(cost.calls.reduce((total, call) => total + call.input * 1.5, 0)),
      output: Math.round(
        cost.calls.reduce((total, call) => total + answerTokensFor(call.kind) * 3, 0),
      ),
      cachedInput: 0,
    },
    agents: seats.length,
    typicalCalls: Math.round(cost.calls.reduce((total, call) => total + call.weight, 0)),
    ceilingCalls:
      cost.calls.length +
      addable +
      Math.max(0, config.limits.reviewRounds - 1) *
        seats.filter((seat) => seat.function === 'responder' || seat.function === 'reviewer')
          .length,
    seats: seats.map((seat) => {
      const own = cost.calls.filter((call) => call.seatId === seat.seatId);
      const part = own.reduce(
        (total, call) => total + (cost.costs[cost.calls.indexOf(call)] ?? 0),
        0,
      );
      return { seatId: seat.seatId, sharePercent: share(part), typicalTokens: tokens(own) };
    }),
    models: [...models.entries()]
      .map(([model, entry]) => ({
        model,
        modelName: modelDisplayNameById(model) ?? model,
        makerName: entry.makerName,
        sharePercent: share(entry.cost),
      }))
      .sort((left, right) => right.sharePercent - left.sharePercent),
    suggestedLimit: priced ? limitFrom(input.limitMicrousd, payer) : null,
    minimumLimit: priced ? limitFrom(cost.necessaryMicrousd, payer) : null,
    shortfall: input.shortfall,
  };
}
