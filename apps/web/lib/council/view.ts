import 'server-only';

import {
  CouncilEstimateSchema,
  type CouncilAgent,
  type CouncilAgentReply,
  type CouncilAmount,
  type CouncilHold,
  type CouncilMessage,
  type CouncilRun,
  type CouncilTask,
  type CouncilTokens,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  chargeCreditsForMicrousd,
  getDeveloperLabel,
  getModelMetadataById,
  modelDisplayNameById,
} from '@agiworkforce/types';

import { planSharePercent, readPlanWeeklyBudgetMicrousd } from '@/lib/services/usage-funding';

import { canContinue } from './actions';
import { limitAmount } from './estimate';
import { WAITS_AFTER_FAILURE } from './launch';
import { visibleDraft } from './parse';
import { AGENT_SHARE_SPENT, AGENT_SHARE_TOO_SMALL } from './planner';
import { councilRole } from './roles';
import {
  agentsWith,
  councilSources,
  heldMicrousd,
  isTaskFinished,
  spentMicrousd,
  type CouncilAgentState,
  type CouncilState,
  type CouncilTaskState,
} from './state';
import { listArtifacts, type CouncilArtifactRow, type CouncilKey } from './store';

/** What a person is shown of a council. No prompt, no price and no hidden reasoning is in it. */

const PREVIEW_CHARS = 400;

const HOLD_DETAIL: Readonly<Record<string, NonNullable<CouncilHold['detail']>>> = {
  [AGENT_SHARE_SPENT]: 'agent_share',
  [AGENT_SHARE_TOO_SMALL]: 'agent_share',
  [WAITS_AFTER_FAILURE]: 'not_started',
};

function iso(at: number | null): string | null {
  return at === null ? null : new Date(at).toISOString();
}

function makerName(model: string): string {
  const maker = getModelMetadataById(model)?.developer;
  return maker ? getDeveloperLabel(maker) : '';
}

function modelName(model: string): string {
  return modelDisplayNameById(model) ?? model;
}

function tokensOf(tasks: readonly CouncilTaskState[]): CouncilTokens {
  return tasks.reduce(
    (total, task) => ({
      input: total.input + task.inputTokens,
      output: total.output + task.outputTokens,
      cachedInput: total.cachedInput + task.cachedInputTokens,
    }),
    { input: 0, output: 0, cachedInput: 0 },
  );
}

function shareOf(part: number, whole: number): number {
  return whole > 0 ? Math.min(100, Math.round((part / whole) * 1_000) / 10) : 0;
}

/** What was used, split by who paid: a plan’s part as a share of its week, bought credits as credits. */
function usedAmount(state: CouncilState, weeklyBudget: number | null): CouncilAmount {
  const byCredits = state.tasks.reduce((total, task) => total + task.creditMicrousd, 0);
  const byPlan = spentMicrousd(state) - byCredits;
  return {
    planPercent:
      state.funding === 'credits' && byPlan === 0 ? null : planSharePercent(byPlan, weeklyBudget),
    credits:
      byCredits > 0 || state.funding === 'credits' ? chargeCreditsForMicrousd(byCredits) : null,
  };
}

function statusOf(agent: CouncilAgentState, tasks: readonly CouncilTaskState[], ended: boolean) {
  if (agent.control === 'cancelled') return 'cancelled' as const;
  if (tasks.some((task) => task.status === 'in_progress')) return 'working' as const;
  if (agent.control === 'paused' && !ended) return 'paused' as const;
  if (tasks.length === 0) return 'waiting' as const;
  if (tasks.some((task) => !isTaskFinished(task))) return 'waiting' as const;
  if (tasks.some((task) => task.status === 'completed' || task.status === 'under_review')) {
    return 'done' as const;
  }
  return tasks.some((task) => task.status === 'failed')
    ? ('failed' as const)
    : ('cancelled' as const);
}

function agentView(state: CouncilState, agent: CouncilAgentState): CouncilAgent {
  const tasks = state.tasks.filter((task) => task.agentId === agent.id);
  const role = councilRole(agent.role);
  return {
    id: agent.id,
    seatId: agent.seatId,
    function: agent.function,
    role: agent.role,
    roleLabel: role.label,
    name: agent.name,
    answerLabel: agent.answerLabel,
    model: agent.model,
    modelName: modelName(agent.model),
    makerName: makerName(agent.model),
    replacedModelName: agent.replacedModel ? modelName(agent.replacedModel) : null,
    team: agent.team,
    isLead: agent.isLead,
    parentId: agent.parentId,
    depth: agent.depth,
    responsibility: agent.responsibility || role.description,
    status: statusOf(agent, tasks, state.outcome !== null),
    pausing: agent.control === 'paused' && tasks.some((task) => task.status === 'in_progress'),
    tokens: tokensOf(tasks),
    sharePercent: shareOf(
      tasks.reduce((total, task) => total + task.chargeMicrousd, 0),
      spentMicrousd(state),
    ),
  };
}

const JSON_REPLIES: ReadonlySet<CouncilTaskState['kind']> = new Set([
  'plan',
  'finalize_plan',
  'challenge',
  'review',
  'replan',
  'verify',
]);

/** A reply that is one JSON object, in words. Its facts are shown in their own places as well. */
export function readableOutput(
  task: Pick<CouncilTaskState, 'kind' | 'status' | 'output' | 'structured'>,
): string {
  if (!JSON_REPLIES.has(task.kind)) {
    return isTaskFinished(task) ? task.output : visibleDraft(task.output);
  }
  const facts = task.structured as Record<string, unknown> | null;
  if (!facts) return task.structured === null && task.output.startsWith('{') ? '' : task.output;
  const source = (task.kind === 'replan' ? facts['reply'] : facts) as Record<
    string,
    unknown
  > | null;
  if (!source) return '';
  const lines: string[] = [];
  const text = (value: unknown) => (typeof value === 'string' && value ? value : null);
  const list = (value: unknown): Array<Record<string, unknown>> =>
    Array.isArray(value) ? (value as Array<Record<string, unknown>>) : [];
  const push = (value: string | null) => {
    if (value) lines.push(value);
  };
  switch (task.kind) {
    case 'plan':
    case 'finalize_plan':
      push(text(source['objective']));
      push(text(source['approach']));
      for (const entry of list(source['workstreams'])) push(`- ${String(entry['title'])}`);
      break;
    case 'challenge':
      push(text(source['verdict']));
      for (const entry of list(source['objections'])) {
        const instead = text(entry['instead']);
        push(
          `- ${String(entry['severity'])}: ${String(entry['objection'])}${instead ? ` Instead: ${instead}` : ''}`,
        );
      }
      break;
    case 'review':
      push(text(source['verdict']));
      for (const answer of list(source['answers'])) {
        const score = answer['score'];
        push(
          `**Answer ${String(answer['label'])}**${typeof score === 'number' ? `, ${score} of 10` : ''}`,
        );
        for (const entry of list(answer['objections'])) {
          push(`- ${String(entry['severity'])}: ${String(entry['objection'])}`);
        }
      }
      break;
    case 'verify':
      for (const entry of list(source['checks'])) {
        push(`- ${String(entry['claim'])}: ${String(entry['detail'])}`);
      }
      break;
    default:
      push(text(source['note']));
  }
  return lines.join('\n\n').replace(/\n\n- /gu, '\n- ');
}

function taskView(task: CouncilTaskState): CouncilTask {
  const output = readableOutput(task);
  return {
    id: task.id,
    agentId: task.agentId,
    kind: task.kind,
    stage: task.stage,
    round: task.round,
    title: task.title,
    team: task.team,
    status: task.status,
    attempt: task.attempt,
    dependsOn: task.dependsOn,
    preview: output.slice(0, PREVIEW_CHARS),
    outputChars: output.length,
    note: task.note,
    reused: task.reusedFrom !== null,
    toolsUsed: task.toolsUsed,
    startedAt: iso(task.startedAt),
    completedAt: iso(task.completedAt),
  };
}

function messageView(message: CouncilState['messages'][number]): CouncilMessage {
  return {
    id: message.id,
    kind: message.kind,
    fromAgentId: message.fromAgentId,
    author: message.author,
    toAgentId: message.toAgentId,
    team: message.team,
    taskId: message.taskId,
    body: message.body,
    createdAt: new Date(message.createdAt).toISOString(),
  };
}

function artifactView(artifact: CouncilArtifactRow) {
  return {
    id: artifact.id,
    name: artifact.name,
    version: artifact.version,
    agentId: artifact.agentId,
    taskId: artifact.taskId,
    chars: artifact.chars,
    createdAt: new Date(artifact.createdAt).toISOString(),
  };
}

function askedOf(state: CouncilState): CouncilRun['asked'] {
  if (state.outcome !== null) return null;
  if (state.cancelRequested) return 'stop';
  if (state.runState === 'paused') return null;
  if (state.pauseRequested) return 'pause';
  // Once the answer is being written, that is what the person asked for.
  const deciding = state.tasks.some((task) => task.kind === 'decide');
  return state.wrapUp === 'person' && !deciding ? 'finish' : null;
}

/** The final answer while it is written, and once it is. */
function answerOf(state: CouncilState): string | null {
  if (state.answer !== null) return state.answer;
  const writing = state.tasks.filter((task) => task.kind === 'decide' && task.output !== '').at(-1);
  return writing ? visibleDraft(writing.output) || null : null;
}

export async function viewCouncil(
  db: DatabaseAdapter,
  key: CouncilKey,
  state: CouncilState,
): Promise<CouncilRun> {
  const [weeklyBudget, artifacts] = await Promise.all([
    readPlanWeeklyBudgetMicrousd(db, key.userId),
    listArtifacts(db, key),
  ]);
  const spent = spentMicrousd(state);
  const estimate = CouncilEstimateSchema.safeParse(state.estimate);
  const models = [...new Set(state.agents.map((agent) => agent.model))].map((model) => {
    const ids = new Set(
      state.agents.filter((agent) => agent.model === model).map((agent) => agent.id),
    );
    const tasks = state.tasks.filter((task) => ids.has(task.agentId));
    return {
      model,
      modelName: modelName(model),
      makerName: makerName(model),
      calls: tasks.filter((task) => task.inputTokens > 0).length,
      tokens: tokensOf(tasks),
      sharePercent: shareOf(
        tasks.reduce((total, task) => total + task.chargeMicrousd, 0),
        spent,
      ),
    };
  });
  const running = state.workingSince === null ? 0 : Math.max(0, Date.now() - state.workingSince);
  const ended = state.tasks.reduce((latest, task) => Math.max(latest, task.completedAt ?? 0), 0);
  return {
    id: state.runId,
    conversationId: state.conversationId,
    messageId: state.assistantMessageId,
    revision: state.revision,
    state: state.runState,
    outcome: state.outcome,
    stage: state.stage,
    hold: state.holdReason
      ? {
          reason: state.holdReason,
          detail: HOLD_DETAIL[state.holdMessage ?? ''] ?? null,
          message: state.holdMessage ?? '',
        }
      : null,
    asked: askedOf(state),
    objective: state.objective,
    config: state.config,
    createdAt: new Date(state.createdAt).toISOString(),
    completedAt: state.outcome === null ? null : iso(ended || state.createdAt),
    activeSeconds: Math.round((state.activeMs + (state.outcome === null ? running : 0)) / 1_000),
    estimate: estimate.success ? estimate.data : null,
    spent: usedAmount(state, weeklyBudget),
    limitUsedPercent: shareOf(spent + heldMicrousd(state), state.spendLimitMicrousd),
    limit: limitAmount(state.spendLimitMicrousd, {
      funding: state.funding,
      weeklyBudgetMicrousd: weeklyBudget,
    }),
    tokens: tokensOf(state.tasks),
    models,
    agents: state.agents.map((agent) => agentView(state, agent)),
    tasks: state.tasks.map(taskView),
    messages: state.messages.map(messageView),
    artifacts: artifacts.map(artifactView),
    sources: councilSources(state).map(({ url, title }) => ({ url, title })),
    plan: state.plan
      ? {
          objective: state.plan.objective,
          approach: state.plan.approach,
          workstreams: state.plan.workstreams,
          completionCriteria: state.plan.completionCriteria,
          standard: state.plan.standard,
        }
      : null,
    disagreements: state.disagreements,
    checks: state.checks,
    limitations: state.limitations.map((entry) => entry.text),
    answer: answerOf(state),
    continuedFromRunId: state.continuedFromRunId,
    canContinue: canContinue(state),
  };
}

export async function viewCouncilAgent(
  db: DatabaseAdapter,
  key: CouncilKey,
  state: CouncilState,
  agent: CouncilAgentState,
): Promise<CouncilAgentReply> {
  const artifacts = await listArtifacts(db, key, { agentId: agent.id, withContent: true });
  const [architect] = agentsWith(state, 'architect');
  return {
    agent: agentView(state, agent),
    turns: state.tasks
      .filter((task) => task.agentId === agent.id)
      .map((task) => ({
        taskId: task.id,
        kind: task.kind,
        title: task.title,
        status: task.status,
        round: task.round,
        assignment: task.assignment,
        output: readableOutput(task),
        note: task.note,
        startedAt: iso(task.startedAt),
        completedAt: iso(task.completedAt),
      })),
    messages: state.messages
      .filter(
        (message) =>
          message.fromAgentId === agent.id ||
          message.toAgentId === agent.id ||
          (message.team !== null && message.team === agent.team) ||
          // What the person told everyone, or the architect, every agent was told.
          (message.author === 'person' &&
            (message.toAgentId === null || message.toAgentId === architect?.id)),
      )
      .map(messageView),
    artifacts: artifacts.map((artifact) => ({
      ...artifactView(artifact),
      content: artifact.content,
    })),
  };
}
