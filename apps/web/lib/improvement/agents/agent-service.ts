import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type {
  ImprovementAgentChange,
  ImprovementAgentView,
} from '@agiworkforce/cloud-contracts/improvement';

import { SUPPORT_AGENT_LEVER, readPlatformLever } from '@/lib/feature-flags/platform-levers';

import {
  IMPROVEMENT_AGENTS,
  IMPROVEMENT_AGENT_KEYS,
  isImprovementAgentKey,
  type ImprovementAgentDefinition,
  type ImprovementAgentKey,
} from './catalog';
import { InvalidAgentChangeError, StaleAgentVersionError, UnknownAgentError } from './errors';
import { readAgentActivity } from './spend';

interface StoredAgent {
  key: string;
  enabled: boolean;
  model_tier: string;
  instructions: string;
  daily_budget_microusd: string | number;
  version: number;
  updated_at: Date | string;
}

const COLUMNS =
  'key, enabled, model_tier, instructions, daily_budget_microusd, version, updated_at';

export interface AgentPolicy {
  readonly enabled: boolean;
  readonly modelTier: string;
  readonly instructions: string;
  readonly dailyBudgetMicrousd: number;
}

type StoredAgents = ReadonlyMap<string, StoredAgent>;

async function readStoredAgents(
  db: DatabaseAdapter,
  keys: readonly ImprovementAgentKey[],
): Promise<StoredAgents> {
  const rows = await db.query<StoredAgent>(
    `select ${COLUMNS} from public.improvement_agents where key = any($1::text[])`,
    [[...keys]],
  );
  return new Map(rows.map((row) => [row.key, row]));
}

/** The stored tier only while the definition still offers it: a retired tier falls back. */
function tierFor(definition: ImprovementAgentDefinition, stored: StoredAgents): string {
  const owner = IMPROVEMENT_AGENTS[definition.tierOf ?? definition.key];
  const tier = stored.get(owner.key)?.model_tier;
  return tier && owner.modelTiers.includes(tier) ? tier : owner.defaultTier;
}

async function policyFrom(
  db: DatabaseAdapter,
  definition: ImprovementAgentDefinition,
  stored: StoredAgents,
): Promise<AgentPolicy> {
  const row = stored.get(definition.key);
  const enabled =
    definition.key === 'support_assistant'
      ? (await readPlatformLever(SUPPORT_AGENT_LEVER, db)).effective === 'on'
      : (row?.enabled ?? true);
  return {
    enabled,
    modelTier: tierFor(definition, stored),
    instructions: definition.editable.instructions ? (row?.instructions ?? '') : '',
    dailyBudgetMicrousd:
      definition.editable.dailyBudget && row
        ? Number(row.daily_budget_microusd)
        : definition.defaultDailyBudgetMicrousd,
  };
}

function storedKeysFor(definition: ImprovementAgentDefinition): ImprovementAgentKey[] {
  return definition.tierOf ? [definition.key, definition.tierOf] : [definition.key];
}

export async function readAgentPolicy(
  db: DatabaseAdapter,
  key: ImprovementAgentKey,
): Promise<AgentPolicy> {
  const definition = IMPROVEMENT_AGENTS[key];
  return policyFrom(db, definition, await readStoredAgents(db, storedKeysFor(definition)));
}

async function viewOf(
  db: DatabaseAdapter,
  definition: ImprovementAgentDefinition,
  stored: StoredAgents,
): Promise<ImprovementAgentView> {
  const policy = await policyFrom(db, definition, stored);
  const activity = await readAgentActivity(db, definition.key);
  const row = stored.get(definition.key);
  const finished = activity.completed30d + activity.failed30d;
  return {
    key: definition.key,
    name: definition.name,
    role: definition.role,
    tools: [...definition.tools],
    limits: [...definition.limits],
    enabled: policy.enabled,
    modelTier: policy.modelTier,
    // One entry is a fact, not a choice: the console offers a choice only when there are two.
    modelTiers: definition.tierOf ? [policy.modelTier] : [...definition.modelTiers],
    instructions: policy.instructions,
    instructionsEditable: definition.editable.instructions,
    dailyBudgetMicrousd: policy.dailyBudgetMicrousd,
    spentTodayMicrousd: activity.spentTodayMicrousd,
    running: activity.running,
    completed30d: activity.completed30d,
    failed30d: activity.failed30d,
    costPerTaskMicrousd:
      finished > 0 && activity.spent30dMicrousd > 0
        ? Math.round(activity.spent30dMicrousd / finished)
        : null,
    version: row?.version ?? 0,
    updatedAt: row ? new Date(row.updated_at).toISOString() : null,
  };
}

export async function listAgents(db: DatabaseAdapter): Promise<ImprovementAgentView[]> {
  const stored = await readStoredAgents(db, IMPROVEMENT_AGENT_KEYS);
  const views: ImprovementAgentView[] = [];
  for (const key of IMPROVEMENT_AGENT_KEYS) {
    views.push(await viewOf(db, IMPROVEMENT_AGENTS[key], stored));
  }
  return views;
}

function assertOffered(
  definition: ImprovementAgentDefinition,
  change: ImprovementAgentChange,
): void {
  if (definition.key === 'support_assistant') {
    throw new InvalidAgentChangeError(
      'The support assistant is switched on and off with its own lever, and its limits are the support settings.',
    );
  }
  if (change.enabled !== undefined && !definition.editable.enabled) {
    throw new InvalidAgentChangeError(`${definition.name} cannot be switched here.`);
  }
  if (change.instructions !== undefined && !definition.editable.instructions) {
    throw new InvalidAgentChangeError(`${definition.name} takes no instructions.`);
  }
  if (change.dailyBudgetMicrousd !== undefined && !definition.editable.dailyBudget) {
    throw new InvalidAgentChangeError(`${definition.name} spends nothing, so it has no budget.`);
  }
  if (change.modelTier !== undefined) {
    if (definition.tierOf) {
      throw new InvalidAgentChangeError(
        `${definition.name} works on the same model tier as the ${IMPROVEMENT_AGENTS[definition.tierOf].name.toLowerCase()}.`,
      );
    }
    if (!definition.modelTiers.includes(change.modelTier)) {
      throw new InvalidAgentChangeError(`${definition.name} does not offer that model tier.`);
    }
  }
}

/**
 * Stores what the founder changed. A key without a row has version 0, so the first change
 * is an insert and two people making it at once cannot both win.
 */
export async function updateAgent(
  tx: DatabaseAdapter,
  input: { key: string; change: ImprovementAgentChange; actorUserId: string },
): Promise<ImprovementAgentView> {
  if (!isImprovementAgentKey(input.key)) throw new UnknownAgentError(input.key);
  const definition = IMPROVEMENT_AGENTS[input.key];
  const { change } = input;
  assertOffered(definition, change);

  const [current] = await tx.query<StoredAgent>(
    `select ${COLUMNS} from public.improvement_agents where key = $1 for update`,
    [input.key],
  );
  if ((current?.version ?? 0) !== change.expectedVersion) {
    throw new StaleAgentVersionError(current?.version ?? 0);
  }
  const values = [
    input.key,
    change.enabled ?? current?.enabled ?? true,
    change.modelTier ?? current?.model_tier ?? definition.defaultTier,
    change.instructions ?? current?.instructions ?? '',
    change.dailyBudgetMicrousd ??
      (current ? Number(current.daily_budget_microusd) : definition.defaultDailyBudgetMicrousd),
    input.actorUserId,
  ];
  const [saved] = current
    ? await tx.query<StoredAgent>(
        `update public.improvement_agents
            set enabled = $2, model_tier = $3, instructions = $4, daily_budget_microusd = $5,
                updated_by = $6, version = version + 1
          where key = $1
          returning ${COLUMNS}`,
        values,
      )
    : await tx.query<StoredAgent>(
        `insert into public.improvement_agents
           (key, enabled, model_tier, instructions, daily_budget_microusd, updated_by)
         values ($1, $2, $3, $4, $5, $6)
         on conflict (key) do nothing
         returning ${COLUMNS}`,
        values,
      );
  // Someone else stored the first row between the read and this insert.
  if (!saved) throw new StaleAgentVersionError(1);
  return viewOf(tx, definition, await readStoredAgents(tx, storedKeysFor(definition)));
}
