import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { DeviceRenameRequestSchema } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { handleCorsPreflightRequest } from '@/lib/cors';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import { recordAuditEvent } from '@/lib/security-audit';
import { getIdentityProvider } from '@/lib/server/identity';
import { notifyDeviceDisconnected } from '@/lib/services/account-activity-notifications';
import { revokeSignedOutPushDelivery } from '@/lib/services/push-notification-service';
import {
  revokeDeviceRefreshCredentials,
  revokeEveryDeviceRefreshCredential,
} from '@/lib/server/refresh-token-family';
import { revokeMobileIntentTokens } from '@/lib/server/mobile-intent-tokens';
import {
  isAlreadyGone,
  revokeEveryOtherSession,
  revokeInBatches,
  unfinishedSweep,
} from '@/lib/server/session-revocation';
import { ENDED_SESSION_STATUSES } from '@/lib/server/session-status';
import {
  propagateDeviceRevocation,
  type DeviceRevocationReason,
} from '@/lib/device-steps/device-registry';
import { resolveSessionsPrincipal } from '../../sessions/session-principal';
import { isUuid } from '@/lib/uuid';

/**
 * `lost` finishes the credential family for good rather than merely revoking
 * it; `logoutAll` is offered here because that is where the user already is.
 */
const UnlinkOptionsSchema = z
  .object({
    lost: z.boolean().optional(),
    logoutAll: z.boolean().optional(),
  })
  .strict();

interface UnlinkOptions {
  lost: boolean;
  logoutAll: boolean;
}

async function readUnlinkOptions(request: NextRequest): Promise<UnlinkOptions> {
  const raw: unknown = await request.json().catch(() => null);
  if (raw === null || raw === undefined) return { lost: false, logoutAll: false };

  const parsed = UnlinkOptionsSchema.safeParse(raw);
  if (!parsed.success) {
    throw createError.validation('Invalid unlink options', parsed.error.flatten());
  }
  return { lost: parsed.data.lost ?? false, logoutAll: parsed.data.logoutAll ?? false };
}

async function handleUnlink(
  request: NextRequest,
  context: { params: Promise<{ deviceId: string }> },
) {
  const rateLimitResponse = await withRateLimit(request, 'settings-session-revoke');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId, currentSessionId } = await resolveSessionsPrincipal(request);

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const { deviceId } = await context.params;
  if (!isUuid(deviceId)) {
    throw createError.validation('Invalid device ID');
  }
  const options = await readUnlinkOptions(request);

  const registered = await readRegisteredDevice(db, deviceId, userId);
  // Before the delete: deleting the row removes the record of the
  // authorization, this removes the authorization and drops live sessions.
  const revocation = registered
    ? await propagateDeviceRevocation(db, {
        userId,
        deviceId,
        reason: options.lost ? 'lost' : 'unlinked',
      })
    : null;
  const remoteControlRevoked = revocation?.remoteWorkStopped ?? false;
  // Before the delete as well: the registration is the only record of which
  // session the device holds, so it stays until that session is known to be over.
  const sessionOutcome = registered?.identitySessionId
    ? await endIdentitySession(registered.identitySessionId, userId)
    : 'none';
  const stillSignedIn = sessionOutcome === 'failed';
  const result = await db.transaction(async (tx) => {
    const owned = registered
      ? [registered]
      : await tx.query<{ kind: string; name: string | null }>(
          `select 'desktop' as kind, name from desktop_devices where id = $1 and user_id = $2
           union all
           select 'mobile' as kind, name from mobile_devices where id = $1 and user_id = $2
           union all
           select coalesce(c.device_type, 'cli') as kind, t.device_name as name
             from device_refresh_tokens t
             left join device_authorization_codes c on c.device_id = t.device_id
            where t.device_id = $1::text and t.user_id = $2 and t.revoked_at is null
           limit 1`,
          [deviceId, userId],
        );
    const device = owned[0];
    if (!device) return null;

    const { revoked, compromiseRecorded } = await revokeDeviceRefreshCredentials(tx, {
      userId,
      deviceId,
      credentialFamilyId: registered?.credentialFamilyId ?? null,
      ...(options.lost ? { compromisedAs: 'device_lost' as const } : {}),
    });

    if (options.logoutAll) {
      await revokeMobileIntentTokens(tx, userId, null);
    } else if (device.kind === 'mobile') {
      await revokeMobileIntentTokens(tx, userId, registered?.installId ?? deviceId);
    }

    if (registered && !stillSignedIn) {
      await tx.execute(`delete from device_registrations where id = $1 and user_id = $2`, [
        deviceId,
        userId,
      ]);
      if (registered.kind === 'mobile') {
        await tx.execute(`delete from mobile_devices where id::text = $1 and user_id = $2`, [
          registered.installId,
          userId,
        ]);
      }
    }
    if (!stillSignedIn) {
      await tx.execute(`delete from desktop_devices where id = $1 and user_id = $2`, [
        deviceId,
        userId,
      ]);
      await tx.execute(`delete from mobile_devices where id = $1 and user_id = $2`, [
        deviceId,
        userId,
      ]);
    }

    return {
      kind: device.kind,
      name: device.name,
      revokedCredentialCount: revoked,
      compromiseRecorded,
    };
  });

  if (!result) {
    throw createError.notFound('Device not found');
  }

  const sessionRevoked = sessionOutcome === 'ended';

  const loggedOutEverywhere = options.logoutAll
    ? await endEverySession(db, userId, currentSessionId)
    : null;

  const source = options.lost ? 'lost_device' : 'unlink_device';
  if (loggedOutEverywhere) {
    await revokeSignedOutPushDelivery(db, {
      userId,
      scope: { kind: 'sessions', sessionIds: loggedOutEverywhere.endedSessionIds },
      request,
      source,
    });
  }

  logger.info(
    {
      userId,
      kind: result.kind,
      revokedCredentialCount: result.revokedCredentialCount,
      lost: options.lost,
      logoutAll: options.logoutAll,
      signalingReachable: revocation?.signalingReachable ?? null,
      sessionOutcome,
    },
    stillSignedIn ? 'Linked device kept: its session could not be ended' : 'Linked device unlinked',
  );

  if (!stillSignedIn) {
    await notifyDeviceDisconnected(db, {
      userId,
      deviceId,
      kind: result.kind,
      name: result.name,
    });
  }

  await recordAuditEvent({
    userId,
    eventType: 'device_trust_revoked',
    request,
    detail: {
      resourceType: `device:${result.kind}`,
      resourceId: deviceId,
      source,
      trusted: false,
      enabled: remoteControlRevoked ? false : undefined,
    },
  });

  if (result.compromiseRecorded) {
    await recordAuditEvent({
      userId,
      eventType: 'refresh_family_compromised',
      request,
      severity: 'critical',
      detail: {
        resourceType: `device:${result.kind}`,
        resourceId: deviceId,
        source,
        reason: 'device_lost',
        count: result.revokedCredentialCount,
      },
    });
  }

  await recordAuditEvent({
    userId,
    eventType: 'session_revoked',
    request,
    ...(stillSignedIn ? { outcome: 'failure' as const } : {}),
    detail: {
      resourceType: `device:${result.kind}`,
      source,
      count:
        result.revokedCredentialCount +
        (sessionRevoked ? 1 : 0) +
        (loggedOutEverywhere?.ended ?? 0),
    },
  });

  if (stillSignedIn) {
    throw createError
      .serviceUnavailable(
        'This device could not be signed out just now, so it is still linked. Try again in a moment.',
      )
      .asUserSafe();
  }

  return NextResponse.json({
    message: options.lost ? 'Device reported lost and unlinked' : 'Device unlinked',
    revokedCredentials: result.revokedCredentialCount + (sessionRevoked ? 1 : 0),
    credentialFamilyCompromised: result.compromiseRecorded,
    remoteControlRevoked,
    liveSessionsDropped: revocation?.liveSessionsDropped ?? null,
    signalingReachable: revocation?.signalingReachable ?? null,
    ...(loggedOutEverywhere
      ? {
          loggedOutEverywhere: {
            ended: loggedOutEverywhere.ended,
            failed: loggedOutEverywhere.failed,
            incomplete: loggedOutEverywhere.incomplete,
          } satisfies LogoutEverywhere,
        }
      : {}),
  });
}

const LOCAL_WORK_CONTINUES =
  'Work started on the device itself carries on. Stop it in its chat, or unlink the device.';

const StopRequestSchema = z.object({ action: z.literal('stop-remote-work') }).strict();

/**
 * Withdraws one device from remote work without unlinking it. The device stays
 * signed in. Every durable run another device asked for reads this again before
 * its next step, so the step after this call is refused. A run started in the
 * device's own window is not remote work and carries on; cancelling that run or
 * unlinking the device stops it, and the answer says so.
 */
async function handleStopRemoteWork(
  request: NextRequest,
  context: { params: Promise<{ deviceId: string }> },
) {
  const rateLimitResponse = await withRateLimit(request, 'settings-session-revoke');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId } = await resolveSessionsPrincipal(request);

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const { deviceId } = await context.params;
  if (!isUuid(deviceId)) {
    throw createError.validation('Invalid device ID');
  }
  const parsed = StopRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw createError.validation('Unsupported device action');
  }

  const registered = await readRegisteredDevice(db, deviceId, userId);
  if (!registered) {
    throw createError.notFound('Device not found');
  }

  const reason: DeviceRevocationReason = 'remote_work_stopped';
  const delivery = await propagateDeviceRevocation(db, {
    userId,
    deviceId,
    reason,
  });

  logger.info(
    {
      userId,
      kind: registered.kind,
      remoteWorkStopped: delivery.remoteWorkStopped,
      signalingReachable: delivery.signalingReachable,
    },
    'Remote work stopped on one device',
  );

  await recordAuditEvent({
    userId,
    eventType: 'device_trust_revoked',
    request,
    detail: {
      resourceType: `device:${registered.kind}`,
      resourceId: deviceId,
      source: reason,
      trusted: true,
      enabled: false,
    },
  });

  return NextResponse.json({
    message: `${
      delivery.remoteWorkStopped
        ? 'Remote work stopped on this device.'
        : 'This device was already withdrawn from remote work.'
    } ${LOCAL_WORK_CONTINUES}`,
    remoteWorkStopped: delivery.remoteWorkStopped,
    liveSessionsDropped: delivery.liveSessionsDropped,
    signalingReachable: delivery.signalingReachable,
  });
}

async function handleRename(
  request: NextRequest,
  context: { params: Promise<{ deviceId: string }> },
) {
  const rateLimitResponse = await withRateLimit(request, 'settings-session-revoke');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId } = await resolveSessionsPrincipal(request);

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const { deviceId } = await context.params;
  if (!isUuid(deviceId)) {
    throw createError.validation('Invalid device ID');
  }
  const parsed = DeviceRenameRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw createError.validation(
      'A device name is 1 to 120 characters. Send no name to go back to the generated one.',
    );
  }
  const { name } = parsed.data;

  let count = await db.execute(
    `update device_registrations set name = $3, updated_at = now() where id = $1 and user_id = $2`,
    [deviceId, userId, name],
  );
  if (count === 0) {
    count += await db.execute(
      `update desktop_devices set name = $3, updated_at = now() where id = $1 and user_id = $2`,
      [deviceId, userId, name],
    );
    count += await db.execute(
      `update mobile_devices set name = $3, updated_at = now() where id = $1 and user_id = $2`,
      [deviceId, userId, name],
    );
  }
  const renamed = count > 0;

  if (!renamed) {
    throw createError.notFound('Device not found');
  }

  await recordAuditEvent({
    userId,
    eventType: 'device_renamed',
    request,
    detail: { resourceType: 'device', resourceId: deviceId, source: 'rename_device' },
  });

  return NextResponse.json({ id: deviceId, name });
}

interface RegisteredDevice {
  kind: string;
  name: string | null;
  installId: string;
  credentialFamilyId: string | null;
  identitySessionId: string | null;
}

async function readRegisteredDevice(
  db: DatabaseAdapter,
  deviceId: string,
  userId: string,
): Promise<RegisteredDevice | null> {
  const rows = await db.query<{
    kind: string;
    name: string | null;
    install_id: string;
    credential_family_id: string | null;
    identity_session_id: string | null;
  }>(
    `select surface as kind, name, install_id, credential_family_id, identity_session_id
       from device_registrations where id = $1 and user_id = $2 limit 1`,
    [deviceId, userId],
  );
  const row = rows[0];
  return row
    ? {
        kind: row.kind,
        name: row.name,
        installId: row.install_id,
        credentialFamilyId: row.credential_family_id,
        identitySessionId: row.identity_session_id,
      }
    : null;
}

interface LogoutEverywhere {
  ended: number;
  failed: number;
  incomplete: boolean;
}

interface LogoutEverywhereSweep extends LogoutEverywhere {
  endedSessionIds: string[];
}

// The caller's own session survives; every other session and refresh credential ends.
async function endEverySession(
  db: DatabaseAdapter,
  userId: string,
  currentSessionId: string | null,
): Promise<LogoutEverywhereSweep> {
  const sweep = await revokeEveryOtherSession(
    getIdentityProvider(),
    userId,
    currentSessionId,
  ).catch((error: unknown) => unfinishedSweep(error, userId));
  await revokeEveryDeviceRefreshCredential(db, userId);
  const endedSessionIds = [...sweep.ended, ...sweep.alreadyGone];

  return {
    endedSessionIds,
    ended: endedSessionIds.length,
    failed: sweep.failed.length,
    incomplete: sweep.incomplete,
  };
}

type SessionEndOutcome = 'ended' | 'already_gone' | 'failed';

// A session that is not this account's is never ended, and never reported as ended either.
async function endIdentitySession(sessionId: string, userId: string): Promise<SessionEndOutcome> {
  try {
    const identity = getIdentityProvider();
    const session = await identity.getSession(sessionId);
    if (!session) return 'already_gone';
    if (session.id !== sessionId || session.userId !== userId) return 'failed';
    const outcome = await revokeInBatches(identity, [session]);
    if (outcome.ended.length > 0) return 'ended';
    if (outcome.alreadyGone.length > 0 || ENDED_SESSION_STATUSES.has(session.status)) {
      return 'already_gone';
    }
    return 'failed';
  } catch (error) {
    if (isAlreadyGone(error)) return 'already_gone';
    logger.warn({ error, userId }, 'Device identity session could not be read');
    return 'failed';
  }
}

export const DELETE = withErrorHandler(handleUnlink);
export const PATCH = withErrorHandler(handleRename);
export const POST = withErrorHandler(handleStopRemoteWork);

export function OPTIONS(request: NextRequest) {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
