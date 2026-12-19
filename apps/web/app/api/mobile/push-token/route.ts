import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { resolveDeviceCredentialLink } from '@/lib/server/device-credential-link';
import {
  registerMobilePushDevice,
  releaseMobilePushDevice,
  type MobilePushRegistrationOutcome,
  type MobilePushReleaseTarget,
} from '@/lib/server/mobile-push-registration';
import { MobilePushPreferencesSchema } from '@agiworkforce/cloud-contracts';

const PUSH_TOKEN_SCOPE = { resolveOrganization: false } as const;

const PushTokenSchema = z.object({
  deviceId: z.string().uuid(),
  pushToken: z.string().min(1).max(512),
  platform: z.enum(['ios', 'android']).optional(),
  name: z.string().max(120).optional(),
  preferences: MobilePushPreferencesSchema.optional(),
});

/**
 * A registration and a sign-out release are tied to the sign-in session the
 * request carries. Without one there is no lifetime a sign-out could end, so
 * nothing is registered or released under it.
 */
async function registeringSessionId(request: NextRequest, userId: string): Promise<string> {
  const { identitySessionId } = await resolveDeviceCredentialLink(request, userId);
  if (!identitySessionId) {
    throw createError.forbidden('Push notifications need a signed-in session on this phone');
  }
  return identitySessionId;
}

async function handlePushToken(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'mobile-push-token');
  if (rateLimitResponse) return rateLimitResponse;

  const { userId } = await getUserScopedDb(request, PUSH_TOKEN_SCOPE);

  const csrfResponse = await requireCsrfToken(request, userId);
  if (csrfResponse) return csrfResponse;

  const body = await request.json().catch(() => null);
  const parsed = PushTokenSchema.safeParse(body);
  if (!parsed.success) {
    throw createError.badRequest('Invalid push-token payload', parsed.error.flatten());
  }
  const { deviceId, pushToken, platform, name, preferences } = parsed.data;
  const identitySessionId = await registeringSessionId(request, userId);

  let outcome: MobilePushRegistrationOutcome;
  try {
    outcome = await registerMobilePushDevice(getNeonDb(), {
      deviceId,
      userId,
      identitySessionId,
      pushToken,
      platform: platform ?? null,
      name: name ?? null,
      preferencesJson: preferences ? JSON.stringify(preferences) : null,
    });
  } catch (error) {
    logger.error({ error, userId, deviceId }, 'Failed to upsert mobile push token');
    throw createError.internal('Failed to register push token');
  }

  if (outcome === 'foreign') throw createError.forbidden('Device registered to another user');
  if (outcome === 'ended') {
    throw createError.conflict(
      'This sign-in has ended on this phone. Sign in again to get notifications.',
    );
  }
  return NextResponse.json({ success: true });
}

const DeleteTokenSchema = z.object({
  deviceId: z.string().uuid(),
  // device: an account leaves the phone but its session stays (a switch).
  // session: the session signs out, and no registration it made may land later.
  release: z.enum(['device', 'session']).optional(),
});

async function handleDeletePushToken(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'mobile-push-token');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId } = await getUserScopedDb(request, PUSH_TOKEN_SCOPE);

  const csrfResponse = await requireCsrfToken(request, userId);
  if (csrfResponse) return csrfResponse;

  const searchParams = new URL(request.url).searchParams;
  const parsed = DeleteTokenSchema.safeParse({
    deviceId: searchParams.get('deviceId'),
    release: searchParams.get('release') ?? undefined,
  });
  if (!parsed.success) {
    throw createError.badRequest('Invalid deviceId', parsed.error.flatten());
  }
  const { deviceId, release } = parsed.data;
  const target: MobilePushReleaseTarget =
    release === 'session'
      ? {
          kind: 'session',
          deviceId,
          userId,
          identitySessionId: await registeringSessionId(request, userId),
        }
      : { kind: release ?? 'token', deviceId, userId };

  try {
    await releaseMobilePushDevice(db, target);
  } catch (error) {
    logger.error({ error, userId, deviceId }, 'Failed to clear push token');
    throw createError.internal('Failed to clear push token');
  }

  return NextResponse.json({ success: true });
}

export const POST = withErrorHandler(handlePushToken);
export const DELETE = withErrorHandler(handleDeletePushToken);
