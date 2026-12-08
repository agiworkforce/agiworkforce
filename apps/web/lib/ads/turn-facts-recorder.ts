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

const COLUMNS = [
  'message_id',
  'user_id',
  'conversation_id',
  'surface',
  'plan_tier',
  'task_type',
  'workspace_turn',
  ...FACT_COLUMNS.map(([column]) => column),
];

const INSERT_SQL = `insert into public.ad_turn_facts (${COLUMNS.join(', ')})
  values (${COLUMNS.map((_, index) => `$${index + 1}`).join(', ')})
  on conflict (message_id) do nothing`;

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
    await db.query(INSERT_SQL, [
      input.messageId,
      input.userId,
      input.conversationId,
      input.surface,
      input.planTier,
      input.taskType,
      input.organizationId !== null,
      ...FACT_COLUMNS.map(([, key]) => input[key] ?? null),
    ]);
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
 * detached promise otherwise. A throw, `after()` itself included, is logged and
 * leaves no row.
 */
export function scheduleAdTurnFacts(input: AdTurnFactsInput): void {
  try {
    after(() => recordAdTurnFacts(input));
  } catch {
    void recordAdTurnFacts(input);
  }
}
