import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { logger } from '@/lib/logger';
import { recordAuditEvent, type AuditOutcome } from '@/lib/security-audit';
import { requireStepUp } from '@/lib/server/step-up-auth';
import {
  hashActionParams,
  hashConfirmationToken,
  mintConfirmationToken,
  SUPPORT_CONFIRMATION_TOKEN_TTL_MS,
  digestsMatch,
} from './confirmation-token';
import {
  confirmConversationAction,
  isConversationActionId,
  type ConversationActionId,
} from './conversation-actions';
import { conversationActionSpec } from './conversation-registry';
import { EXCLUDED_SUPPORT_ACTIONS, isExcludedSupportAction } from './excluded';
import { executeHandoff } from './executors/handoffs';
import { assertApiKeyOwned, executeRegenerateApiKey } from './executors/regenerate-api-key';
import { assertConnectorRevocable, executeRevokeConnector } from './executors/revoke-connector';
import {
  claimProposal,
  countRecentProposals,
  finalizeProposal,
  insertProposal,
  readPendingProposalAction,
} from './proposal-store';
import { getSupportAction, type SupportActionDefinition } from './registry';
import {
  SupportActionRefusal,
  type SupportActionId,
  type SupportActionProposalView,
  type SupportActionResult,
  type SupportActionSurface,
} from './types';

export { listAvailableSupportActions } from './catalog';

export interface ProposeInput {
  db: DatabaseAdapter;
  userId: string;
  actionId: string;
  params: unknown;
  surface: SupportActionSurface;
  conversationRef: string | null;
  request?: Request;
}

export interface ProposeOutput {
  proposal: SupportActionProposalView;
  confirmationToken: string;
}

export interface ConfirmInput {
  db: DatabaseAdapter;
  userId: string;
  proposalId: string;
  confirmationToken: string;
  surface: SupportActionSurface;
  request?: Request;
}

type SupportActionPhase = 'propose' | 'confirm';

interface SupportActionAttempt {
  userId: string;
  actionId: SupportActionId;
  phase: SupportActionPhase;
  outcome: AuditOutcome;
  proposalId: string | null;
  surface: SupportActionSurface;
  request?: Request;
  reason?: string;
}

function recordSupportActionRefusal(refusal: {
  userId: string;
  requestedActionId: string;
  reason: 'excluded' | 'unknown_action';
  surface: SupportActionSurface;
}): void {
  logger.warn(
    {
      event: 'support_action_refused',
      userId: refusal.userId,
      requestedActionId: refusal.requestedActionId.slice(0, 64),
      reason: refusal.reason,
      surface: refusal.surface,
    },
    'Support action refused before any proposal was created',
  );
}

async function recordSupportActionAttempt(attempt: SupportActionAttempt): Promise<void> {
  try {
    await recordAuditEvent({
      userId: attempt.userId,
      eventType:
        attempt.phase === 'propose' ? 'support_action_proposed' : 'support_action_confirmed',
      outcome: attempt.outcome,
      severity: attempt.outcome === 'success' ? 'info' : 'warning',
      ...(attempt.request ? { request: attempt.request } : {}),
      surface: attempt.surface === 'marketing' ? 'web-marketing' : 'web',
      detail: {
        resourceType: 'support_action',
        ...(attempt.proposalId ? { resourceId: attempt.proposalId } : {}),
        source: 'support_agent',
        status: attempt.phase,
        variant: attempt.actionId,
        ...(attempt.reason ? { reason: attempt.reason } : {}),
      },
    });
  } catch (error) {
    logger.error(
      { error, userId: attempt.userId, actionId: attempt.actionId, phase: attempt.phase },
      'Failed to record support action attempt',
    );
  }

  logger.info(
    {
      event: 'support_action_attempt',
      userId: attempt.userId,
      actionId: attempt.actionId,
      phase: attempt.phase,
      outcome: attempt.outcome,
      proposalId: attempt.proposalId,
      surface: attempt.surface,
      reason: attempt.reason,
    },
    'Support action attempt',
  );
}

async function assertTargetOwned(
  db: DatabaseAdapter,
  userId: string,
  actionId: SupportActionId,
  params: Record<string, unknown>,
): Promise<void> {
  switch (actionId) {
    case 'revoke_connector':
      await assertConnectorRevocable(db, userId, String(params['connectorId']));
      return;
    case 'regenerate_api_key':
      await assertApiKeyOwned(db, userId, String(params['keyId']));
      return;
    case 'resend_verification_email':
    case 'export_account_data':
    case 'open_billing_portal':
      return;
    default: {
      const exhaustive: never = actionId;
      throw new Error(`Unhandled support action: ${String(exhaustive)}`);
    }
  }
}

function parseParams(
  definition: SupportActionDefinition,
  params: unknown,
): Record<string, unknown> {
  const parsed = definition.paramsSchema.safeParse(params ?? {});
  if (!parsed.success) {
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_INVALID_PARAMS',
      400,
      'That request is missing something the action needs, so nothing was done.',
    );
  }
  return (parsed.data ?? {}) as Record<string, unknown>;
}

function assertNotExcluded(actionId: string, userId: string, surface: SupportActionSurface): void {
  if (!isExcludedSupportAction(actionId)) return;
  recordSupportActionRefusal({
    userId,
    requestedActionId: actionId,
    reason: 'excluded',
    surface,
  });
  const excluded = EXCLUDED_SUPPORT_ACTIONS[actionId];
  throw new SupportActionRefusal('SUPPORT_ACTION_EXCLUDED', 400, excluded.reason, {
    control: { ...excluded.control },
    explain: excluded.reason,
  });
}

export async function proposeSupportAction(input: ProposeInput): Promise<ProposeOutput> {
  const { userId, surface } = input;
  if (!userId) throw new Error('proposeSupportAction requires an authenticated user id');

  assertNotExcluded(input.actionId, userId, surface);

  if (isConversationActionId(input.actionId)) {
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_UNAVAILABLE',
      409,
      'The support assistant offers this inside a support conversation, with the details to confirm. Ask there.',
    );
  }

  const definition = getSupportAction(input.actionId);
  if (!definition) {
    recordSupportActionRefusal({
      userId,
      requestedActionId: input.actionId,
      reason: 'unknown_action',
      surface,
    });
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_UNKNOWN',
      404,
      'The assistant cannot do that. It only performs a short list of actions, each after you confirm it.',
    );
  }
  const actionId = definition.id;

  const availability = definition.resolveAvailability();
  if (!availability.available) {
    await recordSupportActionAttempt({
      userId,
      actionId,
      phase: 'propose',
      outcome: 'denied',
      proposalId: null,
      surface,
      ...(input.request ? { request: input.request } : {}),
      reason: 'unavailable',
    });
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_UNAVAILABLE',
      409,
      availability.reason ?? 'That action is not available right now.',
    );
  }

  const params = parseParams(definition, input.params);

  const recentCount = await countRecentProposals({ userId, actionId });
  if (recentCount >= definition.perDayLimit) {
    await recordSupportActionAttempt({
      userId,
      actionId,
      phase: 'propose',
      outcome: 'denied',
      proposalId: null,
      surface,
      ...(input.request ? { request: input.request } : {}),
      reason: 'per_action_daily_limit',
    });
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_RATE_LIMITED',
      429,
      'You have done this too many times in the last day. Try again later, or ask for a person.',
    );
  }

  try {
    await assertTargetOwned(input.db, userId, actionId, params);
  } catch (error) {
    await recordSupportActionAttempt({
      userId,
      actionId,
      phase: 'propose',
      outcome: 'denied',
      proposalId: null,
      surface,
      ...(input.request ? { request: input.request } : {}),
      reason: error instanceof SupportActionRefusal ? error.code : 'ownership_check_failed',
    });
    throw error;
  }

  const { raw, hash } = mintConfirmationToken();
  const expiresAt = new Date(Date.now() + SUPPORT_CONFIRMATION_TOKEN_TTL_MS);
  const { id } = await insertProposal({
    userId,
    actionId,
    params,
    paramsHash: hashActionParams(params),
    tokenHash: hash,
    surface,
    conversationRef: input.conversationRef,
    expiresAt,
  });

  await recordSupportActionAttempt({
    userId,
    actionId,
    phase: 'propose',
    outcome: 'success',
    proposalId: id,
    surface,
    ...(input.request ? { request: input.request } : {}),
  });

  const described = definition.describe(params);
  return {
    proposal: {
      id,
      actionId,
      title: definition.title,
      summary: described.summary,
      effects: [...described.effects, described.reversibleNote],
      reversible: true,
      expiresAt: expiresAt.toISOString(),
    },
    confirmationToken: raw,
  };
}

export async function confirmSupportAction(input: ConfirmInput): Promise<{
  actionId: SupportActionId | ConversationActionId;
  result: SupportActionResult;
}> {
  const { userId, surface } = input;
  if (!userId) throw new Error('confirmSupportAction requires an authenticated user id');

  const tokenHash = hashConfirmationToken(input.confirmationToken);
  const pendingActionId = await readPendingProposalAction({
    proposalId: input.proposalId,
    userId,
    tokenHash,
  });
  if (pendingActionId && isConversationActionId(pendingActionId)) {
    const outcome = await confirmConversationAction(conversationActionSpec(pendingActionId), {
      userId,
      proposalId: input.proposalId,
      confirmationToken: input.confirmationToken,
      now: new Date(),
      ...(input.request ? { request: input.request } : {}),
    });
    return {
      actionId: pendingActionId,
      result: { kind: 'completed', message: outcome.message, facts: outcome.facts },
    };
  }
  const stepUp = pendingActionId ? getSupportAction(pendingActionId)?.stepUp : undefined;
  if (stepUp) {
    await requireStepUp({
      userId,
      action: stepUp,
      resourceId: input.proposalId,
      ...(input.request ? { request: input.request } : {}),
      endpoint: '/api/support/actions/confirm',
    });
  }

  const claimed = await claimProposal({
    proposalId: input.proposalId,
    userId,
    tokenHash,
  });

  if (!claimed) {
    logger.warn(
      {
        event: 'support_action_claim_rejected',
        userId,
        proposalId: input.proposalId,
        surface,
      },
      'Support action confirmation could not be claimed',
    );
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_PROPOSAL_SPENT',
      410,
      'That confirmation is no longer valid. Ask again and confirm the new proposal.',
    );
  }

  const definition = getSupportAction(claimed.action_id);
  if (!definition) {
    await finalizeProposal({ proposalId: claimed.id, userId, outcome: 'denied' });
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_UNKNOWN',
      404,
      'That action is no longer supported.',
    );
  }
  const actionId = definition.id;

  const fail = async (reason: string, outcome: 'failure' | 'denied') => {
    await finalizeProposal({ proposalId: claimed.id, userId, outcome });
    await recordSupportActionAttempt({
      userId,
      actionId,
      phase: 'confirm',
      outcome,
      proposalId: claimed.id,
      surface,
      ...(input.request ? { request: input.request } : {}),
      reason,
    });
  };

  const storedParams = (claimed.params ?? {}) as Record<string, unknown>;

  if (!digestsMatch(hashActionParams(storedParams), claimed.params_hash)) {
    await fail('params_hash_mismatch', 'denied');
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_INVALID_PARAMS',
      409,
      'That confirmation no longer matches what was proposed, so nothing was done.',
    );
  }

  const params = (() => {
    const parsed = definition.paramsSchema.safeParse(storedParams);
    return parsed.success ? ((parsed.data ?? {}) as Record<string, unknown>) : null;
  })();
  if (!params) {
    await fail('stored_params_invalid', 'denied');
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_INVALID_PARAMS',
      409,
      'That confirmation no longer matches what was proposed, so nothing was done.',
    );
  }

  const availability = definition.resolveAvailability();
  if (!availability.available) {
    await fail('unavailable', 'denied');
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_UNAVAILABLE',
      409,
      availability.reason ?? 'That action is not available right now.',
    );
  }

  try {
    await assertTargetOwned(input.db, userId, actionId, params);
  } catch (error) {
    await fail(
      error instanceof SupportActionRefusal ? error.code : 'ownership_check_failed',
      'denied',
    );
    throw error;
  }

  let result: SupportActionResult;
  try {
    result = await executeAction(input.db, definition, userId, params);
  } catch (error) {
    await fail(
      error instanceof SupportActionRefusal ? error.code : 'execution_failed',
      error instanceof SupportActionRefusal ? 'denied' : 'failure',
    );
    throw error;
  }

  await finalizeProposal({ proposalId: claimed.id, userId, outcome: 'success' });
  await recordSupportActionAttempt({
    userId,
    actionId,
    phase: 'confirm',
    outcome: 'success',
    proposalId: claimed.id,
    surface,
    ...(input.request ? { request: input.request } : {}),
  });

  return { actionId, result };
}

async function executeAction(
  db: DatabaseAdapter,
  definition: SupportActionDefinition,
  userId: string,
  params: Record<string, unknown>,
): Promise<SupportActionResult> {
  switch (definition.id) {
    case 'revoke_connector':
      return executeRevokeConnector({ db, userId, connectorId: String(params['connectorId']) });
    case 'regenerate_api_key':
      return executeRegenerateApiKey({ db, userId, keyId: String(params['keyId']) });
    case 'export_account_data':
    case 'open_billing_portal':
      return executeHandoff(definition);
    case 'resend_verification_email':
      throw new SupportActionRefusal(
        'SUPPORT_ACTION_UNAVAILABLE',
        409,
        'This deployment cannot send verification email yet.',
      );
    default: {
      const exhaustive: never = definition.id;
      throw new Error(`Unhandled support action: ${String(exhaustive)}`);
    }
  }
}
