import type {
  CouncilConfig,
  CouncilFunction,
  CouncilPriority,
  CouncilResolvedSeat,
  CouncilSeat,
  CouncilSeatIssue,
} from '@agiworkforce/cloud-contracts';

import { councilRole, type CouncilTier } from './roles';

/** A model the council may use right now, with what choosing it needs to know. */
export interface CouncilModel {
  id: string;
  name: string;
  maker: string;
  makerName: string;
  tier: CouncilTier;
  contextTokens: number | null;
  tools: boolean;
  /** Drawn from the plan’s own share for proprietary models. */
  proprietary: boolean;
  /** What an ordinary council call costs on it, to compare models with each other. */
  typicalMicrousd: number;
}

/** A model that is known but cannot be used by this person now, and why. */
export interface RefusedCouncilModel {
  code: Exclude<CouncilSeatIssue['code'], 'context_too_small' | 'tools_unsupported'>;
  message: string;
  successor?: string | null;
}

export interface CouncilLineupInput {
  config: CouncilConfig;
  models: readonly CouncilModel[];
  /** The ones the council may choose by itself, when that is not all of them. */
  choices?: readonly CouncilModel[];
  /** Models staff prefer per function, best first. Unusable ones are passed over. */
  preferred: Partial<Record<CouncilFunction, readonly string[]>>;
  /** Why a model that is not in `models` cannot be used. */
  refusal(model: string): RefusedCouncilModel;
  /** The prompt every agent is sent at least, which the model has to hold with room to answer. */
  contextTokens: number;
}

const TIER_RANK: Readonly<Record<CouncilTier, number>> = { fast: 0, balanced: 1, frontier: 2 };
const ANSWER_ROOM = 1.5;

/** The strength a seat asks for: what its role needs, moved by what the person values. */
export function tierFor(
  fn: CouncilFunction,
  roleTier: CouncilTier,
  priority: CouncilPriority,
): CouncilTier {
  if (priority === 'economy') return fn === 'adjudicator' ? 'balanced' : 'fast';
  if (priority === 'quality' && (fn === 'responder' || fn === 'architect')) return 'frontier';
  return roleTier;
}

/** The order seats choose in: the answers first, since their variety matters most. */
const CHOICE_ORDER: readonly CouncilFunction[] = [
  'responder',
  'adjudicator',
  'reviewer',
  'architect',
  'challenger',
  'specialist',
  'verifier',
];

/** Whose work a seat judges. A model that wrote it is the last one to ask what is wrong with it. */
const JUDGES: Partial<Record<CouncilFunction, CouncilFunction>> = {
  reviewer: 'responder',
  adjudicator: 'responder',
  verifier: 'responder',
  challenger: 'architect',
};

interface Choice {
  tier: CouncilTier;
  tools: boolean;
  /** Makers already chosen for the same function. */
  peers: ReadonlySet<string>;
  /** Makers whose work this seat will judge. */
  judged: ReadonlySet<string>;
  /** Models already chosen for the same function, or whose work this seat will judge. */
  taken: ReadonlySet<string>;
  differentMakers: boolean;
}

function choose(models: readonly CouncilModel[], wanted: Choice): CouncilModel | undefined {
  const rank = (model: CouncilModel): number[] => [
    // Variety among peers comes before strength: two answers from one maker are one opinion.
    wanted.differentMakers && wanted.peers.has(model.maker) ? 1 : 0,
    wanted.taken.has(model.id) ? 1 : 0,
    wanted.tools && !model.tools ? 1 : 0,
    Math.abs(TIER_RANK[model.tier] - TIER_RANK[wanted.tier]),
    wanted.judged.has(model.maker) ? 1 : 0,
    model.typicalMicrousd,
  ];
  return [...models].sort((left, right) => {
    const a = rank(left);
    const b = rank(right);
    const at = a.findIndex((value, index) => value !== b[index]);
    return at < 0 ? left.id.localeCompare(right.id) : (a[at] ?? 0) - (b[at] ?? 0);
  })[0];
}

function needsTools(config: CouncilConfig, seat: CouncilSeat): boolean {
  if (seat.function !== 'specialist' && seat.function !== 'verifier') return false;
  const role = councilRole(seat.role);
  return (config.webResearch && role.usesWeb) || (config.codeExecution && role.usesCode);
}

/**
 * Puts a model on every seat. A model the person named is kept or reported,
 * never swapped: what they get in its place is only suggested.
 */
export function resolveCouncilSeats(input: CouncilLineupInput): CouncilResolvedSeat[] {
  const { config } = input;
  const byId = new Map(input.models.map((model) => [model.id, model]));
  const roomy = (input.choices ?? input.models).filter((model) =>
    holds(model, input.contextTokens),
  );
  const chosen = new Map<string, { model: CouncilModel; byCouncil: boolean }>();
  const issues = new Map<string, Omit<CouncilSeatIssue, 'suggestedModel' | 'suggestedModelName'>>();

  for (const seat of config.seats) {
    if (seat.model === null) continue;
    const model = byId.get(seat.model);
    if (!model) {
      const { code, message } = input.refusal(seat.model);
      issues.set(seat.id, { code, message });
      continue;
    }
    if (!holds(model, input.contextTokens)) {
      issues.set(seat.id, {
        code: 'context_too_small',
        message: `${model.name} cannot hold this chat and answer it.`,
      });
      continue;
    }
    if (needsTools(config, seat) && !model.tools) {
      issues.set(seat.id, {
        code: 'tools_unsupported',
        message: `${model.name} cannot use the tools this role needs.`,
      });
      continue;
    }
    chosen.set(seat.id, { model, byCouncil: false });
  }

  const makersOf = (fn: CouncilFunction): Set<string> =>
    new Set(
      config.seats
        .filter((seat) => seat.function === fn)
        .flatMap((seat) => chosen.get(seat.id)?.model.maker ?? []),
    );
  const modelsOf = (fn: CouncilFunction): Set<string> =>
    new Set(
      config.seats
        .filter((seat) => seat.function === fn)
        .flatMap((seat) => chosen.get(seat.id)?.model.id ?? []),
    );

  const suggestions = new Map<string, CouncilModel>();
  for (const fn of CHOICE_ORDER) {
    for (const seat of config.seats.filter((entry) => entry.function === fn)) {
      if (chosen.has(seat.id)) continue;
      const tools = needsTools(config, seat);
      const judges = JUDGES[fn];
      const taken = new Set([
        ...modelsOf(fn),
        ...(fn !== 'adjudicator' && judges ? modelsOf(judges) : []),
      ]);
      const wanted: Choice = {
        tier: tierFor(fn, councilRole(seat.role).tier, config.priority),
        tools,
        peers: makersOf(fn),
        judged: judges ? makersOf(judges) : new Set(),
        taken,
        differentMakers: config.diversity === 'different_makers',
      };
      const preferred = (input.preferred[fn] ?? [])
        .map((id) => roomy.find((model) => model.id === id))
        .find((model) => model !== undefined && !taken.has(model.id) && (!tools || model.tools));
      const successor = seat.model ? input.refusal(seat.model).successor : null;
      const model =
        roomy.find((entry) => successor && entry.id === successor) ??
        preferred ??
        choose(roomy, wanted);
      if (!model) {
        issues.set(
          seat.id,
          issues.get(seat.id) ?? {
            code: 'no_model_available',
            message: 'No model on your plan can take this role right now.',
          },
        );
        continue;
      }
      if (seat.model === null) chosen.set(seat.id, { model, byCouncil: true });
      else suggestions.set(seat.id, model);
    }
  }

  return config.seats.map((seat): CouncilResolvedSeat => {
    const role = councilRole(seat.role);
    const pick = chosen.get(seat.id);
    const issue = issues.get(seat.id);
    const suggestion = suggestions.get(seat.id);
    return {
      seatId: seat.id,
      function: seat.function,
      role: role.id,
      roleLabel: role.label,
      name: seat.name ?? role.label,
      model: pick?.model.id ?? seat.model,
      modelName: pick?.model.name ?? null,
      maker: pick?.model.maker ?? null,
      makerName: pick?.model.makerName ?? null,
      chosenByCouncil: pick?.byCouncil ?? false,
      issue: issue
        ? {
            ...issue,
            suggestedModel: suggestion?.id ?? null,
            suggestedModelName: suggestion?.name ?? null,
          }
        : null,
    };
  });
}

function holds(model: CouncilModel, promptTokens: number): boolean {
  return model.contextTokens === null || model.contextTokens >= promptTokens * ANSWER_ROOM;
}

/** A model for a specialist the council adds: not the one its peers use, when there is another. */
export function modelForAddedAgent(input: {
  config: CouncilConfig;
  role: string;
  models: readonly CouncilModel[];
  inUse: readonly string[];
  contextTokens: number;
}): string | null {
  const definition = councilRole(input.role);
  const used = input.models.filter((model) => input.inUse.includes(model.id));
  const pick = choose(
    input.models.filter((model) => holds(model, input.contextTokens)),
    {
      tier: tierFor('specialist', definition.tier, input.config.priority),
      tools:
        (input.config.webResearch && definition.usesWeb) ||
        (input.config.codeExecution && definition.usesCode),
      peers: new Set(used.map((model) => model.maker)),
      judged: new Set(),
      taken: new Set(input.inUse),
      // Another maker is preferred for the answers, not for the preparation, where price decides.
      differentMakers: false,
    },
  );
  return pick?.id ?? null;
}

/** Another model to write the final answer: the strongest one that has not already failed. */
export function replacementAdjudicator(input: {
  config: CouncilConfig;
  failed: string;
  models: readonly CouncilModel[];
  contextTokens: number;
}): string | null {
  const failedMaker = input.models.find((model) => model.id === input.failed)?.maker;
  const pick = choose(
    input.models.filter((model) => model.id !== input.failed && holds(model, input.contextTokens)),
    {
      tier: tierFor('adjudicator', 'frontier', input.config.priority),
      tools: false,
      peers: new Set(failedMaker ? [failedMaker] : []),
      judged: new Set(),
      taken: new Set(),
      // A maker that is down is likely down for all its models.
      differentMakers: true,
    },
  );
  return pick?.id ?? null;
}
