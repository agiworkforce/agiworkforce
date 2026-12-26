import 'server-only';

import { randomUUID } from 'node:crypto';

import {
  CouncilConfigSchema,
  CouncilSourceSchema,
  type CouncilConfig,
  type CouncilHoldReason,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { isWorkspaceReasoningEffort } from '@agiworkforce/types';
import { z } from 'zod';

import type {
  CouncilAgentState,
  CouncilLimitation,
  CouncilMessageState,
  CouncilState,
  CouncilTaskState,
} from './state';

/** The one place that reads and writes a council's tables. */

export interface CouncilOwner {
  userId: string;
  organizationId: string | null;
}

export interface CouncilKey extends CouncilOwner {
  runId: string;
}

type Row = Record<string, unknown>;

function time(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const at = value instanceof Date ? value.getTime() : Date.parse(String(value));
  return Number.isFinite(at) ? at : null;
}

function amount(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

const Sources = z.array(CouncilSourceSchema).catch([]);

function agentOf(row: Row): CouncilAgentState {
  return {
    id: String(row['id']),
    key: String(row['agent_key']),
    seatId: textOrNull(row['seat_id']),
    position: amount(row['position']),
    function: row['function'] as CouncilAgentState['function'],
    role: String(row['role']),
    name: String(row['name']),
    instructions: String(row['instructions']),
    responsibility: String(row['responsibility']),
    model: String(row['model']),
    replacedModel: textOrNull(row['replaced_model']),
    effort: textOrNull(row['effort']),
    answerLabel: textOrNull(row['answer_label']),
    team: textOrNull(row['team']),
    isLead: row['is_lead'] === true,
    parentId: textOrNull(row['parent_id']),
    depth: amount(row['depth']),
    control: row['control'] as CouncilAgentState['control'],
  };
}

function taskOf(row: Row): CouncilTaskState {
  return {
    id: String(row['id']),
    agentId: String(row['agent_id']),
    key: String(row['task_key']),
    kind: row['kind'] as CouncilTaskState['kind'],
    stage: row['stage'] as CouncilTaskState['stage'],
    round: amount(row['round']),
    title: String(row['title']),
    assignment: String(row['assignment']),
    team: textOrNull(row['team']),
    status: row['status'] as CouncilTaskState['status'],
    attempt: amount(row['attempt']),
    tries: amount(row['tries']),
    dependsOn: Array.isArray(row['depends_on']) ? row['depends_on'].map(String) : [],
    notBefore: time(row['not_before']),
    allowanceMicrousd:
      row['allowance_microusd'] === null ? null : amount(row['allowance_microusd']),
    leaseExpiresAt: time(row['lease_expires_at']),
    output: String(row['output'] ?? ''),
    structured: row['structured'] ?? null,
    cut: row['cut'] === true,
    sources: Sources.parse(row['sources']),
    note: textOrNull(row['note']),
    reusedFrom: textOrNull(row['reused_from']),
    toolsUsed: Array.isArray(row['tools_used']) ? row['tools_used'].map(String) : [],
    inputTokens: amount(row['input_tokens']),
    outputTokens: amount(row['output_tokens']),
    cachedInputTokens: amount(row['cached_input_tokens']),
    heldMicrousd: amount(row['held_microusd']),
    chargeMicrousd: amount(row['charge_microusd']),
    creditMicrousd: amount(row['credit_microusd']),
    billingState: row['billing_state'] as CouncilTaskState['billingState'],
    createdAt: time(row['created_at']) ?? 0,
    startedAt: time(row['started_at']),
    completedAt: time(row['completed_at']),
  };
}

function messageOf(row: Row): CouncilMessageState {
  return {
    id: String(row['id']),
    kind: row['kind'] as CouncilMessageState['kind'],
    author: row['author'] as CouncilMessageState['author'],
    fromAgentId: textOrNull(row['from_agent_id']),
    toAgentId: textOrNull(row['to_agent_id']),
    team: textOrNull(row['team']),
    taskId: textOrNull(row['task_id']),
    body: String(row['body']),
    handled: row['handled_at'] !== null,
    createdAt: time(row['created_at']) ?? 0,
  };
}

const LOAD_COUNCIL = `
  select council.*, run.state as run_state, run.conversation_id, run.organization_id,
         run.cancellation_requested_at, run.pause_requested_at
    from public.councils council
    join public.cloud_agent_runs run on run.id = council.run_id and run.user_id = council.user_id
   where council.run_id = $1 and council.user_id = $2
     and run.organization_id is not distinct from $3::uuid`;

/** The whole council, or null when this person has none by that id in this workspace. */
export async function loadCouncil(
  db: DatabaseAdapter,
  key: CouncilKey,
  options: { lock?: boolean } = {},
): Promise<CouncilState | null> {
  if (options.lock) {
    // In a statement of its own: one that waits for the lock reads the council as it is after
    // the wait, and everything beside it as it was before.
    await db.query(
      `select run_id from public.councils where run_id = $1 and user_id = $2 for update`,
      [key.runId, key.userId],
    );
  }
  const [row] = await db.query<Row>(LOAD_COUNCIL, [key.runId, key.userId, key.organizationId]);
  if (!row) return null;
  const owned = [key.runId, key.userId];
  const agents = await db.query<Row>(
    `select * from public.council_agents
      where run_id = $1 and user_id = $2 order by position`,
    owned,
  );
  const tasks = await db.query<Row>(
    `select * from public.council_tasks
      where run_id = $1 and user_id = $2 order by created_at, round, task_key`,
    owned,
  );
  const messages = await db.query<Row>(
    `select * from public.council_messages
      where run_id = $1 and user_id = $2 order by created_at, id`,
    owned,
  );
  return {
    runId: key.runId,
    userId: key.userId,
    organizationId: textOrNull(row['organization_id']),
    conversationId: textOrNull(row['conversation_id']),
    runState: row['run_state'] as CouncilState['runState'],
    cancelRequested: row['cancellation_requested_at'] !== null,
    pauseRequested: row['pause_requested_at'] !== null,
    launchId: String(row['launch_id']),
    driven: row['driven_launch_id'] === row['launch_id'],
    userMessageId: textOrNull(row['user_message_id']),
    assistantMessageId: textOrNull(row['assistant_message_id']),
    continuedFromRunId: textOrNull(row['continued_from_run_id']),
    objective: String(row['objective']),
    instructionsText: String(row['instructions_text']),
    contextText: String(row['context_text']),
    maxEffort: isWorkspaceReasoningEffort(row['max_effort']) ? row['max_effort'] : null,
    config: CouncilConfigSchema.parse(row['config']),
    plan: (row['plan'] as CouncilState['plan']) ?? null,
    estimate: row['estimate'] ?? null,
    stage: row['stage'] as CouncilState['stage'],
    round: amount(row['round']),
    revision: amount(row['revision']),
    holdReason: row['hold_reason'] as CouncilState['holdReason'],
    holdMessage: textOrNull(row['hold_message']),
    wrapUp: row['wrap_up'] as CouncilState['wrapUp'],
    planApproved: row['plan_approved_at'] !== null,
    funding: row['funding'] === 'credits' ? 'credits' : 'plan',
    spendLimitMicrousd: amount(row['spend_limit_microusd']),
    activeMs: amount(row['active_ms']),
    workingSince: time(row['working_since']),
    disagreements: (row['disagreements'] as CouncilState['disagreements']) ?? [],
    checks: (row['checks'] as CouncilState['checks']) ?? [],
    limitations: (row['limitations'] as CouncilState['limitations']) ?? [],
    answer: textOrNull(row['answer']),
    outcome: row['outcome'] as CouncilState['outcome'],
    closed: row['closed_at'] !== null,
    createdAt: time(row['created_at']) ?? 0,
    agents: agents.map(agentOf),
    tasks: tasks.map(taskOf),
    messages: messages.map(messageOf),
  };
}

/** How long the step that ended a council has to tell the chat before a reader does it. */
const CLOSING_SECONDS = 60;

export async function readCouncilRevision(
  db: DatabaseAdapter,
  key: CouncilKey,
): Promise<{
  revision: number;
  /** Whether it ended in a way nobody has told the chat about, and nobody is about to. */
  untold: boolean;
} | null> {
  const [row] = await db.query<Row>(
    `select council.revision,
            council.closed_at is null
              and (run.completed_at is not null
                   or (council.outcome is not null
                       and council.updated_at < now() - make_interval(secs => $4))) as untold
       from public.councils council
       join public.cloud_agent_runs run on run.id = council.run_id and run.user_id = council.user_id
      where council.run_id = $1 and council.user_id = $2
        and run.organization_id is not distinct from $3::uuid`,
    [key.runId, key.userId, key.organizationId, CLOSING_SECONDS],
  );
  return row ? { revision: amount(row['revision']), untold: row['untold'] === true } : null;
}

export interface NewCouncil {
  runId: string;
  userId: string;
  userMessageId: string | null;
  assistantMessageId: string | null;
  continuedFromRunId?: string | null;
  objective: string;
  instructionsText: string;
  contextText: string;
  maxEffort: CouncilState['maxEffort'];
  config: CouncilConfig;
  estimate: unknown;
  funding: 'plan' | 'credits';
  spendLimitMicrousd: number;
  agents: CouncilAgentState[];
  /** What a council that goes on from another one keeps of it. */
  planApproved?: boolean;
  limitations?: readonly CouncilLimitation[];
}

/** Writes a council beside the run it belongs to. False when that run already has one. */
export async function insertCouncil(tx: DatabaseAdapter, council: NewCouncil): Promise<boolean> {
  const inserted = await tx.query<{ run_id: string }>(
    `insert into public.councils (
       run_id, user_id, launch_id, user_message_id, assistant_message_id, continued_from_run_id,
       objective, context_text, config, estimate, funding, spend_limit_microusd, working_since,
       plan_approved_at, limitations, instructions_text, max_effort
     ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11, $12, now(),
               case when $13 then now() end, $14::jsonb, $15, $16)
     on conflict (run_id) do nothing
     returning run_id`,
    [
      council.runId,
      council.userId,
      randomUUID(),
      council.userMessageId,
      council.assistantMessageId,
      council.continuedFromRunId ?? null,
      council.objective,
      council.contextText,
      JSON.stringify(council.config),
      council.estimate === null ? null : JSON.stringify(council.estimate),
      council.funding,
      council.spendLimitMicrousd,
      council.planApproved ?? false,
      JSON.stringify(council.limitations ?? []),
      council.instructionsText,
      council.maxEffort,
    ],
  );
  if (inserted.length === 0) return false;
  for (const agent of council.agents) await insertAgent(tx, council, agent);
  return true;
}

async function insertAgent(
  tx: DatabaseAdapter,
  owner: { runId: string; userId: string },
  agent: CouncilAgentState,
): Promise<void> {
  await tx.execute(
    `insert into public.council_agents (
       id, run_id, user_id, agent_key, seat_id, position, function, role, name, instructions,
       responsibility, model, replaced_model, effort, answer_label, team, is_lead, parent_id, depth,
       control
     ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)`,
    [
      agent.id,
      owner.runId,
      owner.userId,
      agent.key,
      agent.seatId,
      agent.position,
      agent.function,
      agent.role,
      agent.name,
      agent.instructions,
      agent.responsibility,
      agent.model,
      agent.replacedModel,
      agent.effort,
      agent.answerLabel,
      agent.team,
      agent.isLead,
      agent.parentId,
      agent.depth,
      agent.control,
    ],
  );
}

export async function insertTask(
  tx: DatabaseAdapter,
  owner: { runId: string; userId: string },
  task: CouncilTaskState,
): Promise<void> {
  await tx.execute(
    `insert into public.council_tasks (
       id, run_id, user_id, agent_id, task_key, kind, stage, round, title, assignment, team, status,
       attempt, depends_on, allowance_microusd, output, structured, sources, note, reused_from,
       tools_used, input_tokens, output_tokens, cached_input_tokens, charge_microusd,
       credit_microusd, billing_state, created_at, started_at, completed_at, cut
     ) values (
       $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::uuid[], $15, $16, $17::jsonb,
       $18::jsonb, $19, $20, $21::text[], $22, $23, $24, $25, $26, $27,
       to_timestamp($28::double precision / 1000), to_timestamp($29::double precision / 1000),
       to_timestamp($30::double precision / 1000), $31
     )`,
    [
      task.id,
      owner.runId,
      owner.userId,
      task.agentId,
      task.key,
      task.kind,
      task.stage,
      task.round,
      task.title,
      task.assignment,
      task.team,
      task.status,
      task.attempt,
      task.dependsOn,
      task.allowanceMicrousd,
      task.output,
      task.structured === null ? null : JSON.stringify(task.structured),
      JSON.stringify(task.sources),
      task.note,
      task.reusedFrom,
      task.toolsUsed,
      task.inputTokens,
      task.outputTokens,
      task.cachedInputTokens,
      task.chargeMicrousd,
      task.creditMicrousd,
      task.billingState,
      task.createdAt,
      task.startedAt,
      task.completedAt,
      task.cut,
    ],
  );
}

function same(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

/**
 * Writes what a planning step changed, under the lock its reader holds. What a
 * running call writes (its text, its charge, its lease) is never touched here.
 */
export async function saveCouncilMove(
  tx: DatabaseAdapter,
  before: CouncilState,
  after: CouncilState,
): Promise<boolean> {
  const owner = [after.runId, after.userId];
  let changed = false;

  const agentsBefore = new Map(before.agents.map((agent) => [agent.id, agent]));
  for (const agent of after.agents) {
    const known = agentsBefore.get(agent.id);
    if (!known) await insertAgent(tx, after, agent);
    else if (!same(known, agent)) {
      await tx.execute(
        `update public.council_agents
            set responsibility = $4, model = $5, replaced_model = $6, answer_label = $7, team = $8,
                is_lead = $9, control = $10
          where id = $3 and run_id = $1 and user_id = $2`,
        [
          ...owner,
          agent.id,
          agent.responsibility,
          agent.model,
          agent.replacedModel,
          agent.answerLabel,
          agent.team,
          agent.isLead,
          agent.control,
        ],
      );
    } else continue;
    changed = true;
  }

  const tasksBefore = new Map(before.tasks.map((task) => [task.id, task]));
  for (const task of after.tasks) {
    const known = tasksBefore.get(task.id);
    if (!known) await insertTask(tx, after, task);
    else if (!same(known, task)) {
      await tx.execute(
        `update public.council_tasks
            set status = $4, note = $5, depends_on = $6::uuid[], allowance_microusd = $7,
                structured = $8::jsonb, completed_at = to_timestamp($9::double precision / 1000)
          where id = $3 and run_id = $1 and user_id = $2`,
        [
          ...owner,
          task.id,
          task.status,
          task.note,
          task.dependsOn,
          task.allowanceMicrousd,
          task.structured === null ? null : JSON.stringify(task.structured),
          task.completedAt,
        ],
      );
    } else continue;
    changed = true;
  }

  const messagesBefore = new Map(before.messages.map((message) => [message.id, message]));
  for (const message of after.messages) {
    const known = messagesBefore.get(message.id);
    if (!known) await insertMessage(tx, after, message);
    else if (known.handled !== message.handled) {
      await tx.execute(
        `update public.council_messages set handled_at = now()
          where id = $3 and run_id = $1 and user_id = $2`,
        [...owner, message.id],
      );
    } else continue;
    changed = true;
  }

  const councilChanged = !same(councilFields(before), councilFields(after));
  if (!changed && !councilChanged && before.driven) return false;
  await tx.execute(
    `update public.councils
        set revision = revision + 1, plan = $3::jsonb, stage = $4, round = $5, wrap_up = $6,
            disagreements = $7::jsonb, checks = $8::jsonb, limitations = $9::jsonb, answer = $10,
            outcome = $11, hold_reason = $12, hold_message = $13, active_ms = $14,
            working_since = to_timestamp($15::double precision / 1000), driven_launch_id = launch_id
      where run_id = $1 and user_id = $2`,
    [
      ...owner,
      after.plan === null ? null : JSON.stringify(after.plan),
      after.stage,
      after.round,
      after.wrapUp,
      JSON.stringify(after.disagreements),
      JSON.stringify(after.checks),
      JSON.stringify(after.limitations),
      after.answer,
      after.outcome,
      after.holdReason,
      after.holdMessage,
      Math.round(after.activeMs),
      after.workingSince,
    ],
  );
  return true;
}

function councilFields(state: CouncilState): unknown {
  return [
    state.plan,
    state.stage,
    state.round,
    state.wrapUp,
    state.disagreements,
    state.checks,
    state.limitations,
    state.answer,
    state.outcome,
    state.holdReason,
    state.holdMessage,
    state.activeMs,
    state.workingSince,
  ];
}

export async function insertMessage(
  tx: DatabaseAdapter,
  owner: { runId: string; userId: string },
  message: CouncilMessageState,
): Promise<void> {
  await tx.execute(
    `insert into public.council_messages (
       id, run_id, user_id, kind, author, from_agent_id, to_agent_id, team, task_id, body, handled_at,
       created_at
     ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, case when $11 then now() end,
               to_timestamp($12::double precision / 1000))`,
    [
      message.id,
      owner.runId,
      owner.userId,
      message.kind,
      message.author,
      message.fromAgentId,
      message.toAgentId,
      message.team,
      message.taskId,
      message.body,
      message.handled,
      message.createdAt,
    ],
  );
}

/** The next version of a shared result. A second writer of the same version is refused by the table. */
export async function publishArtifact(
  tx: DatabaseAdapter,
  owner: { runId: string; userId: string },
  artifact: { agentId: string; taskId: string; name: string; content: string },
): Promise<void> {
  await tx.execute(
    `insert into public.council_artifacts (run_id, user_id, agent_id, task_id, name, version, content)
     select $1, $2, $3, $4, $5,
            coalesce((select max(version) from public.council_artifacts
                       where run_id = $1 and user_id = $2 and name = $5), 0) + 1, $6`,
    [
      owner.runId,
      owner.userId,
      artifact.agentId,
      artifact.taskId,
      artifact.name.slice(0, 200),
      artifact.content,
    ],
  );
}

export interface CouncilArtifactRow {
  id: string;
  name: string;
  version: number;
  agentId: string;
  taskId: string;
  chars: number;
  content: string;
  createdAt: number;
}

export async function listArtifacts(
  db: DatabaseAdapter,
  key: CouncilKey,
  options: { agentId?: string; withContent?: boolean } = {},
): Promise<CouncilArtifactRow[]> {
  const rows = await db.query<Row>(
    `select id, name, version, agent_id, task_id, char_length(content) as chars, created_at,
            case when $4 then content else '' end as content
       from public.council_artifacts
      where run_id = $1 and user_id = $2 and ($3::uuid is null or agent_id = $3::uuid)
      order by created_at, version`,
    [key.runId, key.userId, options.agentId ?? null, options.withContent ?? false],
  );
  return rows.map((row) => ({
    id: String(row['id']),
    name: String(row['name']),
    version: amount(row['version']),
    agentId: String(row['agent_id']),
    taskId: String(row['task_id']),
    chars: amount(row['chars']),
    content: String(row['content'] ?? ''),
    createdAt: time(row['created_at']) ?? 0,
  }));
}

/**
 * Gives the council to a new workflow. A step of the workflow before it stops
 * the next time it looks. Returns the id the new workflow drives it with.
 */
export async function relaunchCouncil(tx: DatabaseAdapter, key: CouncilKey): Promise<string> {
  const launchId = randomUUID();
  await tx.execute(
    `update public.councils
        set launch_id = $3, hold_reason = null, hold_message = null, revision = revision + 1,
            working_since = now()
      where run_id = $1 and user_id = $2`,
    [key.runId, key.userId, launchId],
  );
  return launchId;
}

export async function updateCouncilControls(
  tx: DatabaseAdapter,
  key: CouncilKey,
  change: {
    wrapUp?: 'person';
    approvePlan?: true;
    spendLimitMicrousd?: number;
  },
): Promise<void> {
  await tx.execute(
    `update public.councils
        set wrap_up = coalesce($3, wrap_up),
            plan_approved_at = case when $4 then coalesce(plan_approved_at, now()) else plan_approved_at end,
            spend_limit_microusd = coalesce($5::bigint, spend_limit_microusd),
            revision = revision + 1
      where run_id = $1 and user_id = $2`,
    [
      key.runId,
      key.userId,
      change.wrapUp ?? null,
      change.approvePlan ?? false,
      change.spendLimitMicrousd ?? null,
    ],
  );
}

export async function setAgentControl(
  tx: DatabaseAdapter,
  key: CouncilKey,
  agentId: string,
  control: CouncilAgentState['control'],
): Promise<boolean> {
  const updated = await tx.execute(
    `update public.council_agents set control = $4
      where id = $3 and run_id = $1 and user_id = $2 and control <> 'cancelled'`,
    [key.runId, key.userId, agentId, control],
  );
  if (updated > 0) await touchCouncil(tx, key);
  return updated > 0;
}

export async function touchCouncil(db: DatabaseAdapter, key: CouncilKey): Promise<void> {
  await db.execute(
    `update public.councils set revision = revision + 1 where run_id = $1 and user_id = $2`,
    [key.runId, key.userId],
  );
}

/**
 * Holds the run of a council that waits, in the transaction that says what it
 * waits for. False when a stop got there first: that council ends instead.
 */
export async function parkCouncilRun(tx: DatabaseAdapter, key: CouncilKey): Promise<boolean> {
  // The request to pause has been answered by pausing, so a resumed council must not see it again.
  const parked = await tx.execute(
    `update public.cloud_agent_runs
        set state = 'paused', pause_requested_at = null, updated_at = now()
      where id = $1 and user_id = $2 and organization_id is not distinct from $3::uuid
        and completed_at is null and cancellation_requested_at is null`,
    [key.runId, key.userId, key.organizationId],
  );
  return parked > 0;
}

/**
 * Puts a council back to waiting as it was when its workflow could not be started,
 * so a press that failed changed nothing. The new launch id stops a workflow that
 * did begin although nobody heard of it.
 */
export async function holdAgain(
  db: DatabaseAdapter,
  key: CouncilKey,
  before: CouncilState,
  hold: { reason: CouncilHoldReason; message: string },
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(
      `update public.councils
          set launch_id = $3, hold_reason = $4, hold_message = $5, working_since = null,
              wrap_up = $6, spend_limit_microusd = $7,
              plan_approved_at = case when $8 then plan_approved_at end, revision = revision + 1
        where run_id = $1 and user_id = $2 and outcome is null`,
      [
        key.runId,
        key.userId,
        randomUUID(),
        hold.reason,
        hold.message,
        before.wrapUp,
        before.spendLimitMicrousd,
        before.planApproved,
      ],
    );
    await tx.execute(
      `update public.council_agents agent
          set control = earlier.control
         from unnest($3::uuid[], $4::text[]) as earlier(id, control)
        where agent.id = earlier.id and agent.run_id = $1 and agent.user_id = $2
          and agent.control <> earlier.control`,
      [
        key.runId,
        key.userId,
        before.agents.map((agent) => agent.id),
        before.agents.map((agent) => agent.control),
      ],
    );
    await parkCouncilRun(tx, key);
  });
}

/** Whether a council’s workflow was ever handed to the engine. */
export async function wasLaunched(db: DatabaseAdapter, key: CouncilKey): Promise<boolean> {
  const [row] = await db.query<{ launched: boolean }>(
    `select run.workflow_run_id is not null or council.driven_launch_id is not null as launched
       from public.cloud_agent_runs run
       join public.councils council on council.run_id = run.id and council.user_id = run.user_id
      where run.id = $1 and run.user_id = $2 and run.organization_id is not distinct from $3::uuid`,
    [key.runId, key.userId, key.organizationId],
  );
  return row?.launched === true;
}

/** Records that the result is in the chat and on the run. */
export async function markClosed(db: DatabaseAdapter, key: CouncilKey): Promise<void> {
  await db.execute(
    `update public.councils set closed_at = coalesce(closed_at, now()), revision = revision + 1
      where run_id = $1 and user_id = $2 and outcome is not null`,
    [key.runId, key.userId],
  );
}

export async function unparkCouncilRun(db: DatabaseAdapter, key: CouncilKey): Promise<boolean> {
  const updated = await db.execute(
    `update public.cloud_agent_runs
        set state = 'running', pause_requested_at = null, updated_at = now()
      where id = $1 and user_id = $2 and organization_id is not distinct from $3::uuid
        and completed_at is null and cancellation_requested_at is null
        and state = 'paused'`,
    [key.runId, key.userId, key.organizationId],
  );
  return updated > 0;
}

export type { CouncilHoldReason };
