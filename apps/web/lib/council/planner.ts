import {
  COUNCIL_CUSTOM_ROLE,
  type CouncilDisagreement,
  type CouncilHoldReason,
  type CouncilMessageKind,
  type CouncilOutcome,
  type CouncilStage,
  type CouncilTaskKind,
} from '@agiworkforce/cloud-contracts';

import { runDeterministicChecks } from './checks';
import {
  answerTokensFor,
  labelsShownTo,
  mattersToAnswer,
  MAX_LEAD_ROUNDS,
  objectionsTo,
} from './prompts';
import {
  MOST_DISAGREEMENTS,
  storable,
  type ChallengeReply,
  type DecisionReply,
  type Delegation,
  type OutgoingMessage,
  type PlanReply,
  type ReplanReply,
  type ReviewReply,
  type VerificationReply,
  type WorkReport,
} from './parse';
import { missingPart, replanScope, whatStopped, withheldFrom } from './reply';
import { councilRole, isCouncilRole } from './roles';
import {
  agentById,
  agentsWith,
  currentAnswer,
  hasResult,
  isTaskFinished,
  spentMicrousd,
  type CouncilAgentState,
  type CouncilLimitation,
  type CouncilState,
  type CouncilTaskState,
  type CouncilWrapUp,
} from './state';

/**
 * Decides what a council does next, and nothing else: no database, no clock, no
 * model. It is given the whole council and changes a copy of it, so the same
 * council always gives the same step and a repeated step changes nothing.
 */

export interface CouncilPricing {
  /** The most a call may cost with its full room to answer. */
  ceiling(state: CouncilState, task: CouncilTaskState): number;
  /** The least that still leaves room for a useful answer. */
  minimum(state: CouncilState, task: CouncilTaskState): number;
}

export interface CouncilPlannerEnv {
  now: number;
  newId(): string;
  pricing: CouncilPricing;
  /** A model for an agent the council adds, or null when none can take the role. */
  modelFor(state: CouncilState, role: string): string | null;
  /** A model to write the final answer when the chosen one cannot. */
  replacementFor(state: CouncilState, agent: CouncilAgentState): string | null;
  /** Names of answers in the order the person never sees: the same for the same council. */
  shuffle<T extends { id: string }>(runId: string, items: readonly T[]): T[];
}

export type CouncilStep =
  | { kind: 'run'; taskIds: string[] }
  | { kind: 'wait'; ms: number }
  | { kind: 'hold'; reason: CouncilHoldReason; message: string }
  | { kind: 'end'; outcome: CouncilOutcome };

export interface CouncilMove {
  state: CouncilState;
  step: CouncilStep;
}

const MAX_TURNS = 200;
const MAX_REPLANS = 2;
const MAX_AGENT_MESSAGES_PER_TURN = 4;
const MAX_AGENT_MESSAGES = 80;
const MAX_DEPTH = 2;
const LEASE_RECHECK_MS = 15_000;
const MIN_WAIT_MS = 1_000;

/** Stages in which work may still be added without changing a decision already made. */
const BEFORE_DECISION: ReadonlySet<CouncilStage> = new Set([
  'plan',
  'challenge',
  'work',
  'respond',
  'review',
  'revise',
]);

/** Kinds a council can do without. They are left out when the limit does not cover them. */
const OPTIONAL_KINDS: ReadonlySet<CouncilTaskKind> = new Set([
  'challenge',
  'finalize_plan',
  'work',
  'lead',
  'replan',
  'revise',
  'verify',
  'correct',
  'follow_up',
]);

/** Notes that say a task ended because something took its place, so its loss is no gap. */
export const TAKEN_OFF_NOTE = 'The architect took this off the plan.';
export const STARTED_AGAIN_NOTE = 'Started again with new instructions.';
const STOPPED_NOTE = 'You stopped this agent.';
const NOT_DELIVERED_NOTE = 'What this needed was not delivered.';

const OPTIONAL_LABEL: Partial<Record<CouncilTaskKind, string>> = {
  challenge: 'The plan was not challenged',
  finalize_plan: 'The plan was not changed after objections',
  work: 'Some preparatory work was left out',
  lead: 'A team’s work was not combined',
  replan: 'The plan was not adjusted',
  revise: 'Some answers were not corrected after objections',
  verify: 'The final answer was not checked by a fact checker',
  correct: 'The final answer was not corrected after a failed check',
  follow_up: 'A message you sent was not worked through',
};

class Board {
  readonly state: CouncilState;

  constructor(
    source: CouncilState,
    readonly env: CouncilPlannerEnv,
  ) {
    this.state = structuredClone(source);
  }

  tasks(kind: CouncilTaskKind, round?: number): CouncilTaskState[] {
    return this.state.tasks.filter(
      (task) => task.kind === kind && (round === undefined || task.round === round),
    );
  }

  byKey(key: string): CouncilTaskState | undefined {
    return this.state.tasks.find((task) => task.key === key);
  }

  agent(id: string): CouncilAgentState {
    const agent = agentById(this.state, id);
    if (!agent) throw new Error('A council task names an agent that is not in the council');
    return agent;
  }

  limitation(text: string, material: boolean, about?: CouncilLimitation['about']): void {
    const known = this.state.limitations.find((entry) => entry.text === text);
    if (known) known.material ||= material;
    else this.state.limitations.push({ text, material, ...(about ? { about } : {}) });
  }

  message(input: {
    kind: CouncilMessageKind;
    author: 'agent' | 'council';
    from?: string | null;
    to?: string | null;
    team?: string | null;
    taskId?: string | null;
    body: string;
    handled?: boolean;
  }): void {
    this.state.messages.push({
      id: this.env.newId(),
      kind: input.kind,
      author: input.author,
      fromAgentId: input.from ?? null,
      toAgentId: input.to ?? null,
      team: input.team ?? null,
      taskId: input.taskId ?? null,
      body: input.body.slice(0, 4_000),
      handled: input.handled ?? true,
      createdAt: this.env.now + this.state.messages.length,
    });
  }

  /** Adds a task once. The key names the work, so a repeated step finds it instead. */
  task(input: {
    key: string;
    agentId: string;
    kind: CouncilTaskKind;
    stage: CouncilStage;
    round?: number;
    title: string;
    assignment?: string;
    team?: string | null;
    dependsOn?: string[];
    structured?: unknown;
  }): CouncilTaskState {
    const existing = this.byKey(input.key);
    if (existing) return existing;
    const agent = this.agent(input.agentId);
    const task: CouncilTaskState = {
      id: this.env.newId(),
      agentId: input.agentId,
      key: input.key,
      kind: input.kind,
      stage: input.stage,
      round: input.round ?? 0,
      title: input.title.slice(0, 300),
      assignment: (input.assignment ?? '').slice(0, 20_000),
      team: input.team ?? null,
      status: agent.control === 'cancelled' ? 'cancelled' : 'pending',
      attempt: 1,
      tries: 0,
      dependsOn: input.dependsOn ?? [],
      notBefore: null,
      allowanceMicrousd: null,
      leaseExpiresAt: null,
      output: '',
      structured: input.structured ?? null,
      cut: false,
      sources: [],
      note: agent.control === 'cancelled' ? STOPPED_NOTE : null,
      reusedFrom: null,
      toolsUsed: [],
      inputTokens: 0,
      outputTokens: 0,
      cachedInputTokens: 0,
      heldMicrousd: 0,
      chargeMicrousd: 0,
      creditMicrousd: 0,
      billingState: 'none',
      createdAt: this.env.now + this.state.tasks.length,
      startedAt: null,
      completedAt: null,
    };
    this.state.tasks.push(task);
    if (input.assignment) {
      this.message({
        kind: 'assignment',
        author: 'council',
        to: input.agentId,
        team: input.team ?? null,
        taskId: task.id,
        body: input.title,
      });
    }
    return task;
  }

  addAgent(input: {
    role: string;
    name?: string;
    responsibility: string;
    team: string | null;
    parent: CouncilAgentState;
    isLead?: boolean;
  }): { agent: CouncilAgentState } | { refused: string } {
    if (!this.state.config.delegation) return { refused: 'Adding agents is turned off.' };
    if (this.state.agents.length >= this.state.config.limits.maxAgents) {
      return {
        refused: `The council is at its limit of ${this.state.config.limits.maxAgents} agents.`,
      };
    }
    const depth = input.parent.depth + 1;
    if (depth > MAX_DEPTH) {
      return { refused: 'An agent that was added cannot add more agents.' };
    }
    const known =
      isCouncilRole(input.role) && councilRole(input.role).functions.includes('specialist');
    const role = known ? input.role : COUNCIL_CUSTOM_ROLE;
    const model = this.env.modelFor(this.state, role);
    if (!model) return { refused: 'No model is available for this role.' };
    const label = input.name ?? (known ? councilRole(role).label : titleOf(input.role));
    const count = this.state.agents.filter(
      (entry) => entry.name === label || entry.name.startsWith(`${label} `),
    ).length;
    const agent: CouncilAgentState = {
      id: this.env.newId(),
      key: `added-${this.state.agents.length + 1}`,
      seatId: null,
      position: this.state.agents.length,
      function: 'specialist',
      role,
      name: count > 0 ? `${label} ${count + 1}` : label,
      instructions: '',
      responsibility: input.responsibility.slice(0, 1_000),
      model,
      replacedModel: null,
      effort: null,
      answerLabel: null,
      team: input.team,
      isLead: input.isLead ?? false,
      parentId: input.parent.id,
      depth,
      control: 'active',
    };
    this.state.agents.push(agent);
    return { agent };
  }

  finish(
    task: CouncilTaskState,
    status: 'completed' | 'skipped' | 'cancelled' | 'failed',
    note?: string,
  ) {
    task.status = status;
    if (note !== undefined) task.note = note.slice(0, 1_000);
    task.completedAt ??= this.env.now;
    task.leaseExpiresAt = null;
  }
}

function titleOf(role: string): string {
  const words = role.replace(/[-_]+/gu, ' ').trim().slice(0, 60);
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Specialist';
}

function allFinished(tasks: readonly CouncilTaskState[]): boolean {
  return tasks.every(isTaskFinished);
}

function active(agents: readonly CouncilAgentState[]): CouncilAgentState[] {
  return agents.filter((agent) => agent.control !== 'cancelled');
}

function sameName(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

/** The plan used when the architect's cannot be read: go straight to the answers. */
function standardPlan(board: Board): void {
  board.state.plan = {
    objective: storable(board.state.objective.slice(0, 2_000)),
    approach: 'Answer the request independently, examine the answers and decide.',
    workstreams: [],
    completionCriteria: [],
    standard: true,
    verify: [],
    reviewFocus: [],
  };
}

function takePlan(board: Board, task: CouncilTaskState): boolean {
  const reply = task.structured as PlanReply | null;
  if (!hasResult(task) || !reply) return false;
  board.state.plan = {
    objective: reply.objective,
    approach: reply.approach,
    workstreams: reply.workstreams.map((entry) => ({
      title: entry.title,
      role: isCouncilRole(entry.role) ? councilRole(entry.role).label : titleOf(entry.role),
      team: entry.team ?? null,
    })),
    completionCriteria: reply.completion_criteria,
    standard: false,
    verify: reply.verify,
    reviewFocus: reply.review_focus,
  };
  return true;
}

type StageResult = 'waiting' | { next: CouncilStage; round?: number } | CouncilStep;

/** Drops what has not started, for a council that was told to decide with what it has. */
function leaveOut(board: Board, tasks: readonly CouncilTaskState[]): void {
  for (const task of tasks) {
    if (task.status === 'pending' || task.status === 'assigned' || task.status === 'blocked') {
      board.finish(task, 'skipped', 'The council went on to its decision.');
    }
  }
}

function planStage(board: Board): StageResult {
  const [architect] = agentsWith(board.state, 'architect');
  if (!architect) throw new Error('A council has no architect');
  const task = board.task({
    key: 'plan',
    agentId: architect.id,
    kind: 'plan',
    stage: 'plan',
    title: 'Plan the work',
  });
  if (!isTaskFinished(task)) return 'waiting';
  if (!takePlan(board, task)) {
    standardPlan(board);
    board.limitation(
      'The architect’s plan could not be used, so the standard one was.',
      false,
      'plan',
    );
  }
  return { next: 'challenge' };
}

function challengeStage(board: Board): StageResult {
  const challengers = active(agentsWith(board.state, 'challenger'));
  if (challengers.length === 0 || board.state.plan?.standard || board.state.wrapUp) {
    return { next: 'work' };
  }
  const tasks = challengers.map((agent) =>
    board.task({
      key: `challenge:${agent.key}`,
      agentId: agent.id,
      kind: 'challenge',
      stage: 'challenge',
      title: 'Challenge the plan',
    }),
  );
  if (!allFinished(tasks)) return 'waiting';
  const matters = tasks.some((task) =>
    (task.structured as ChallengeReply | null)?.objections.some(
      (entry) => entry.severity !== 'minor',
    ),
  );
  if (!matters) return { next: 'work' };
  const [architect] = agentsWith(board.state, 'architect');
  if (!architect) return { next: 'work' };
  const final = board.task({
    key: 'finalize_plan',
    agentId: architect.id,
    kind: 'finalize_plan',
    stage: 'challenge',
    title: 'Revise the plan',
  });
  if (!isTaskFinished(final)) return 'waiting';
  // A revision that cannot be read leaves the plan that was challenged in place.
  takePlan(board, final);
  return { next: 'work' };
}

/** Puts the plan's workstreams on the board, each with someone to do it. */
function assignWorkstreams(board: Board): void {
  const source = board.tasks('finalize_plan').find((task) => hasResult(task) && task.structured);
  const reply = (source ?? board.byKey('plan'))?.structured as PlanReply | null | undefined;
  const planned = board.state.plan?.standard ? [] : (reply?.workstreams ?? []);
  const [architect] = agentsWith(board.state, 'architect');
  if (!architect) return;
  const seats = active(agentsWith(board.state, 'specialist')).filter((agent) => agent.seatId);
  const taken = new Set<string>();
  const ids = new Map<string, string>();
  const placed: Array<{ entry: (typeof planned)[number]; agent: CouncilAgentState }> = [];

  // Who is named comes first, or the work of one of two with the same role goes to the other.
  const named = new Map<(typeof planned)[number], CouncilAgentState>();
  for (const entry of planned) {
    const seat = seats.find(
      (agent) => !taken.has(agent.id) && sameName(agent.name, entry.member ?? ''),
    );
    if (!seat) continue;
    taken.add(seat.id);
    named.set(entry, seat);
  }
  for (const entry of planned) {
    const seat =
      named.get(entry) ??
      seats.find((agent) => !taken.has(agent.id) && agent.role === entry.role) ??
      seats.find((agent) => !taken.has(agent.id) && sameName(agent.name, entry.role));
    if (seat) {
      taken.add(seat.id);
      seat.team = entry.team ?? null;
      seat.isLead = entry.lead;
      seat.responsibility = entry.title;
      placed.push({ entry, agent: seat });
      continue;
    }
    const added = board.addAgent({
      role: entry.role,
      responsibility: entry.title,
      team: entry.team ?? null,
      parent: architect,
      isLead: entry.lead,
    });
    if ('agent' in added) placed.push({ entry, agent: added.agent });
    else board.limitation(`"${entry.title}" was left out. ${added.refused}`, false, 'plan');
  }

  // A team of two or more needs somebody to combine it.
  for (const team of new Set(placed.map(({ entry }) => entry.team).filter(Boolean))) {
    const members = placed.filter(({ entry }) => entry.team === team);
    const last = members.at(-1);
    if (members.length > 1 && last && !members.some(({ entry }) => entry.lead)) {
      last.agent.isLead = true;
    }
  }

  const ordered = [...placed].sort(
    (left, right) => Number(left.agent.isLead) - Number(right.agent.isLead),
  );
  for (const [index, { entry, agent }] of ordered.entries()) {
    const leads =
      agent.isLead && ordered.filter((other) => other.entry.team === entry.team).length > 1;
    const dependsOn = leads
      ? ordered
          .filter((other) => other.entry.team === entry.team && other.agent.id !== agent.id)
          .flatMap((other) => ids.get(other.entry.id) ?? [])
      : [];
    const task = board.task({
      key: `work:${index + 1}`,
      agentId: agent.id,
      kind: leads ? 'lead' : 'work',
      stage: 'work',
      title: entry.title,
      assignment: entry.instructions,
      team: entry.team ?? null,
      dependsOn,
      structured: { web: entry.web, code: entry.code },
    });
    ids.set(entry.id, task.id);
  }
  // Dependencies between workstreams, once every task has an id. One that would close a loop is dropped.
  for (const { entry } of ordered) {
    const task = board.state.tasks.find((candidate) => candidate.id === ids.get(entry.id));
    if (!task) continue;
    for (const wanted of entry.depends_on) {
      const id = ids.get(wanted);
      if (id && id !== task.id && !task.dependsOn.includes(id) && !reaches(board, id, task.id)) {
        task.dependsOn.push(id);
      }
    }
  }
  // Somebody the person asked for by name works, whatever the plan says.
  for (const seat of seats.filter((agent) => !taken.has(agent.id))) {
    board.task({
      key: `work:seat:${seat.key}`,
      agentId: seat.id,
      kind: 'work',
      stage: 'work',
      title: `${seat.name}: contribute to the request`,
      assignment:
        'Give the council what your role can add to a correct and complete answer to this request.',
    });
  }
}

function reaches(board: Board, from: string, target: string, seen = new Set<string>()): boolean {
  if (from === target) return true;
  if (seen.has(from)) return false;
  seen.add(from);
  const task = board.state.tasks.find((entry) => entry.id === from);
  return task?.dependsOn.some((id) => reaches(board, id, target, seen)) ?? false;
}

function recipientOf(
  board: Board,
  sender: CouncilAgentState,
  to: string,
): { agentId: string | null; team: string | null; kind: CouncilMessageKind } | null {
  const wanted = to.trim().toLowerCase();
  if (wanted === 'everyone' || wanted === 'council' || wanted === 'all') {
    return { agentId: null, team: null, kind: 'announcement' };
  }
  if (wanted === 'team' && sender.team) return { agentId: null, team: sender.team, kind: 'team' };
  const team = board.state.agents.find((agent) => agent.team && sameName(agent.team, to))?.team;
  if (team) return { agentId: null, team, kind: 'team' };
  if (wanted === 'architect' || wanted === 'lead') {
    const [architect] = agentsWith(board.state, 'architect');
    return architect ? { agentId: architect.id, team: null, kind: 'direct' } : null;
  }
  const agent = board.state.agents.find((entry) => sameName(entry.name, to));
  // The people who answer, judge and decide are not written to: it would tell them what to think.
  if (!agent || (agent.function !== 'specialist' && agent.function !== 'architect')) return null;
  return { agentId: agent.id, team: null, kind: 'direct' };
}

function deliver(
  board: Board,
  sender: CouncilAgentState,
  task: CouncilTaskState,
  messages: readonly OutgoingMessage[],
): void {
  let sent = board.state.messages.filter((message) => message.author === 'agent').length;
  for (const entry of messages.slice(0, MAX_AGENT_MESSAGES_PER_TURN)) {
    if (sent >= MAX_AGENT_MESSAGES) return;
    const recipient = recipientOf(board, sender, entry.to);
    if (!recipient) continue;
    const escalates =
      entry.kind.toLowerCase().includes('escalat') &&
      agentById(board.state, recipient.agentId)?.function === 'architect';
    board.message({
      kind: escalates ? 'escalation' : recipient.kind,
      author: 'agent',
      from: sender.id,
      to: recipient.agentId,
      team: recipient.team,
      taskId: task.id,
      body: entry.body,
      handled: !escalates,
    });
    sent += 1;
  }
}

function delegate(
  board: Board,
  parent: CouncilAgentState,
  team: string | null,
  wanted: readonly Delegation[],
  keyPrefix: string,
  taskId: string,
): CouncilTaskState[] {
  const created: CouncilTaskState[] = [];
  for (const [index, entry] of wanted.entries()) {
    const key = `${keyPrefix}:${index + 1}`;
    const existing = board.byKey(key);
    if (existing) {
      created.push(existing);
      continue;
    }
    const added = board.addAgent({
      role: entry.role,
      responsibility: entry.title,
      team,
      parent,
    });
    if ('refused' in added) {
      board.message({
        kind: 'direct',
        author: 'council',
        to: parent.id,
        taskId,
        body: `"${entry.title}" was not started. ${added.refused}`,
      });
      continue;
    }
    created.push(
      board.task({
        key,
        agentId: added.agent.id,
        kind: 'work',
        stage: 'work',
        title: entry.title,
        assignment: entry.instructions,
        team,
        structured: { web: entry.web, code: entry.code },
      }),
    );
  }
  return created;
}

export function toolFlags(task: CouncilTaskState): { web: boolean; code: boolean } {
  const asked = task.structured as { web?: boolean; code?: boolean } | null;
  return { web: asked?.web === true, code: asked?.code === true };
}

/**
 * The member whose task a lead means. It was shown "## Title (name)" and may copy
 * all of that, or give the name alone.
 */
function memberMeant(
  board: Board,
  tasks: readonly CouncilTaskState[],
  written: string,
): CouncilTaskState | undefined {
  const bare = (text: string) => text.replace(/^[\s#*_"'“”`]+|[\s*_"'“”`:.]+$/gu, '');
  const wanted = bare(written);
  const [, title = wanted, name = ''] = /^(.*\S)\s*\(([^()]+)\)$/u.exec(wanted) ?? [];
  const work = tasks.filter((task) => task.kind === 'work');
  const nameOf = (task: CouncilTaskState) => board.agent(task.agentId).name;
  const titled = (text: string) => work.filter((task) => sameName(bare(task.title), bare(text)));
  return (
    titled(wanted)[0] ??
    titled(title).find((task) => sameName(nameOf(task), name)) ??
    titled(title)[0] ??
    work.find((task) => sameName(nameOf(task), wanted))
  );
}

/** Acts once on what a finished work task asked for: messages, a block, work sent back or added. */
function takeWorkReport(board: Board, task: CouncilTaskState): void {
  if (task.status !== 'completed') return;
  const stored = task.structured as { report?: WorkReport; taken?: boolean } | null;
  if (!stored?.report || stored.taken) return;
  const report = stored.report;
  const blocked = whatStopped(task.output, report);
  const agent = board.agent(task.agentId);
  task.structured = { ...stored, taken: true };
  deliver(board, agent, task, report.messages);
  board.message({
    kind: 'completion',
    author: 'agent',
    from: agent.id,
    team: task.team,
    taskId: task.id,
    body: blocked ? `Could not finish: ${blocked}` : `Finished: ${task.title}`,
  });

  if (blocked) {
    task.status = 'blocked';
    task.note = blocked;
    return;
  }
  if (task.kind === 'work') {
    const lead = board.state.agents.find(
      (entry) => entry.isLead && entry.team === task.team && entry.id !== agent.id,
    );
    const awaited = board.state.tasks.some(
      (entry) => entry.kind === 'lead' && entry.agentId === lead?.id && !isTaskFinished(entry),
    );
    if (task.team && awaited) task.status = 'under_review';
    return;
  }

  const members = board.state.tasks.filter((entry) => task.dependsOn.includes(entry.id));
  const again: CouncilTaskState[] = [];
  const replaced = new Set<string>();
  const mayAsk = task.round < MAX_LEAD_ROUNDS && !board.state.wrapUp;
  let unheard = false;
  if (mayAsk) {
    for (const entry of report.send_back) {
      const member = memberMeant(board, members, entry.task);
      if (!member) {
        unheard = true;
        board.message({
          kind: 'direct',
          author: 'council',
          to: agent.id,
          taskId: task.id,
          body: `Nothing was sent back for "${entry.task}", because no member has a task with this title.`,
        });
        continue;
      }
      if (replaced.has(member.id)) continue;
      replaced.add(member.id);
      board.message({
        kind: 'review_request',
        author: 'agent',
        from: agent.id,
        to: member.agentId,
        team: task.team,
        taskId: member.id,
        body: entry.instructions,
      });
      again.push(
        board.task({
          key: `${member.key}:r${member.round + 1}`,
          agentId: member.agentId,
          kind: 'work',
          stage: 'work',
          round: member.round + 1,
          title: member.title,
          assignment: `${member.assignment}\n\nYour lead sent this back: ${entry.instructions}`,
          team: member.team,
          dependsOn: [...member.dependsOn, member.id],
          structured: toolFlags(member),
        }),
      );
    }
    again.push(...delegate(board, agent, task.team, report.delegate, `${task.key}:added`, task.id));
  }
  for (const member of members) if (member.status === 'under_review') member.status = 'completed';
  // What it asked for in vain it is told, and then says for itself what its result is.
  if (again.length === 0 && !unheard && (task.output !== '' || !mayAsk)) {
    if (task.output === '') {
      task.status = 'blocked';
      task.note = 'It delivered no result.';
    }
    return;
  }
  board.task({
    key: `${task.key}:r${task.round + 1}`,
    agentId: agent.id,
    kind: 'lead',
    stage: 'work',
    round: task.round + 1,
    title: task.title,
    assignment: task.assignment,
    team: task.team,
    dependsOn: [...members.filter((member) => !replaced.has(member.id)), ...again].map(
      (entry) => entry.id,
    ),
    structured: { web: false, code: false },
  });
}

function takeReplan(board: Board, task: CouncilTaskState): void {
  if (task.status !== 'completed') return;
  const stored = task.structured as { reply?: ReplanReply; taken?: boolean } | null;
  if (!stored?.reply || stored.taken) return;
  task.structured = { ...stored, taken: true };
  const reply = stored.reply;
  const scope = replanScope(task);
  const [architect] = agentsWith(board.state, 'architect');
  if (!architect) return;
  if (reply.note) {
    board.message({
      kind: 'announcement',
      author: 'agent',
      from: architect.id,
      taskId: task.id,
      body: reply.note,
    });
  }
  for (const entry of reply.tasks) {
    const target = board.state.tasks.find(
      (candidate) =>
        candidate.stage === 'work' &&
        sameName(candidate.title, entry.task) &&
        (candidate.status === 'blocked' ||
          candidate.status === 'pending' ||
          candidate.status === 'assigned'),
    );
    if (!target) continue;
    if (entry.action === 'cancel') {
      board.finish(target, 'cancelled', TAKEN_OFF_NOTE);
      continue;
    }
    if (target.status !== 'blocked' && !entry.instructions) continue;
    board.finish(target, 'cancelled', STARTED_AGAIN_NOTE);
    const retry = board.task({
      key: `${target.key}:again${task.round}`,
      agentId: target.agentId,
      kind: target.kind,
      stage: 'work',
      round: target.round,
      title: target.title,
      assignment: entry.instructions
        ? `${target.assignment}\n\nThe architect adds: ${entry.instructions}`
        : target.assignment,
      team: target.team,
      dependsOn: target.dependsOn,
      structured: toolFlags(target),
    });
    for (const other of board.state.tasks) {
      other.dependsOn = other.dependsOn.map((id) => (id === target.id ? retry.id : id));
    }
  }
  // What the architect has seen and left alone is not put to it again. What came up since is.
  for (const other of board.state.tasks) {
    if (other.status === 'blocked' && scope.tasks.includes(other.id)) giveUp(board, other);
  }
  for (const message of board.state.messages) {
    if (scope.messages.includes(message.id)) message.handled = true;
  }
  delegate(board, architect, null, reply.add, `${task.key}:added`, task.id);
  deliver(board, architect, task, reply.messages);
}

function unfinished(task: CouncilTaskState): string {
  return `"${task.title}" could not be finished: ${task.note ?? 'no reason given'}`;
}

function giveUp(board: Board, task: CouncilTaskState): void {
  board.finish(task, 'failed');
  board.limitation(unfinished(task), true);
}

/** Whether a task cannot start because something it needs is blocked. */
function waitsForBlocked(board: Board, task: CouncilTaskState): boolean {
  return task.dependsOn.some((id) => {
    const needed = board.state.tasks.find((entry) => entry.id === id);
    if (!needed) return false;
    return (
      needed.status === 'blocked' || (!isTaskFinished(needed) && waitsForBlocked(board, needed))
    );
  });
}

function workStage(board: Board): StageResult {
  const { state } = board;
  if (state.config.approvePlan && !state.planApproved && !state.wrapUp) {
    return {
      kind: 'hold',
      reason: 'plan_approval',
      message: 'The plan is ready. Approve it to start the work.',
    };
  }
  if (state.wrapUp) return { next: 'respond' };
  if (!state.tasks.some((task) => task.stage === 'work')) assignWorkstreams(board);
  for (const task of [...state.tasks]) {
    if (task.kind === 'work' || task.kind === 'lead') takeWorkReport(board, task);
    if (task.kind === 'replan') takeReplan(board, task);
  }

  const work = state.tasks.filter((task) => task.stage === 'work');
  const unsettled = work.filter((task) => !isTaskFinished(task) && task.status !== 'blocked');
  if (unsettled.some((task) => task.kind === 'replan')) return 'waiting';
  const waiting = state.messages.filter(
    (message) => !message.handled && (message.kind === 'escalation' || isDirection(board, message)),
  );
  const direction = waiting.some((message) => message.author === 'person');
  if (unsettled.some((task) => !waitsForBlocked(board, task)) && !direction) return 'waiting';

  const blocked = work.filter((task) => task.status === 'blocked');
  const replans = board.tasks('replan').length;
  const [architect] = agentsWith(state, 'architect');
  if (architect && replans < MAX_REPLANS && (blocked.length > 0 || waiting.length > 0)) {
    board.task({
      key: `replan:${replans + 1}`,
      agentId: architect.id,
      kind: 'replan',
      stage: 'work',
      round: replans + 1,
      title: 'Adjust the plan',
      structured: {
        messages: waiting.map((message) => message.id),
        tasks: blocked.map((task) => task.id),
      },
    });
    return 'waiting';
  }
  for (const task of blocked) giveUp(board, task);
  if (unsettled.length > 0) return 'waiting';
  for (const task of work) if (task.status === 'under_review') task.status = 'completed';
  return { next: 'respond' };
}

/** Whether a message is something the person told the architect, which can change the work. */
function isDirection(board: Board, message: CouncilState['messages'][number]): boolean {
  const [architect] = agentsWith(board.state, 'architect');
  return message.author === 'person' && message.toAgentId === (architect?.id ?? null);
}

function respondStage(board: Board): StageResult {
  const { state } = board;
  const responders = active(agentsWith(state, 'responder'));
  if (!responders.some((agent) => agent.answerLabel)) {
    board.env.shuffle(state.runId, agentsWith(state, 'responder')).forEach((agent, index) => {
      agent.answerLabel = String.fromCharCode(65 + index);
    });
  }
  const tasks = responders.map((agent) =>
    board.task({
      key: `respond:${agent.key}`,
      agentId: agent.id,
      kind: 'respond',
      stage: 'respond',
      title: 'Answer independently',
    }),
  );
  if (!allFinished(tasks)) return 'waiting';
  // An agent that was stopped after it answered has answered.
  const everyone = agentsWith(state, 'responder');
  const answered = everyone.filter((agent) => currentAnswer(state, agent.id));
  const missing = everyone.length - answered.length;
  if (answered.length === 0) {
    board.limitation('None of the models could answer.', true);
    return { kind: 'end', outcome: 'failed' };
  }
  if (missing > 0) {
    board.limitation(
      answered.length === 1
        ? 'Only one model answered, so there was nothing to compare its answer with.'
        : `${missing} of ${missing + answered.length} responders did not answer.`,
      true,
    );
  }
  return { next: 'review' };
}

function mergeDisagreements(board: Board, round: number): void {
  const known = new Map(
    board.state.disagreements.map((entry) => [entry.topic.toLowerCase(), entry] as const),
  );
  for (const task of board.tasks('review', round)) {
    const review = task.structured as ReviewReply | null;
    for (const entry of review?.disagreements ?? []) {
      if (entry.positions.length < 2 || known.has(entry.topic.toLowerCase())) continue;
      const added: CouncilDisagreement = {
        topic: entry.topic,
        positions: entry.positions,
        resolution: null,
        basis: null,
        minority: false,
      };
      known.set(entry.topic.toLowerCase(), added);
    }
  }
  board.state.disagreements = [...known.values()].slice(0, MOST_DISAGREEMENTS);
}

function reviewStage(board: Board): StageResult {
  const { state } = board;
  const { round } = state;
  if (state.wrapUp && board.tasks('review', round).length === 0) {
    if (round === 0) board.limitation('No critic examined the answers.', true);
    return { next: 'decide' };
  }
  const reviewers = active(agentsWith(state, 'reviewer')).filter(
    // A critic does not grade its own model, so a corrected answer can leave it nothing to read.
    (agent) => round === 0 || labelsShownTo(state, agent, round).length > 0,
  );
  const tasks = reviewers.map((agent) =>
    board.task({
      key: `review:${round}:${agent.key}`,
      agentId: agent.id,
      kind: 'review',
      stage: 'review',
      round,
      title: round === 0 ? 'Criticise the answers' : 'Check the corrected answers',
    }),
  );
  if (!allFinished(tasks)) return 'waiting';
  const examined = tasks.filter(hasResult).length;
  if (examined === 0) {
    board.limitation(
      round === 0
        ? 'No critic could examine the answers.'
        : 'The corrected answers were not examined again.',
      round === 0 || (tasks.length > 0 && !state.wrapUp),
    );
  } else if (tasks.some((task) => task.status === 'failed')) {
    board.limitation('One of the critics could not examine the answers.', true);
  } else if (round === 0) {
    const read = new Set(reviewers.flatMap((agent) => labelsShownTo(state, agent, round)));
    const unread = active(agentsWith(state, 'responder')).some(
      (agent) =>
        agent.answerLabel && currentAnswer(state, agent.id) && !read.has(agent.answerLabel),
    );
    if (unread) board.limitation(UNREAD_ANSWER, false);
  }
  mergeDisagreements(board, round);
  const objected = authorsObjectedTo(state, round);
  if (objected.length > 0 && round < state.config.limits.reviewRounds && !state.wrapUp) {
    return { next: 'revise', round: round + 1 };
  }
  return { next: 'decide' };
}

/** The authors whose answers drew an objection that matters in a round of reviews. */
export function authorsObjectedTo(state: CouncilState, round: number): CouncilAgentState[] {
  return active(agentsWith(state, 'responder')).filter((agent) => {
    const answer = currentAnswer(state, agent.id);
    if (agent.answerLabel === null || !answer) return false;
    return objectionsTo(state, agent.answerLabel, round).some(
      // Written again in the same room, an answer that ran out of it would run out again.
      (objection) => mattersToAnswer(objection) && !(answer.cut && objection.kind === 'missing'),
    );
  });
}

function reviseStage(board: Board): StageResult {
  const { state } = board;
  if (state.wrapUp && board.tasks('revise', state.round).length === 0) return { next: 'decide' };
  const tasks = authorsObjectedTo(state, state.round - 1).map((agent) =>
    board.task({
      key: `revise:${state.round}:${agent.key}`,
      agentId: agent.id,
      kind: 'revise',
      stage: 'revise',
      round: state.round,
      title: 'Answer the objections',
    }),
  );
  if (!allFinished(tasks)) return 'waiting';
  // Another look is worth paying for only while its objections could still change an answer.
  const another =
    state.round < state.config.limits.reviewRounds && !state.wrapUp && tasks.some(hasResult);
  return { next: another ? 'review' : 'decide' };
}

const CUT_BASIS =
  'Something the final answer rests on stopped at its length limit, so its end is missing.';
const UNREAD_ANSWER =
  'No critic examined one of the answers, because the critics use the same model that wrote it.';
const NO_REPORT =
  'The final answer came without its list of figures and open points, so they were not checked.';
const CUT_ANSWER = 'The final answer stopped at its length limit, so its end is missing.';

function takeDecision(board: Board, task: CouncilTaskState): void {
  const { state } = board;
  const reply = task.structured as DecisionReply | null;
  state.answer = task.output;
  if (task.cut) board.limitation(CUT_ANSWER, true);
  if (!reply) {
    board.limitation(NO_REPORT, false);
    return;
  }
  const answered = agentsWith(state, 'responder').filter((agent) => currentAnswer(state, agent.id));
  const listed = [...state.disagreements];
  for (const entry of reply.disagreements) {
    const sided = entry.sided_with.filter((label) =>
      answered.some((agent) => agent.answerLabel === label),
    );
    const settled = {
      resolution: entry.resolution,
      basis: entry.basis,
      minority: sided.length > 0 && sided.length * 2 < answered.length,
    };
    const numbered = entry.numbers.flatMap((number) => listed[number - 1] ?? []);
    const known =
      numbered.length > 0
        ? numbered
        : state.disagreements.filter((candidate) => sameName(candidate.topic, entry.topic));
    for (const target of known) Object.assign(target, settled);
    if (known.length === 0 && entry.topic) {
      state.disagreements.push({ topic: entry.topic, positions: [], ...settled });
    }
  }
  for (const text of reply.uncertain) board.limitation(text, false);
}

function decideStage(board: Board): StageResult {
  const { state } = board;
  const [adjudicator] = agentsWith(state, 'adjudicator');
  if (!adjudicator) throw new Error('A council has no adjudicator');
  const basis = [
    ...agentsWith(state, 'responder').map((agent) => currentAnswer(state, agent.id)),
    ...state.tasks.filter((task) => task.kind === 'work' || task.kind === 'lead'),
  ];
  if (basis.some((task) => task?.cut)) board.limitation(CUT_BASIS, false);
  for (const task of state.tasks) {
    const missing = hasResult(task) && !wasMadeUpFor(state, task) ? missingPart(task) : null;
    if (missing) board.limitation(`"${task.title}" is not complete: ${missing}`, false);
  }
  const first = board.task({
    key: 'decide',
    agentId: adjudicator.id,
    kind: 'decide',
    stage: 'decide',
    title: 'Write the final answer',
  });
  if (!isTaskFinished(first)) return 'waiting';
  let final = first;
  if (!hasResult(first)) {
    let second = board.byKey('decide:replacement');
    if (!second && first.status === 'failed') {
      const replacement = board.env.replacementFor(state, adjudicator);
      if (replacement) {
        adjudicator.replacedModel = adjudicator.model;
        adjudicator.model = replacement;
        second = board.task({
          key: 'decide:replacement',
          agentId: adjudicator.id,
          kind: 'decide',
          stage: 'decide',
          round: 1,
          title: 'Write the final answer',
        });
      }
    }
    if (second && !isTaskFinished(second)) return 'waiting';
    if (second) final = second;
  }
  if (hasResult(final)) {
    if (state.answer === null) takeDecision(board, final);
    return { next: 'verify' };
  }
  const best = bestAnswer(board);
  if (!best) return { kind: 'end', outcome: 'failed' };
  state.answer = best;
  board.limitation(
    'No model could write the final decision, so this is the best rated single answer.',
    true,
  );
  return { next: 'done' };
}

/** The answer the critics rated highest, for when nobody can decide. */
function bestAnswer(board: Board): string | null {
  const { state } = board;
  const scored = agentsWith(state, 'responder').flatMap((agent) => {
    const answer = currentAnswer(state, agent.id);
    if (!answer) return [];
    const scores = board
      .tasks('review')
      .flatMap((task) => (task.structured as ReviewReply | null)?.answers ?? [])
      .filter((entry) => entry.label === agent.answerLabel && typeof entry.score === 'number')
      .map((entry) => entry.score ?? 0);
    const mean =
      scores.length > 0 ? scores.reduce((sum, score) => sum + score, 0) / scores.length : 0;
    return [{ mean, output: answer.output }];
  });
  return scored.sort((left, right) => right.mean - left.mean)[0]?.output ?? null;
}

function verifyStage(board: Board): StageResult {
  const { state } = board;
  const decision = [...board.tasks('decide'), ...board.tasks('correct')].filter(hasResult).at(-1);
  if (!decision) return { next: 'done' };
  const corrected = decision.kind === 'correct';
  if (corrected && state.answer !== decision.output) {
    state.answer = decision.output;
    if (decision.cut) board.limitation(CUT_ANSWER, true);
    if (!decision.structured) board.limitation(NO_REPORT, false);
  }
  const own = runDeterministicChecks(state, decision.structured as DecisionReply | null);

  const verifiers = active(agentsWith(state, 'verifier'));
  // A corrected answer keeps the fact checkers' findings that did not fail; it is not checked twice.
  const tasks = state.wrapUp
    ? board.tasks('verify')
    : verifiers.map((agent) =>
        board.task({
          key: `verify:${agent.key}`,
          agentId: agent.id,
          kind: 'verify',
          stage: 'verify',
          title: 'Check the final answer',
        }),
      );
  if (!allFinished(tasks)) return 'waiting';
  const checksOf = (task: CouncilTaskState) => {
    const reply = task.structured as VerificationReply | null;
    if (!hasResult(task) || !reply) return [];
    const method = task.toolsUsed.length > 0 ? ('tool' as const) : ('model' as const);
    return reply.checks.map((check) => ({
      claim: check.claim,
      method,
      // Without a source or a run, a model's word confirms nothing.
      result:
        method === 'model' && check.result === 'passed' ? ('not_checked' as const) : check.result,
      detail:
        method === 'model' && check.result === 'passed'
          ? 'Another model agreed, which is not proof.'
          : check.detail,
    }));
  };
  const found = tasks.flatMap(checksOf);
  if (tasks.some((task) => task.status === 'failed') && !tasks.some(hasResult)) {
    board.limitation('The fact check could not be made.', true);
  }

  if (!corrected) {
    state.checks = [...own, ...found];
    const failed = state.checks.filter((check) => check.result === 'failed');
    if (failed.length === 0) return { next: 'done' };
    const fix = board.task({
      key: 'correct',
      agentId: decision.agentId,
      kind: 'correct',
      stage: 'verify',
      round: 1,
      title: 'Correct the final answer',
    });
    if (!isTaskFinished(fix)) return 'waiting';
    if (hasResult(fix)) return verifyStage(board);
    board.limitation(
      `${failed.length === 1 ? 'One check' : `${failed.length} checks`} did not hold and the answer was not corrected.`,
      true,
    );
    return { next: 'done' };
  }

  // A fact check that was missing and made up for later has read the corrected answer.
  const readCorrected = (task: CouncilTaskState) =>
    (task.completedAt ?? 0) > (decision.completedAt ?? 0);
  const failedNow = tasks
    .filter(readCorrected)
    .flatMap(checksOf)
    .filter((check) => check.result === 'failed');
  const failedBefore = found.filter(
    (check) => check.result === 'failed' && !failedNow.some((entry) => entry.claim === check.claim),
  );
  const [first] = board.tasks('decide').filter(hasResult);
  const sumsBefore = first
    ? runDeterministicChecks(
        { ...state, answer: first.output },
        first.structured as DecisionReply | null,
      ).filter((check) => check.method === 'calculation' && check.result === 'failed')
    : [];
  state.checks = [
    ...own,
    ...sumsBefore
      .filter((check) => !own.some((entry) => entry.claim === check.claim))
      .map((check) => ({
        ...check,
        result: 'not_checked' as const,
        detail: `${check.detail}. The answer was corrected afterwards.`,
      })),
    ...found.filter((check) => check.result !== 'failed'),
    ...failedNow,
    ...failedBefore.map((check) => ({
      ...check,
      result: 'not_checked' as const,
      detail: `${check.detail} The answer was corrected afterwards and not checked again on this point.`,
    })),
  ];
  const still = state.checks.filter((check) => check.result === 'failed');
  if (still.length > 0) {
    board.limitation(
      `${still.length === 1 ? 'One check' : `${still.length} checks`} still did not hold after a correction.`,
      true,
    );
  }
  return { next: 'done' };
}

/** Whether a later try of the same work delivered what this one did not. */
export function wasMadeUpFor(state: CouncilState, task: CouncilTaskState): boolean {
  return state.tasks.some(
    (other) =>
      (other.key.startsWith(`${task.key}:again`) || other.key.startsWith(`${task.key}:r`)) &&
      hasResult(other),
  );
}

/** What the person is told of a task that delivered nothing, or null where its stage said so. */
function lossOf(state: CouncilState, task: CouncilTaskState): string | null {
  switch (task.kind) {
    case 'work':
    case 'lead':
      return wasMadeUpFor(state, task) ? null : unfinished(task);
    case 'challenge':
      return 'A second architect could not examine the plan.';
    case 'finalize_plan':
      return 'The plan was not changed after objections.';
    case 'replan':
      return 'The architect could not adjust the plan to what came up.';
    case 'revise':
      return 'An answer was not corrected after an objection.';
    case 'follow_up':
      return 'A message you sent was not worked through.';
    case 'verify':
      return state.tasks.some((other) => other.kind === 'verify' && hasResult(other))
        ? 'One of the fact checkers could not check the answer.'
        : null;
    default:
      return null;
  }
}

/** Says what the council set out to do and did not get, so a gap is never taken for a finish. */
function nameLosses(board: Board): void {
  const { state } = board;
  const without = state.tasks.flatMap((task) => {
    const withheld = hasResult(task) && !wasMadeUpFor(state, task) ? withheldFrom(task) : null;
    return withheld ? [`"${task.title}" could not ${withheld}`] : [];
  });
  if (without.length > 0) {
    board.limitation(
      `${[...new Set(without)].join('; ')}. Nobody is asked for permission while a council works, so a tool can be left out because of your settings, private material in the chat or Lockdown mode.`,
      false,
    );
  }
  for (const task of state.tasks) {
    const lost =
      task.status === 'failed' ||
      (task.status === 'skipped' && task.note === NOT_DELIVERED_NOTE && task.stage === 'work');
    const text = lost ? lossOf(state, task) : null;
    if (text) board.limitation(text, true);
    else if (task.status === 'cancelled' && task.stage === 'work' && task.note === STOPPED_NOTE) {
      board.limitation(`"${task.title}" was left out because you stopped its agent.`, false);
    }
  }
  if (!state.wrapUp) return;
  const skipped = [
    ...(hasOpenObjections(state) ? ['correcting answers the critics objected to'] : []),
    ...(active(agentsWith(state, 'verifier')).length > 0 && !board.tasks('verify').some(hasResult)
      ? ['the fact check']
      : []),
  ];
  if (skipped.length > 0) {
    board.limitation(`Left out to decide sooner: ${skipped.join(' and ')}.`, false);
  }
}

/** Whether critics raised something that matters and its author never answered it. */
function hasOpenObjections(state: CouncilState): boolean {
  const reviewed = state.tasks.filter((task) => task.kind === 'review' && hasResult(task));
  if (reviewed.length === 0) return false;
  const round = Math.max(...reviewed.map((task) => task.round));
  return authorsObjectedTo(state, round).some(
    (agent) =>
      !state.tasks.some(
        (task) =>
          task.kind === 'revise' &&
          task.round === round + 1 &&
          task.agentId === agent.id &&
          hasResult(task),
      ),
  );
}

function endOutcome(board: Board): CouncilOutcome {
  if (!board.state.answer) return 'failed';
  nameLosses(board);
  return board.state.limitations.some((entry) => entry.material) ? 'partial' : 'completed';
}

const WRAP_UP_TEXT: Readonly<Record<CouncilWrapUp, string>> = {
  person: 'You asked the council to finish early.',
  spend_limit: 'The council reached the limit you set, so it decided with what it had.',
  usage_limit: 'Your usage ran out, so the council decided with what it had.',
  time_limit: 'The council reached its time limit, so it decided with what it had.',
  token_limit: 'The council reached its token limit, so it decided with what it had.',
};

function applyLimits(board: Board): void {
  const { state, env } = board;
  const running = state.workingSince === null ? 0 : Math.max(0, env.now - state.workingSince);
  const input = state.tasks.reduce((total, task) => total + task.inputTokens, 0);
  const output = state.tasks.reduce((total, task) => total + task.outputTokens, 0);
  const { limits } = state.config;
  if (!state.wrapUp && BEFORE_DECISION.has(state.stage)) {
    if (state.activeMs + running >= limits.maxMinutes * 60_000) state.wrapUp = 'time_limit';
    else if (
      (limits.maxInputTokens !== null && input >= limits.maxInputTokens) ||
      (limits.maxOutputTokens !== null && output >= limits.maxOutputTokens)
    ) {
      state.wrapUp = 'token_limit';
    }
  }
  if (state.wrapUp) board.limitation(WRAP_UP_TEXT[state.wrapUp], state.wrapUp !== 'person');
}

/**
 * What a council that was told to decide lets go of: everything that has not
 * started, except what the decision cannot do without. An agent the person had
 * paused gives way when the person asks for the end.
 */
function letGo(board: Board): void {
  const { state } = board;
  const waiting = state.tasks.filter(
    (task) => !isTaskFinished(task) && task.status !== 'in_progress',
  );
  const answered = agentsWith(state, 'responder').some((agent) => currentAnswer(state, agent.id));
  const answering = state.tasks.some(
    (task) => task.kind === 'respond' && task.status === 'in_progress',
  );
  const needed = waiting.filter(
    (task) =>
      task.kind === 'decide' ||
      task.kind === 'correct' ||
      (task.kind === 'respond' && !answered && !answering),
  );
  leaveOut(
    board,
    waiting.filter((task) => !needed.includes(task)),
  );
  const paused = needed.filter((task) => board.agent(task.agentId).control === 'paused');
  if (paused.length === 0 || state.wrapUp !== 'person') return;
  if (paused.length < needed.length) leaveOut(board, paused);
  else for (const task of paused.slice(0, 1)) board.agent(task.agentId).control = 'active';
}

function applyControls(board: Board): void {
  for (const task of board.state.tasks) {
    if (isTaskFinished(task) || task.status === 'in_progress') continue;
    if (board.agent(task.agentId).control === 'cancelled') {
      board.finish(task, 'cancelled', STOPPED_NOTE);
    }
  }
}

const LATE_MESSAGE =
  'A message you sent came while the final answer was being written, so it was not used.';

/**
 * Sees to it that what the person writes is read. Everyone who works after a
 * message has it in their prompt, and whoever decides reads all of them. An agent
 * that has no turn left gets one of its own while that can still change something.
 */
function applyPersonMessages(board: Board): void {
  const { state } = board;
  const deciding = state.tasks.some(
    (task) => task.kind === 'decide' && (task.status === 'in_progress' || hasResult(task)),
  );
  for (const message of state.messages) {
    if (message.author !== 'person' || message.handled) continue;
    if (deciding) {
      message.handled = true;
      board.limitation(LATE_MESSAGE, false);
      continue;
    }
    if (isDirection(board, message)) {
      const replans = board.tasks('replan');
      const asked = replans.find((task) => replanScope(task).messages.includes(message.id));
      if (asked && !isTaskFinished(asked)) continue;
      const adjusts = state.stage === 'work' && !state.wrapUp;
      const planning = state.stage === 'plan' || state.stage === 'challenge';
      // Before the work starts the plan is written with it; after, everyone reads it with the request.
      const started = board.byKey('plan');
      if (planning && started && !['pending', 'assigned'].includes(started.status)) continue;
      if (!adjusts || replans.length >= MAX_REPLANS) message.handled = true;
      continue;
    }
    const agent = agentById(state, message.toAgentId);
    if (!agent) {
      message.handled = true;
      continue;
    }
    const own = state.tasks.filter((task) => task.agentId === agent.id);
    if (own.some((task) => task.status === 'in_progress')) continue;
    message.handled = true;
    const upcoming = own.some((task) => task.status === 'pending' || task.status === 'assigned');
    if (upcoming || !own.some(hasResult) || !BEFORE_DECISION.has(state.stage) || state.wrapUp) {
      continue;
    }
    if (agent.control === 'cancelled') continue;
    if (agent.function !== 'responder' && agent.function !== 'specialist') continue;
    board.task({
      key: `follow_up:${message.id}`,
      agentId: agent.id,
      kind: 'follow_up',
      stage: state.stage,
      round: state.round,
      title: 'Work through your message',
      team: agent.team,
    });
  }
}

const STAGES: Readonly<Record<Exclude<CouncilStage, 'done'>, (board: Board) => StageResult>> = {
  plan: planStage,
  challenge: challengeStage,
  work: workStage,
  respond: respondStage,
  review: reviewStage,
  revise: reviseStage,
  decide: decideStage,
  verify: verifyStage,
};

function runnable(board: Board): CouncilTaskState[] {
  const { state } = board;
  // What the architect is asked to change is not started before it has decided.
  const replanning = board.tasks('replan').some((task) => !isTaskFinished(task));
  return state.tasks.filter((task) => {
    if (task.status !== 'pending' && task.status !== 'assigned') return false;
    if (replanning && task.stage === 'work' && task.kind !== 'replan') return false;
    if (board.agent(task.agentId).control !== 'active') return false;
    return task.dependsOn.every((id) => {
      const needed = state.tasks.find((entry) => entry.id === id);
      return !needed || isTaskFinished(needed);
    });
  });
}

/** What the final decision still needs, so nothing before it can use that up. */
function reserveForDecision(board: Board): number {
  const { state, env } = board;
  if (!BEFORE_DECISION.has(state.stage)) return 0;
  const [adjudicator] = agentsWith(state, 'adjudicator');
  if (!adjudicator) return 0;
  // Priced on the answers it will read, at their full length, since most are not written yet.
  const template = board.byKey('plan');
  if (!template) return 0;
  const imagined: CouncilTaskState = { ...template, agentId: adjudicator.id, kind: 'decide' };
  return env.pricing.minimum(state, imagined);
}

type Funding = { kind: 'funded'; tasks: CouncilTaskState[] } | CouncilStep | 'changed';

/** The person’s limit has room, and the part one agent may use of it has none. */
export const AGENT_SHARE_SPENT =
  'An agent used its share of the limit. Raise the limit to go on, or finish with what is there.';
export const AGENT_SHARE_TOO_SMALL =
  'The share of the limit one agent may use is too small for the next step. Raise the limit to go on, or finish with what is there.';

/** Sets what each task may use, so that everything started together fits the council's limit. */
function fund(board: Board, tasks: CouncilTaskState[]): Funding {
  const { state, env } = board;
  const { limits } = state.config;
  // A call that is running may still use all it was given, whatever its hold says now.
  const promised = state.tasks
    .filter((task) => task.status === 'in_progress' && !tasks.includes(task))
    .reduce((total, task) => total + Math.max(task.heldMicrousd, task.allowanceMicrousd ?? 0), 0);
  const free = state.spendLimitMicrousd - spentMicrousd(state) - promised;
  let left = free - reserveForDecision(board);
  const funded: CouncilTaskState[] = [];
  const short: CouncilTaskState[] = [];
  let shares = 0;
  let used = 0;
  const minimums = new Map(tasks.map((task) => [task.id, env.pricing.minimum(state, task)]));
  let needed = [...minimums.values()].reduce((total, value) => total + value, 0);

  for (const task of tasks) {
    const minimum = minimums.get(task.id) ?? 0;
    needed -= minimum;
    const agentSpent = state.tasks
      .filter((entry) => entry.agentId === task.agentId)
      .reduce((total, entry) => total + entry.chargeMicrousd, 0);
    const agentLeft =
      limits.agentSharePercent === null
        ? Number.POSITIVE_INFINITY
        : (state.spendLimitMicrousd * limits.agentSharePercent) / 100 - agentSpent;
    // What the others still need stays free for them.
    const available = Math.min(left - Math.max(0, needed), agentLeft);
    if (available < minimum) {
      if (agentLeft < minimum && left - Math.max(0, needed) >= minimum) {
        shares += 1;
        if (agentSpent > 0) used += 1;
      }
      short.push(task);
      continue;
    }
    const allowance = Math.floor(Math.min(available, env.pricing.ceiling(state, task)));
    task.allowanceMicrousd = Math.max(1, allowance);
    left -= task.allowanceMicrousd;
    funded.push(task);
  }
  if (funded.length > 0) return { kind: 'funded', tasks: funded };

  const optional = short.filter((task) => OPTIONAL_KINDS.has(task.kind));
  // Going on was asked for to have what was left out, so it is not left out again unasked.
  if (optional.length > 0 && (state.wrapUp || state.continuedFromRunId === null)) {
    for (const task of optional) {
      board.finish(task, 'skipped', 'Left out to stay inside the limit.');
      const label = OPTIONAL_LABEL[task.kind] ?? 'Some work was left out';
      board.limitation(`${label}, to stay inside the limit.`, task.kind !== 'verify');
    }
    return 'changed';
  }
  if (state.wrapUp) {
    for (const task of short) board.finish(task, 'skipped', 'Left out to stay inside the limit.');
    return 'changed';
  }
  return {
    kind: 'hold',
    reason: 'spend_limit',
    message:
      shares === short.length
        ? used > 0
          ? AGENT_SHARE_SPENT
          : AGENT_SHARE_TOO_SMALL
        : 'The council reached its limit. Raise it to go on, or finish with what is there.',
  };
}

function nextOf(board: Board): CouncilStep {
  const { state, env } = board;
  for (let turn = 0; turn < MAX_TURNS; turn += 1) {
    if (state.cancelRequested) {
      // A call that hears of the stop ends its own hold within seconds. One that went away does not
      // hear it, and is over when its lease is.
      const until = Math.max(
        0,
        ...state.tasks
          .filter((task) => task.status === 'in_progress')
          .map((task) => (task.leaseExpiresAt ?? 0) - env.now),
      );
      if (until <= 0) return { kind: 'end', outcome: 'cancelled' };
      return { kind: 'wait', ms: Math.min(LEASE_RECHECK_MS, Math.max(MIN_WAIT_MS, until)) };
    }
    applyControls(board);
    applyPersonMessages(board);
    applyLimits(board);

    if (state.stage === 'done') return { kind: 'end', outcome: endOutcome(board) };
    const result = STAGES[state.stage](board);
    if (result !== 'waiting' && 'kind' in result) return result;
    if (state.wrapUp) letGo(board);

    // Every task of a stage ends before the next begins, follow-ups to the person included.
    const open = state.tasks.filter((task) => !isTaskFinished(task) && task.status !== 'blocked');
    if (result !== 'waiting' && open.length === 0) {
      state.stage = result.next;
      state.round = result.round ?? state.round;
      continue;
    }

    if (state.pauseRequested) {
      const working = open.some((task) => task.status === 'in_progress');
      if (!working) {
        return { kind: 'hold', reason: 'person', message: 'You paused the council.' };
      }
    }

    const running = open.filter((task) => task.status === 'in_progress');
    const lost = running.filter((task) => (task.leaseExpiresAt ?? 0) <= env.now);
    // A task whose process went away is picked up again: what it finished paying for is kept.
    if (lost.length > 0) return { kind: 'run', taskIds: lost.map((task) => task.id) };

    const ready = runnable(board);
    const due = ready.filter((task) => (task.notBefore ?? 0) <= env.now);
    if (due.length > 0 && !state.pauseRequested) {
      const room = Math.max(0, state.config.limits.maxParallel - running.length);
      const wave = due.slice(0, room);
      if (wave.length > 0) {
        const funding = fund(board, wave);
        if (funding === 'changed') continue;
        if (funding.kind !== 'funded') return funding;
        for (const task of funding.tasks) task.status = 'assigned';
        return { kind: 'run', taskIds: funding.tasks.map((task) => task.id) };
      }
    }
    if (running.length > 0) {
      const until = Math.min(...running.map((task) => (task.leaseExpiresAt ?? env.now) - env.now));
      return { kind: 'wait', ms: Math.min(LEASE_RECHECK_MS, Math.max(MIN_WAIT_MS, until)) };
    }
    const later = ready.filter((task) => (task.notBefore ?? 0) > env.now);
    if (later.length > 0) {
      const until = Math.min(...later.map((task) => (task.notBefore ?? env.now) - env.now));
      return { kind: 'wait', ms: Math.max(MIN_WAIT_MS, until) };
    }
    const pausedAgents = open.filter((task) => board.agent(task.agentId).control === 'paused');
    if (pausedAgents.length > 0) {
      return {
        kind: 'hold',
        reason: 'agent_paused',
        message: 'The council is waiting for an agent you paused.',
      };
    }
    // Only work that waits for something that never comes is left. It is let go, not waited for.
    for (const task of open) board.finish(task, 'skipped', NOT_DELIVERED_NOTE);
  }
  throw new Error('A council did not settle on a next step');
}

export function planCouncil(state: CouncilState, env: CouncilPlannerEnv): CouncilMove {
  const board = new Board(state, env);
  const step = nextOf(board);
  return { state: board.state, step };
}

/** The room a call gets when its cost has to be known before its prompt can be. */
export function expectedAnswerTokens(kind: CouncilTaskKind): number {
  return answerTokensFor(kind);
}

export type { CouncilLimitation };
