import {
  COUNCIL_STARTERS,
  type CouncilAgent,
  type CouncilConfig,
  type CouncilEstimateReply,
  type CouncilOverviewReply,
  type CouncilResolvedSeat,
  type CouncilRun,
} from '@agiworkforce/cloud-contracts';
import type { ArmedCouncil } from '@/src/features/council/composerStore';

/** The Default Council as the person armed it in an empty chat, with nothing written yet. */
export function armedCouncil(overrides: Partial<ArmedCouncil> = {}): ArmedCouncil {
  return {
    choice: 'default',
    name: null,
    config: null,
    limit: null,
    counted: { objectiveChars: 0, denseChars: 0, chat: ' ' },
    ...overrides,
  };
}

export const RUN_ID = '11111111-1111-4111-8111-111111111111';
export const CONVERSATION_ID = '22222222-2222-4222-8222-222222222222';
export const MESSAGE_ID = '33333333-3333-4333-8333-333333333333';
export const PRESET_ID = '44444444-4444-4444-8444-444444444444';
const STARTED_AT = '2026-12-26T10:00:00.000Z';
const NAMES = ['A', 'B', 'C'];

export function starterConfig(): CouncilConfig {
  return structuredClone(COUNCIL_STARTERS[0]!.config);
}

export function resolvedSeats(config: CouncilConfig = starterConfig()): CouncilResolvedSeat[] {
  return config.seats.map((seat, index) => ({
    seatId: seat.id,
    function: seat.function,
    role: seat.role,
    roleLabel: seat.role,
    name: seat.role,
    model: `fixture-${index}`,
    modelName: `Model ${NAMES[index % NAMES.length]}`,
    maker: 'fixture',
    makerName: `Maker ${NAMES[index % NAMES.length]}`,
    chosenByCouncil: false,
    issue: null,
  }));
}

const tokens = (input = 1_000, output = 200) => ({ input, output, cachedInput: 0 });

export function estimateReply(
  overrides: Partial<CouncilEstimateReply['estimate']> = {},
): CouncilEstimateReply {
  const config = starterConfig();
  config.limits.spend = null;
  return {
    config,
    seats: resolvedSeats(config),
    ready: true,
    estimate: {
      priced: true,
      unpricedModels: [],
      funding: 'plan',
      typical: { planPercent: 4, credits: null },
      ceiling: { planPercent: 12, credits: null },
      typicalTokens: tokens(),
      ceilingTokens: tokens(),
      agents: 9,
      typicalCalls: 12,
      ceilingCalls: 20,
      seats: [],
      models: [],
      suggestedLimit: { unit: 'plan_percent', value: 12 },
      minimumLimit: null,
      shortfall: null,
      ...overrides,
    },
  };
}

export function overviewReply(overrides: Partial<CouncilOverviewReply> = {}): CouncilOverviewReply {
  const config = starterConfig();
  return {
    available: true,
    unavailable: null,
    roles: [],
    bounds: {
      maxResponders: 4,
      maxAgents: 12,
      maxReviewRounds: 2,
      maxParallel: 6,
      maxMinutes: 60,
      webResearch: true,
      codeExecution: true,
    },
    defaultCouncil: { config, seats: resolvedSeats(config) },
    starters: structuredClone(COUNCIL_STARTERS) as CouncilOverviewReply['starters'],
    presets: [
      {
        id: PRESET_ID,
        name: 'Release review',
        config,
        createdAt: STARTED_AT,
        updatedAt: STARTED_AT,
      },
    ],
    ...overrides,
  };
}

function agent(index: number, overrides: Partial<CouncilAgent>): CouncilAgent {
  return {
    id: `55555555-5555-4555-8555-00000000000${index}`,
    seatId: `seat-${index}`,
    function: 'responder',
    role: 'responder',
    roleLabel: 'Independent responder',
    name: `Responder ${index}`,
    answerLabel: NAMES[index] ?? null,
    model: `fixture-${index}`,
    modelName: `Model ${NAMES[index]}`,
    makerName: `Maker ${NAMES[index]}`,
    replacedModelName: null,
    team: null,
    isLead: false,
    parentId: null,
    depth: 0,
    responsibility: '',
    status: 'working',
    pausing: false,
    tokens: tokens(),
    sharePercent: 40,
    ...overrides,
  };
}

export function councilRun(overrides: Partial<CouncilRun> = {}): CouncilRun {
  return {
    id: RUN_ID,
    conversationId: CONVERSATION_ID,
    messageId: MESSAGE_ID,
    revision: 1,
    state: 'running',
    outcome: null,
    stage: 'respond',
    hold: null,
    asked: null,
    objective: 'Should we rewrite the importer?',
    config: starterConfig(),
    createdAt: STARTED_AT,
    completedAt: null,
    activeSeconds: 200,
    estimate: null,
    spent: { planPercent: 3, credits: null },
    limitUsedPercent: 25,
    limit: { planPercent: 12, credits: null },
    tokens: tokens(12_000, 3_000),
    models: [
      {
        model: 'fixture-0',
        modelName: 'Model A',
        makerName: 'Maker A',
        calls: 2,
        tokens: tokens(),
        sharePercent: 60,
      },
    ],
    agents: [agent(0, {}), agent(1, {}), agent(2, { status: 'waiting', sharePercent: 0 })],
    tasks: [],
    messages: [],
    artifacts: [],
    sources: [],
    plan: null,
    disagreements: [],
    checks: [],
    limitations: [],
    answer: null,
    continuedFromRunId: null,
    canContinue: false,
    ...overrides,
  };
}

export function finishedRun(overrides: Partial<CouncilRun> = {}): CouncilRun {
  return councilRun({
    revision: 9,
    state: 'completed',
    outcome: 'completed',
    stage: 'done',
    completedAt: '2026-12-26T10:05:00.000Z',
    answer: 'Keep the importer and replace its parser.',
    plan: {
      objective: 'Decide on the importer.',
      approach: 'Compare a rewrite with a repair.',
      workstreams: [{ title: 'Measure the parser', role: 'Data analyst', team: null }],
      completionCriteria: ['Both options are costed.'],
      standard: false,
    },
    disagreements: [
      {
        topic: 'Whether a rewrite is faster',
        positions: [{ label: 'A', position: 'Yes, by a week.' }],
        resolution: 'A repair is faster.',
        basis: 'evidence',
        minority: false,
      },
    ],
    checks: [
      {
        claim: 'The parser takes 80% of the time',
        method: 'calculation',
        result: 'passed',
        detail: '',
      },
    ],
    limitations: ['No load test was run.'],
    sources: [{ url: 'https://example.com/importer', title: 'Importer notes' }],
    ...overrides,
  });
}
