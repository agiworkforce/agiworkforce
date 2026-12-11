import 'server-only';

export const runtime = 'nodejs';
/**
 * Long enough for the invocation to outlive the first block and end the
 * session at the provider if its tab never asks for the next one.
 */
export const maxDuration = 120;

import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { LIVE_VOICE_CLIENT_HANDOFFS } from '@agiworkforce/cloud-contracts';
import { requireEnv } from '@shared/utils/env';
import { getClerkAuthUser } from '@/lib/api-auth';
import { buildAdultEligibilityGateResponse } from '@/lib/server/adult-eligibility-gate';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { logger } from '@/lib/logger';
import { handleCorsPreflightRequest, getCorsHeaders, getSecurityHeaders } from '@/lib/cors';
import {
  buildManagedComputeGateResponse,
  buildOrganizationPolicyGateResponse,
  buildSpendLimitGateResponse,
} from '@/lib/managed-compute-gate';
import { buildManagedRouteGateResponse } from '@/lib/server/managed-cloud-routing/route-gate';
import { usageRefusalForAccount } from '@/lib/services/account-usage-refusal';
import { authenticatedRequestSurface } from '@/app/api/llm/v1/chat/completions/lib/request-surface';
import { isAppError } from '@/lib/errors';
import { connectorsAllowedForTurn } from '@/lib/connectors/connector-capability';
import { assertCapabilityAvailable } from '@/lib/feature-flags/capability-gate';
import { buildFlagSubject } from '@/lib/feature-flags/flag-evaluation-service';
import {
  getModelMetadataById,
  getRoutingSlotModel,
  getTierPolicy,
  isModelLive,
  type ModelMetadata,
  isFlagshipModel,
} from '@agiworkforce/types';
import {
  GOOGLE_USER_DATA_VOICE_MESSAGE,
  storedConversationCarriesGoogleUserData,
} from '@/lib/connectors/google-user-data';
import {
  modelKeepsInputsOutOfTraining,
  NO_TRAINING_VOICE_MESSAGE,
} from '@/lib/server/provider-training-opt-out';
import { sideCallTrainingOptOut } from '@/lib/server/side-call-training-policy';
import { isManagedProviderId, providerApiUrl } from '@/lib/server/provider-endpoints';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import {
  LIVE_VOICE_SESSION_OPERATION,
  assertTierUnitAllowance,
} from '@/lib/services/tier-unit-quota-service';
import { readWorkspaceWebDomainPolicy } from '@/lib/services/connector-policy-service';
import {
  finalizeManagedUsageRequest,
  ManagedUsageRequestError,
  markManagedUsageProviderStarted,
  reserveManagedUsageRequest,
  type ManagedUsageRequestReservation,
} from '@/lib/services/managed-usage-request-service';
import {
  buildManagedComputeAccessGateResponse,
  evaluateManagedComputeSubscriptionAccess,
} from '@/lib/services/managed-compute-access';
import {
  LIVE_VOICE_BACKEND_INSTRUCTIONS,
  LIVE_VOICE_INSTRUCTIONS,
} from '@/lib/voice/live-voice-prompts';
import {
  isLiveVoice,
  LIVE_DEFAULT_VOICE,
  LIVE_VOICE_REASONING_LEVELS,
  type LiveVoiceReasoning,
} from '@features/chat/lib/live-voices';
import { resolveLiveVoiceReasoning } from '@/lib/voice/live-voice-reasoning';
import {
  liveVoiceStandbyPolicy,
  liveVoiceStandbySessionFields,
} from '@/lib/voice/live-voice-standby';
import {
  liveVoiceSessionPriceModel,
  resolveLiveVoiceBackend,
} from '@/lib/voice/live-voice-backend';
import { liveVoiceBackendGateResponse } from './lib/voice-backend-gates';
import {
  endProviderLiveSession,
  LIVE_VOICE_PROVIDER_KEY_ENV,
} from '@/lib/voice/live-voice-provider-session';
import { loadToolApprovalPolicy } from '@/app/api/llm/v1/chat/completions/lib/tool-approval-policy';
import {
  describeDelegationTools,
  describeLiveVoiceTools,
  formatLiveVoiceApprovalNotice,
  formatWithheldLiveVoiceTools,
  LIVE_VOICE_SITE_RULES_NOTICE,
  resolveLiveVoiceDelegationTools,
  resolveLiveVoiceFunctionTools,
  type LiveVoiceFunctionTools,
} from '@/lib/voice/live-voice-tools';
import {
  describeLiveSessionFailure,
  LIVE_VOICE_BLOCK_MINUTES,
  LIVE_VOICE_BLOCK_SECONDS,
  LIVE_VOICE_FEATURE,
  LIVE_VOICE_LEASE_SECONDS,
  liveVoiceBlockChargeMicrousd,
} from '@/lib/voice/live-voice-billing';
import {
  freeVoiceAllowanceSeconds,
  freeVoiceAllowanceUsedError,
  grantFreeVoiceSeconds,
  settleFreeVoiceSeconds,
} from '@/lib/voice/free-voice-allowance';
import { assertFreeVoiceAdmitted } from '@/lib/voice/free-voice-program';
import {
  assessVoiceBudget,
  VOICE_INITIAL_BLOCK,
  VOICE_USAGE_NOT_IN_PLAN,
  voiceBlockOperationKey,
  voiceJsonError,
  voiceReservationIdentity,
  voiceUsageErrorResponse,
  type VoiceLimitResets,
} from './lib/voice-session-budget';
import { settleVoiceSession } from './lib/voice-session-settlement';
import { settleAbandonedVoiceSessions } from './lib/voice-session-reconcile';
import {
  scheduleVoiceFundingCheck,
  scheduleVoiceSessionFinish,
} from './lib/voice-session-schedule';
import {
  admitLiveVoiceSession,
  CONCURRENT_VOICE_LIMIT_CODE,
  releaseLiveVoiceAdmission,
} from './lib/voice-session-admission';
import {
  buildLiveVoiceBackendInstructions,
  buildLiveVoiceInstructions,
  EMPTY_LIVE_VOICE_CONTEXT,
  loadLiveVoiceContext,
  type LiveVoiceContextBundle,
} from './lib/live-voice-context';
import {
  clampVoicePace,
  closeVoiceSessionsForConversation,
  createVoiceSession,
  VOICE_PACE_DEFAULT,
  VOICE_PACE_MAX,
  VOICE_PACE_MIN,
  type VoiceSessionSurface,
} from './lib/voice-session-store';

const SESSION_CREATE_TIMEOUT_MS = 20_000;
const OPENAI_KEY_ENV = LIVE_VOICE_PROVIDER_KEY_ENV.openai;
const MAX_SDP_LENGTH = 65_536;

/**
 * The commands the browser may send on the session's data channel. GPT-Live
 * allows every client event unless the session says otherwise, and the
 * browser is untrusted: session.update would let it swap the backend model,
 * its tools or its reasoning effort, which are chosen here by plan.
 */
const FRONTEND_CLIENT_EVENTS = [
  'session.input_audio.mute',
  'session.input_audio.unmute',
  'session.instructions.append',
  'session.thinking.append',
  'session.commentary.append',
  'response.item.create',
  'response.create',
  'session.close',
] as const;

const CreateLiveSessionSchema = z.object({
  sdp: z.string().min(1).max(MAX_SDP_LENGTH),
  voice: z.string().min(1).max(64).nullable().optional(),
  conversationId: z.string().min(1).max(128).nullable().optional(),
  language: z.string().min(2).max(32).nullable().optional(),
  pace: z.number().min(VOICE_PACE_MIN).max(VOICE_PACE_MAX).optional(),
  reasoning: z
    .enum(LIVE_VOICE_REASONING_LEVELS as [LiveVoiceReasoning, ...LiveVoiceReasoning[]])
    .optional(),
  surface: z.enum(['web', 'mobile', 'desktop']).optional(),
  /** The model picked in the voice composer; the server decides whether it can be the delegate. */
  backendModel: z.string().min(1).max(128).nullable().optional(),
  memoryEnabled: z.boolean().optional(),
  clientHandoffs: z
    .array(z.enum(LIVE_VOICE_CLIENT_HANDOFFS))
    .max(LIVE_VOICE_CLIENT_HANDOFFS.length)
    .optional(),
});

function upstreamErrorCode(body: string): string {
  try {
    const parsed = JSON.parse(body) as { error?: { code?: string; type?: string } };
    return parsed.error?.code ?? parsed.error?.type ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

async function handleCreateLiveSession(request: NextRequest) {
  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;
  const rateLimitResponse = await withRateLimit(request, 'voice-live-session');
  if (rateLimitResponse) return rateLimitResponse;
  const { userId } = await getClerkAuthUser(request);
  const ageGateResponse = await buildAdultEligibilityGateResponse({
    userId,
    request,
    gate: 'voice-live',
    headers: { ...getCorsHeaders(request), ...getSecurityHeaders() },
  });
  if (ageGateResponse) return ageGateResponse;

  const liveModel = getModelMetadataById(getRoutingSlotModel('voice_live'));
  if (!liveModel || !isModelLive(liveModel)) {
    throw new Error('The voice_live routing slot does not resolve to a live model');
  }
  const provider = String(liveModel.provider);
  if (!isManagedProviderId(provider)) {
    throw new Error(`The voice_live slot resolves to an unmanaged provider: ${provider}`);
  }

  const gateHeaders = { ...getCorsHeaders(request), ...getSecurityHeaders() };
  const managedGateResponse = buildManagedComputeGateResponse(
    request,
    { provider, model: liveModel.id, feature: LIVE_VOICE_FEATURE },
    gateHeaders,
  );
  if (managedGateResponse) return managedGateResponse;
  const policyGateResponse = await buildOrganizationPolicyGateResponse(
    userId,
    request,
    {
      provider,
      model: liveModel.id,
      feature: LIVE_VOICE_FEATURE,
      surface: authenticatedRequestSurface(request),
    },
    gateHeaders,
  );
  if (policyGateResponse) return policyGateResponse;
  const spendGateResponse = await buildSpendLimitGateResponse(userId);
  if (spendGateResponse) return spendGateResponse;
  const modelPolicyResponse = await buildManagedRouteGateResponse(
    userId,
    request,
    { provider, modelId: liveModel.id },
    gateHeaders,
  );
  if (modelPolicyResponse) return modelPolicyResponse;
  let body: z.infer<typeof CreateLiveSessionSchema>;
  try {
    body = CreateLiveSessionSchema.parse(await request.json());
  } catch {
    return voiceJsonError(request, 400, 'invalid_request', 'A WebRTC offer is required.');
  }

  let apiKey: string;
  try {
    apiKey = requireEnv(OPENAI_KEY_ENV);
  } catch {
    logger.error({ event: 'live_voice_not_configured' }, `${OPENAI_KEY_ENV} is not set`);
    return voiceJsonError(
      request,
      503,
      'live_voice_not_configured',
      'Live voice is not configured on this server.',
    );
  }

  const scoped = await getUserScopedDb(request);
  if (scoped.userId !== userId) {
    return voiceUsageErrorResponse(
      request,
      new ManagedUsageRequestError('Managed usage tenant mismatch.', 403, 'tenant_mismatch'),
    );
  }

  const conversationId = body.conversationId;
  if (!conversationId) {
    return voiceJsonError(
      request,
      400,
      'voice_conversation_required',
      'Live voice needs a conversation to record the session in.',
    );
  }

  const voice = isLiveVoice(body.voice) ? body.voice : LIVE_DEFAULT_VOICE;
  const language = body.language?.trim() ? body.language.trim() : null;
  const pace = clampVoicePace(body.pace ?? VOICE_PACE_DEFAULT);
  const surface: VoiceSessionSurface = body.surface ?? 'web';

  if (liveVoiceBlockChargeMicrousd(liveModel.id, null) === null) {
    logger.error(
      { event: 'live_voice_unpriced', model: liveModel.id },
      'The live voice model declares no session rate, so its minutes cannot be charged',
    );
    return voiceJsonError(
      request,
      503,
      'live_voice_unpriced',
      'Live voice is unavailable right now.',
    );
  }
  const voiceSessionId = randomUUID();
  const reservationIdentity = voiceReservationIdentity(voiceSessionId);
  let backendModel: ModelMetadata;
  let planTier: string | null = null;
  let reasoning: ReturnType<typeof resolveLiveVoiceReasoning>;
  let reservation: ManagedUsageRequestReservation | null = null;
  let limitResets: VoiceLimitResets | undefined;
  let admitted = false;
  const releaseAdmission = async (): Promise<void> => {
    if (!admitted) return;
    await releaseLiveVoiceAdmission({ db: scoped.db, userId, voiceSessionId }).catch(
      (error: unknown) => {
        logger.warn(
          { event: 'live_voice_admission_release_failed', error, userId, voiceSessionId },
          'A failed voice start keeps counting until its start window lapses',
        );
      },
    );
  };
  try {
    const entitlement = await resolveEntitlementBundle(scoped.db, userId);
    const subscriptionAccess = await evaluateManagedComputeSubscriptionAccess(
      scoped.db,
      userId,
      entitlement.subscription,
    );
    if (!subscriptionAccess.allowed) {
      const gateResponse = buildManagedComputeAccessGateResponse(subscriptionAccess, gateHeaders);
      if (gateResponse) return gateResponse;
    }
    planTier = entitlement.plan;
    await assertCapabilityAvailable(
      buildFlagSubject(request, {
        userId,
        workspaceId: scoped.organizationId,
        role: null,
        plan: planTier,
        surface: authenticatedRequestSurface(request),
      }),
      'canUseVoice',
      'Voice',
    );
    if (!getTierPolicy(planTier).allowVoice) {
      return voiceJsonError(
        request,
        403,
        VOICE_USAGE_NOT_IN_PLAN.code,
        VOICE_USAGE_NOT_IN_PLAN.message,
      );
    }
    backendModel = resolveLiveVoiceBackend({
      requested: body.backendModel,
      planTier,
      liveProvider: provider,
    }).model;
    const backendGateResponse = await liveVoiceBackendGateResponse({
      request,
      userId,
      backendModel,
      planTier,
      gateHeaders,
    });
    if (backendGateResponse) return backendGateResponse;
    if (!(
      modelKeepsInputsOutOfTraining(liveModel.id) && modelKeepsInputsOutOfTraining(backendModel.id)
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
    reasoning = resolveLiveVoiceReasoning({
      backendModelId: backendModel.id,
      requested: body.reasoning,
      planTier,
    });
    const admission = await admitLiveVoiceSession({
      db: scoped.db,
      userId,
      voiceSessionId,
      conversationId,
      planTier,
      startWindowSeconds: maxDuration,
    });
    admitted = admission.admitted;
    if (!admission.admitted) {
      return voiceJsonError(
        request,
        429,
        CONCURRENT_VOICE_LIMIT_CODE,
        admission.limit > 0
          ? `Your plan allows ${admission.limit} voice conversation${admission.limit === 1 ? '' : 's'} at a time and ${admission.limit === 1 ? 'one is' : 'all of them are'} already open. End one, then start this one again.`
          : 'Your plan does not include voice conversations.',
        { concurrentLimit: admission.limit, active: admission.active },
      );
    }
    const freeAllowanceSeconds = freeVoiceAllowanceSeconds(planTier);
    if (freeAllowanceSeconds === null) {
      const blockMicrousd = liveVoiceBlockChargeMicrousd(liveModel.id, backendModel.id) ?? 0;
      const budget = await assessVoiceBudget({
        db: scoped.db,
        userId,
        planTier,
        catalogVersion: entitlement.catalogVersion,
        blockMicrousd,
      });
      limitResets = budget.resetsAt;
      if (!budget.planFundsBlock) {
        await releaseAdmission();
        return voiceJsonError(
          request,
          402,
          VOICE_USAGE_NOT_IN_PLAN.code,
          VOICE_USAGE_NOT_IN_PLAN.message,
        );
      }
      await assertTierUnitAllowance({
        db: scoped.db,
        userId,
        planTier,
        unit: 'voice_minutes',
        requestedUnits: LIVE_VOICE_BLOCK_MINUTES,
      });
      reservation = await reserveManagedUsageRequest({
        db: scoped.db,
        userId,
        idempotencyKey: reservationIdentity.idempotencyKey,
        requestHash: reservationIdentity.requestHash,
        leaseToken: reservationIdentity.leaseToken,
        provider,
        model: liveModel.id,
        estimatedCostMicrousd: blockMicrousd,
        leaseSeconds: LIVE_VOICE_LEASE_SECONDS,
        planTier,
        isFlagship: isFlagshipModel(liveModel.id) || isFlagshipModel(backendModel.id),
        quotaFeature: LIVE_VOICE_FEATURE,
        reservedUsage: {
          operation: LIVE_VOICE_SESSION_OPERATION,
          billedSeconds: LIVE_VOICE_BLOCK_SECONDS,
        },
        conversationId,
      });
    } else {
      const sweepTier = planTier;
      await settleAbandonedVoiceSessions({
        db: scoped.db,
        userId,
        backendModelFor: async (abandoned) => liveVoiceSessionPriceModel(abandoned, sweepTier),
      }).catch((error: unknown) => {
        logger.warn(
          { event: 'voice_session_expiry_failed', error, userId },
          'Expired voice sessions could not be settled before the allowance was read',
        );
      });
      await assertFreeVoiceAdmitted(scoped.db, { userId, provider });
      const grant = await grantFreeVoiceSeconds({
        db: scoped.db,
        userId,
        sessionId: voiceSessionId,
        use: 'live',
        grantKey: voiceBlockOperationKey(VOICE_INITIAL_BLOCK),
        seconds: LIVE_VOICE_BLOCK_SECONDS,
        limitSeconds: freeAllowanceSeconds,
      });
      if (!grant.granted) {
        const refusal = freeVoiceAllowanceUsedError(grant.resetsAt);
        limitResets = { [refusal.code]: grant.resetsAt };
        throw refusal;
      }
    }
  } catch (error) {
    await releaseAdmission();
    if (isAppError(error)) throw error;
    if (error instanceof ManagedUsageRequestError) {
      const refusal = await usageRefusalForAccount(error, {
        db: scoped.db,
        userId,
        surface: authenticatedRequestSurface(request),
      });
      return voiceUsageErrorResponse(request, refusal.error, limitResets, refusal.recovery);
    }
    logger.error(
      { event: 'live_voice_reservation_failed', error, userId, model: liveModel.id },
      'Live voice reservation failed before any provider spend',
    );
    return voiceUsageErrorResponse(
      request,
      new ManagedUsageRequestError(
        'Managed usage billing is temporarily unavailable.',
        503,
        'billing_unavailable',
      ),
    );
  }

  const releaseReservation = async (reason: string): Promise<void> => {
    await releaseAdmission();
    try {
      if (reservation === null) {
        await settleFreeVoiceSeconds({
          db: scoped.db,
          userId,
          sessionId: voiceSessionId,
          usedSeconds: 0,
        });
        return;
      }
      await finalizeManagedUsageRequest({
        ...reservation,
        outcome: 'failed',
        actualCostMicrousd: 0,
        usage: { operation: 'voice_live_session', provider, model: liveModel.id, reason },
      });
    } catch (settlementError) {
      logger.error(
        {
          event: 'live_voice_refund_settlement_unrecorded',
          error: settlementError,
          userId,
          idempotencyKey: reservationIdentity.idempotencyKey,
        },
        'Live voice failure settlement could not be persisted',
      );
    }
  };

  const functionToolsLoad = connectorsAllowedForTurn(request, userId, {
    organizationId: scoped.organizationId,
    subscriptionTier: planTier ?? undefined,
    chatSurface: authenticatedRequestSurface(request),
  })
    .then((connectorsAllowed) =>
      resolveLiveVoiceFunctionTools({
        db: scoped.db,
        userId,
        organizationId: scoped.organizationId,
        planTier,
        backendModel,
        connectorsAllowed,
        clientHandoffs: body.clientHandoffs ?? [],
      }),
    )
    .catch((error: unknown): LiveVoiceFunctionTools => {
      logger.error(
        { event: 'live_voice_function_tools_failed', error, userId },
        'Live voice function tools could not be loaded; starting with hosted tools only',
      );
      return { tools: [], names: [] };
    });

  let context: LiveVoiceContextBundle = EMPTY_LIVE_VOICE_CONTEXT;
  try {
    context = await loadLiveVoiceContext(scoped.db, {
      userId,
      conversationId,
      organizationId: scoped.organizationId,
      memoryEnabled: body.memoryEnabled !== false,
      onSourceFailure: (source, error) => {
        logger.warn(
          { event: 'live_voice_context_source_failed', source, error, userId },
          'Live voice context source unavailable; continuing without it',
        );
      },
    });
  } catch (error) {
    logger.error(
      { event: 'live_voice_context_failed', error, userId, conversationId },
      'Live voice context load failed; starting the session without prior context',
    );
  }

  const [toolApprovalPolicy, webDomainPolicy] = await Promise.all([
    loadToolApprovalPolicy(scoped.db, userId),
    readWorkspaceWebDomainPolicy(scoped.db, scoped.organizationId),
  ]);
  const delegation = resolveLiveVoiceDelegationTools(backendModel, toolApprovalPolicy, {
    hostedSearch: webDomainPolicy === null,
  });
  const hostedToolIds = describeDelegationTools(delegation.tools);
  const withheldNotice = formatWithheldLiveVoiceTools(delegation.withheld, toolApprovalPolicy);
  let functionTools = await functionToolsLoad;

  const standby = liveVoiceStandbyPolicy();
  const requestProviderSession = (offered: LiveVoiceFunctionTools): Promise<Response> => {
    const toolNotice =
      [
        withheldNotice,
        webDomainPolicy ? LIVE_VOICE_SITE_RULES_NOTICE : null,
        formatLiveVoiceApprovalNotice(offered.names),
      ]
        .filter((notice): notice is string => Boolean(notice))
        .join('\n\n') || null;
    return fetch(providerApiUrl(provider, 'live/sessions'), {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        session: {
          model: liveModel.apiModelId ?? liveModel.id,
          instructions: buildLiveVoiceInstructions(LIVE_VOICE_INSTRUCTIONS, context, {
            language,
            pace,
            toolNotice,
          }),
          audio: { output: { voice } },
          ...liveVoiceStandbySessionFields(standby),
          delegation: {
            type: 'responses',
            responses: {
              model: backendModel.apiModelId ?? backendModel.id,
              instructions: buildLiveVoiceBackendInstructions(
                LIVE_VOICE_BACKEND_INSTRUCTIONS,
                context,
                { toolNotice },
              ),
              tools: [...delegation.tools, ...offered.tools],
              tool_choice: 'auto',
              ...(reasoning.effort ? { reasoning: { effort: reasoning.effort } } : {}),
            },
          },
          client: { data_channel: { allowed_client_events: [...FRONTEND_CLIENT_EVENTS] } },
        },
        transport: { type: 'webrtc', sdp: body.sdp },
      }),
      signal: AbortSignal.timeout(SESSION_CREATE_TIMEOUT_MS),
    });
  };

  let response: Response;
  let responseText: string;
  try {
    if (reservation !== null) await markManagedUsageProviderStarted(reservation);
    response = await requestProviderSession(functionTools);
    responseText = await response.text();
    if (response.status === 400 && functionTools.names.length > 0) {
      logger.warn(
        {
          event: 'live_voice_function_tools_rejected',
          upstreamCode: upstreamErrorCode(responseText),
          body: responseText,
          functionTools: functionTools.names.length,
        },
        'The live voice provider rejected the function tools; retrying with hosted tools only',
      );
      functionTools = { tools: [], names: [] };
      response = await requestProviderSession(functionTools);
      responseText = await response.text();
    }
  } catch (error) {
    await releaseReservation('provider_unreachable');
    throw error;
  }
  const offeredToolIds = [...hostedToolIds, ...functionTools.names];

  if (!response.ok) {
    const upstreamCode = upstreamErrorCode(responseText);
    logger.warn(
      {
        event: 'live_voice_session_rejected',
        status: response.status,
        upstreamCode,
        body: responseText,
      },
      'Live voice session creation failed',
    );
    await releaseReservation('provider_failed');
    const failure = describeLiveSessionFailure(response.status, upstreamCode);
    return voiceJsonError(request, failure.status, failure.code, failure.message, {
      upstreamStatus: response.status,
      upstreamCode,
    });
  }

  let created: { session?: { id?: string }; transport?: { sdp?: string } };
  try {
    created = JSON.parse(responseText) as typeof created;
  } catch {
    created = {};
  }
  const sessionId = created.session?.id;
  const answer = created.transport?.sdp;
  if (!sessionId || !answer) {
    await releaseReservation('provider_malformed');
    return voiceJsonError(
      request,
      502,
      'live_voice_malformed',
      'The live voice service answered without a session.',
    );
  }

  const settleTier = planTier;
  await settleAbandonedVoiceSessions({
    db: scoped.db,
    userId,
    backendModelFor: async (abandoned) => liveVoiceSessionPriceModel(abandoned, settleTier),
  }).catch((error: unknown) => {
    logger.warn(
      { event: 'voice_session_expiry_failed', error, userId },
      'Expired voice sessions could not be settled',
    );
    return 0;
  });
  const superseded = await closeVoiceSessionsForConversation({
    db: scoped.db,
    userId,
    conversationId,
    reason: 'superseded',
  }).catch((error: unknown) => {
    logger.warn(
      { event: 'voice_session_supersede_failed', error, userId },
      'The session this one replaces could not be closed',
    );
    return [];
  });
  for (const previous of superseded) {
    await scheduleVoiceSessionFinish({ db: scoped.db, record: previous });
    await settleVoiceSession({
      db: scoped.db,
      record: previous,
      backendModelId: liveVoiceSessionPriceModel(previous, planTier),
      reason: 'superseded',
    }).catch((error: unknown) => {
      logger.error(
        { event: 'voice_superseded_settlement_failed', error, userId, voiceSessionId: previous.id },
        'A superseded voice session could not be settled; the reservation sweep releases it',
      );
    });
  }
  let record: Awaited<ReturnType<typeof createVoiceSession>> = null;
  try {
    record = await createVoiceSession({
      db: scoped.db,
      id: voiceSessionId,
      userId,
      organizationId: scoped.organizationId,
      conversationId,
      provider,
      providerSessionId: sessionId,
      modelId: liveModel.id,
      surface,
      voice,
      language,
      pace,
      activeTools: offeredToolIds,
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS,
      backendModelId: backendModel.id,
    });
  } catch (error) {
    logger.error(
      { event: 'voice_session_not_persisted', error, userId, sessionId },
      'Live voice session could not be recorded',
    );
  }
  if (!record) {
    // Nothing on our side can end or bill this session later, so it ends now.
    await endProviderLiveSession({ provider, providerSessionId: sessionId, apiKey }).catch(
      (error: unknown) => {
        logger.error(
          { event: 'live_voice_unrecorded_session_not_ended', error, userId, sessionId },
          'A live voice session that could not be recorded could not be ended at the provider',
        );
      },
    );
    await releaseReservation('voice_session_not_recorded');
    return voiceJsonError(
      request,
      503,
      'voice_session_not_recorded',
      'The voice session could not be saved, so it was not started and nothing was charged. Try again.',
    );
  }
  await scheduleVoiceFundingCheck({
    db: scoped.db,
    record,
    fundedSeconds: LIVE_VOICE_BLOCK_SECONDS,
  });

  logger.info(
    {
      userId,
      provider,
      model: liveModel.id,
      sessionId,
      voiceSessionId,
      reservedMicrousd: reservation?.estimatedCostMicrousd ?? 0,
      fundedByFreeAllowance: reservation === null,
      contextTurns: context.turns.length,
      contextProject: context.projectPrompt !== null,
      contextMemory: context.memoryPrompt !== null,
      toolApprovalPolicy,
      withheldTools: delegation.withheld.map((tool) => tool.id),
      functionTools: functionTools.names.length,
    },
    'Live voice session created',
  );
  return NextResponse.json(
    {
      sessionId,
      sdp: answer,
      voiceSessionId,
      settings: {
        voice,
        language,
        pace,
        reasoning: reasoning.level,
        backendModel: backendModel.id,
        idleEndSeconds: standby.idleEndSeconds,
      },
      tools: describeLiveVoiceTools(offeredToolIds),
      settlement: { ceilingSeconds: LIVE_VOICE_BLOCK_SECONDS },
    },
    { status: 201, headers: { ...getCorsHeaders(request), ...getSecurityHeaders() } },
  );
}

export const POST = withErrorHandler(handleCreateLiveSession);

export function OPTIONS(request: NextRequest) {
  return (
    handleCorsPreflightRequest(request) ??
    new NextResponse(null, {
      status: 204,
      headers: { ...getCorsHeaders(request), ...getSecurityHeaders() },
    })
  );
}
