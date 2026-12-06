import 'server-only';

import { createHash } from 'node:crypto';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  AGENT_FILES_MAX,
  AGENT_USAGE_WINDOW_DAYS,
  AgentConfigSchema,
  DEFAULT_AGENT_THREAD_SETTINGS,
  PERSONAL_ASSISTANT_ENTRY,
  PERSONAL_ASSISTANT_TEMPLATE_ID,
  agentCatalogCreateRequest,
  agentEffortForModel,
  normalizeWebDomain,
  type AgentActivityResponse,
  type AgentConfig,
  type AgentCreateRequest,
  type AgentEffort,
  type AgentEnvironment,
  type AgentFile,
  type AgentKind,
  type AgentNotifyLevel,
  type AgentStatus,
  type AgentThreadResponse,
  type AgentThreadSettings,
  type AgentThreadSettingsUpdate,
  type AgentUpdateRequest,
  type AgentUsageResponse,
  type AgentVersion,
  type AgentVisibility,
  type ManagedCloudAgent,
} from '@agiworkforce/cloud-contracts';
import { getModelMetadataById, isAutoModeModelId } from '@agiworkforce/types';

import { stopActiveAgentRuns } from '@/lib/agents/agent-stop';
import { destroyAgentHomesForAgent } from '@/lib/e2b/agent-home';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';

const PG_UNIQUE_VIOLATION = '23505';
const ACTIVITY_LIMIT = 50;

export const DEFAULT_AGENT_ICON = 'sparkles';
export const DEFAULT_AGENT_ACCENT = 'zinc';

export const DEFAULT_AGENT_CONFIG: Omit<AgentConfig, 'name'> = {
  description: '',
  icon: DEFAULT_AGENT_ICON,
  accentColor: DEFAULT_AGENT_ACCENT,
  instructions: '',
  outputExamples: '',
  conversationStarters: [],
  model: null,
  effort: null,
  webSearch: true,
  codeExecution: true,
  imageGeneration: true,
  connectorIds: null,
  skillNames: null,
  allowedWebDomains: [],
  blockedWebDomains: [],
  dailyTurnLimit: null,
  monthlyCreditLimit: null,
  approvalPolicy: null,
};

export interface AgentRow {
  id: string;
  user_id: string;
  organization_id: string | null;
  name: string;
  description: string;
  icon: string;
  accent_color: string;
  instructions: string;
  output_examples: string;
  conversation_starters: string[];
  model: string | null;
  effort: AgentEffort | null;
  web_search: boolean;
  code_execution: boolean;
  image_generation: boolean;
  connector_ids: string[] | null;
  skill_names: string[] | null;
  allowed_web_domains: string[];
  blocked_web_domains: string[];
  daily_turn_limit: number | null;
  monthly_credit_limit: number | null;
  approval_policy: NonNullable<AgentConfig['approvalPolicy']> | null;
  kind: AgentKind;
  template_id: string | null;
  environment: AgentEnvironment;
  status: AgentStatus;
  visibility: AgentVisibility;
  published_version: number | null;
  paused_at: string | Date | null;
  retired_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
  published_config?: unknown;
}

const AGENT_COLUMNS = `a.id, a.user_id, a.organization_id, a.name, a.description, a.icon,
  a.accent_color, a.instructions, a.output_examples, a.conversation_starters, a.model,
  a.effort, a.web_search, a.code_execution, a.image_generation, a.connector_ids, a.skill_names,
  a.allowed_web_domains, a.blocked_web_domains,
  a.daily_turn_limit, a.monthly_credit_limit, a.approval_policy, a.kind, a.template_id,
  a.environment, a.status, a.visibility, a.published_version, a.paused_at,
  a.retired_at, a.created_at, a.updated_at`;

function iso(value: string | Date | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function uniqueSorted(values: readonly string[] | null): string[] | null {
  if (values === null) return null;
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort();
}

export function agentConfigOf(row: AgentRow): AgentConfig {
  return {
    name: row.name,
    description: row.description,
    icon: row.icon,
    accentColor: row.accent_color,
    instructions: row.instructions,
    outputExamples: row.output_examples,
    conversationStarters: [...row.conversation_starters],
    model: row.model,
    effort: row.effort,
    webSearch: row.web_search,
    codeExecution: row.code_execution,
    imageGeneration: row.image_generation,
    connectorIds: row.connector_ids ? [...row.connector_ids] : null,
    skillNames: row.skill_names ? [...row.skill_names] : null,
    allowedWebDomains: [...row.allowed_web_domains],
    blockedWebDomains: [...row.blocked_web_domains],
    dailyTurnLimit: row.daily_turn_limit,
    monthlyCreditLimit: row.monthly_credit_limit,
    approvalPolicy: row.approval_policy,
  };
}

export function parsePublishedConfig(value: unknown): AgentConfig | null {
  const parsed = AgentConfigSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

// A config published before approvalPolicy existed omits the key, and a row
// that sets no level reads as null: both mean "no level of its own", so they
// are the same edit state and must serialize the same.
function comparable({ approvalPolicy, ...config }: AgentConfig): AgentConfig {
  return {
    ...config,
    connectorIds: uniqueSorted(config.connectorIds),
    skillNames: uniqueSorted(config.skillNames),
    approvalPolicy: approvalPolicy ?? null,
  };
}

export function sameAgentConfig(left: AgentConfig, right: AgentConfig): boolean {
  return JSON.stringify(comparable(left)) === JSON.stringify(comparable(right));
}

export function effectiveAgentConfig(row: AgentRow, viewerId: string): AgentConfig | null {
  if (row.user_id === viewerId) return agentConfigOf(row);
  return parsePublishedConfig(row.published_config);
}

export function toManagedCloudAgent(
  row: AgentRow,
  viewerId: string,
  ownerName: string | null,
): ManagedCloudAgent | null {
  const isOwner = row.user_id === viewerId;
  const config = effectiveAgentConfig(row, viewerId);
  if (!config) return null;
  const published = parsePublishedConfig(row.published_config);
  return {
    ...config,
    id: row.id,
    isOwner,
    ownerName: isOwner ? null : ownerName,
    ownerUserId: isOwner ? null : row.user_id,
    organizationId: row.organization_id,
    status: row.status,
    visibility: row.visibility,
    kind: row.kind,
    templateId: row.template_id,
    environment: row.environment,
    publishedVersion: row.published_version,
    hasUnpublishedChanges: isOwner
      ? published === null || !sameAgentConfig(agentConfigOf(row), published)
      : false,
    pausedAt: iso(row.paused_at),
    retiredAt: iso(row.retired_at),
    createdAt: iso(row.created_at) ?? '',
    updatedAt: iso(row.updated_at) ?? '',
  };
}

export function validateAgentModel(model: string | null | undefined): string | null {
  const selection = model?.trim();
  if (!selection) return null;
  if (isAutoModeModelId(selection)) return selection;
  const metadata = getModelMetadataById(selection);
  if (!metadata) throw createError.validation('Pick a model from the list.');
  return metadata.id;
}

export function normalizeAgentWebDomains(values: readonly string[]): string[] {
  const domains = values.map((value) => {
    const domain = normalizeWebDomain(value);
    if (!domain) throw createError.validation(`${value.trim()} is not a website address.`);
    return domain;
  });
  return [...new Set(domains)].sort();
}

function normalizedConfig(
  patch: AgentUpdateRequest,
  current: Pick<AgentConfig, 'model' | 'effort'>,
): AgentUpdateRequest {
  const allowed =
    patch.allowedWebDomains !== undefined
      ? normalizeAgentWebDomains(patch.allowedWebDomains)
      : undefined;
  const blocked =
    patch.blockedWebDomains !== undefined
      ? normalizeAgentWebDomains(patch.blockedWebDomains)
      : undefined;
  if (allowed && blocked) {
    const both = allowed.find((domain) => blocked.includes(domain));
    if (both) throw createError.validation(`${both} cannot be both allowed and blocked.`);
  }
  const model = patch.model !== undefined ? validateAgentModel(patch.model) : undefined;
  const effortChanges = patch.effort !== undefined || model !== undefined;
  return {
    ...patch,
    ...(allowed !== undefined ? { allowedWebDomains: allowed } : {}),
    ...(blocked !== undefined ? { blockedWebDomains: blocked } : {}),
    ...(model !== undefined ? { model } : {}),
    ...(effortChanges
      ? {
          effort: agentEffortForModel(
            patch.effort !== undefined ? patch.effort : current.effort,
            model !== undefined ? model : current.model,
          ),
        }
      : {}),
    ...(patch.connectorIds !== undefined ? { connectorIds: uniqueSorted(patch.connectorIds) } : {}),
    ...(patch.skillNames !== undefined ? { skillNames: uniqueSorted(patch.skillNames) } : {}),
  };
}

const COLUMN_FOR: Record<keyof AgentConfig, string> = {
  name: 'name',
  description: 'description',
  icon: 'icon',
  accentColor: 'accent_color',
  instructions: 'instructions',
  outputExamples: 'output_examples',
  conversationStarters: 'conversation_starters',
  model: 'model',
  effort: 'effort',
  webSearch: 'web_search',
  codeExecution: 'code_execution',
  imageGeneration: 'image_generation',
  connectorIds: 'connector_ids',
  skillNames: 'skill_names',
  allowedWebDomains: 'allowed_web_domains',
  blockedWebDomains: 'blocked_web_domains',
  dailyTurnLimit: 'daily_turn_limit',
  monthlyCreditLimit: 'monthly_credit_limit',
  approvalPolicy: 'approval_policy',
};

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === PG_UNIQUE_VIOLATION
  );
}

export async function readOwnerNames(
  serviceDb: DatabaseAdapter,
  ownerIds: readonly string[],
): Promise<Map<string, string>> {
  if (ownerIds.length === 0) return new Map();
  const rows = await serviceDb.query<{
    id: string;
    display_name: string | null;
    email: string | null;
  }>(`select id, display_name, email from public.profiles where id = any($1::text[])`, [
    [...new Set(ownerIds)],
  ]);
  return new Map(
    rows.map((row) => [row.id, row.display_name?.trim() || row.email?.trim() || 'A teammate']),
  );
}

export async function listAgentRows(
  db: DatabaseAdapter,
  userId: string,
  organizationId: string | null,
): Promise<AgentRow[]> {
  return db.query<AgentRow>(
    `select ${AGENT_COLUMNS}, v.config as published_config
       from public.user_agents a
       left join public.user_agent_versions v
         on v.agent_id = a.id and v.version = a.published_version
      where (a.user_id = $1 and a.organization_id is not distinct from $2::uuid)
         or (a.user_id <> $1 and a.organization_id = $2::uuid)
      order by (a.user_id = $1) desc, a.status = 'retired', a.updated_at desc
      limit 500`,
    [userId, organizationId],
  );
}

export async function readAgentRow(db: DatabaseAdapter, agentId: string): Promise<AgentRow | null> {
  const [row] = await db.query<AgentRow>(
    `select ${AGENT_COLUMNS}, v.config as published_config
       from public.user_agents a
       left join public.user_agent_versions v
         on v.agent_id = a.id and v.version = a.published_version
      where a.id = $1
      limit 1`,
    [agentId],
  );
  return row ?? null;
}

export async function requireReadableAgent(
  db: DatabaseAdapter,
  agentId: string,
): Promise<AgentRow> {
  const row = await readAgentRow(db, agentId);
  if (!row) throw createError.notFound('Agent not found');
  return row;
}

export async function requireOwnedAgent(
  db: DatabaseAdapter,
  userId: string,
  agentId: string,
): Promise<AgentRow> {
  const row = await requireReadableAgent(db, agentId);
  if (row.user_id !== userId) {
    throw createError.forbidden('Only the agent’s owner can change it.');
  }
  return row;
}

function assertEditable(row: AgentRow): void {
  if (row.status === 'retired') {
    throw createError.conflict('This agent is retired. Bring it back before changing it.');
  }
}

export interface AgentIdentity {
  kind: AgentKind;
  templateId: string | null;
  environment: AgentEnvironment;
}

const SPECIALIST_IDENTITY: AgentIdentity = {
  kind: 'specialist',
  templateId: null,
  environment: 'cloud',
};

export async function createAgent(
  db: DatabaseAdapter,
  userId: string,
  organizationId: string | null,
  input: AgentCreateRequest,
  identity: AgentIdentity = SPECIALIST_IDENTITY,
): Promise<AgentRow> {
  const { environment, ...definition } = input;
  const config: AgentConfig = {
    ...DEFAULT_AGENT_CONFIG,
    ...normalizedConfig(definition, DEFAULT_AGENT_CONFIG),
    name: input.name,
  };
  const [row] = await db.query<{ id: string }>(
    `insert into public.user_agents (
       user_id, organization_id, name, description, icon, accent_color, instructions,
       output_examples, conversation_starters, model, web_search, code_execution,
       image_generation, connector_ids, skill_names, daily_turn_limit, monthly_credit_limit,
       allowed_web_domains, blocked_web_domains, effort, approval_policy, kind, template_id,
       environment
     ) values ($1, $2::uuid, $3, $4, $5, $6, $7, $8, $9::text[], $10, $11, $12, $13,
       $14::text[], $15::text[], $16, $17, $18::text[], $19::text[], $20, $21, $22, $23, $24)
     returning id`,
    [
      userId,
      organizationId,
      config.name,
      config.description,
      config.icon,
      config.accentColor,
      config.instructions,
      config.outputExamples,
      config.conversationStarters,
      config.model,
      config.webSearch,
      config.codeExecution,
      config.imageGeneration,
      config.connectorIds,
      config.skillNames,
      config.dailyTurnLimit,
      config.monthlyCreditLimit,
      config.allowedWebDomains,
      config.blockedWebDomains,
      config.effort,
      config.approvalPolicy ?? null,
      identity.kind,
      identity.templateId,
      environment ?? identity.environment,
    ],
  );
  if (!row) throw createError.internal('The agent could not be saved.');
  return requireReadableAgent(db, row.id);
}

export async function updateAgentDraft(
  db: DatabaseAdapter,
  userId: string,
  agentId: string,
  patch: AgentUpdateRequest,
): Promise<AgentRow> {
  const current = await requireOwnedAgent(db, userId, agentId);
  assertEditable(current);
  const normalized = normalizedConfig(patch, agentConfigOf(current));
  const entries = (Object.keys(COLUMN_FOR) as (keyof AgentConfig)[]).filter(
    (key) => normalized[key] !== undefined,
  );
  if (entries.length === 0) return current;
  const assignments = entries.map((key, index) => {
    const cast =
      key === 'conversationStarters' ||
      key === 'connectorIds' ||
      key === 'skillNames' ||
      key === 'allowedWebDomains' ||
      key === 'blockedWebDomains'
        ? '::text[]'
        : '';
    return `${COLUMN_FOR[key]} = $${index + 2}${cast}`;
  });
  await db.execute(
    `update public.user_agents set ${assignments.join(', ')}
      where id = $1 and user_id = $${entries.length + 2}`,
    [agentId, ...entries.map((key) => normalized[key]), userId],
  );
  if (normalized.name !== undefined && normalized.name !== current.name) {
    await db.execute(
      `update public.web_conversations conversation set title = $3
         from public.user_agent_threads home
        where home.conversation_id = conversation.id
          and home.agent_id = $1 and home.user_id = $2
          and conversation.user_id = $2
          and conversation.organization_id is not distinct from $4::uuid`,
      [agentId, userId, normalized.name, current.organization_id],
    );
  }
  return requireReadableAgent(db, agentId);
}

export async function setAgentStatus(
  db: DatabaseAdapter,
  userId: string,
  agentId: string,
  status: AgentStatus,
): Promise<AgentRow> {
  const current = await requireOwnedAgent(db, userId, agentId);
  if (current.status === status) return current;
  try {
    await db.execute(
      `update public.user_agents
          set status = $2,
              paused_at = case when $2 = 'paused' then now() else null end,
              retired_at = case when $2 = 'retired' then now() else null end
        where id = $1 and user_id = $3`,
      [agentId, status, userId],
    );
  } catch (error) {
    if (isUniqueViolation(error) && current.kind === 'assistant') {
      throw createError.conflict(
        'You already have an assistant. Retire it before you bring this one back.',
      );
    }
    throw error;
  }
  if (status === 'retired') await destroyComputerOf(current);
  return requireReadableAgent(db, agentId);
}

/**
 * A `computer` agent's cloud computers (one per person using it) go with it.
 * This runs after the agent's own change has committed and never fails it: a
 * home that survives is forgotten by destroyAgentHomesForAgent where it can be,
 * and the reclaim sweep kills what is left.
 */
async function destroyComputerOf(agent: Pick<AgentRow, 'id' | 'environment'>): Promise<void> {
  if (agent.environment !== 'computer') return;
  try {
    if (!(await destroyAgentHomesForAgent(agent.id))) {
      logger.warn(
        { agentId: agent.id },
        '[agents] a cloud computer was not destroyed; reclaim follows',
      );
    }
  } catch (error) {
    logger.error(
      { error, agentId: agent.id },
      '[agents] cloud computers not destroyed; reclaim follows',
    );
  }
}

/**
 * Everything the agent is running stops first, for every person, through
 * `serviceDb` (the handle not scoped to one person: a member's runs are
 * invisible to the owner's row-level security), and the agent is not deleted if
 * a run could not be stopped. Then the row goes: the trigger of 0454 tombstones
 * every person's memory, deletes the schedules and moves the threads to
 * Recently deleted, because the owner's row-level security cannot reach a
 * member's rows and other deletes (a workspace going, account erasure) reach
 * this table without passing through here.
 */
export async function deleteAgent(
  db: DatabaseAdapter,
  userId: string,
  agentId: string,
  serviceDb: DatabaseAdapter,
): Promise<void> {
  const owned = await requireOwnedAgent(db, userId, agentId);
  await stopActiveAgentRuns(serviceDb, agentId);
  await db.transaction(async (tx) => {
    await requireOwnedAgent(tx, userId, agentId);
    await tx.execute(`delete from public.user_agents where id = $1 and user_id = $2`, [
      agentId,
      userId,
    ]);
  });
  await destroyComputerOf(owned);
}

export async function publishAgent(
  db: DatabaseAdapter,
  userId: string,
  agentId: string,
  note: string | null,
): Promise<AgentRow> {
  return db.transaction(async (tx) => {
    const current = await requireOwnedAgent(tx, userId, agentId);
    assertEditable(current);
    const config = agentConfigOf(current);
    const published = parsePublishedConfig(current.published_config);
    if (published && sameAgentConfig(config, published)) {
      throw createError.conflict('There are no changes to publish.');
    }
    const [next] = await tx.query<{ version: number }>(
      `select coalesce(max(v.version), 0) + 1 as version
         from public.user_agent_versions v
         join public.user_agents a on a.id = v.agent_id and a.user_id = $2
        where v.agent_id = $1`,
      [agentId, userId],
    );
    const version = Number(next?.version ?? 1);
    try {
      await tx.execute(
        `insert into public.user_agent_versions (agent_id, version, config, note, published_by)
         select a.id, $2, $3::jsonb, $4, a.user_id
           from public.user_agents a
          where a.id = $1 and a.user_id = $5`,
        [agentId, version, JSON.stringify(config), note?.trim() || null, userId],
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw createError.conflict('Another publish of this agent just finished. Try again.');
      }
      throw error;
    }
    await tx.execute(
      `update public.user_agents set published_version = $2 where id = $1 and user_id = $3`,
      [agentId, version, userId],
    );
    return requireReadableAgent(tx, agentId);
  });
}

export async function listAgentVersions(
  db: DatabaseAdapter,
  serviceDb: DatabaseAdapter,
  userId: string,
  agentId: string,
): Promise<AgentVersion[]> {
  const rows = await db.query<{
    version: number;
    note: string | null;
    published_at: string | Date;
    published_by: string | null;
    config: unknown;
  }>(
    `select v.version, v.note, v.published_at, v.published_by, v.config
       from public.user_agent_versions v
       join public.user_agents a on a.id = v.agent_id and a.user_id = $2
      where v.agent_id = $1
      order by v.version desc
      limit 200`,
    [agentId, userId],
  );
  const names = await readOwnerNames(
    serviceDb,
    rows.map((row) => row.published_by).filter((id): id is string => Boolean(id)),
  );
  return rows.flatMap((row) => {
    const config = parsePublishedConfig(row.config);
    if (!config) return [];
    return [
      {
        version: Number(row.version),
        note: row.note,
        publishedAt: iso(row.published_at) ?? '',
        publishedByName: row.published_by ? (names.get(row.published_by) ?? null) : null,
        config,
      },
    ];
  });
}

export async function restoreAgentVersion(
  db: DatabaseAdapter,
  userId: string,
  agentId: string,
  version: number,
): Promise<AgentRow> {
  const current = await requireOwnedAgent(db, userId, agentId);
  assertEditable(current);
  const [row] = await db.query<{ config: unknown }>(
    `select v.config
       from public.user_agent_versions v
       join public.user_agents a on a.id = v.agent_id and a.user_id = $3
      where v.agent_id = $1 and v.version = $2`,
    [agentId, version, userId],
  );
  const config = row ? parsePublishedConfig(row.config) : null;
  if (!config) throw createError.notFound('That version no longer exists.');
  // A version written before approvalPolicy existed carries no key, which
  // would leave today's level in place; restoring it means no level.
  return updateAgentDraft(db, userId, agentId, {
    ...config,
    approvalPolicy: config.approvalPolicy ?? null,
  });
}

export async function readAgentAccess(db: DatabaseAdapter, agentId: string): Promise<Set<string>> {
  const rows = await db.query<{ user_id: string }>(
    `select user_id from public.user_agent_access where agent_id = $1`,
    [agentId],
  );
  return new Set(rows.map((row) => row.user_id));
}

/**
 * Saves who an agent is shared with.
 *
 * `listedUserIds` is the people the caller was shown and could decide on. A checked box is a
 * grant, an unchecked one a revocation, and a grant held by anyone who was not listed is left
 * alone: the list is one page of the workspace, and a person nobody showed is not a person the
 * caller chose to remove. Omit it and no grant is revoked while the agent is shared with people.
 * Moving to private or the whole workspace clears the list, because nothing reads it then.
 */
export async function shareAgent(
  db: DatabaseAdapter,
  userId: string,
  agentId: string,
  input: {
    visibility: AgentVisibility;
    userIds: readonly string[];
    listedUserIds?: readonly string[];
  },
): Promise<AgentRow> {
  return db.transaction(async (tx) => {
    const current = await requireOwnedAgent(tx, userId, agentId);
    if (input.visibility !== 'private' && current.kind === 'assistant') {
      throw createError.validation('Your assistant stays private.');
    }
    if (input.visibility !== 'private' && current.organization_id === null) {
      throw createError.validation(
        'Agents in your personal space stay private. Create it in a workspace to share it.',
      );
    }
    if (input.visibility !== 'private' && current.published_version === null) {
      throw createError.conflict('Publish the agent before you share it.');
    }
    const people = input.visibility === 'people' ? [...new Set(input.userIds)] : [];
    const listed = [...new Set(input.listedUserIds ?? [])];
    if (input.visibility === 'people' && people.length === 0) {
      const [retained] = await tx.query<{ user_id: string }>(
        `select user_id from public.user_agent_access
          where agent_id = $1 and not (user_id = any($2::text[]))
          limit 1`,
        [agentId, listed],
      );
      if (!retained) throw createError.validation('Choose at least one person to share with.');
    }
    await tx.execute(
      `update public.user_agents set visibility = $2 where id = $1 and user_id = $3`,
      [agentId, input.visibility, userId],
    );
    if (input.visibility === 'people') {
      await tx.execute(
        `delete from public.user_agent_access
          where agent_id = $1
            and user_id = any($2::text[])
            and not (user_id = any($3::text[]))`,
        [agentId, listed, people],
      );
    } else {
      await tx.execute(
        `delete from public.user_agent_access
          where agent_id = $1
            and agent_id in (select id from public.user_agents where id = $1 and user_id = $2)`,
        [agentId, userId],
      );
    }
    for (const person of people.filter((id) => id !== userId)) {
      await tx.execute(
        `insert into public.user_agent_access (agent_id, user_id, granted_by)
         values ($1, $2, $3)
         on conflict (agent_id, user_id) do nothing`,
        [agentId, person, userId],
      );
    }
    return requireReadableAgent(tx, agentId);
  });
}

export async function transferAgent(
  db: DatabaseAdapter,
  userId: string,
  agentId: string,
  newOwnerId: string,
): Promise<void> {
  const current = await requireOwnedAgent(db, userId, agentId);
  if (current.kind === 'assistant') {
    throw createError.validation('Your assistant stays with you.');
  }
  const [row] = await db.query<{ transferred: boolean }>(
    `select public.app_transfer_user_agent($1::uuid, $2) as transferred`,
    [agentId, newOwnerId],
  );
  if (!row?.transferred) {
    throw createError.validation(
      'The agent can only move to another member of the workspace it belongs to.',
    );
  }
}

export async function readAgentUsage(
  db: DatabaseAdapter,
  userId: string,
  agentId: string,
  now: Date = new Date(),
): Promise<AgentUsageResponse> {
  await requireOwnedAgent(db, userId, agentId);
  const since = new Date(now.getTime() - AGENT_USAGE_WINDOW_DAYS * 86_400_000);
  const [row] = await db.query<{ conversations: string; people: string; turns: string }>(
    `select conversations, people, turns from public.app_user_agent_usage($1::uuid, $2::timestamptz)`,
    [agentId, since.toISOString()],
  );
  return {
    windowDays: AGENT_USAGE_WINDOW_DAYS,
    conversations: Number(row?.conversations ?? 0),
    people: Number(row?.people ?? 0),
    turns: Number(row?.turns ?? 0),
  };
}

export async function readAgentActivity(
  db: DatabaseAdapter,
  userId: string,
  organizationId: string | null,
  agentId: string,
): Promise<AgentActivityResponse> {
  await requireReadableAgent(db, agentId);
  const [conversations, routines] = await Promise.all([
    db.query<{ id: string; title: string; updated_at: string | Date }>(
      `select id, title, updated_at
         from public.web_conversations
        where agent_id = $1 and user_id = $2
          and organization_id is not distinct from $3::uuid
          and deleted_at is null
        order by updated_at desc
        limit ${ACTIVITY_LIMIT}`,
      [agentId, userId, organizationId],
    ),
    db.query<{
      id: string;
      name: string;
      status: string;
      last_executed_at: string | Date | null;
      next_execution_at: string | Date | null;
    }>(
      `select id, name, status, last_executed_at, next_execution_at
         from public.scheduled_tasks
        where agent_id = $1 and user_id = $2
          and organization_id is not distinct from $3::uuid
        order by created_at desc
        limit ${ACTIVITY_LIMIT}`,
      [agentId, userId, organizationId],
    ),
  ]);
  return {
    conversations: conversations.map((row) => ({
      id: row.id,
      title: row.title,
      updatedAt: iso(row.updated_at) ?? '',
    })),
    routines: routines.map((row) => ({
      id: row.id,
      name: row.name,
      status: row.status,
      lastExecutedAt: iso(row.last_executed_at),
      nextExecutionAt: iso(row.next_execution_at),
    })),
  };
}

export async function readAgentMonthSpendMicrousd(
  db: DatabaseAdapter,
  agentId: string,
): Promise<number> {
  const [row] = await db.query<{ spent: string | number | null }>(
    `select public.app_user_agent_month_spend($1::uuid) as spent`,
    [agentId],
  );
  return Number(row?.spent ?? 0);
}

export async function countAgentTurnsToday(
  db: DatabaseAdapter,
  userId: string,
  agentId: string,
  now: Date = new Date(),
): Promise<number> {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const [row] = await db.query<{ turns: string }>(
    `select count(*) as turns
       from public.web_messages m
       join public.web_conversations c on c.id = m.conversation_id
       join public.user_agents a on a.id = c.agent_id
      where c.agent_id = $1 and c.user_id = $2
        and c.organization_id is not distinct from a.organization_id
        and m.role = 'user' and m.created_at >= $3`,
    [agentId, userId, start.toISOString()],
  );
  return Number(row?.turns ?? 0);
}

export async function createAgentConversation(
  db: DatabaseAdapter,
  userId: string,
  organizationId: string | null,
  agent: AgentRow,
): Promise<string> {
  const [row] = await db.query<{ id: string }>(
    `insert into public.web_conversations (user_id, organization_id, title, agent_id)
     values ($1, $2::uuid, $3, $4)
     returning id`,
    [userId, organizationId, agent.name, agent.id],
  );
  if (!row) throw createError.internal('The chat could not be started.');
  return row.id;
}

async function readActiveAssistant(
  db: DatabaseAdapter,
  userId: string,
  organizationId: string | null,
): Promise<AgentRow | null> {
  const [row] = await db.query<AgentRow>(
    `select ${AGENT_COLUMNS}, v.config as published_config
       from public.user_agents a
       left join public.user_agent_versions v
         on v.agent_id = a.id and v.version = a.published_version
      where a.user_id = $1 and a.organization_id is not distinct from $2::uuid
        and a.kind = 'assistant' and a.status <> 'retired'
      limit 1`,
    [userId, organizationId],
  );
  return row ?? null;
}

/**
 * The person's one assistant in this workspace, made from the catalog entry the
 * first time and returned as it is afterwards, whatever they renamed it. The
 * partial unique index of 0454 is the guard, so two first calls at once make
 * one agent: the loser reads the winner. A retired assistant does not count, so
 * a person who retired theirs gets a fresh one.
 */
export async function createAssistant(
  db: DatabaseAdapter,
  userId: string,
  organizationId: string | null,
): Promise<{ agent: AgentRow; created: boolean }> {
  const existing = await readActiveAssistant(db, userId, organizationId);
  if (existing) return { agent: existing, created: false };
  try {
    const agent = await createAgent(
      db,
      userId,
      organizationId,
      agentCatalogCreateRequest(PERSONAL_ASSISTANT_ENTRY),
      { kind: 'assistant', templateId: PERSONAL_ASSISTANT_TEMPLATE_ID, environment: 'cloud' },
    );
    return { agent, created: true };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const winner = await readActiveAssistant(db, userId, organizationId);
    if (!winner) throw error;
    return { agent: winner, created: false };
  }
}

interface AgentThreadRow {
  agent_id: string;
  user_id: string;
  conversation_id: string;
  conversation_deleted?: boolean;
  notify_level: AgentNotifyLevel;
  memory_enabled: boolean;
  uses_account_memory: boolean;
}

const THREAD_COLUMNS = `t.agent_id, t.user_id, t.conversation_id, t.notify_level, t.memory_enabled,
  t.uses_account_memory`;

function threadSettingsOf(row: AgentThreadRow): AgentThreadSettings {
  return {
    notifyLevel: row.notify_level,
    memoryEnabled: row.memory_enabled,
    usesAccountMemory: row.uses_account_memory,
  };
}

function toThreadResponse(
  row: AgentThreadRow,
  conversationId = row.conversation_id,
): AgentThreadResponse {
  return { agentId: row.agent_id, conversationId, settings: threadSettingsOf(row) };
}

async function readThreadRow(
  db: DatabaseAdapter,
  agentId: string,
  userId: string,
): Promise<AgentThreadRow | null> {
  const [row] = await db.query<AgentThreadRow>(
    `select ${THREAD_COLUMNS}, (c.deleted_at is not null) as conversation_deleted
       from public.user_agent_threads t
       join public.user_agents a on a.id = t.agent_id
       join public.web_conversations c
         on c.id = t.conversation_id
        and c.organization_id is not distinct from a.organization_id
      where t.agent_id = $1 and t.user_id = $2
      limit 1`,
    [agentId, userId],
  );
  return row ?? null;
}

/** The person's thread with the agent, or null before they have opened it. Read only. */
export async function readAgentThread(
  db: DatabaseAdapter,
  agentId: string,
  userId: string,
): Promise<AgentThreadResponse | null> {
  const row = await readThreadRow(db, agentId, userId);
  return row && !row.conversation_deleted ? toThreadResponse(row) : null;
}

/**
 * The person's own choices for one agent, or the defaults while they have no
 * thread. Keyed by agent and person rather than by conversation so a side chat
 * honours them too. Creates nothing, so a turn can call it.
 */
export async function readAgentThreadSettings(
  db: DatabaseAdapter,
  agentId: string,
  userId: string,
): Promise<AgentThreadSettings> {
  const [row] = await db.query<AgentThreadRow>(
    `select ${THREAD_COLUMNS}
       from public.user_agent_threads t
      where t.agent_id = $1 and t.user_id = $2
      limit 1`,
    [agentId, userId],
  );
  return row ? threadSettingsOf(row) : { ...DEFAULT_AGENT_THREAD_SETTINGS };
}

/** One query for the list: the person's thread conversation for each agent they have opened. */
export async function listAgentThreadConversationIds(
  db: DatabaseAdapter,
  userId: string,
  agentIds: readonly string[],
): Promise<Map<string, string>> {
  if (agentIds.length === 0) return new Map();
  const rows = await db.query<{ agent_id: string; conversation_id: string }>(
    `select t.agent_id, t.conversation_id
       from public.user_agent_threads t
       join public.user_agents a on a.id = t.agent_id
       join public.web_conversations c
         on c.id = t.conversation_id
        and c.organization_id is not distinct from a.organization_id
        and c.deleted_at is null
      where t.user_id = $1 and t.agent_id = any($2::uuid[])`,
    [userId, [...agentIds]],
  );
  return new Map(rows.map((row) => [row.agent_id, row.conversation_id]));
}

/**
 * The person's one ongoing conversation with the agent: the same conversation
 * on every call, created on the first. Other work looks the thread up here
 * (cards from schedules and runs, notifications, the cloud computer).
 *
 * The caller must be able to read the agent (an owner, or a member of a shared
 * one that is published); anyone else gets "not found". The conversation lives
 * in the agent's workspace, whichever workspace the caller has active, so the
 * agent's turn count and activity find it. A retired agent opens no new thread
 * but still returns the one it has. If the person deleted the thread's
 * conversation, a new one takes its place and their settings stay.
 *
 * Creation opens its own transaction (a per-person advisory lock, then the
 * conversation and the thread row together), so a caller that already holds a
 * transaction must call it before opening that one or on a handle outside it.
 */
export async function getOrCreateAgentThread(
  db: DatabaseAdapter,
  agentId: string,
  userId: string,
): Promise<AgentThreadResponse> {
  const agent = await requireReadableAgent(db, agentId);
  if (!effectiveAgentConfig(agent, userId)) throw createError.notFound('Agent not found');
  const existing = await readThreadRow(db, agentId, userId);
  if (existing && !existing.conversation_deleted) return toThreadResponse(existing);
  if (agent.status === 'retired') {
    throw createError.conflict('This agent is retired. Bring it back to open its thread.');
  }
  return db.transaction(async (tx) => {
    await tx.query(`select pg_advisory_xact_lock(hashtextextended($1, 0))`, [
      `agent-thread:${agentId}:${userId}`,
    ]);
    const current = await readThreadRow(tx, agentId, userId);
    if (current && !current.conversation_deleted) return toThreadResponse(current);
    const [conversation] = await tx.query<{ id: string }>(
      `insert into public.web_conversations (user_id, organization_id, title, agent_id)
       values ($1, $2::uuid, $3, $4)
       returning id`,
      [userId, agent.organization_id, agent.name, agentId],
    );
    if (!conversation) throw createError.internal('The thread could not be opened.');
    if (current) {
      await tx.execute(
        `update public.user_agent_threads set conversation_id = $3
          where agent_id = $1 and user_id = $2`,
        [agentId, userId, conversation.id],
      );
      return toThreadResponse(current, conversation.id);
    }
    const [created] = await tx.query<AgentThreadRow>(
      `insert into public.user_agent_threads as t (agent_id, user_id, conversation_id)
       values ($1, $2, $3)
       returning ${THREAD_COLUMNS}`,
      [agentId, userId, conversation.id],
    );
    if (!created) throw createError.internal('The thread could not be opened.');
    return toThreadResponse(created);
  });
}

const THREAD_SETTING_COLUMN: Record<keyof AgentThreadSettings, string> = {
  notifyLevel: 'notify_level',
  memoryEnabled: 'memory_enabled',
  usesAccountMemory: 'uses_account_memory',
};

/**
 * Sets the caller's own notify level and memory choices for one agent. It
 * touches only the row keyed by (agent, caller), so one member's choice never
 * reaches another's, and it opens the thread first when the person has none.
 */
export async function updateAgentThreadSettings(
  db: DatabaseAdapter,
  agentId: string,
  userId: string,
  patch: AgentThreadSettingsUpdate,
): Promise<AgentThreadResponse> {
  const thread = await getOrCreateAgentThread(db, agentId, userId);
  const entries = (Object.keys(THREAD_SETTING_COLUMN) as (keyof AgentThreadSettings)[]).filter(
    (key) => patch[key] !== undefined,
  );
  if (entries.length === 0) return thread;
  const assignments = entries.map((key, index) => `${THREAD_SETTING_COLUMN[key]} = $${index + 3}`);
  const [row] = await db.query<AgentThreadRow>(
    `update public.user_agent_threads as t set ${assignments.join(', ')}
      where t.agent_id = $1 and t.user_id = $2
      returning ${THREAD_COLUMNS}`,
    [agentId, userId, ...entries.map((key) => patch[key])],
  );
  if (!row) throw createError.notFound('Thread not found');
  return toThreadResponse(row);
}

interface AgentFileRow {
  id: string;
  name: string;
  mime_type: string;
  byte_size: number;
  created_at: string | Date;
}

function toAgentFile(row: AgentFileRow): AgentFile {
  return {
    id: row.id,
    name: row.name,
    mimeType: row.mime_type,
    byteSize: Number(row.byte_size),
    createdAt: iso(row.created_at) ?? '',
  };
}

export async function listAgentFiles(db: DatabaseAdapter, agentId: string): Promise<AgentFile[]> {
  const rows = await db.query<AgentFileRow>(
    `select f.id, f.name, f.mime_type, f.byte_size, f.created_at
       from public.user_agent_files f
       join public.user_agents a on a.id = f.agent_id and a.user_id = f.user_id
      where f.agent_id = $1
      order by f.name`,
    [agentId],
  );
  return rows.map(toAgentFile);
}

export async function addAgentFile(
  db: DatabaseAdapter,
  userId: string,
  agentId: string,
  file: { name: string; mimeType: string; content: string },
): Promise<AgentFile> {
  const agent = await requireOwnedAgent(db, userId, agentId);
  assertEditable(agent);
  const [count] = await db.query<{ total: string }>(
    `select count(*) as total from public.user_agent_files where agent_id = $1 and user_id = $2`,
    [agentId, userId],
  );
  if (Number(count?.total ?? 0) >= AGENT_FILES_MAX) {
    throw createError.validation(`An agent holds up to ${AGENT_FILES_MAX} files.`);
  }
  const hash = createHash('sha256').update(file.content, 'utf8').digest('hex');
  try {
    const [row] = await db.query<AgentFileRow>(
      `insert into public.user_agent_files (agent_id, user_id, name, mime_type, content, content_hash, byte_size)
       values ($1, $2, $3, $4, $5, $6, octet_length($5))
       returning id, name, mime_type, byte_size, created_at`,
      [agentId, userId, file.name, file.mimeType, file.content, hash],
    );
    if (!row) throw createError.internal('The file could not be saved.');
    return toAgentFile(row);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw createError.conflict(`The agent already has a file named ${file.name}.`);
    }
    throw error;
  }
}

export async function deleteAgentFile(
  db: DatabaseAdapter,
  userId: string,
  agentId: string,
  fileId: string,
): Promise<void> {
  await requireOwnedAgent(db, userId, agentId);
  const removed = await db.execute(
    `delete from public.user_agent_files where agent_id = $1 and id = $2 and user_id = $3`,
    [agentId, fileId, userId],
  );
  if (removed === 0) throw createError.notFound('File not found');
}

export async function readAgentFileTexts(
  db: DatabaseAdapter,
  agentId: string,
): Promise<{ name: string; content: string }[]> {
  return db.query<{ name: string; content: string }>(
    `select f.name, f.content
       from public.user_agent_files f
       join public.user_agents a on a.id = f.agent_id and a.user_id = f.user_id
      where f.agent_id = $1
      order by f.name`,
    [agentId],
  );
}
