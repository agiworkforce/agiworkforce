import 'server-only';

import { ADS_SURFACES } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { after } from 'next/server';

import type { FlagSubject } from '@/lib/feature-flags/evaluate-flags';
import { evaluateFlagsForSubject } from '@/lib/feature-flags/flag-evaluation-service';
import { logger } from '@/lib/logger';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { getNeonDb } from '@/lib/server/neon-db';

import { ADS_FLAG_KEYS, adsFlagOn } from './flags';

/**
 * Records what the server knew about one saved chat-route answer, for the
 * eligibility rule. The chat route calls this and nothing else from the ads
 * module. It is plain on purpose: the facts arrive as a plain object, so
 * nothing here imports the chat route, its tool loop, its prompts or its stream.
 *
 * Every fact is true when the thing was present, false when it was not, and
 * absent when the server did not record it. Absent is stored as null, and null
 * is ineligible, so a fact nobody wrote can only ever mean no ad.
 */
export interface AdTurnFactsInput {
  messageId: string;
  conversationId: string;
  userId: string;
  /** The active workspace, if any. Only whether there was one is kept. */
  organizationId: string | null;
  surface: string;
  planTier: string | null;
  taskType: string | null;
  /** The subject the master switch is evaluated for: the turn's plan and surface. */
  flagSubject: FlagSubject;
  temporaryChat?: boolean | null;
  workMode?: boolean | null;
  agentTurn?: boolean | null;
  cloudHost?: boolean | null;
  researchMode?: boolean | null;
  cloudRun?: boolean | null;
  toolUsed?: boolean | null;
  sourcesCited?: boolean | null;
  googleUserData?: boolean | null;
  untrustedContext?: boolean | null;
  attachmentsPresent?: boolean | null;
  largeFileTurn?: boolean | null;
  projectSourcesPresent?: boolean | null;
  healthSpace?: boolean | null;
  memoryInContext?: boolean | null;
  memoryCited?: boolean | null;
  pastChatsCited?: boolean | null;
  sensitiveContext?: boolean | null;
  zeroDataRetentionOnly?: boolean | null;
  noTrainingOnly?: boolean | null;
}

const FACT_COLUMNS = [
  ['temporary_chat', 'temporaryChat'],
  ['work_mode', 'workMode'],
  ['agent_turn', 'agentTurn'],
  ['cloud_host', 'cloudHost'],
  ['research_mode', 'researchMode'],
  ['cloud_run', 'cloudRun'],
  ['tool_used', 'toolUsed'],
  ['sources_cited', 'sourcesCited'],
  ['google_user_data', 'googleUserData'],
  ['untrusted_context', 'untrustedContext'],
  ['attachments_present', 'attachmentsPresent'],
  ['large_file_turn', 'largeFileTurn'],
  ['project_sources_present', 'projectSourcesPresent'],
  ['health_space', 'healthSpace'],
  ['memory_in_context', 'memoryInContext'],
  ['memory_cited', 'memoryCited'],
  ['past_chats_cited', 'pastChatsCited'],
  ['sensitive_context', 'sensitiveContext'],
  ['zero_data_retention_only', 'zeroDataRetentionOnly'],
  ['no_training_only', 'noTrainingOnly'],
] as const satisfies readonly (readonly [string, keyof AdTurnFactsInput])[];

/** Booleans that a later save of the same answer can only move towards ineligible. */
const MERGED_FACTS = ['workspace_turn', ...FACT_COLUMNS.map(([column]) => column)] as const;

const COLUMNS = [
  'message_id',
  'user_id',
  'conversation_id',
  'surface',
  'plan_tier',
  'task_type',
  ...MERGED_FACTS,
  'created_at',
];

type FactsRow = Record<string, unknown>;

/*
 * A Continue saves the same answer again under the same message id. The table
 * grants this role no UPDATE, so the earlier row is taken out and written back
 * merged: true beats false, unknown beats false, a changed plan or task type
 * becomes unknown, and the first save's time is kept so a Continue cannot
 * extend the thirty days.
 */
const TAKE_PRIOR_SQL = `delete from public.ad_turn_facts
  where message_id = $1 and user_id = $2 and conversation_id = $3
  returning plan_tier, task_type, created_at, ${MERGED_FACTS.join(', ')}`;

const INSERT_SQL = `insert into public.ad_turn_facts (${COLUMNS.join(', ')})
  values (${COLUMNS.map((column, index) =>
    column === 'created_at' ? `coalesce($${index + 1}::timestamptz, now())` : `$${index + 1}`,
  ).join(', ')})
  on conflict (message_id) do nothing
  returning message_id`;

const DROP_SQL = `delete from public.ad_turn_facts
  where message_id = $1 and user_id = $2 and conversation_id = $3`;

/** Concurrent saves of one answer are rare; past this many the row is dropped, which is no ad. */
const MERGE_ATTEMPTS = 3;

function towardIneligible(earlier: unknown, later: unknown): boolean | null {
  if (earlier === true || later === true) return true;
  if (earlier === false && later === false) return false;
  return null;
}

function earliest(left: unknown, right: unknown): unknown {
  if (left === null || left === undefined) return right ?? null;
  if (right === null || right === undefined) return left;
  return new Date(String(left)).getTime() <= new Date(String(right)).getTime() ? left : right;
}

/** Exported for its test: the merge of an earlier row into a later save. */
export function mergeAdTurnFacts(later: FactsRow, earlier: FactsRow): FactsRow {
  const merged: FactsRow = { ...later };
  for (const column of MERGED_FACTS) {
    merged[column] = towardIneligible(earlier[column], later[column]);
  }
  for (const column of ['plan_tier', 'task_type']) {
    merged[column] = earlier[column] === later[column] ? later[column] : null;
  }
  merged['created_at'] = earliest(earlier['created_at'], later['created_at']);
  return merged;
}

function rowFor(input: AdTurnFactsInput): FactsRow {
  return {
    message_id: input.messageId,
    user_id: input.userId,
    conversation_id: input.conversationId,
    surface: input.surface,
    plan_tier: input.planTier,
    task_type: input.taskType,
    workspace_turn: input.organizationId !== null,
    ...Object.fromEntries(FACT_COLUMNS.map(([column, key]) => [column, input[key] ?? null])),
    created_at: null,
  };
}

export interface AdTurnFactsDeps {
  servingOn: (subject: FlagSubject) => Promise<boolean>;
  databaseFor: (scope: { userId: string; organizationId: string | null }) => DatabaseAdapter;
}

const defaultDeps: AdTurnFactsDeps = {
  servingOn: async (subject) =>
    adsFlagOn(
      await evaluateFlagsForSubject(subject, {
        keyPrefix: ADS_FLAG_KEYS.serving,
        failClosed: true,
      }),
      ADS_FLAG_KEYS.serving,
    ),
  databaseFor: (scope) => createClaimedUserScopedDb(getNeonDb(), scope),
};

/**
 * Returns before any query unless the master switch reads on, and never throws:
 * a failure is logged and leaves no row, which means no ad.
 */
export async function recordAdTurnFacts(
  input: AdTurnFactsInput,
  deps: AdTurnFactsDeps = defaultDeps,
): Promise<void> {
  try {
    if (!(ADS_SURFACES as readonly string[]).includes(input.surface)) return;
    if (!(await deps.servingOn(input.flagSubject))) return;
    const db = deps.databaseFor({ userId: input.userId, organizationId: input.organizationId });
    const key = [input.messageId, input.userId, input.conversationId];
    let row = rowFor(input);
    for (let attempt = 0; attempt < MERGE_ATTEMPTS; attempt += 1) {
      for (const earlier of await db.query<FactsRow>(TAKE_PRIOR_SQL, key)) {
        row = mergeAdTurnFacts(row, earlier);
      }
      const written = await db.query(
        INSERT_SQL,
        COLUMNS.map((column) => row[column] ?? null),
      );
      if (written.length > 0) return;
    }
    await db.query(DROP_SQL, key);
    logger.warn(
      { event: 'ads_turn_facts_contended' },
      '[ads] concurrent saves of one answer; its facts row was dropped, so it stays ineligible',
    );
  } catch (error) {
    logger.error(
      {
        event: 'ads_turn_facts_failed',
        errorKind: error instanceof Error ? error.name : 'unknown',
      },
      '[ads] the turn facts were not recorded; the turn stays ineligible',
    );
  }
}

/**
 * Not awaited: scheduled with `after()` where a request scope exists, and as a
 * detached promise otherwise. A throw from `after()` is logged and the write runs
 * detached; a throw from the write is logged and leaves no row.
 */
export function scheduleAdTurnFacts(input: AdTurnFactsInput): void {
  try {
    after(() => recordAdTurnFacts(input));
  } catch (error) {
    logger.info(
      {
        event: 'ads_turn_facts_detached',
        errorKind: error instanceof Error ? error.name : 'unknown',
      },
      '[ads] no request scope to defer the turn facts into; recording them detached',
    );
    void recordAdTurnFacts(input);
  }
}
