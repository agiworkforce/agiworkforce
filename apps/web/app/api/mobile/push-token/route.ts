import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { MobilePushPreferencesSchema } from '@agiworkforce/cloud-contracts';

const PUSH_TOKEN_SCOPE = { resolveOrganization: false } as const;

const PushTokenSchema = z.object({
  deviceId: z.string().uuid(),
  pushToken: z.string().min(1).max(512),
  platform: z.enum(['ios', 'android']).optional(),
  name: z.string().max(120).optional(),
  preferences: MobilePushPreferencesSchema.optional(),
});

async function handlePushToken(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'mobile-push-token');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId } = await getUserScopedDb(request, PUSH_TOKEN_SCOPE);

  const csrfResponse = await requireCsrfToken(request, userId);
  if (csrfResponse) return csrfResponse;

  const body = await request.json().catch(() => null);
  const parsed = PushTokenSchema.safeParse(body);
  if (!parsed.success) {
    throw createError.badRequest('Invalid push-token payload', parsed.error.flatten());
  }
  const { deviceId, pushToken, platform, name, preferences } = parsed.data;

  // The device id comes from the client and the row that holds it may belong to
  // another account, which the caller's own scope cannot see. Reading it over
  // the schema owner is what turns a takeover into a 403 instead of a
  // unique-violation 500 on the upsert below.
  const owner = getNeonDb();
  const existing = await owner.query<{ user_id: string; push_token: string | null }>(
    `select user_id, push_token from public.mobile_devices where id = $1 limit 1`,
    [deviceId],
  );
  const previous = existing[0];
  if (previous && previous.user_id !== userId) {
    // Another account's row for this id may be replaced only when it is that
    // account's registration on this same phone: it holds the token this
    // caller now presents, or no token because that account signed out. A
    // sign-out whose clean-up never reached the server must not lock the next
    // account on the phone out of push for good.
    if (previous.push_token !== null && previous.push_token !== pushToken) {
      throw createError.forbidden('Device registered to another user');
    }
    await owner.query(
      `delete from public.mobile_devices
        where id = $1 and user_id = $2 and (push_token is null or push_token = $3)`,
      [deviceId, previous.user_id, pushToken],
    );
  }
  // A phone's push token reaches one account: the one that registered it last.
  await owner.query(
    `update public.mobile_devices set push_token = null, updated_at = now()
      where push_token = $1 and user_id <> $2`,
    [pushToken, userId],
  );

  try {
    await db.query(
      `
        insert into public.mobile_devices
          (id, user_id, platform, name, push_token, push_preferences, updated_at)
        values ($1, $2, $3, $4, $5, $6::jsonb, now())
        on conflict (id) do update set
          push_token       = excluded.push_token,
          platform         = coalesce(excluded.platform, public.mobile_devices.platform),
          name             = coalesce(excluded.name, public.mobile_devices.name),
          push_preferences = coalesce(
            excluded.push_preferences,
            public.mobile_devices.push_preferences
          ),
          updated_at       = now()
        where public.mobile_devices.user_id = excluded.user_id
      `,
      [
        deviceId,
        userId,
        platform ?? null,
        name ?? null,
        pushToken,
        preferences ? JSON.stringify(preferences) : null,
      ],
    );
  } catch (error) {
    logger.error({ error, userId, deviceId }, 'Failed to upsert mobile push token');
    throw createError.internal('Failed to register push token');
  }

  return NextResponse.json({ success: true });
}

const DeleteTokenSchema = z.object({
  deviceId: z.string().uuid(),
  release: z.literal('device').optional(),
});

const CLEAR_PUSH_TOKEN_SQL = `update public.mobile_devices
     set push_token = null, updated_at = now()
   where id = $1 and user_id = $2`;

const RELEASE_DEVICE_SQL = `delete from public.mobile_devices
   where id = $1 and user_id = $2`;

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

  try {
    await db.query(parsed.data.release ? RELEASE_DEVICE_SQL : CLEAR_PUSH_TOKEN_SQL, [
      parsed.data.deviceId,
      userId,
    ]);
  } catch (error) {
    logger.error({ error, userId, deviceId: parsed.data.deviceId }, 'Failed to clear push token');
    throw createError.internal('Failed to clear push token');
  }

  return NextResponse.json({ success: true });
}

export const POST = withErrorHandler(handlePushToken);
export const DELETE = withErrorHandler(handleDeletePushToken);
