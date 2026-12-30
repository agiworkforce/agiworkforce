import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import {
  QuickWriteRequestSchema,
  type QuickWriteRequest,
  type QuickWriteResponse,
} from '@agiworkforce/cloud-contracts';
import { getModelMetadataById, isModelLive } from '@agiworkforce/types';
import { managedCloudSurfaceRefusal } from '@/app/api/llm/v1/chat/completions/lib/request-surface';
import { applySecretHandlingToTexts } from '@/app/api/llm/v1/chat/completions/lib/secret-handling-gate';
import { assertAccountActive } from '@/lib/api-auth';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { AppError, ErrorCode, createError } from '@/lib/errors';
import { assertCapabilityAvailable } from '@/lib/feature-flags/capability-gate';
import { buildFlagSubject } from '@/lib/feature-flags/flag-evaluation-service';
import { QUICK_WRITE_CAPABILITY } from '@/lib/feature-flags/kill-switches';
import { logger } from '@/lib/logger';
import { moderateManagedPrompt } from '@/lib/moderation';
import { withRateLimit } from '@/lib/rate-limit';
import { clientNetworkIdentifier } from '@/lib/rate-limit-network';
import { buildAdultEligibilityGateResponse } from '@/lib/server/adult-eligibility-gate';
import {
  fixedModelRefusalMessage,
  type ManagedCloudRefused,
} from '@/lib/server/managed-cloud-routing/admission';
import { getUserScopedDb, type UserScopedDb } from '@/lib/server/rls-db';
import { usageRefusalForAccount } from '@/lib/services/account-usage-refusal';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import {
  buildManagedComputeAccessGateResponse,
  evaluateManagedComputeAccess,
} from '@/lib/services/managed-compute-access';
import { enforceManagedContentSafetyPreference } from '@/lib/services/managed-content-safety-service';
import {
  createManagedUsageErrorBody,
  ManagedUsageRequestError,
} from '@/lib/services/managed-usage-request-service';
import { evaluateActiveWorkspacePolicy } from '@/lib/services/organization-policy-gate';
import {
  QuickWriteFailedError,
  resolveQuickWriteRoute,
  runQuickWrite,
  type QuickWriteFailureReason,
} from '@/lib/services/quick-write-service';

export const runtime = 'nodejs';
export const maxDuration = 60;

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const QUICK_WRITE_LABEL = 'Quick Write';
const CLIENT_CLOSED_REQUEST = 499;

const POLICY_REFUSED_MESSAGE = 'Your workspace policy does not allow this request.';
const SAFETY_UNREADABLE_MESSAGE =
  'Your content safety preference could not be verified. No model request was sent.';
const SECRETS_MESSAGE =
  'This text holds what looks like a password or key, so it was not sent. Remove it and try again.';
const PROVIDER_REFUSED_MESSAGE = 'The model declined this request.';
const NO_MODEL_MESSAGE = 'No model available to your account can do this right now.';

function refusal(status: number, code: string, message: string): NextResponse {
  return NextResponse.json({ error: { code, message } }, { status, headers: NO_STORE });
}

function readRequest(body: unknown): QuickWriteRequest {
  const parsed = QuickWriteRequestSchema.safeParse(body);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    throw createError.validation('This Quick Write request could not be read.', {
      field: typeof field === 'string' ? field : 'body',
    });
  }
  const { model } = parsed.data;
  if (model) {
    const metadata = getModelMetadataById(model);
    if (!metadata || !isModelLive(metadata)) {
      throw createError.validation('That model is not offered. Choose another model.', {
        field: 'model',
      });
    }
  }
  return parsed.data;
}

/**
 * The content rules a chat message passes, on everything that would reach the
 * model. Returns the request to send, or the refusal.
 */
async function screenContent(
  scoped: UserScopedDb,
  request: QuickWriteRequest,
): Promise<{ request: QuickWriteRequest } | { response: NextResponse }> {
  const { userId } = scoped;
  const previous = request.selection.trim() === '' ? request.previous : '';
  const segments = [
    request.words.join('\n'),
    request.text,
    request.selection,
    previous,
    request.windowText,
  ];

  const moderation = moderateManagedPrompt({ userId, segments });
  if (!moderation.allowed) {
    return { response: refusal(422, 'content_policy_violation', moderation.refusal) };
  }
  try {
    const safety = await enforceManagedContentSafetyPreference(scoped.db, {
      userId,
      prompt: segments.join('\n'),
    });
    if (!safety.allowed) {
      return { response: refusal(422, 'reduce_sensitive_content', safety.refusal) };
    }
  } catch (error) {
    logger.error({ error, userId }, '[quick-write] content safety unread');
    return {
      response: refusal(503, 'content_safety_preference_unavailable', SAFETY_UNREADABLE_MESSAGE),
    };
  }

  // The answer replaces the person's own words, so a redaction mark in them
  // would be written over the original: those are refused. The window text is
  // never written back and goes on redacted; a saved word that is a key is left out.
  const own = await applySecretHandlingToTexts(userId, [request.text, request.selection, previous]);
  const seen = await applySecretHandlingToTexts(userId, [request.windowText, ...request.words]);
  if (own.action === 'blocked' || own.action === 'redacted' || seen.action === 'blocked') {
    return { response: refusal(403, 'secrets_blocked', SECRETS_MESSAGE) };
  }
  return {
    request: {
      ...request,
      previous,
      windowText: seen.texts[0] ?? request.windowText,
      words: request.words.filter((word, index) => seen.texts[index + 1] === word),
    },
  };
}

function routeRefusal(refused: ManagedCloudRefused, model: string): NextResponse {
  if (refused.reason === 'policy_unreadable') {
    return refusal(503, 'policy_unavailable', fixedModelRefusalMessage(refused, model));
  }
  if (!model) {
    return refused.policy
      ? refusal(403, refused.policy.code, refused.policy.reason)
      : refusal(503, 'model_unavailable', NO_MODEL_MESSAGE);
  }
  if (refused.reason === 'no_training_route') {
    return refusal(403, 'model_may_train', fixedModelRefusalMessage(refused, model));
  }
  const name = getModelMetadataById(model)?.name ?? model;
  return refusal(
    403,
    refused.policy?.code ?? refused.code ?? 'explicit_model_ineligible',
    refused.policy?.reason ?? `${name} is not available on your account. Choose another model.`,
  );
}

function failureResponse(reason: QuickWriteFailureReason): NextResponse {
  switch (reason) {
    case 'cancelled':
      return new NextResponse(null, { status: CLIENT_CLOSED_REQUEST, headers: NO_STORE });
    case 'provider_refused':
      return refusal(422, 'content_policy_violation', PROVIDER_REFUSED_MESSAGE);
    case 'timed_out':
      throw createError.timeout('Quick Write took too long. Try again.').asUserSafe();
    case 'reply_cut_off':
    case 'reply_unusable':
      throw new AppError(
        ErrorCode.INVALID_RESPONSE,
        'Quick Write could not make usable text from this. Try again.',
        502,
      ).asUserSafe();
    case 'provider_failed':
    case 'model_unavailable':
      throw createError
        .serviceUnavailable('Quick Write is unavailable right now. Try again in a moment.')
        .asUserSafe();
  }
}

async function handlePost(request: NextRequest): Promise<Response> {
  const csrf = await requireCsrfToken(request);
  if (csrf) return csrf;

  const scoped = await getUserScopedDb(request);
  const { db, userId, organizationId } = scoped;
  const surface = scoped.surface ?? 'unknown';
  await assertAccountActive(userId, request);
  const limited = await withRateLimit(request, 'quick-write', `user:${userId}`);
  if (limited) return limited;

  const entitlement = await resolveEntitlementBundle(db, userId);
  const subject = buildFlagSubject(request, {
    userId,
    workspaceId: organizationId,
    role: null,
    plan: entitlement.plan,
    surface,
  });
  await assertCapabilityAvailable(subject, QUICK_WRITE_CAPABILITY, QUICK_WRITE_LABEL);

  const ageGate = await buildAdultEligibilityGateResponse({
    userId,
    request,
    gate: 'quick-write',
    headers: NO_STORE,
  });
  if (ageGate) return ageGate;

  const asked = readRequest(await request.json().catch(() => null));

  const surfaceGate = managedCloudSurfaceRefusal(entitlement.plan, surface, NO_STORE);
  if (surfaceGate) return surfaceGate;
  const privacy = await evaluateActiveWorkspacePolicy(
    db,
    userId,
    { resource: 'privacy_mode', mode: 'managed' },
    request,
  );
  if (!privacy.allowed) {
    return refusal(
      403,
      privacy.code ?? 'organization_policy',
      privacy.reason ?? POLICY_REFUSED_MESSAGE,
    );
  }
  const access = await evaluateManagedComputeAccess(db, userId, entitlement.subscription, surface, {
    request,
  });
  const accessGate = buildManagedComputeAccessGateResponse(access, NO_STORE);
  if (accessGate) return accessGate;

  const screened = await screenContent(scoped, asked);
  if ('response' in screened) return screened.response;

  const account = { db, userId, organizationId, planTier: entitlement.plan };
  const route = await resolveQuickWriteRoute(account, screened.request.model);
  if ('status' in route) return routeRefusal(route, screened.request.model);

  try {
    const result: QuickWriteResponse = await runQuickWrite({
      account,
      request: screened.request,
      route,
      signal: request.signal,
      networkId: clientNetworkIdentifier(request),
    });
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof QuickWriteFailedError) return failureResponse(error.reason);
    if (error instanceof ManagedUsageRequestError) {
      const { error: refused, recovery } = await usageRefusalForAccount(error, {
        db,
        userId,
        surface,
      });
      return NextResponse.json(
        createManagedUsageErrorBody(
          refused,
          refused.status === 402 || refused.status === 429
            ? 'insufficient_quota'
            : 'invalid_request_error',
          recovery,
        ),
        { status: refused.status, headers: NO_STORE },
      );
    }
    throw error;
  }
}

export const POST = withErrorHandler(handlePost);
