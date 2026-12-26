import type {
  CouncilAgent,
  CouncilConfig,
  CouncilEstimateReply,
  CouncilOverviewReply,
  CouncilResolvedSeat,
  CouncilRun,
} from '@agiworkforce/cloud-contracts';

export const RUN_ID = '11111111-1111-4111-8111-111111111111';
export const CONVERSATION_ID = '22222222-2222-4222-8222-222222222222';
const AT = '2026-12-26T10:00:00.000Z';

const SEATS = [
  ['architect', 'architect', 'architect'],
  ['responder-1', 'responder', 'responder'],
  ['responder-2', 'responder', 'responder'],
  ['critic-1', 'reviewer', 'critic'],
  ['adjudicator', 'adjudicator', 'adjudicator'],
] as const;

const LABELS: Readonly<Record<string, string>> = {
  architect: 'Architect',
  responder: 'Independent responder',
  critic: 'Critic',
  adjudicator: 'Adjudicator',
};

export function councilConfig(rounds = 1): CouncilConfig {
  return {
    version: 1,
    seats: SEATS.map(([id, fn, role]) => ({ id, function: fn, role, model: null })),
    priority: 'balanced',
    diversity: 'any',
    webResearch: false,
    codeExecution: false,
    delegation: false,
    approvePlan: false,
    limits: {
      reviewRounds: rounds,
      maxAgents: 8,
      maxParallel: 4,
      maxMinutes: 60,
      maxInputTokens: null,
      maxOutputTokens: null,
      spend: null,
      agentSharePercent: null,
    },
  };
}

const resolvedSeats = (): CouncilResolvedSeat[] =>
  SEATS.map(([id, fn, role], index) => ({
    seatId: id,
    function: fn,
    role,
    roleLabel: LABELS[role]!,
    name: LABELS[role]!,
    model: `model-${index % 2}`,
    modelName: index % 2 === 0 ? 'Model A' : 'Model B',
    maker: 'maker',
    makerName: 'Maker',
    chosenByCouncil: true,
    issue: null,
  }));

export function overviewReply(over: Partial<CouncilOverviewReply> = {}): CouncilOverviewReply {
  return {
    available: true,
    unavailable: null,
    roles: SEATS.map(([, fn, role]) => ({
      id: role,
      label: LABELS[role]!,
      description: '',
      functions: [fn],
      usesWeb: false,
      usesCode: false,
    })),
    bounds: {
      maxResponders: 4,
      maxAgents: 12,
      maxReviewRounds: 2,
      maxParallel: 6,
      maxMinutes: 60,
      webResearch: true,
      codeExecution: true,
    },
    defaultCouncil: { config: councilConfig(), seats: resolvedSeats() },
    starters: [
      { id: 'quick', name: 'Quick check', description: 'Short.', config: councilConfig(0) },
    ],
    presets: [
      {
        id: '44444444-4444-4444-8444-444444444444',
        name: 'Release review',
        config: councilConfig(2),
        createdAt: AT,
        updatedAt: AT,
      },
    ],
    ...over,
  };
}

const NO_TOKENS = { input: 0, output: 0, cachedInput: 0 };

export function estimateReply(
  over: Partial<CouncilEstimateReply['estimate']> = {},
  ready = true,
): CouncilEstimateReply {
  return {
    config: councilConfig(),
    seats: resolvedSeats(),
    ready,
    estimate: {
      priced: true,
      unpricedModels: [],
      funding: 'plan',
      typical: { planPercent: 4, credits: null },
      ceiling: { planPercent: 12.4, credits: null },
      typicalTokens: NO_TOKENS,
      ceilingTokens: NO_TOKENS,
      agents: 5,
      typicalCalls: 8,
      ceilingCalls: 14,
      seats: [],
      models: [],
      suggestedLimit: null,
      minimumLimit: null,
      shortfall: null,
      ...over,
    },
  };
}

export function councilRun(over: Partial<CouncilRun> = {}): CouncilRun {
  return {
    id: RUN_ID,
    conversationId: CONVERSATION_ID,
    messageId: null,
    revision: 1,
    state: 'running',
    outcome: null,
    stage: 'respond',
    hold: null,
    asked: null,
    objective: 'Should we move to one ledger?',
    config: councilConfig(),
    createdAt: AT,
    completedAt: null,
    activeSeconds: 74,
    estimate: null,
    spent: { planPercent: 3, credits: null },
    limitUsedPercent: 25,
    limit: { planPercent: 12, credits: null },
    tokens: { input: 96_000, output: 11_000, cachedInput: 0 },
    models: [],
    agents: SEATS.map(([id, fn, role], index): CouncilAgent => ({
      id: `55555555-0000-4000-8000-00000000000${index}`,
      seatId: id,
      function: fn,
      role,
      roleLabel: LABELS[role]!,
      name: LABELS[role]!,
      answerLabel: null,
      model: 'model-0',
      modelName: 'Model A',
      makerName: 'Maker',
      replacedModelName: null,
      team: null,
      isLead: false,
      parentId: null,
      depth: 0,
      responsibility: '',
      status: fn === 'responder' ? 'working' : 'waiting',
      tokens: NO_TOKENS,
      pausing: false,
      sharePercent: 0,
    })),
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
    ...over,
  };
}

export const finishedRun = (over: Partial<CouncilRun> = {}): CouncilRun =>
  councilRun({
    revision: 9,
    stage: 'done',
    outcome: 'completed',
    answer: 'Move to one ledger in March.',
    ...over,
  });
