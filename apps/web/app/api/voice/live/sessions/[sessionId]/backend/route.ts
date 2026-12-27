import 'server-only';

export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getVoiceLiveBackendModel, type ModelMetadata } from '@agiworkforce/types';
import {
  LIVE_VOICE_REASONING_LEVELS,
  type LiveVoiceReasoning,
} from '@agiworkforce/types/live-voices';
import { getClerkAuthUser } from '@/lib/api-auth';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { logger } from '@/lib/logger';
import { handleCorsPreflightRequest, getCorsHeaders, getSecurityHeaders } from '@/lib/cors';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import { isManagedProviderId } from '@/lib/server/provider-endpoints';
import {
  GOOGLE_USER_DATA_VOICE_MESSAGE,
  storedConversationCarriesGoogleUserData,
} from '@/lib/connectors/google-user-data';
import {
  modelKeepsInputsOutOfTraining,
  NO_TRAINING_VOICE_MESSAGE,
} from '@/lib/server/provider-training-opt-out';
import { sideCallTrainingOptOut } from '@/lib/server/side-call-training-policy';
import { loadToolApprovalPolicy } from '@/app/api/llm/v1/chat/completions/lib/tool-approval-policy';
import { readWorkspaceWebDomainPolicy } from '@/lib/services/connector-policy-service';
import {
  costlierLiveVoiceBackend,
  liveVoiceBackendOutputTokens,
  liveVoiceSessionPriceModel,
  resolveLiveVoiceBackend,
} from '@/lib/voice/live-voice-backend';
import { resolveLiveVoiceReasoning } from '@/lib/voice/live-voice-reasoning';
import {
  describeDelegationTools,
  resolveLiveVoiceDelegationTools,
} from '@/lib/voice/live-voice-tools';
import {
  liveVoiceProviderApiKey,
  updateProviderLiveSessionDelegation,
} from '@/lib/voice/live-voice-provider-session';
import { voiceJsonError } from '../../lib/voice-session-budget';
import { liveVoiceBackendGateResponse } from '../../lib/voice-backend-gates';
import {
  getVoiceSessionByProviderId,
  updateVoiceSessionBackend,
  type VoiceSessionRecord,
} from '../../lib/voice-session-store';

const SwitchBackendSchema = z.object({
  backendModel: z.string().min(1).max(128),
  reasoning: z
    .enum(LIVE_VOICE_REASONING_LEVELS as [LiveVoiceReasoning, ...LiveVoiceReasoning[]])
    .optional(),
});

/** What the call delegates to after the request, which the model pill shows. */
function applied(
  request: NextRequest,
  backendModel: string,
  honoured: boolean,
  reason: string | null,
) {
  return NextResponse.json(
    { backendModel, applied: honoured, ...(reason ? { reason } : {}) },
    { headers: { ...getCorsHeaders(request), ...getSecurityHeaders() } },
  );
}

function hostedToolIds(
  model: ModelMetadata,
  policy: Parameters<typeof resolveLiveVoiceDelegationTools>[1],
  hostedSearch: boolean,
): string {
  return describeDelegationTools(
    resolveLiveVoiceDelegationTools(model, policy, { hostedSearch }).tools,
  )
    .sort()
    .join(',');
}

/**
 * Moves a running call's searches, tools and thinking to the model picked in
 * the voice composer, from its next delegated turn. The pick passes the same
 * plan entitlement and gates as at the start of the call; the session's minutes
 * are then held at the costliest backend it has used, and each reply is charged
 * at the model that wrote it.
 */
async function handleSwitchBackend(
  request: NextRequest,
  context: { params: Promise<{ sessionId: string }> },
) {
  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;
  const rateLimitResponse = await withRateLimit(request, 'voice-live-session');
  if (rateLimitResponse) return rateLimitResponse;
  const { userId } = await getClerkAuthUser(request);
  const { sessionId } = await context.params;
  const gateHeaders = { ...getCorsHeaders(request), ...getSecurityHeaders() };

  let body: z.infer<typeof SwitchBackendSchema>;
  try {
    body = SwitchBackendSchema.parse(await request.json());
  } catch {
    return voiceJsonError(request, 400, 'invalid_request', 'A model is required.');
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
    return voiceJsonError(request, 503, 'voice_session_unreadable', 'Try again.');
  }
  if (!record || record.status !== 'active' || record.conversationId === null) {
    return voiceJsonError(request, 409, 'voice_session_closed', 'This voice session has ended.');
  }
  const provider = record.provider;
  if (!isManagedProviderId(provider)) {
    return voiceJsonError(request, 409, 'voice_session_closed', 'This voice session has ended.');
  }

  const planTier = (await resolveEntitlementBundle(scoped.db, userId)).plan;
  const current = record.backendModelId ?? getVoiceLiveBackendModel(planTier);
  const choice = resolveLiveVoiceBackend({
    requested: body.backendModel,
    planTier,
    liveProvider: provider,
  });
  const next = choice.model;
  if (!choice.honoured) return applied(request, current, false, 'not_a_voice_delegate');
  if (next.id === current) return applied(request, current, true, null);

  const gate = await liveVoiceBackendGateResponse({
    request,
    userId,
    backendModel: next,
    planTier,
    gateHeaders,
  });
  if (gate) return gate;
  if (!(modelKeepsInputsOutOfTraining(record.modelId) && modelKeepsInputsOutOfTraining(next.id))) {
    if (await sideCallTrainingOptOut(scoped.db, userId)) {
      return voiceJsonError(request, 403, 'model_may_train', NO_TRAINING_VOICE_MESSAGE);
    }
    if (
      await storedConversationCarriesGoogleUserData(
        scoped.db,
        userId,
        scoped.organizationId,
        record.conversationId,
      )
    ) {
      return voiceJsonError(request, 403, 'model_may_train', GOOGLE_USER_DATA_VOICE_MESSAGE);
    }
  }

  // GPT-Live keeps the session's tools across the update, so a backend that
  // would be offered different hosted tools waits for the next call instead.
  const [policy, webDomainPolicy] = await Promise.all([
    loadToolApprovalPolicy(scoped.db, userId),
    readWorkspaceWebDomainPolicy(scoped.db, scoped.organizationId),
  ]);
  const currentModel = resolveLiveVoiceBackend({
    requested: current,
    planTier,
    liveProvider: provider,
  }).model;
  const hostedSearch = webDomainPolicy === null;
  if (
    hostedToolIds(next, policy, hostedSearch) !== hostedToolIds(currentModel, policy, hostedSearch)
  ) {
    return applied(request, current, false, 'tools_differ');
  }

  const apiKey = liveVoiceProviderApiKey(provider);
  if (!apiKey) return applied(request, current, false, 'provider_unavailable');
  // The price rises before the provider moves, so no delegated turn on the
  // dearer model can run while the row still prices the cheaper one; a
  // refused move puts the delegate back and leaves the higher hold per minute.
  const priceModelId = costlierLiveVoiceBackend(
    liveVoiceSessionPriceModel(record, planTier),
    next.id,
  );
  const recorded = await updateVoiceSessionBackend({
    db: scoped.db,
    userId,
    providerSessionId: record.providerSessionId,
    backendModelId: next.id,
    priceModelId,
  });
  if (!recorded) return applied(request, current, false, 'session_unrecorded');

  const reasoning = resolveLiveVoiceReasoning({
    backendModelId: next.id,
    requested: body.reasoning,
    planTier,
  });
  let confirmed: boolean;
  try {
    confirmed = await updateProviderLiveSessionDelegation({
      provider,
      providerSessionId: record.providerSessionId,
      apiKey,
      delegation: {
        model: next.apiModelId ?? next.id,
        max_output_tokens: liveVoiceBackendOutputTokens(next.id, reasoning.effort),
        ...(reasoning.effort ? { reasoning: { effort: reasoning.effort } } : {}),
      },
    });
  } catch (error) {
    logger.warn(
      { event: 'live_voice_backend_switch_failed', error, userId, sessionId },
      'The live voice backend could not be changed at the provider',
    );
    confirmed = false;
  }
  if (!confirmed) {
    await updateVoiceSessionBackend({
      db: scoped.db,
      userId,
      providerSessionId: record.providerSessionId,
      backendModelId: current,
      priceModelId,
    });
    return applied(request, current, false, 'provider_refused');
  }
  return applied(request, next.id, true, null);
}

export const POST = withErrorHandler(handleSwitchBackend);

export function OPTIONS(request: NextRequest) {
  return (
    handleCorsPreflightRequest(request) ??
    new NextResponse(null, {
      status: 204,
      headers: { ...getCorsHeaders(request), ...getSecurityHeaders() },
    })
  );
}
