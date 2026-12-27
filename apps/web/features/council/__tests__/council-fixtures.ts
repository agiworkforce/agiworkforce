import {
  COUNCIL_STARTERS,
  type CouncilAgent,
  type CouncilConfig,
  type CouncilEstimate,
  type CouncilEstimateReply,
  type CouncilOverviewReply,
  type CouncilResolvedSeat,
  type CouncilRole,
  type CouncilRun,
  type CouncilTask,
} from '@agiworkforce/cloud-contracts';

export const RUN_ID = '11111111-1111-4111-8111-111111111111';
export const CONVERSATION_ID = '22222222-2222-4222-8222-222222222222';
export const MESSAGE_ID = '33333333-3333-4333-8333-333333333333';
const STARTED_AT = '2026-12-26T10:00:00.000Z';

export interface FixtureModel {
  id: string;
  name: string;
  maker: string;
  makerName: string;
}

export const FIXTURE_MODELS: readonly FixtureModel[] = [
  { id: 'model-a', name: 'Model A', maker: 'maker-a', makerName: 'Maker A' },
  { id: 'model-b', name: 'Model B', maker: 'maker-b', makerName: 'Maker B' },
  { id: 'model-c', name: 'Model C', maker: 'maker-c', makerName: 'Maker C' },
];

export const ROLES: readonly CouncilRole[] = [
  ['architect', 'Architect', ['architect']],
  ['second-architect', 'Second architect', ['challenger']],
  ['responder', 'Independent responder', ['responder']],
  ['critic', 'Critic', ['reviewer']],
  ['adjudicator', 'Adjudicator', ['adjudicator']],
  ['fact-checker', 'Fact checker', ['verifier', 'specialist']],
  ['researcher', 'Researcher', ['specialist']],
  ['data-analyst', 'Data analyst', ['specialist']],
  ['custom', 'Custom role', ['specialist', 'responder', 'reviewer', 'challenger', 'verifier']],
].map(([id, label, functions]): CouncilRole => ({
  id: id as string,
  label: label as string,
  description: '',
  functions: functions as CouncilRole['functions'],
  usesWeb: false,
  usesCode: false,
}));

export const BOUNDS: CouncilOverviewReply['bounds'] = {
  maxResponders: 4,
  maxAgents: 12,
  maxReviewRounds: 2,
  maxParallel: 6,
  maxMinutes: 60,
  webResearch: true,
  codeExecution: true,
};

export function starterConfig(id = 'research'): CouncilConfig {
  const starter = COUNCIL_STARTERS.find((entry) => entry.id === id);
  if (!starter) throw new Error(`No starter ${id}`);
  return structuredClone(starter.config);
}

const roleLabel = (id: string) => ROLES.find((role) => role.id === id)?.label ?? id;

export function resolvedSeats(
  config: CouncilConfig,
  models: readonly FixtureModel[] = FIXTURE_MODELS,
): CouncilResolvedSeat[] {
  return config.seats.map((seat, index) => {
    const model = models.find((entry) => entry.id === seat.model) ?? models[index % models.length]!;
    return {
      seatId: seat.id,
      function: seat.function,
      role: seat.role,
      roleLabel: roleLabel(seat.role),
      name: seat.name ?? roleLabel(seat.role),
      model: model.id,
      modelName: model.name,
      maker: model.maker,
      makerName: model.makerName,
      chosenByCouncil: seat.model === null,
      issue: null,
    };
  });
}

const tokens = (input: number, output: number, cachedInput = 0) => ({ input, output, cachedInput });

export function estimate(overrides: Partial<CouncilEstimate> = {}): CouncilEstimate {
  return {
    priced: true,
    unpricedModels: [],
    funding: 'plan',
    typical: { planPercent: 4, credits: null },
    ceiling: { planPercent: 12, credits: null },
    typicalTokens: tokens(180_000, 24_000),
    ceilingTokens: tokens(420_000, 60_000),
    agents: 9,
    typicalCalls: 12,
    ceilingCalls: 20,
    seats: [],
    models: [],
    suggestedLimit: { unit: 'plan_percent', value: 12 },
    minimumLimit: { unit: 'plan_percent', value: 2 },
    shortfall: null,
    ...overrides,
  };
}

export function estimateReply(
  config: CouncilConfig,
  overrides: Partial<CouncilEstimate> = {},
  models?: readonly FixtureModel[],
): CouncilEstimateReply {
  return {
    config,
    seats: resolvedSeats(config, models),
    estimate: estimate(overrides),
    ready: true,
  };
}

export function overviewReply(models?: readonly FixtureModel[]): CouncilOverviewReply {
  const config = starterConfig();
  return {
    available: true,
    unavailable: null,
    roles: [...ROLES],
    bounds: { ...BOUNDS },
    defaultCouncil: { config, seats: resolvedSeats(config, models) },
    starters: structuredClone(COUNCIL_STARTERS) as CouncilOverviewReply['starters'],
    presets: [
      {
        id: '44444444-4444-4444-8444-444444444444',
        name: 'Release review',
        config: starterConfig('software-engineering'),
        createdAt: STARTED_AT,
        updatedAt: STARTED_AT,
      },
    ],
  };
}

const uuid = (kind: number, index: number) =>
  `${String(kind).repeat(8)}-0000-4000-8000-${String(index).padStart(12, '0')}`;

export const agentId = (index: number) => uuid(5, index);
export const taskId = (index: number) => uuid(6, index);

export function runFixture(
  overrides: Partial<CouncilRun> = {},
  models: readonly FixtureModel[] = FIXTURE_MODELS,
): CouncilRun {
  const config = starterConfig();
  const agents = config.seats.map((seat, index): CouncilAgent => {
    const model = models[index % models.length]!;
    return {
      id: agentId(index),
      seatId: seat.id,
      function: seat.function,
      role: seat.role,
      roleLabel: roleLabel(seat.role),
      name: roleLabel(seat.role),
      answerLabel: seat.function === 'responder' ? ['A', 'B', 'C'][index - 2]! : null,
      model: model.id,
      modelName: model.name,
      makerName: model.makerName,
      replacedModelName: null,
      team: null,
      isLead: false,
      parentId: null,
      depth: 0,
      responsibility: `Does the ${roleLabel(seat.role).toLowerCase()}'s part.`,
      pausing: false,
      status: index < 2 ? 'done' : index < 5 ? 'working' : 'waiting',
      tokens: tokens(12_000 + index * 1_000, 1_500, 4_000),
      sharePercent: index < 5 ? 20 : 0,
    };
  });
  const task = (index: number, patch: Partial<CouncilTask>): CouncilTask => ({
    id: taskId(index),
    agentId: agentId(index),
    kind: 'respond',
    stage: 'respond',
    round: 0,
    title: `Task ${index}`,
    team: null,
    status: 'pending',
    attempt: 1,
    dependsOn: [],
    preview: '',
    outputChars: 0,
    note: null,
    reused: false,
    toolsUsed: [],
    startedAt: null,
    completedAt: null,
    ...patch,
  });
  return {
    id: RUN_ID,
    conversationId: CONVERSATION_ID,
    messageId: MESSAGE_ID,
    revision: 7,
    state: 'running',
    outcome: null,
    stage: 'respond',
    hold: null,
    asked: null,
    objective: 'Should we move the invoices to one ledger?',
    config,
    createdAt: STARTED_AT,
    completedAt: null,
    activeSeconds: 74,
    estimate: estimate(),
    spent: { planPercent: 3, credits: null },
    limitUsedPercent: 25,
    limit: { planPercent: 12, credits: null },
    tokens: tokens(96_000, 11_000, 30_000),
    models: models.map((model) => ({
      model: model.id,
      modelName: model.name,
      makerName: model.makerName,
      calls: 3,
      tokens: tokens(32_000, 3_600, 10_000),
      sharePercent: 33,
    })),
    agents,
    tasks: [
      task(0, { kind: 'plan', stage: 'plan', status: 'completed', title: 'Plan the council' }),
      task(1, {
        kind: 'work',
        stage: 'work',
        status: 'completed',
        title: 'Find how ledgers of this size are merged',
      }),
      task(2, {
        status: 'in_progress',
        title: 'Answer the request',
        preview: 'One ledger is the better choice once the closing dates agree, because',
      }),
      task(3, { status: 'in_progress', title: 'Answer the request' }),
      task(4, { status: 'in_progress', title: 'Answer the request' }),
      task(5, {
        kind: 'review',
        stage: 'review',
        title: 'Review the answers',
        dependsOn: [taskId(2), taskId(3), taskId(4)],
      }),
      task(6, {
        kind: 'review',
        stage: 'review',
        status: 'blocked',
        title: 'Review the figures',
        note: 'Waits for a figure only you have.',
      }),
    ],
    messages: [
      {
        id: uuid(7, 1),
        kind: 'announcement',
        fromAgentId: agentId(0),
        author: 'agent',
        toAgentId: null,
        team: null,
        taskId: null,
        body: 'The plan is ready. Answer for a company of two hundred people.',
        createdAt: STARTED_AT,
      },
      {
        id: uuid(7, 2),
        kind: 'instruction',
        fromAgentId: null,
        author: 'person',
        toAgentId: null,
        team: null,
        taskId: null,
        body: 'We close the books in March.',
        createdAt: STARTED_AT,
      },
    ],
    artifacts: [],
    sources: [{ url: 'https://example.com/ledger', title: 'Merging ledgers' }],
    plan: {
      objective: 'Decide whether to merge the ledgers.',
      approach: 'Compare one ledger with two, on cost, risk and the closing date.',
      workstreams: [
        { title: 'Find how ledgers of this size are merged', role: 'Researcher', team: null },
      ],
      completionCriteria: ['The answer names a date and a fallback.'],
      standard: false,
    },
    disagreements: [],
    checks: [],
    limitations: [],
    answer: null,
    continuedFromRunId: null,
    canContinue: false,
    ...overrides,
  };
}

export function settledRun(
  overrides: Partial<CouncilRun> = {},
  models?: readonly FixtureModel[],
): CouncilRun {
  const run = runFixture({}, models);
  return {
    ...run,
    revision: run.revision + 10,
    state: 'completed',
    outcome: 'completed',
    stage: 'done',
    completedAt: '2026-12-26T10:04:10.000Z',
    activeSeconds: 250,
    agents: run.agents.map((agent) => ({ ...agent, status: 'done', sharePercent: 11 })),
    tasks: run.tasks.map((task) => ({ ...task, status: 'completed', note: null })),
    disagreements: [
      {
        topic: 'Whether to wait for the March close',
        positions: [
          { label: 'A', position: 'Merge now and reconcile later.' },
          { label: 'B', position: 'Wait, because open items would be counted twice.' },
        ],
        resolution: 'Wait for the close. The double count is real and costs a month to undo.',
        basis: 'evidence',
        minority: true,
      },
    ],
    checks: [
      {
        claim: 'Two ledgers cost 14,400 a year.',
        method: 'calculation',
        result: 'passed',
        detail: '12 × 1,200 = 14,400',
      },
      {
        claim: 'The regulator allows one ledger.',
        method: 'source',
        result: 'not_checked',
        detail: 'The page did not open.',
      },
    ],
    limitations: ['One source did not open, so the rule on ledgers was not checked.'],
    answer: 'Move to one ledger after the March close.',
    ...overrides,
  };
}
