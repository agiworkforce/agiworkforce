import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { logger } from '@/lib/logger';
import { getCloudAgentExecutionUsage } from '@/lib/services/cloud-agent-execution-service';
import {
  hasObservedProviderUsage,
  observedProviderCostMicrousd,
} from '@/lib/services/managed-usage-accounting-service';
import { recordAbsorbedManagedUsage } from '@/lib/services/managed-usage-request-service';
import {
  cloudAgentWorkflowBillingKey,
  type CloudAgentWorkflowInput,
} from '@/lib/workflows/cloud-agent-workflow-input';

const ATTEMPT_REF_LIMIT = 200;

/**
 * A durable step replaced by its request-scoped twin (0443) stops without
 * settling: the twin owns the turn's reservation and charges only what it
 * runs itself, from its own in-memory usage. The provider calls this workflow
 * completed before it stopped were paid for and are nobody's charge, so they
 * are booked as absorbed against the turn's hold (0444). One attempt
 * reference per replaced workflow run: a retried step books nothing more.
 * Returns what the ledger granted. Never throws: the handover is not failed by
 * its own cost accounting.
 */
export async function bookSupersededWorkflowSpend(
  db: DatabaseAdapter,
  /** The ledger connection bound to the turn's owner, as the step's settlement uses it. */
  managedUsageDb: DatabaseAdapter,
  input: Pick<CloudAgentWorkflowInput, 'userId' | 'runId' | 'billing'>,
  served: { provider: string; model: string },
  workflowRunId: string | null,
): Promise<number> {
  const billing = input.billing;
  try {
    const usage = await getCloudAgentExecutionUsage(db, {
      userId: input.userId,
      runId: input.runId,
      billingIdempotencyKey: cloudAgentWorkflowBillingKey(billing),
    });
    if (!hasObservedProviderUsage(usage)) return 0;
    const costMicrousd = observedProviderCostMicrousd(usage, served);
    if (billing.kind !== 'managed') {
      // A Free turn's budget is settled by its own reservation, which the twin
      // also owns; its absorbed spend has no per-turn cap row to book into.
      logger.warn(
        {
          event: 'cloud_agent_superseded_free_spend_unbooked',
          runId: input.runId,
          workflowRunId,
          costMicrousd,
        },
        'A replaced durable Free turn completed provider calls; their cost is not booked',
      );
      return 0;
    }
    const { kind: _kind, ...reservation } = billing;
    const booking = await recordAbsorbedManagedUsage({
      reservation: { db: managedUsageDb, ...reservation },
      attemptRef: `superseded:${workflowRunId ?? input.runId}`.slice(0, ATTEMPT_REF_LIMIT),
      reason: 'superseded_execution',
      providerCostMicrousd: costMicrousd,
      provider: served.provider,
      model: served.model,
      usage: {
        accounting: 'absorbed_provider_attempt',
        providerCalls: usage.providerCalls,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        cacheReadTokens: usage.cacheReadTokens,
        cacheWriteTokens: usage.cacheWriteTokens,
        reasoningTokens: usage.reasoningTokens,
        totalTokens: usage.inputTokens + usage.outputTokens,
        ...(usage.webSearchRequests ? { webSearchRequests: usage.webSearchRequests } : {}),
        ...(usage.webFetchRequests ? { webFetchRequests: usage.webFetchRequests } : {}),
      },
    });
    return booking?.grantedMicrousd ?? 0;
  } catch (error) {
    logger.error(
      { event: 'cloud_agent_superseded_spend_unbooked', error, runId: input.runId, workflowRunId },
      'A replaced durable step completed provider calls whose cost could not be booked',
    );
    return 0;
  }
}
