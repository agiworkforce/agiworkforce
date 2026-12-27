import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import {
  deviceHeartbeatIntervalMs,
  DeviceHeartbeatRequestSchema,
  type DeviceHeartbeatResponse,
} from '@agiworkforce/cloud-contracts';

import { handleCorsPreflightRequest, withCorsAndSecurityHeaders } from '@/lib/cors';
import { requireCsrfToken } from '@/lib/csrf';
import { readRecordedSignIn, type RecordedSignIn } from '@/lib/device-steps/device-registry';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import { resolveDeviceCredentialLink } from '@/lib/server/device-credential-link';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { notifyNewDeviceRegistered } from '@/lib/services/account-activity-notifications';

export const runtime = 'nodejs';

// remote_enabled only ever falls here. "Stop remote work" turns it off, and a
// heartbeat that reports the build can take remote work must not turn it back
// on within minutes; pairing from the device again is what turns it on.
//
// A desktop's sign-in decides which chats count as asked for on it, so another
// sign-in cannot take the row over while the recorded one is live. $18 and $19
// name a recorded sign-in that was found to have ended, which may be replaced.
// The other surfaces decide nothing by it and keep the latest sign-in.
const UPSERT = `
  insert into public.device_registrations
    (user_id, organization_id, surface, install_id, name, os, os_version, architecture,
     app_version, shell, browser_available, computer_use_available, local_models_available,
     local_mcp_available, remote_enabled, credential_family_id, identity_session_id,
     last_seen_at, updated_at)
  values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, now(), now())
  on conflict (user_id, surface, install_id) do update set
    organization_id = excluded.organization_id,
    name = coalesce(public.device_registrations.name, excluded.name),
    os = excluded.os,
    os_version = excluded.os_version,
    architecture = excluded.architecture,
    app_version = excluded.app_version,
    shell = excluded.shell,
    browser_available = excluded.browser_available,
    computer_use_available = excluded.computer_use_available,
    local_models_available = excluded.local_models_available,
    local_mcp_available = excluded.local_mcp_available,
    remote_enabled = public.device_registrations.remote_enabled and excluded.remote_enabled,
    credential_family_id = case
      when $20::boolean then excluded.credential_family_id
      else coalesce(excluded.credential_family_id, public.device_registrations.credential_family_id)
    end,
    identity_session_id = case
      when $20::boolean then excluded.identity_session_id
      else coalesce(excluded.identity_session_id, public.device_registrations.identity_session_id)
    end,
    last_seen_at = now(),
    updated_at = now()
  where excluded.surface <> 'desktop'
     or (public.device_registrations.credential_family_id is null
         and public.device_registrations.identity_session_id is null)
     or ((excluded.credential_family_id is null
          or excluded.credential_family_id = public.device_registrations.credential_family_id)
         and (excluded.identity_session_id is null
          or excluded.identity_session_id = public.device_registrations.identity_session_id))
     or ($20::boolean
         and public.device_registrations.credential_family_id is not distinct from $18::text
         and public.device_registrations.identity_session_id is not distinct from $19::text)
  returning id, (xmax = 0) as first_seen`;

async function handleHeartbeat(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'device-heartbeat');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId, organizationId } = await getUserScopedDb(request);

  const csrfResponse = await requireCsrfToken(request, userId);
  if (csrfResponse) return csrfResponse as NextResponse;

  const parsed = DeviceHeartbeatRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw createError.validation('Invalid device heartbeat', parsed.error.flatten());
  }
  const heartbeat = parsed.data;
  const link = await resolveDeviceCredentialLink(request, userId);

  const values = [
    userId,
    organizationId,
    heartbeat.surface,
    heartbeat.installId,
    heartbeat.name ?? null,
    heartbeat.os,
    heartbeat.osVersion ?? null,
    heartbeat.architecture ?? null,
    heartbeat.appVersion ?? null,
    heartbeat.shell ?? null,
    heartbeat.capabilities.browser,
    heartbeat.capabilities.computerUse,
    heartbeat.capabilities.localModels,
    heartbeat.capabilities.localMcp,
    heartbeat.capabilities.remoteControl,
    link.credentialFamilyId,
    link.identitySessionId,
  ];
  const upsert = (ended: RecordedSignIn | null) =>
    db.query<{ id: string; first_seen: boolean }>(UPSERT, [
      ...values,
      ended?.credentialFamilyId ?? null,
      ended?.identitySessionId ?? null,
      ended !== null,
    ]);

  let rows = await upsert(null);
  if (rows.length === 0) {
    const recorded = await readRecordedSignIn(db, {
      userId,
      surface: heartbeat.surface,
      installId: heartbeat.installId,
    });
    if (recorded?.live) {
      throw createError
        .conflict(
          'This computer is registered to another sign-in of this account that is still active. ' +
            'Unlink it under Devices in Settings to register it again.',
        )
        .asUserSafe();
    }
    rows = await upsert(recorded);
  }
  const deviceId = rows[0]?.id;
  if (!deviceId) throw createError.internal('Could not record this device');

  if (rows[0]?.first_seen === true) {
    await notifyNewDeviceRegistered(db, {
      userId,
      deviceId,
      surface: heartbeat.surface,
      name: heartbeat.name ?? null,
      os: heartbeat.os,
    });
  }

  const body: DeviceHeartbeatResponse = {
    deviceId,
    nextHeartbeatInMs: deviceHeartbeatIntervalMs(heartbeat.surface),
  };
  return NextResponse.json(body, { headers: { 'Cache-Control': 'no-store' } });
}

const postHeartbeat = withErrorHandler(handleHeartbeat);

export async function POST(request: NextRequest): Promise<NextResponse> {
  const response = await postHeartbeat(request);
  return withCorsAndSecurityHeaders(response as NextResponse, request);
}

export function OPTIONS(request: NextRequest) {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
