import 'server-only';

export const runtime = 'nodejs';
/**
 * Long enough for the invocation to outlive the block it just funded, end the
 * session at the provider if its tab never asks for the next one, and hear what
 * the last reply used.
 */
export const maxDuration = 300;

import { isFlagshipModel, type BillingPlanTier } from '@agiworkforce/types';
import { liveVoiceSessionPriceModel } from '@/lib/voice/live-voice-backend';
import {
  GOOGLE_USER_DATA_VOICE_MESSAGE,
  storedConversationCarriesGoogleUserData,
} from '@/lib/connectors/google-user-data';
import {
  modelKeepsInputsOutOfTraining,
  NO_TRAINING_VOICE_MESSAGE,
} from '@/lib/server/provider-training-opt-out';
import { sideCallTrainingOptOut } from '@/lib/server/side-call-training-policy';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getClerkAuthUser } from '@/lib/api-auth';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { logger } from '@/lib/logger';
import { handleCorsPreflightRequest, getCorsHeaders, getSecurityHeaders } from '@/lib/cors';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import { usageRefusalForAccount } from '@/lib/services/account-usage-refusal';
import { authenticatedRequestSurface } from '@/app/api/llm/v1/chat/completions/lib/request-surface';
import {
  ManagedUsageRequestError,
  type ManagedUsageRequestReservation,
  reserveManagedUsageProviderStep,
} from '@/lib/services/managed-usage-request-service';
import { assertTierUnitAllowance } from '@/lib/services/tier-unit-quota-service';
import {
  LIVE_VOICE_BLOCK_MINUTES,
  LIVE_VOICE_BLOCK_SECONDS,
  LIVE_VOICE_FEATURE,
  liveVoiceBlockChargeMicrousd,
} from '@/lib/voice/live-voice-billing';
import {
  FREE_VOICE_SESSION_ALLOWANCE_SECONDS,
  freeVoiceAllowanceUsedError,
  grantFreeVoiceSeconds,
  readFreeVoiceSession,
  type FreeVoiceSessionState,
} from '@/lib/voice/free-voice-allowance';
import { assertFreeVoiceAdmitted } from '@/lib/voice/free-voice-program';
import {
  readVoiceReservation,
  VOICE_INITIAL_BLOCK,
  voiceBlockOperationKey,
  voiceJsonError,
  voiceReservationIdentity,
  voiceUsageErrorResponse,
} from '../../lib/voice-session-budget';
import {
  fundVoiceSessionThrough,
  getVoiceSessionByProviderId,
  touchVoiceSession,
  type VoiceSessionRecord,
} from '../../lib/voice-session-store';
import { voiceFundedSpendMicrousd } from '../../lib/voice-session-meter';
import { scheduleVoiceFundingCheck, voiceExtensionIsEarly } from '../../lib/voice-session-schedule';

const ExtendLiveSessionSchema = z.object({
  block: z
    .number()
    .int()
    .min(VOICE_INITIAL_BLOCK + 1),
});

/**
 * Records that the session is funded through `block` and arranges for the
 * server to end it when that runs out. The time is raised only after the
 * block is reserved or granted, so the deadline never runs ahead of the money.
 */
async function fundThroughBlock(input: {
  db: Awaited<ReturnType<typeof getUserScopedDb>>['db'];
  userId: string;
  record: VoiceSessionRecord;
  block: number;
}): Promise<void> {
  const fundedSeconds = input.block * LIVE_VOICE_BLOCK_SECONDS;
  const funded = await fundVoiceSessionThrough({
    db: input.db,
    userId: input.userId,
    voiceSessionId: input.record.id,
    fundedSeconds,
  });
  await scheduleVoiceFundingCheck({
    db: input.db,
    record: input.record,
    fundedSeconds: funded?.fundedSeconds ?? fundedSeconds,
  });
}

/**
 * A refused or failed extension leaves the session on the time it already
 * has; this invocation still ends it there if the tab does not.
 */
async function holdToCurrentFunding(input: {
  db: Awaited<ReturnType<typeof getUserScopedDb>>['db'];
  record: VoiceSessionRecord;
}): Promise<void> {
  await scheduleVoiceFundingCheck({
    db: input.db,
    record: input.record,
    fundedSeconds: input.record.fundedSeconds ?? LIVE_VOICE_BLOCK_SECONDS,
  });
}

async function refuseUnreachedBlock(
  request: NextRequest,
  input: Parameters<typeof holdToCurrentFunding>[0],
): Promise<NextResponse> {
  await holdToCurrentFunding(input);
  return voiceJsonError(
    request,
    409,
    'voice_block_out_of_order',
    'This voice session has not reached that minute yet.',
  );
}

function billingUnavailable(request: NextRequest): NextResponse {
  return voiceUsageErrorResponse(
    request,
    new ManagedUsageRequestError(
      'Managed usage billing is temporarily unavailable.',
      503,
      'billing_unavailable',
    ),
  );
}

/**
 * Gives a session that runs on the monthly voice allowance its next minute.
 * Blocks are taken in order, so the ceiling a tab is told always equals what
 * the session has been granted.
 */
async function extendOnFreeAllowance(input: {
  request: NextRequest;
  db: Awaited<ReturnType<typeof getUserScopedDb>>['db'];
  userId: string;
  record: VoiceSessionRecord;
  block: number;
  session: FreeVoiceSessionState;
  headers: Record<string, string>;
}): Promise<NextResponse> {
  const { request, db, userId, record, block } = input;
  const covered = () =>
    NextResponse.json(
      { ceilingSeconds: block * LIVE_VOICE_BLOCK_SECONDS },
      { headers: input.headers },
    );
  await touchVoiceSession({ db, userId, providerSessionId: record.providerSessionId }).catch(
    (error: unknown) => {
      logger.warn(
        { error, userId, sessionId: record.providerSessionId },
        'Voice session could not be marked as seen',
      );
    },
  );
  const grantedBlocks = Math.floor(input.session.grantedSeconds / LIVE_VOICE_BLOCK_SECONDS);
  if (block <= grantedBlocks) {
    await fundThroughBlock({ db, userId, record, block: grantedBlocks });
    return covered();
  }
  if (block !== grantedBlocks + 1) {
    return refuseUnreachedBlock(request, { db, record });
  }
  try {
    if (await voiceExtensionIsEarly(db, record, block * LIVE_VOICE_BLOCK_SECONDS)) {
      return await refuseUnreachedBlock(request, { db, record });
    }
    try {
      await assertFreeVoiceAdmitted(db, { userId, provider: record.provider });
    } catch (refusal) {
      if (refusal instanceof ManagedUsageRequestError) {
        return voiceUsageErrorResponse(request, refusal, {});
      }
      throw refusal;
    }
    const grant = await grantFreeVoiceSeconds({
      db,
      userId,
      sessionId: record.id,
      use: 'live',
      grantKey: voiceBlockOperationKey(block),
      seconds: LIVE_VOICE_BLOCK_SECONDS,
      limitSeconds: FREE_VOICE_SESSION_ALLOWANCE_SECONDS,
    });
    if (grant.granted) {
      await fundThroughBlock({ db, userId, record, block });
      return covered();
    }
    await holdToCurrentFunding({ db, record });
    if (grant.reason === 'session_settled') {
      return voiceJsonError(request, 409, 'voice_session_closed', 'This voice session has ended.');
    }
    const refusal = freeVoiceAllowanceUsedError(grant.resetsAt);
    return voiceUsageErrorResponse(request, refusal, { [refusal.code]: grant.resetsAt });
  } catch (error) {
    logger.error(
      { event: 'live_voice_extension_failed', error, userId, sessionId: record.providerSessionId },
      'Live voice allowance could not be extended',
    );
    await holdToCurrentFunding({ db, record });
    return billingUnavailable(request);
  }
}

/**
 * Reserves the next one-minute block of a running session against the same
 * usage budget chat draws on. A refusal names the window that refused it, and
 * the tab ends the call when the block it already holds runs out.
 */
async function handleExtendLiveSession(
  request: NextRequest,
  context: { params: Promise<{ sessionId: string }> },
) {
  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;
  const rateLimitResponse = await withRateLimit(request, 'voice-live-session');
  if (rateLimitResponse) return rateLimitResponse;
  const { userId } = await getClerkAuthUser(request);
  const { sessionId } = await context.params;
  const headers = { ...getCorsHeaders(request), ...getSecurityHeaders() };

  let body: z.infer<typeof ExtendLiveSessionSchema>;
  try {
    body = ExtendLiveSessionSchema.parse(await request.json());
  } catch {
    return voiceJsonError(request, 400, 'invalid_request', 'The block to extend is required.');
  }

  const scoped = await getUserScopedDb(request);
  if (scoped.userId !== userId) {
    return voiceJsonError(request, 403, 'tenant_mismatch', 'Managed usage tenant mismatch.');
  }

  let record: VoiceSessionRecord | null;
  try {
    record = await getVoiceSessionByProviderId(scoped.db, userId, sessionId);
  } catch (error) {
    logger.warn({ error, userId, sessionId }, 'Voice session record could not be read');
    return voiceJsonError(
      request,
      503,
      'voice_session_unreadable',
      'The voice session could not be read, so it was not extended. Try again.',
    );
  }
  if (!record || record.status !== 'active' || record.conversationId === null) {
    return voiceJsonError(request, 409, 'voice_session_closed', 'This voice session has ended.');
  }
  const conversationId = record.conversationId;
  let entitlement: Awaited<ReturnType<typeof resolveEntitlementBundle>>;
  try {
    entitlement = await resolveEntitlementBundle(scoped.db, userId);
  } catch (error) {
    logger.error(
      { event: 'live_voice_extension_failed', error, userId, sessionId },
      'Live voice plan could not be read before extending the block',
    );
    return billingUnavailable(request);
  }
  const planTier = entitlement.plan;
  const backendModelId = liveVoiceSessionPriceModel(record, planTier);
  if (!(
    modelKeepsInputsOutOfTraining(record.modelId) && modelKeepsInputsOutOfTraining(backendModelId)
  )) {
    if (await sideCallTrainingOptOut(scoped.db, userId)) {
      return voiceJsonError(request, 403, 'model_may_train', NO_TRAINING_VOICE_MESSAGE);
    }
    if (
      await storedConversationCarriesGoogleUserData(
        scoped.db,
        userId,
        scoped.organizationId,
        conversationId,
      )
    ) {
      return voiceJsonError(request, 403, 'model_may_train', GOOGLE_USER_DATA_VOICE_MESSAGE);
    }
  }

  let freeSession: FreeVoiceSessionState | null;
  try {
    freeSession = await readFreeVoiceSession(scoped.db, userId, record.id);
  } catch (error) {
    logger.error(
      { event: 'live_voice_extension_failed', error, userId, sessionId },
      'Live voice allowance could not be read before extending the block',
    );
    return billingUnavailable(request);
  }
  if (freeSession) {
    return extendOnFreeAllowance({
      request,
      db: scoped.db,
      userId,
      record,
      block: body.block,
      session: freeSession,
      headers,
    });
  }

  return extendOnUsageReservation({
    request,
    db: scoped.db,
    userId,
    record,
    block: body.block,
    planTier,
    backendModelId,
    headers,
  });
}

/**
 * Funds the next block of a session the usage budget pays for. Blocks are
 * taken in order, one reserved block at a time, so the funded time a session
 * holds never runs past the blocks its reservation was charged for.
 */
async function extendOnUsageReservation(input: {
  request: NextRequest;
  db: Awaited<ReturnType<typeof getUserScopedDb>>['db'];
  userId: string;
  record: VoiceSessionRecord;
  block: number;
  planTier: BillingPlanTier;
  backendModelId: string;
  headers: Record<string, string>;
}): Promise<NextResponse> {
  const { request, db, userId, record, block, planTier, backendModelId, headers } = input;
  const sessionId = record.providerSessionId;
  const fundedBlocks = Math.max(
    VOICE_INITIAL_BLOCK,
    Math.floor((record.fundedSeconds ?? LIVE_VOICE_BLOCK_SECONDS) / LIVE_VOICE_BLOCK_SECONDS),
  );
  if (block <= fundedBlocks) {
    await touchVoiceSession({ db, userId, providerSessionId: sessionId }).catch(
      (error: unknown) => {
        logger.warn({ error, userId, sessionId }, 'Voice session could not be marked as seen');
      },
    );
    await fundThroughBlock({ db, userId, record, block: fundedBlocks });
    return NextResponse.json(
      { ceilingSeconds: fundedBlocks * LIVE_VOICE_BLOCK_SECONDS },
      { headers },
    );
  }
  if (block !== fundedBlocks + 1) {
    return refuseUnreachedBlock(request, { db, record });
  }

  const identity = voiceReservationIdentity(record.id);
  const reservation: ManagedUsageRequestReservation = {
    db,
    userId,
    ...identity,
    estimatedCostMicrousd: 0,
    estimatedCostCents: 0,
    quotaFeature: LIVE_VOICE_FEATURE,
    provider: record.provider,
    model: record.modelId,
  };
  const covered = () =>
    NextResponse.json({ ceilingSeconds: block * LIVE_VOICE_BLOCK_SECONDS }, { headers });

  try {
    if (await voiceExtensionIsEarly(db, record, block * LIVE_VOICE_BLOCK_SECONDS)) {
      return await refuseUnreachedBlock(request, { db, record });
    }
    await touchVoiceSession({ db, userId, providerSessionId: sessionId }).catch(
      (error: unknown) => {
        logger.warn({ error, userId, sessionId }, 'Voice session could not be marked as seen');
      },
    );
    const operationKey = voiceBlockOperationKey(block);
    const state = await readVoiceReservation({ db, userId, ...identity, operationKey });
    if (!state) {
      await holdToCurrentFunding({ db, record });
      return voiceJsonError(
        request,
        409,
        'voice_session_unreserved',
        'This voice session has no reservation to extend.',
      );
    }
    if (state.extensionStatus === 'extended') {
      await fundThroughBlock({ db, userId, record, block });
      return covered();
    }

    await assertTierUnitAllowance({
      db,
      userId,
      planTier,
      unit: 'voice_minutes',
      requestedUnits: (block - VOICE_INITIAL_BLOCK) * LIVE_VOICE_BLOCK_MINUTES,
    });
    await reserveManagedUsageProviderStep({
      reservation,
      operationKey: voiceBlockOperationKey(VOICE_INITIAL_BLOCK),
      estimatedCostMicrousd: 0,
      planTier,
      isFlagship: isFlagshipModel(record.modelId) || isFlagshipModel(backendModelId),
    });
    await reserveManagedUsageProviderStep({
      reservation,
      operationKey,
      estimatedCostMicrousd:
        state.extensionMicrousd ??
        liveVoiceBlockChargeMicrousd(record.modelId, backendModelId) ??
        0,
      // Once the meter recorded a spend, the windows count it in place of the
      // holds, so it has to include the minutes funded since.
      ...(record.meteredBackendUsage.length > 0
        ? {
            observedCostMicrousd: voiceFundedSpendMicrousd(record, backendModelId).neededMicrousd,
          }
        : {}),
      planTier,
      isFlagship: isFlagshipModel(record.modelId) || isFlagshipModel(backendModelId),
    });
    await fundThroughBlock({ db, userId, record, block });
    return covered();
  } catch (error) {
    await holdToCurrentFunding({ db, record }).catch((scheduleError: unknown) => {
      logger.error(
        { event: 'live_voice_funding_check_failed', error: scheduleError, userId, sessionId },
        'The funded-time check could not be arranged after a refused extension',
      );
    });
    if (error instanceof ManagedUsageRequestError) {
      const refusal = await usageRefusalForAccount(error, {
        db,
        userId,
        surface: authenticatedRequestSurface(request),
      });
      return voiceUsageErrorResponse(request, refusal.error, undefined, refusal.recovery);
    }
    logger.error(
      { event: 'live_voice_extension_failed', error, userId, sessionId },
      'Live voice block could not be extended',
    );
    return billingUnavailable(request);
  }
}

export const POST = withErrorHandler(handleExtendLiveSession);

export function OPTIONS(request: NextRequest) {
  return (
    handleCorsPreflightRequest(request) ??
    new NextResponse(null, {
      status: 204,
      headers: { ...getCorsHeaders(request), ...getSecurityHeaders() },
    })
  );
}
