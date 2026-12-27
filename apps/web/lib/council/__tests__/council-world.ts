import { COUNCIL_STARTERS, type CouncilConfig } from '@agiworkforce/cloud-contracts';
import { MODEL_FAMILY_REGISTRY } from '@agiworkforce/types';

import { planCouncil, type CouncilPlannerEnv, type CouncilStep } from '../planner';
import { buildCouncilPrompt, type CouncilPrompt } from '../prompts';
import { isUsable, readReply } from '../reply';
import { councilRole } from '../roles';
import type { CouncilAgentState, CouncilState, CouncilTaskState } from '../state';

/** A council driven by scripted agents: what the planner asks for is answered, nothing else is faked. */

const MODELS = Object.values(MODEL_FAMILY_REGISTRY)
  .filter((slot) => ['frontier', 'balanced', 'fast'].includes(slot.tier))
  .map((slot) => slot.activeModelId);

export function testModel(index: number): string {
  const model = MODELS[index % MODELS.length];
  if (!model) throw new Error('The catalog has no model families');
  return model;
}

export function testConfig(
  change: (config: CouncilConfig) => void = () => {},
  starter = 'low-cost',
): CouncilConfig {
  const found = COUNCIL_STARTERS.find((entry) => entry.id === starter);
  if (!found) throw new Error(`No starter ${starter}`);
  const config = structuredClone(found.config);
  change(config);
  return config;
}

export function newCouncil(config: CouncilConfig, over: Partial<CouncilState> = {}): CouncilState {
  const agents = config.seats.map((seat, position): CouncilAgentState => ({
    id: `agent-${seat.id}`,
    key: seat.id,
    seatId: seat.id,
    position,
    function: seat.function,
    role: seat.role,
    name: seat.name ?? councilRole(seat.role).label,
    instructions: seat.instructions ?? '',
    responsibility: '',
    model: seat.model ?? testModel(position),
    replacedModel: null,
    effort: seat.effort ?? null,
    answerLabel: null,
    team: null,
    isLead: false,
    parentId: null,
    depth: 0,
    control: 'active',
  }));
  return {
    runId: '11111111-1111-4111-8111-111111111111',
    userId: 'person',
    organizationId: null,
    conversationId: null,
    runState: 'running',
    cancelRequested: false,
    pauseRequested: false,
    launchId: 'launch',
    driven: true,
    userMessageId: null,
    assistantMessageId: null,
    continuedFromRunId: null,
    objective: 'Which of the two options should we take?',
    instructionsText: '',
    contextText: '',
    maxEffort: null,
    config,
    plan: null,
    estimate: null,
    stage: 'plan',
    round: 0,
    revision: 0,
    holdReason: null,
    holdMessage: null,
    wrapUp: null,
    planApproved: false,
    funding: 'plan',
    spendLimitMicrousd: 1_000_000,
    activeMs: 0,
    workingSince: null,
    disagreements: [],
    checks: [],
    limitations: [],
    answer: null,
    outcome: null,
    closed: false,
    createdAt: Date.UTC(2026, 11, 26),
    agents,
    tasks: [],
    messages: [],
    ...over,
  };
}

export type Reply =
  | string
  | {
      text: string;
      /** What of the text came after the last tool. All of it, when nothing is said. */
      afterTools?: string;
      toolsUsed?: string[];
      sources?: Array<{ url: string; title: string; opened?: boolean }>;
      cut?: boolean;
    }
  | { fail: string };

export interface Call {
  task: CouncilTaskState;
  agent: CouncilAgentState;
  prompt: CouncilPrompt;
  text: string;
}

export type Script = (call: Call, state: CouncilState) => Reply;

export const PLAN = JSON.stringify({
  objective: 'Choose an option',
  approach: 'Compare both.',
  workstreams: [],
  completion_criteria: ['Names one option'],
});

export function review(
  answers: Array<{ label: string; score?: number; objections?: unknown[] }>,
  over: Record<string, unknown> = {},
): string {
  return JSON.stringify({ answers, verdict: 'Read.', ...over });
}

export function decision(text: string, report: Record<string, unknown> = {}): string {
  return `${text}\n\n\`\`\`council\n${JSON.stringify(report)}\n\`\`\``;
}

export function report(text: string, block: Record<string, unknown> = {}): string {
  return `${text}\n\n\`\`\`council\n${JSON.stringify(block)}\n\`\`\``;
}

/** A council in which everybody does their job and nobody objects. */
export const quietScript: Script = ({ task, agent }) => {
  switch (task.kind) {
    case 'plan':
    case 'finalize_plan':
      return PLAN;
    case 'challenge':
      return '{"verdict": "Fine", "objections": []}';
    case 'review':
      return review([
        { label: 'A', score: 7 },
        { label: 'B', score: 6 },
      ]);
    case 'decide':
    case 'correct':
      return decision('Take option one.');
    case 'verify':
      return '{"checks": [{"claim": "Option one exists", "result": "passed", "detail": "Seen"}]}';
    case 'replan':
      return '{"note": "Going on"}';
    default:
      return `${agent.name} result`;
  }
};

export const COST = 10_000;

let ids = 0;

export function testEnv(over: Partial<CouncilPlannerEnv> = {}): CouncilPlannerEnv {
  return {
    now: 1_000,
    newId: () => `id-${(ids += 1)}`,
    pricing: { ceiling: () => COST * 2, minimum: () => COST },
    modelFor: () => testModel(3),
    replacementFor: () => testModel(5),
    shuffle: (_run, items) => [...items].reverse(),
    ...over,
  };
}

export interface Played {
  state: CouncilState;
  step: CouncilStep;
  calls: Call[];
  /** The kinds started together, in order. */
  waves: string[][];
}

export function play(
  start: CouncilState,
  script: Script,
  options: {
    env?: CouncilPlannerEnv;
    /** Runs before each planning step, as a person’s action would. */
    before?: (state: CouncilState, calls: readonly Call[]) => void;
    maxSteps?: number;
  } = {},
): Played {
  const env = options.env ?? testEnv();
  let state = structuredClone(start);
  const calls: Call[] = [];
  const waves: string[][] = [];
  for (let step = 0; step < (options.maxSteps ?? 60); step += 1) {
    options.before?.(state, calls);
    const move = planCouncil(state, env);
    state = move.state;
    if (move.step.kind === 'hold' || move.step.kind === 'end') {
      return { state, step: move.step, calls, waves };
    }
    if (move.step.kind === 'wait') {
      env.now += move.step.ms;
      continue;
    }
    const ids = move.step.taskIds;
    waves.push(ids.map((id) => state.tasks.find((task) => task.id === id)?.kind ?? '?'));
    const written = ids.map((id) => {
      const task = state.tasks.find((entry) => entry.id === id);
      const agent = state.agents.find((entry) => entry.id === task?.agentId);
      if (!task || !agent) throw new Error('The planner started a task that does not exist');
      const prompt = buildCouncilPrompt(state, task);
      const call: Call = {
        task: structuredClone(task),
        agent: structuredClone(agent),
        prompt,
        text: [prompt.system, ...prompt.messages.map((message) => message.content)].join('\n'),
      };
      calls.push(call);
      return { task, reply: script(call, state) };
    });
    // Written after every prompt of the wave was built, as calls that run at once would be.
    for (const { task, reply } of written) {
      env.now += 1;
      const value = typeof reply === 'string' ? { text: reply } : reply;
      // A reply that cannot be read is asked for again and then counts as one that failed.
      const afterTools = 'afterTools' in value ? value.afterTools : undefined;
      if ('fail' in value || !isUsable(task, value.text, afterTools)) {
        task.status = 'failed';
        task.note = 'fail' in value ? value.fail : 'It gave a reply that could not be read.';
        continue;
      }
      task.status = 'completed';
      Object.assign(task, readReply(task, value.text, afterTools));
      task.toolsUsed = ('toolsUsed' in value ? value.toolsUsed : undefined) ?? [];
      task.sources = ('sources' in value ? value.sources : undefined) ?? [];
      task.cut = ('cut' in value ? value.cut : undefined) ?? false;
      task.chargeMicrousd = COST;
      task.completedAt = env.now;
    }
  }
  throw new Error('The council did not end');
}
