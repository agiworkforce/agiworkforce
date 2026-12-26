import type {
  CouncilCheck,
  CouncilConfig,
  CouncilDisagreement,
  CouncilFunction,
  CouncilHoldReason,
  CouncilMessageKind,
  CouncilOutcome,
  CouncilPlan,
  CouncilSource,
  CouncilStage,
  CouncilTaskKind,
  CouncilTaskStatus,
} from '@agiworkforce/cloud-contracts';
import type { WorkspaceReasoningEffort } from '@agiworkforce/types';
import type { AgentTaskState } from '@agiworkforce/types/protocol';

/** Something the council could not do. A material one keeps the council from counting as complete. */
export interface CouncilLimitation {
  text: string;
  material: boolean;
  /** Set when it is about the plan, which a council that goes on from this one keeps. */
  about?: 'plan';
}

/** What a call was meant to have and did not get: search, opening pages, or running code. */
export type CouncilWithheldTool = 'search' | 'pages' | 'code';

/** A page a call found. `opened` is false when a search listed it and nobody read it. */
export type CouncilFoundSource = CouncilSource & { opened?: boolean };

export type CouncilWrapUp = 'person' | 'spend_limit' | 'usage_limit' | 'time_limit' | 'token_limit';

export type CouncilBillingState =
  'none' | 'reserved' | 'started' | 'answered' | 'settled' | 'released';

/** The plan as the engine keeps it: what the person sees, and what the agents are told. */
export interface StoredCouncilPlan extends CouncilPlan {
  verify: string[];
  reviewFocus: string[];
}

export interface CouncilAgentState {
  id: string;
  key: string;
  seatId: string | null;
  position: number;
  function: CouncilFunction;
  role: string;
  name: string;
  instructions: string;
  responsibility: string;
  model: string;
  replacedModel: string | null;
  effort: string | null;
  answerLabel: string | null;
  team: string | null;
  isLead: boolean;
  parentId: string | null;
  depth: number;
  control: 'active' | 'paused' | 'cancelled';
}

export interface CouncilTaskState {
  id: string;
  agentId: string;
  key: string;
  kind: CouncilTaskKind;
  stage: CouncilStage;
  round: number;
  title: string;
  assignment: string;
  team: string | null;
  status: CouncilTaskStatus;
  /** Counts every hold, because each needs its own key in the ledger. */
  attempt: number;
  /** Counts tries that failed. Waiting for usage to come back is not one. */
  tries: number;
  dependsOn: string[];
  notBefore: number | null;
  allowanceMicrousd: number | null;
  leaseExpiresAt: number | null;
  output: string;
  structured: unknown;
  /** The model stopped at its length limit, so the end of the output is missing. */
  cut: boolean;
  sources: CouncilFoundSource[];
  note: string | null;
  reusedFrom: string | null;
  toolsUsed: string[];
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  heldMicrousd: number;
  chargeMicrousd: number;
  /** The part of the charge that bought credits paid. */
  creditMicrousd: number;
  billingState: CouncilBillingState;
  createdAt: number;
  startedAt: number | null;
  completedAt: number | null;
}

export interface CouncilMessageState {
  id: string;
  kind: CouncilMessageKind;
  author: 'agent' | 'person' | 'council';
  fromAgentId: string | null;
  toAgentId: string | null;
  team: string | null;
  taskId: string | null;
  body: string;
  handled: boolean;
  createdAt: number;
}

export interface CouncilState {
  runId: string;
  userId: string;
  organizationId: string | null;
  conversationId: string | null;
  runState: AgentTaskState;
  cancelRequested: boolean;
  pauseRequested: boolean;
  launchId: string;
  /** Whether a workflow works under this launch id. One that was lost, or is on its way, does not yet. */
  driven: boolean;
  userMessageId: string | null;
  assistantMessageId: string | null;
  continuedFromRunId: string | null;
  objective: string;
  /** What the person told the chat or its project to follow in every reply. */
  instructionsText: string;
  contextText: string;
  /** The highest reasoning level the workspace allows. */
  maxEffort: WorkspaceReasoningEffort | null;
  config: CouncilConfig;
  plan: StoredCouncilPlan | null;
  estimate: unknown;
  stage: CouncilStage;
  round: number;
  revision: number;
  holdReason: CouncilHoldReason | null;
  holdMessage: string | null;
  wrapUp: CouncilWrapUp | null;
  planApproved: boolean;
  funding: 'plan' | 'credits';
  spendLimitMicrousd: number;
  activeMs: number;
  workingSince: number | null;
  disagreements: CouncilDisagreement[];
  checks: CouncilCheck[];
  limitations: CouncilLimitation[];
  answer: string | null;
  outcome: CouncilOutcome | null;
  /** Whether its result has been told to the chat and the run. */
  closed: boolean;
  createdAt: number;
  agents: CouncilAgentState[];
  tasks: CouncilTaskState[];
  messages: CouncilMessageState[];
}

const FINISHED: ReadonlySet<CouncilTaskStatus> = new Set([
  'under_review',
  'completed',
  'failed',
  'cancelled',
  'skipped',
]);

/** Whether a task will not run again on its own. Work waiting for its lead has been written. */
export function isTaskFinished(task: Pick<CouncilTaskState, 'status'>): boolean {
  return FINISHED.has(task.status);
}

/** Whether a task left something others can read. */
export function hasResult(task: Pick<CouncilTaskState, 'status' | 'output'>): boolean {
  return (task.status === 'completed' || task.status === 'under_review') && task.output !== '';
}

export function spentMicrousd(state: Pick<CouncilState, 'tasks'>): number {
  return state.tasks.reduce((total, task) => total + task.chargeMicrousd, 0);
}

export function heldMicrousd(state: Pick<CouncilState, 'tasks'>): number {
  return state.tasks.reduce((total, task) => total + task.heldMicrousd, 0);
}

export function agentById(
  state: Pick<CouncilState, 'agents'>,
  id: string | null,
): CouncilAgentState | undefined {
  return id === null ? undefined : state.agents.find((agent) => agent.id === id);
}

export function agentsWith(
  state: Pick<CouncilState, 'agents'>,
  fn: CouncilFunction,
): CouncilAgentState[] {
  return state.agents
    .filter((agent) => agent.function === fn)
    .sort((left, right) => left.position - right.position);
}

const ANSWER_KINDS: ReadonlySet<CouncilTaskKind> = new Set(['respond', 'revise', 'follow_up']);

/** A responder's answer as it stands: its last revision, or the first one. */
export function currentAnswer(
  state: Pick<CouncilState, 'tasks'>,
  agentId: string,
): CouncilTaskState | undefined {
  return state.tasks
    .filter((task) => task.agentId === agentId && ANSWER_KINDS.has(task.kind) && hasResult(task))
    .sort((left, right) => left.createdAt - right.createdAt || left.round - right.round)
    .at(-1);
}

/** Every source an agent of this council opened, once each. */
export function councilSources(state: Pick<CouncilState, 'tasks'>): CouncilFoundSource[] {
  const seen = new Map<string, CouncilFoundSource>();
  for (const source of state.tasks.flatMap((task) => task.sources)) {
    const known = seen.get(source.url);
    if (!known || (known.opened === false && source.opened !== false)) seen.set(source.url, source);
  }
  return [...seen.values()];
}
