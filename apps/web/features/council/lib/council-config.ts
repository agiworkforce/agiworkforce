import {
  COUNCIL_CUSTOM_ROLE,
  COUNCIL_LIMITS,
  CouncilConfigSchema,
  type CouncilConfig,
  type CouncilFunction,
  type CouncilOverviewReply,
  type CouncilRole,
  type CouncilRunLimits,
  type CouncilSeat,
} from '@agiworkforce/cloud-contracts';

export type CouncilBounds = CouncilOverviewReply['bounds'];

/** The groups of the setup screen, in the order the council uses them. */
export const COUNCIL_SEAT_GROUPS: readonly CouncilFunction[] = [
  'architect',
  'challenger',
  'specialist',
  'responder',
  'reviewer',
  'verifier',
  'adjudicator',
];

const MINIMUM_SEATS: Readonly<Record<CouncilFunction, number>> = {
  architect: 1,
  challenger: 0,
  specialist: 0,
  responder: COUNCIL_LIMITS.minResponders,
  reviewer: 1,
  adjudicator: 1,
  verifier: 0,
};

const MAXIMUM_SEATS: Readonly<Record<CouncilFunction, number>> = {
  architect: 1,
  challenger: COUNCIL_LIMITS.maxChallengers,
  specialist: COUNCIL_LIMITS.maxSpecialists,
  responder: COUNCIL_LIMITS.maxResponders,
  reviewer: COUNCIL_LIMITS.maxReviewers,
  adjudicator: 1,
  verifier: COUNCIL_LIMITS.maxVerifiers,
};

/** The first groups to give up a seat when a council must become smaller. */
const TRIM_ORDER: readonly CouncilFunction[] = [
  'specialist',
  'challenger',
  'verifier',
  'reviewer',
  'responder',
];

export function seatsOf(config: CouncilConfig, fn: CouncilFunction): CouncilSeat[] {
  return config.seats.filter((seat) => seat.function === fn);
}

export function seatMaximum(fn: CouncilFunction, bounds: CouncilBounds): number {
  return fn === 'responder' ? Math.min(MAXIMUM_SEATS[fn], bounds.maxResponders) : MAXIMUM_SEATS[fn];
}

function councilMaximum(bounds: CouncilBounds): number {
  return Math.min(COUNCIL_LIMITS.maxSeats, bounds.maxAgents);
}

export function canAddSeat(
  config: CouncilConfig,
  fn: CouncilFunction,
  bounds: CouncilBounds,
): boolean {
  return (
    seatsOf(config, fn).length < seatMaximum(fn, bounds) &&
    config.seats.length < councilMaximum(bounds)
  );
}

export function canRemoveSeat(config: CouncilConfig, fn: CouncilFunction): boolean {
  return seatsOf(config, fn).length > MINIMUM_SEATS[fn];
}

export function rolesFor(fn: CouncilFunction, roles: readonly CouncilRole[]): CouncilRole[] {
  return roles.filter((role) => role.functions.includes(fn));
}

function nextSeatId(config: CouncilConfig, role: string): string {
  const taken = new Set(config.seats.map((seat) => seat.id));
  let index = 1;
  while (taken.has(`${role}-${index}`)) index += 1;
  return `${role}-${index}`;
}

/** Whoever leads or decides counts towards the agents, so the agent limit grows with the seats. */
function withSeats(config: CouncilConfig, seats: CouncilSeat[]): CouncilConfig {
  return {
    ...config,
    seats,
    limits: { ...config.limits, maxAgents: Math.max(config.limits.maxAgents, seats.length) },
  };
}

export function addSeat(
  config: CouncilConfig,
  fn: CouncilFunction,
  roles: readonly CouncilRole[],
  bounds: CouncilBounds,
): CouncilConfig {
  if (!canAddSeat(config, fn, bounds)) return config;
  const seated = new Set(seatsOf(config, fn).map((seat) => seat.role));
  const choices = rolesFor(fn, roles).filter((role) => role.id !== COUNCIL_CUSTOM_ROLE);
  const role = choices.find((choice) => !seated.has(choice.id)) ?? choices[0];
  if (!role) return config;
  const seat: CouncilSeat = {
    id: nextSeatId(config, role.id),
    function: fn,
    role: role.id,
    model: null,
  };
  const last = config.seats.findLastIndex((candidate) => candidate.function === fn);
  const seats = [...config.seats];
  seats.splice(last === -1 ? seats.length : last + 1, 0, seat);
  return withSeats(config, seats);
}

export function removeSeat(config: CouncilConfig, seatId: string): CouncilConfig {
  const seat = config.seats.find((candidate) => candidate.id === seatId);
  if (!seat || !canRemoveSeat(config, seat.function)) return config;
  return withSeats(
    config,
    config.seats.filter((candidate) => candidate.id !== seatId),
  );
}

export function updateSeat(
  config: CouncilConfig,
  seatId: string,
  patch: Partial<Pick<CouncilSeat, 'role' | 'name' | 'instructions' | 'model'>>,
): CouncilConfig {
  return {
    ...config,
    seats: config.seats.map((seat) => {
      if (seat.id !== seatId) return seat;
      const next: CouncilSeat = { ...seat, ...patch };
      if (patch.role !== undefined && patch.role !== COUNCIL_CUSTOM_ROLE) {
        delete next.name;
        delete next.instructions;
      }
      return next;
    }),
  };
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high);
}

export type CouncilLimitField = Exclude<keyof CouncilRunLimits, 'spend'>;

export interface CouncilLimitRange {
  min: number;
  max: number;
  /** Whether an empty field is a choice of its own: no limit beyond the council's others. */
  optional: boolean;
}

const MAX_INPUT_TOKENS = 50_000_000;
const MAX_OUTPUT_TOKENS = 10_000_000;
const MIN_TOKENS = 1_000;
const MIN_AGENTS = 4;

export function limitRange(
  field: CouncilLimitField,
  config: CouncilConfig,
  bounds: CouncilBounds,
): CouncilLimitRange {
  switch (field) {
    case 'reviewRounds':
      return { min: 0, max: bounds.maxReviewRounds, optional: false };
    case 'maxAgents':
      return {
        min: Math.max(MIN_AGENTS, config.seats.length),
        max: bounds.maxAgents,
        optional: false,
      };
    case 'maxParallel':
      return { min: 1, max: bounds.maxParallel, optional: false };
    case 'maxMinutes':
      return { min: COUNCIL_LIMITS.minMinutes, max: bounds.maxMinutes, optional: false };
    case 'maxInputTokens':
      return { min: MIN_TOKENS, max: MAX_INPUT_TOKENS, optional: true };
    case 'maxOutputTokens':
      return { min: MIN_TOKENS, max: MAX_OUTPUT_TOKENS, optional: true };
    case 'agentSharePercent':
      return { min: 10, max: 100, optional: true };
  }
}

export function setLimit(
  config: CouncilConfig,
  field: CouncilLimitField,
  value: number | null,
  bounds: CouncilBounds,
): CouncilConfig {
  const range = limitRange(field, config, bounds);
  if (value === null && !range.optional) return config;
  return {
    ...config,
    limits: {
      ...config.limits,
      [field]: value === null ? null : clamp(Math.round(value), range.min, range.max),
    },
  };
}

/** Holds a starter or a saved council to what this account may use now. */
export function fitToBounds(config: CouncilConfig, bounds: CouncilBounds): CouncilConfig {
  const seats = [...config.seats];
  const dropLast = (fn: CouncilFunction): boolean => {
    const index = seats.findLastIndex((seat) => seat.function === fn);
    if (index === -1 || seats.filter((seat) => seat.function === fn).length <= MINIMUM_SEATS[fn]) {
      return false;
    }
    seats.splice(index, 1);
    return true;
  };
  const responders = () => seats.filter((seat) => seat.function === 'responder').length;
  while (responders() > bounds.maxResponders && dropLast('responder'));
  while (seats.length > councilMaximum(bounds) && TRIM_ORDER.some(dropLast));

  const { limits } = config;
  return {
    ...config,
    seats,
    webResearch: config.webResearch && bounds.webResearch,
    codeExecution: config.codeExecution && bounds.codeExecution,
    limits: {
      ...limits,
      reviewRounds: Math.min(limits.reviewRounds, bounds.maxReviewRounds),
      maxAgents: clamp(
        limits.maxAgents,
        Math.max(MIN_AGENTS, seats.length),
        Math.max(MIN_AGENTS, seats.length, bounds.maxAgents),
      ),
      maxParallel: Math.min(limits.maxParallel, bounds.maxParallel),
      maxMinutes: clamp(limits.maxMinutes, COUNCIL_LIMITS.minMinutes, bounds.maxMinutes),
    },
  };
}

export function isUsableConfig(config: CouncilConfig): boolean {
  return CouncilConfigSchema.safeParse(config).success;
}

/** A custom role without a name is the one thing the controls themselves can leave unfinished. */
export function unnamedSeatIds(config: CouncilConfig): Set<string> {
  return new Set(
    config.seats
      .filter((seat) => seat.role === COUNCIL_CUSTOM_ROLE && !seat.name?.trim())
      .map((seat) => seat.id),
  );
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, entry]) => entry !== undefined && entry !== '')
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => [key, canonical(entry)]),
  );
}

export function sameConfig(left: CouncilConfig | null, right: CouncilConfig | null): boolean {
  return JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
}
