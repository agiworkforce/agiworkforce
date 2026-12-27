import type {
  CouncilAgent,
  CouncilEstimateReply,
  CouncilOverviewReply,
  CouncilResolvedSeat,
  CouncilRun,
  CouncilTask,
} from '@agiworkforce/cloud-contracts';
import { COUNCIL_STARTERS } from '@agiworkforce/cloud-contracts';

import catalog from '../../_locales/en/messages.json';

export const RUN_ID = '0190a000-0000-4000-8000-00000000c001';
export const CLOUD_CHAT_ID = '0190a000-0000-4000-8000-00000000c002';
export const PRESET_ID = '0190a000-0000-4000-8000-00000000c003';
const STARTED = '2026-12-26T10:00:00.000Z';
const NO_TOKENS = { input: 0, output: 0, cachedInput: 0 };

export function catalogMessage(key: string, substitutions: string[] = []): string {
  const entry = (
    catalog as Record<
      string,
      { message: string; placeholders?: Record<string, { content: string }> }
    >
  )[key];
  if (!entry) return '';
  return entry.message.replace(/\$([A-Za-z0-9_]+)\$/g, (_match, name: string) =>
    (entry.placeholders?.[name.toLowerCase()]?.content ?? '').replace(
      /\$(\d)/g,
      (_digit, index: string) => substitutions[Number(index) - 1] ?? '',
    ),
  );
}

export const councilConfig = COUNCIL_STARTERS[0]!.config;

export function agentFixture(index: number, patch: Partial<CouncilAgent> = {}): CouncilAgent {
  return {
    id: `0190a000-0000-4000-8000-0000000000${String(index).padStart(2, '0')}`,
    seatId: `seat-${index}`,
    function: 'responder',
    role: 'responder',
    roleLabel: 'Independent responder',
    name: `Responder ${index}`,
    answerLabel: null,
    model: `fixture-model-${index}`,
    modelName: `Model ${index}`,
    makerName: 'Maker',
    replacedModelName: null,
    team: null,
    isLead: false,
    parentId: null,
    depth: 0,
    responsibility: '',
    status: 'working',
    pausing: false,
    tokens: NO_TOKENS,
    sharePercent: 0,
    ...patch,
  };
}

export function taskFixture(index: number, patch: Partial<CouncilTask> = {}): CouncilTask {
  return {
    id: `0190a000-0000-4000-8000-0000000001${String(index).padStart(2, '0')}`,
    agentId: agentFixture(index).id,
    kind: 'respond',
    stage: 'respond',
    round: 0,
    title: 'Answer alone',
    team: null,
    status: 'in_progress',
    attempt: 1,
    dependsOn: [],
    preview: '',
    outputChars: 0,
    note: null,
    reused: false,
    toolsUsed: [],
    startedAt: STARTED,
    completedAt: null,
    ...patch,
  };
}

export function runFixture(patch: Partial<CouncilRun> = {}): CouncilRun {
  return {
    id: RUN_ID,
    conversationId: CLOUD_CHAT_ID,
    messageId: null,
    revision: 1,
    state: 'running',
    outcome: null,
    stage: 'respond',
    hold: null,
    asked: null,
    objective: 'Compare the two options',
    config: councilConfig,
    createdAt: STARTED,
    completedAt: null,
    activeSeconds: 200,
    estimate: null,
    spent: { planPercent: 2.4, credits: null },
    limitUsedPercent: 20,
    limit: { planPercent: 12, credits: null },
    tokens: NO_TOKENS,
    models: [],
    agents: [agentFixture(1), agentFixture(2), agentFixture(3, { status: 'done' })],
    tasks: [taskFixture(1), taskFixture(2)],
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
    ...patch,
  };
}

export function settledFixture(patch: Partial<CouncilRun> = {}): CouncilRun {
  return runFixture({
    revision: 9,
    state: 'completed',
    outcome: 'completed',
    stage: 'done',
    completedAt: '2026-12-26T10:04:00.000Z',
    answer: 'Take **option A**.',
    ...patch,
  });
}

export function seatFixture(patch: Partial<CouncilResolvedSeat> = {}): CouncilResolvedSeat {
  return {
    seatId: 'architect',
    function: 'architect',
    role: 'architect',
    roleLabel: 'Architect',
    name: 'Architect',
    model: 'fixture-model-1',
    modelName: 'Model 1',
    maker: 'maker',
    makerName: 'Maker',
    chosenByCouncil: true,
    issue: null,
    ...patch,
  };
}

export function estimateFixture(
  patch: Partial<CouncilEstimateReply['estimate']> = {},
  ready = true,
): CouncilEstimateReply {
  return {
    config: councilConfig,
    seats: [seatFixture()],
    ready,
    estimate: {
      priced: true,
      unpricedModels: [],
      funding: 'plan',
      typical: { planPercent: 4.2, credits: null },
      ceiling: { planPercent: 12, credits: null },
      typicalTokens: NO_TOKENS,
      ceilingTokens: NO_TOKENS,
      agents: 9,
      typicalCalls: 14,
      ceilingCalls: 30,
      seats: [],
      models: [],
      suggestedLimit: null,
      minimumLimit: null,
      shortfall: null,
      ...patch,
    },
  };
}

export function overviewFixture(patch: Partial<CouncilOverviewReply> = {}): CouncilOverviewReply {
  return {
    available: true,
    unavailable: null,
    roles: [],
    bounds: {
      maxResponders: 5,
      maxAgents: 16,
      maxReviewRounds: 2,
      maxParallel: 6,
      maxMinutes: 60,
      webResearch: true,
      codeExecution: true,
    },
    defaultCouncil: { config: councilConfig, seats: [seatFixture()] },
    starters: [...COUNCIL_STARTERS],
    presets: [
      {
        id: PRESET_ID,
        name: 'My reviewers',
        config: councilConfig,
        createdAt: STARTED,
        updatedAt: STARTED,
      },
    ],
    ...patch,
  };
}

export function installCatalog(): void {
  (globalThis as { chrome?: unknown }).chrome = {
    i18n: { getMessage: catalogMessage, getUILanguage: () => 'en' },
    runtime: { getManifest: () => ({ version: '0.0.1' }) },
  };
}
