import 'server-only';

import type { AgentEventStopReason, AgentTaskState } from '@agiworkforce/types/protocol';

import { z } from 'zod';

import {
  GENERATED_FILE_SURFACES,
  GeneratedFileWireSchema,
  managedCloudAgentRunPath,
  parseAgentEventDelta,
  type GeneratedFileWire,
} from '@agiworkforce/cloud-contracts';
import { resolveGeneratedFileKind, type AgentEventEnvelope } from '@agiworkforce/types';
import { citedSourcesFirst } from '@agiworkforce/unified-chat/message-sources';
import { finishOpenTurnActivity, foldTurnEvidence } from '@agiworkforce/unified-chat/turn-evidence';

import { logger } from '@/lib/logger';

import {
  canPersistAssistantTurn,
  continuesSavedAnswer,
  FAILED_ASSISTANT_TURN_REASON,
  persistAssistantTurn,
  TRUNCATED_ASSISTANT_TURN_REASON,
  type AssistantTurnSnapshot,
  type DurableAdTurnFacts,
  type PersistedTurnStreamError,
} from '@/app/api/llm/v1/chat/completions/lib/assistant-turn-persistence';
import { recordStoppedRunAssistantTurn } from '@/app/api/llm/v1/chat/completions/lib/stopped-run-turn';
import { earlierTurnStands } from '@/app/api/llm/v1/chat/completions/lib/replaced-turn';
import {
  failureIsUncharged,
  type FailedTurnEnd,
} from '@/app/api/llm/v1/chat/completions/lib/turn-charge';
import {
  eventCarriesReasoning,
  eventDelivers,
  providerRanTool,
  researchDeliveredNothing,
  TOOL_ACTIVITY_EVENT_TYPES,
} from '@/app/api/llm/v1/chat/completions/lib/turn-delivery';
import { unfinishedStepCopy } from '@/app/api/llm/v1/chat/completions/lib/upstream-error-copy';
import {
  buildPersistedTurnResearch,
  type PersistedTurnResearch,
} from '@/app/api/llm/v1/chat/completions/lib/assistant-turn-research';
import {
  AssistantTurnSourceCollector,
  type PersistedTurnGeneratedFile,
} from '@/app/api/llm/v1/chat/completions/lib/assistant-turn-sources';
import {
  readRunResearchReport,
  recordResearchRunSettledCost,
} from '@/lib/services/research-report-settlement';
import type { ProcessedRequest } from '@/app/api/llm/v1/chat/completions/lib/request-processor';
import {
  getCloudAgentExecutionUsage,
  summarizeCloudAgentRunOutcome,
  type CloudAgentExecutionUsage,
  type CloudAgentOperationOutcome,
} from '@/lib/services/cloud-agent-execution-service';
import {
  finalizeObservedManagedUsage,
  absorbedTurnCost,
  observedTurnCost,
} from '@/lib/services/managed-usage-accounting-service';
import { settleFreeTrialRequest } from '@/lib/services/free-trial-service';
import { observeFreeLaneSettlement } from '@/lib/services/free-lane/runtime-state-service';
import {
  completeCloudAgentApprovalCheckpoint,
  readCloudAgentRunAssistantText,
  recordCloudAgentRunSettledUsage,
  transitionCloudAgentRun,
} from '@/lib/services/cloud-agent-run-service';
import { getNeonDb } from '@/lib/server/neon-db';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { recordManagedAutoMemoryTurn } from '@/lib/services/managed-auto-memory-service';
import {
  cloudAgentWorkflowBillingKey,
  type CloudAgentWorkflowBilling,
  type CloudAgentWorkflowInput,
} from '../cloud-agent-workflow-input';

export type WorkflowTerminalOutcome =
  'completed' | 'failed' | 'cancelled' | 'awaiting_input' | 'paused';

export function terminalState(outcome: WorkflowTerminalOutcome): AgentTaskState | null {
  switch (outcome) {
    case 'completed':
      return 'ready_for_review';
    case 'failed':
      return 'failed';
    case 'cancelled':
      return 'cancelled';
    case 'awaiting_input':
    case 'paused':
      return null;
  }
}

export const PARTIAL_COMPLETION_HEADING = 'Some steps of this run did not finish:';

/**
 * What did not land, in the product's words. The receipts' own reasons are a
 * provider's or a tool's text and stay there for staff; a provider attempt the
 * loop retried or rotated past is not a step that failed and never gets here.
 */
function partialCompletionNote(failures: readonly CloudAgentOperationOutcome[]): string {
  const lines = [
    ...new Set(
      failures.map((failure) =>
        unfinishedStepCopy({
          kind: failure.operationKind,
          confirmed: failure.status !== 'outcome_unknown',
        }),
      ),
    ),
  ];
  if (lines.length === 0) return '';
  return `\n\n${PARTIAL_COMPLETION_HEADING}\n${lines.map((line) => `- ${line}`).join('\n')}`;
}

const FINISH_REASON_BY_STOP_REASON: Readonly<Partial<Record<AgentEventStopReason, string>>> = {
  'end-turn': 'stop',
  'stop-sequence': 'stop',
  'max-tokens': 'length',
  refusal: 'content_filter',
  error: 'error',
};

/**
 * `undefined` when the turn has no final reason to record (cancelled, parked on
 * an approval, or the journal holds no closing stop), which leaves the value a
 * client already saved on the row alone. A turn that failed ended on `error`,
 * the finish the live stream closed it with, so a reload still reads it as failed.
 */
async function workflowFinishReason(
  db: ReturnType<typeof getNeonDb>,
  input: CloudAgentWorkflowInput,
  outcome: WorkflowTerminalOutcome,
): Promise<string | undefined> {
  if (outcome === 'failed') return 'error';
  if (outcome !== 'completed') return undefined;
  let reason: string | null | undefined;
  try {
    const scopedDb = createClaimedUserScopedDb(db, {
      userId: input.userId,
      organizationId: input.processed.organizationId ?? null,
    });
    const rows = await scopedDb.query<{ reason: string | null }>(
      `select envelope->'event'->>'reason' as reason
         from public.cloud_agent_events
        where run_id = $1 and user_id = $2
          and envelope->'event'->>'type' = 'stop'
        order by sequence desc
        limit 1`,
      [input.runId, input.userId],
    );
    reason = rows[0]?.reason;
  } catch (error) {
    logger.warn({ error, runId: input.runId }, 'workflow finish reason read failed');
    return undefined;
  }
  return typeof reason === 'string'
    ? FINISH_REASON_BY_STOP_REASON[reason as AgentEventStopReason]
    : undefined;
}

/**
 * The failure the run last journalled, in the `streamError` shape the chat
 * stream stores: the same sentence the live `error` event showed the reader.
 */
function journalledFailure(
  envelopes: readonly AgentEventEnvelope[],
): PersistedTurnStreamError | undefined {
  for (let index = envelopes.length - 1; index >= 0; index -= 1) {
    const event = envelopes[index]?.event;
    if (event?.type !== 'error') continue;
    return {
      message: event.message,
      ...(event.code ? { code: event.code } : {}),
      ...(typeof event.retryable === 'boolean' ? { retryable: event.retryable } : {}),
      ...(typeof event.retryAfterSeconds === 'number'
        ? { retryAfterSeconds: event.retryAfterSeconds }
        : {}),
      ...(event.requestId ? { requestId: event.requestId } : {}),
    };
  }
  return undefined;
}

// The run's own receipts, across every leg and resume of it: a step that
// continues keeps nothing in memory, so the journal is the only place every
// file the turn attached is still recorded. The catalog row supplies what the
// event does not carry, the same values the live `x_generated_files` frame sent.
const SELECT_RUN_GENERATED_FILES_SQL = `select event.envelope,
            asset.byte_size,
            asset.metadata as asset_metadata
       from public.cloud_agent_events event
       join public.media_assets asset
         on asset.id = case
              when event.envelope->'event'->>'artifactId'
                     ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                then (event.envelope->'event'->>'artifactId')::uuid
            end
        and asset.user_id = event.user_id
        and asset.deleted_at is null
      where event.run_id = $1
        and event.user_id = $2
        and event.envelope->'event'->>'type' = 'artifact-produced'
      order by event.sequence`;

const StoredGeneratedFileMetadataSchema = z.object({
  checksumSha256: z.string().optional().catch(undefined),
  renderIdentity: z.string().optional().catch(undefined),
  surface: z.enum(GENERATED_FILE_SURFACES).optional().catch(undefined),
  previewable: z.boolean().optional().catch(undefined),
});

function generatedFileWireFromReceipt(row: {
  envelope: unknown;
  byte_size: number | string | null;
  asset_metadata: unknown;
}): GeneratedFileWire | null {
  const event = parseAgentEventDelta(row.envelope)?.event;
  if (event?.type !== 'artifact-produced') return null;
  const stored = StoredGeneratedFileMetadataSchema.safeParse(row.asset_metadata);
  const metadata = stored.success ? stored.data : {};
  const catalogedBytes = Number(row.byte_size);
  const wire = GeneratedFileWireSchema.safeParse({
    id: event.artifactId,
    file_name: event.name,
    mime_type: event.mimeType,
    uri: event.uri,
    byte_count:
      event.sizeBytes ?? (Number.isFinite(catalogedBytes) ? Math.max(0, catalogedBytes) : 0),
    kind: resolveGeneratedFileKind(event.name, event.mimeType),
    ...(metadata.checksumSha256 ? { checksum_sha256: metadata.checksumSha256 } : {}),
    ...(metadata.renderIdentity ? { render_identity: metadata.renderIdentity } : {}),
    ...(metadata.surface ? { surface: metadata.surface } : {}),
    ...(metadata.previewable === undefined ? {} : { previewable: metadata.previewable }),
  });
  return wire.success ? wire.data : null;
}

async function readRunGeneratedFiles(
  db: ReturnType<typeof getNeonDb>,
  input: CloudAgentWorkflowInput,
): Promise<readonly PersistedTurnGeneratedFile[] | undefined> {
  try {
    const scopedDb = createClaimedUserScopedDb(db, {
      userId: input.userId,
      organizationId: input.processed.organizationId ?? null,
    });
    const rows = await scopedDb.query<{
      envelope: unknown;
      byte_size: number | string | null;
      asset_metadata: unknown;
    }>(SELECT_RUN_GENERATED_FILES_SQL, [input.runId, input.userId]);
    const collector = new AssistantTurnSourceCollector();
    collector.ingestGeneratedFileWires(
      rows.flatMap((row) => {
        const wire = generatedFileWireFromReceipt(row);
        return wire ? [wire] : [];
      }),
    );
    return collector.generatedFilesSnapshot();
  } catch (error) {
    logger.warn(
      { error, runId: input.runId },
      "The run's generated files could not be read; the turn is saved without them",
    );
    return undefined;
  }
}

// Every event of the run, across its legs and resumes: the same envelopes the
// browser folds live and replays on return, so the steps and pages saved here
// are the ones a watched turn would have saved.
const SELECT_RUN_EVENT_ENVELOPES_SQL = `select envelope
       from public.cloud_agent_events
      where run_id = $1
        and user_id = $2
      order by sequence`;

const OPEN_ACTIVITY_CLOSE_STATUS: Readonly<
  Record<WorkflowTerminalOutcome, 'completed' | 'failed' | 'cancelled' | null>
> = {
  completed: 'completed',
  failed: 'failed',
  cancelled: 'cancelled',
  awaiting_input: null,
  paused: null,
};

/*
 * What the run's journal shows about tools and sources, for the ads facts. Any
 * tool event counts as use (`TOOL_ACTIVITY_EVENT_TYPES`). The journal holds no
 * event for a page fetch or code run the provider made inside its own turn, so
 * the provider's billed count of one, from this leg's usage, counts too.
 * Absence counts as "none" only when the journal holds the turn's normal
 * closing stop, so a journal that was cut short reads as unknown.
 */
const AD_NORMAL_STOP_REASONS: ReadonlySet<string> = new Set([
  'end-turn',
  'stop-sequence',
  'max-tokens',
]);

type LegToolUsage = Pick<
  CloudAgentExecutionUsage,
  'inputTokens' | 'outputTokens' | 'webSearchRequests' | 'webFetchRequests' | 'hostedCodeExecution'
>;

function adJournalEvidence(
  envelopes: readonly AgentEventEnvelope[],
  searchResultCount: number,
  providerToolRan: boolean,
): DurableAdTurnFacts {
  const settled = envelopes.some(
    ({ event }) => event.type === 'stop' && AD_NORMAL_STOP_REASONS.has(event.reason),
  );
  const toolRan =
    providerToolRan || envelopes.some(({ event }) => TOOL_ACTIVITY_EVENT_TYPES.has(event.type));
  const sourced =
    searchResultCount > 0 || envelopes.some(({ event }) => event.type === 'source-list');
  return {
    path: 'durable',
    toolUsed: toolRan ? true : settled ? false : undefined,
    sourcesCited: sourced ? true : settled ? false : undefined,
  };
}

async function readRunStreamEvidence(
  db: ReturnType<typeof getNeonDb>,
  input: CloudAgentWorkflowInput,
  outcome: WorkflowTerminalOutcome,
  settlementState: AgentTaskState | null,
  answerText: string,
  providerToolRan: boolean,
): Promise<{
  streamEvidence: AssistantTurnSnapshot['streamEvidence'];
  adEvidence: DurableAdTurnFacts | undefined;
  failure: PersistedTurnStreamError | undefined;
}> {
  try {
    const scopedDb = createClaimedUserScopedDb(db, {
      userId: input.userId,
      organizationId: input.processed.organizationId ?? null,
    });
    const rows = await scopedDb.query<{ envelope: unknown }>(SELECT_RUN_EVENT_ENVELOPES_SQL, [
      input.runId,
      input.userId,
    ]);
    const envelopes = rows.flatMap((row): AgentEventEnvelope[] => {
      const envelope = parseAgentEventDelta(row.envelope);
      return envelope ? [envelope] : [];
    });
    const folded = foldTurnEvidence(envelopes);
    const adEvidence = adJournalEvidence(envelopes, folded.searchResults.length, providerToolRan);
    const failure = journalledFailure(envelopes);
    if (!folded.agentActivity) return { streamEvidence: undefined, adEvidence, failure };
    const close = OPEN_ACTIVITY_CLOSE_STATUS[outcome];
    const agentActivity = close
      ? finishOpenTurnActivity(folded.agentActivity, {
          status: close === 'completed' && settlementState === 'partial' ? 'partial' : close,
          completedAtMs: folded.agentActivity.updatedAtMs,
        })
      : folded.agentActivity;
    return {
      streamEvidence: {
        agentActivity,
        searchResults: citedSourcesFirst(answerText, folded.searchResults),
      },
      adEvidence,
      failure,
    };
  } catch (error) {
    logger.warn(
      { error, runId: input.runId },
      "The run's steps and sources could not be rebuilt; the turn is saved without them",
    );
    return { streamEvidence: undefined, adEvidence: undefined, failure: undefined };
  }
}

/**
 * What a failed run had given the person, across its legs. Undefined when the journal cannot say:
 * the run is then charged for what it used.
 */
async function failedRunEnd(
  db: ReturnType<typeof getNeonDb>,
  input: CloudAgentWorkflowInput,
  usage: LegToolUsage,
): Promise<FailedTurnEnd | undefined> {
  try {
    const scopedDb = createClaimedUserScopedDb(db, {
      userId: input.userId,
      organizationId: input.processed.organizationId ?? null,
    });
    if (input.research) {
      const report = await readRunResearchReport(scopedDb, {
        userId: input.userId,
        requestId: input.processed.requestId,
      });
      return report
        ? { deliveredNothing: researchDeliveredNothing(report), reasoningDelivered: false }
        : undefined;
    }
    const rows = await scopedDb.query<{ envelope: unknown }>(SELECT_RUN_EVENT_ENVELOPES_SQL, [
      input.runId,
      input.userId,
    ]);
    const events = rows.flatMap((row) => {
      const envelope = parseAgentEventDelta(row.envelope);
      return envelope ? [envelope.event] : [];
    });
    if (events.length === 0 || events.length < rows.length) return undefined;
    return {
      deliveredNothing: !providerRanTool(usage) && !events.some(eventDelivers),
      reasoningDelivered: events.some(eventCarriesReasoning),
    };
  } catch (error) {
    logger.warn(
      { error, runId: input.runId },
      'What a failed run had delivered could not be read; it is charged for what it used',
    );
    return undefined;
  }
}

async function persistWorkflowAssistantTurn(
  db: ReturnType<typeof getNeonDb>,
  input: CloudAgentWorkflowInput,
  serving: ProcessedRequest,
  outcome: WorkflowTerminalOutcome,
  usage: LegToolUsage,
  settlement: { state: AgentTaskState | null; note: string },
  research: PersistedTurnResearch | null,
  safetyStop: {
    readonly stopped: boolean;
    readonly declined: boolean;
    readonly sentenceShown: boolean;
  } = {
    stopped: false,
    declined: false,
    sentenceShown: true,
  },
): Promise<void> {
  const safetyStopped = safetyStop.stopped || safetyStop.declined;
  const processed = input.processed as ProcessedRequest;
  if (!canPersistAssistantTurn(processed)) return;

  const journal = await readCloudAgentRunAssistantText(db, {
    userId: input.userId,
    runId: input.runId,
  });
  // The declined sentence ended on the wire as an answer ends (`stop`), which
  // is what the inline and direct paths store; the journal's canonical stop is
  // `refusal`, which would draw the "stopped" line under it on reload. A
  // continued leg blocked before its own text showed no sentence: the earlier
  // answer stays on screen and keeps the journal's `refusal`, and its line.
  const finishReason =
    safetyStop.declined && safetyStop.sentenceShown
      ? 'stop'
      : await workflowFinishReason(db, input, outcome);
  const generatedFiles = await readRunGeneratedFiles(db, input);
  const { streamEvidence, adEvidence, failure } = await readRunStreamEvidence(
    db,
    input,
    outcome,
    settlement.state,
    journal.text,
    providerRanTool(usage),
  );
  // The chat route's own first leg is recorded only when it finished whole. A
  // continued or resumed leg is recorded on every save, however it ended, so
  // the row an earlier leg left can only move towards ineligible.
  const continuationLeg =
    Boolean(input.continuation) ||
    Boolean(input.predecessorApproval) ||
    continuesSavedAnswer(processed);
  const plainFirstLeg =
    outcome === 'completed' &&
    settlement.state === 'ready_for_review' &&
    !continuationLeg &&
    !input.research;
  const legFailed = outcome === 'failed' || finishReason === 'error';
  const cutShort = legFailed || outcome === 'cancelled';
  // A continuation leg always saves facts (the merge moves the earlier row
  // towards ineligible); a first leg the safety layer stopped saves none.
  const adFacts: DurableAdTurnFacts | undefined = continuationLeg
    ? (adEvidence ?? { path: 'durable', toolUsed: undefined, sourcesCited: undefined })
    : plainFirstLeg && !safetyStopped
      ? adEvidence
      : undefined;
  await persistAssistantTurn({
    processed,
    userId: input.userId,
    ...(adFacts ? { recordAdTurnFacts: adFacts, continuationLeg } : {}),
    snapshot: {
      content: `${journal.text}${settlement.note}`,
      model: serving.chatRequest.model,
      provider: serving.provider,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      truncated: cutShort,
      ...(cutShort
        ? {
            truncationReason: legFailed
              ? FAILED_ASSISTANT_TURN_REASON
              : TRUNCATED_ASSISTANT_TURN_REASON,
          }
        : {}),
      ...(finishReason === undefined ? {} : { finishReason }),
      // Stored as the chat stream stores a provider failure, so a reload shows
      // why the answer failed rather than an answer that looks finished. A leg
      // whose journal holds no failure keeps the `error` finish, never a made-up one.
      ...(legFailed && failure ? { streamError: failure } : {}),
      interactiveCards: journal.interactiveCards,
      ...(generatedFiles ? { generatedFiles } : {}),
      ...(streamEvidence ? { streamEvidence } : {}),
      ...(research ? { research } : {}),
      runReference: {
        runId: input.runId,
        runPath: managedCloudAgentRunPath(input.runId),
        lastSequence: journal.lastSequence,
        state: settlement.state ?? (outcome === 'paused' ? 'paused' : 'awaiting_input'),
      },
    },
  });
}

/**
 * A finished turn is only `completed` when every step of it was. The receipts
 * already record which steps failed, so the run ends in the `partial` state
 * 0196 allows rather than claiming work that did not land.
 */
async function resolveSettlement(
  db: ReturnType<typeof getNeonDb>,
  input: CloudAgentWorkflowInput,
  outcome: WorkflowTerminalOutcome,
): Promise<{ state: AgentTaskState | null; note: string }> {
  const state = terminalState(outcome);
  if (state !== 'ready_for_review') return { state, note: '' };

  const summary = await summarizeCloudAgentRunOutcome(db, {
    userId: input.userId,
    runId: input.runId,
  });
  if (summary.status !== 'completed_partial') return { state, note: '' };
  return {
    state: 'partial',
    note: partialCompletionNote([...summary.failures, ...summary.unresolved]),
  };
}

/**
 * Release whichever reservation paid for this invocation.
 *
 * Mirrors `buildManagedAgentStream`'s inline settle so a turn is metered the same
 * way on either transport: managed reservations finalize against observed usage
 * and yield a charged cost; free-trial reservations settle their reserved
 * micro-USD against measured provider cost and record no cents on the run (the
 * free tier is budgeted in micro-USD, not billed in cents).
 */
async function settleBilling(
  db: ReturnType<typeof getNeonDb>,
  billing: CloudAgentWorkflowBilling,
  input: CloudAgentWorkflowInput,
  serving: ProcessedRequest,
  outcome: WorkflowTerminalOutcome,
  usage: Awaited<ReturnType<typeof getCloudAgentExecutionUsage>>,
  errorClass: string | undefined,
  { uncharged, neverCharged }: { uncharged: boolean; neverCharged: boolean },
): Promise<{ costCents: number | null; costMicrousd: number | null }> {
  const provider = serving.provider;
  const model = serving.chatRequest.model;

  const attempt =
    outcome === 'completed' || outcome === 'failed' || outcome === 'cancelled'
      ? { outcome, errorClass }
      : null;
  if (billing.kind === 'managed') {
    const { kind: _kind, ...reservation } = billing;
    const managedUsageDb = createClaimedUserScopedDb(db, {
      userId: input.userId,
      organizationId: input.processed.organizationId ?? null,
    });
    const finalization = await finalizeObservedManagedUsage({
      reservation: { db: managedUsageDb, ...reservation },
      provider,
      model,
      usage,
      reason: `cloud_agent_workflow_${outcome}`,
      cancelled: outcome === 'cancelled' || outcome === 'failed',
      stopped: outcome === 'cancelled',
      ...(uncharged ? { uncharged, neverCharged } : {}),
      attempt,
    });
    return {
      costCents: finalization.actualCostCents,
      costMicrousd: finalization.actualCostMicrousd ?? null,
    };
  }

  await settleFreeTrialRequest({
    reservation: billing,
    // A turn parked on an approval has finished this invocation's work; the
    // resume reserves again. Settling it as anything but a normal completion
    // would leave free budget reserved against a turn that is no longer running.
    outcome: outcome === 'awaiting_input' || outcome === 'paused' ? 'completed' : outcome,
    attempt,
    ...(neverCharged ? { neverCharged } : {}),
    provider,
    model,
    cost: (uncharged ? absorbedTurnCost : observedTurnCost)(usage, { provider, model }),
    usage: {
      promptTokens: usage.inputTokens,
      completionTokens: usage.outputTokens,
      totalTokens: usage.inputTokens + usage.outputTokens,
      cacheReadInputTokens: usage.cacheReadTokens,
      cacheCreationInputTokens: usage.cacheWriteTokens,
      cacheCreation1hInputTokens: usage.cacheWrite1hTokens,
      cacheCreation12hInputTokens: usage.cacheWrite12hTokens,
    },
  });
  return { costCents: null, costMicrousd: null };
}

async function settledResearch(
  db: ReturnType<typeof getNeonDb>,
  input: CloudAgentWorkflowInput,
  costMicrousd: number | null,
): Promise<PersistedTurnResearch | null> {
  if (!input.research) return null;
  const scopedDb = createClaimedUserScopedDb(db, {
    userId: input.userId,
    organizationId: input.processed.organizationId ?? null,
  });
  const report = await readRunResearchReport(scopedDb, {
    userId: input.userId,
    requestId: input.processed.requestId,
  });
  if (!report) return null;
  if (costMicrousd !== null) {
    await recordResearchRunSettledCost(scopedDb, {
      userId: input.userId,
      requestId: input.processed.requestId,
      settledCostMicrousd: costMicrousd,
    });
  }
  return buildPersistedTurnResearch(report);
}

/** Exported for tests; not a Workflow step. `serving` is the route that answered, the opening one until failover rotates. */
export interface WorkflowSafetyStop {
  /**
   * The provider's safety layer blocked the turn before any content and the
   * tool loop ended it as the declined sentence (`ToolLoopOptions.onSafetyDeclined`).
   * The person sees a finished answer, but the usage settles as a block always
   * did: reported usage billed, none released, the attempt recorded under the
   * block's error class, no ad facts and no auto-memory call.
   */
  readonly safetyDeclined?: boolean;
  /**
   * False when the declined leg continued an answer already shown (Continue, an
   * approved step) and showed no sentence of its own. Absent means it was shown.
   */
  readonly declinedSentenceShown?: boolean;
  /** The run ended on a safety stop, before or after some text: no ad facts. */
  readonly safetyStopped?: boolean;
  /** The step that ended the run failed on the provider's side alone (`ToolLoopOptions.onProviderFault`). */
  readonly providerFault?: boolean;
}

/** The class a provider block was always settled under (`classifyEmptyTurn`). */
const SAFETY_DECLINED_ERROR_CLASS = 'content_blocked';

export async function settleWorkflowInvocation(
  input: CloudAgentWorkflowInput,
  outcome: WorkflowTerminalOutcome,
  serving?: ProcessedRequest,
  errorClass?: string,
  safetyStop: WorkflowSafetyStop = {},
): Promise<void> {
  const declined = safetyStop.safetyDeclined === true && outcome === 'completed';
  const db = getNeonDb();
  const servingRequest = serving ?? (input.processed as ProcessedRequest);
  const billingLedgerKey = cloudAgentWorkflowBillingKey(input.billing);
  const usage = await getCloudAgentExecutionUsage(db, {
    userId: input.userId,
    runId: input.runId,
    billingIdempotencyKey: billingLedgerKey,
  });
  const uncharged =
    outcome === 'failed' &&
    failureIsUncharged(
      input.processed as ProcessedRequest,
      errorClass,
      await failedRunEnd(db, input, usage),
    );
  const { costCents, costMicrousd } = await settleBilling(
    db,
    input.billing,
    input,
    servingRequest,
    declined ? 'failed' : outcome,
    usage,
    declined ? SAFETY_DECLINED_ERROR_CLASS : errorClass,
    { uncharged, neverCharged: uncharged && safetyStop.providerFault === true },
  );

  if (servingRequest.freeLane && usage.providerCalls > 0) {
    observeFreeLaneSettlement({
      routeId: servingRequest.freeLane.dispatchedRouteId,
      usage: { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens },
      succeeded: outcome === 'completed' && !declined,
    });
  }

  await recordCloudAgentRunSettledUsage(db, {
    userId: input.userId,
    runId: input.runId,
    billingIdempotencyKey: billingLedgerKey,
    usage: {
      providerCalls: usage.providerCalls,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      reasoningTokens: usage.reasoningTokens,
      costCents,
      ...(input.billing.kind === 'managed'
        ? { fundedByCredits: input.billing.fundedByUsageCredits === true }
        : {}),
    },
  });

  const settlement = await resolveSettlement(db, input, outcome);
  const earlierTurnKept = await earlierTurnStands(db, input.processed);

  const research = await settledResearch(db, input, costMicrousd);

  if (!earlierTurnKept) {
    await persistWorkflowAssistantTurn(
      db,
      input,
      servingRequest,
      outcome,
      usage,
      settlement,
      research,
      {
        stopped: safetyStop.safetyStopped === true,
        declined,
        sentenceShown: safetyStop.declinedSentenceShown !== false,
      },
    );
  }

  // A prompt the provider's safety layer refused starts no auto-memory call.
  if (!declined) {
    await recordManagedAutoMemoryTurn({
      db,
      userId: input.userId,
      processed: input.processed as ProcessedRequest,
      outcome: outcome === 'awaiting_input' || outcome === 'paused' ? 'cancelled' : outcome,
    });
  }

  if (input.predecessorApproval) {
    await completeCloudAgentApprovalCheckpoint(db, {
      userId: input.userId,
      checkpointId: input.predecessorApproval.checkpointId,
      leaseToken: input.predecessorApproval.leaseToken,
      outcome: outcome === 'failed' || outcome === 'cancelled' ? 'failed' : 'resolved',
    });
  }

  if (settlement.state) {
    await transitionCloudAgentRun(db, {
      userId: input.userId,
      runId: input.runId,
      state: settlement.state,
    });
  }

  if (outcome === 'cancelled' && !earlierTurnKept) {
    const processed = input.processed as ProcessedRequest;
    await recordStoppedRunAssistantTurn({
      userId: input.userId,
      organizationId: processed.organizationId ?? null,
      runId: input.runId,
      legRequestId: processed.requestId,
    });
  }
}
