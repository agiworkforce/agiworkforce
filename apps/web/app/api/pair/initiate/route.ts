export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { isSecureRelayUrl, isSecureRelayHttpUrl } from '@agiworkforce/types';
import { readPairingWorkspaceSelector } from '@/lib/device-steps/pairing-standing';
import { requireCsrfToken } from '@/lib/csrf';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { getUserScopedDb } from '@/lib/server/rls-db';
import type { CloudChatSurface } from '@/lib/free-chat-surface-policy';
import { isAuthGateRefusal, unauthorizedResponseFor } from '@/lib/api-auth-response';
import { recordWorkspaceAuditEvent } from '@/lib/workspace-audit';
import { remoteControlStandingRefusal } from '@/lib/feature-flags/remote-control-gate';
import { readRequestingDeviceId } from '@/lib/device-steps/requesting-device';

const SIGNALING_TIMEOUT_MS = 10_000;
const DEFAULT_TTL_SECONDS = 300;
const DEVICE_NOT_REGISTERED_MESSAGE =
  'This device has not finished signing in yet. Close and reopen the app, then try pairing again.';

const initiateSchema = z
  .object({
    desktopId: z.string().uuid().optional(),
    ttlSeconds: z.number().int().min(30).max(900).optional(),
    initiator: z.enum(['desktop', 'mobile']).optional(),
  })
  .strict();

const signalingResponseSchema = z.object({
  code: z.string(),
  expiresAt: z.number(),
  expiresIn: z.number(),
  httpUrl: z
    .string()
    .refine((url) => isSecureRelayHttpUrl(url, process.env['NODE_ENV'] === 'development')),
  wsUrl: z
    .string()
    .refine((url) => isSecureRelayUrl(url, process.env['NODE_ENV'] === 'development')),
  qrData: z.string(),
  pairTokens: z.object({
    desktop: z.string().min(1).optional(),
    mobile: z.string().min(1).optional(),
  }),
});

export async function POST(request: NextRequest): Promise<NextResponse> {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;

  let db: DatabaseAdapter;
  let userId: string;
  let surface: CloudChatSurface | undefined;
  try {
    ({ db, userId, surface } = await getUserScopedDb(request));
  } catch (authError) {
    if (isAuthGateRefusal(authError)) {
      return unauthorizedResponseFor(authError);
    }
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const rateLimited = await withRateLimit(request, 'device-link', userId);
  if (rateLimited) return rateLimited;

  const refusal = await remoteControlStandingRefusal(db, userId, request, surface ?? 'unknown');
  if (refusal) return refusal.response;

  const signalingUrl = process.env['SIGNALING_HTTP_URL'];
  const signalingSecret = process.env['SIGNALING_INTERNAL_SECRET'];
  if (
    !isSecureRelayHttpUrl(signalingUrl, process.env['NODE_ENV'] === 'development') ||
    !signalingSecret
  ) {
    logger.error(
      { hasUrl: Boolean(signalingUrl), hasSecret: Boolean(signalingSecret) },
      'Pairing is unconfigured: SIGNALING_HTTP_URL and SIGNALING_INTERNAL_SECRET are both required',
    );
    return NextResponse.json({ error: 'Pairing is not configured' }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = initiateSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid pairing request' }, { status: 400 });
  }
  const { desktopId, ttlSeconds, initiator = 'mobile' } = parsed.data;
  // The pairing names the starting device so that every recheck asks whether it
  // is still signed in. A device the registry cannot name would start a pairing
  // no revocation can reach, so it is refused until the device registers.
  const deviceId = await readRequestingDeviceId(db, request, userId);
  if (!deviceId) {
    return NextResponse.json(
      { error: 'device_not_registered', message: DEVICE_NOT_REGISTERED_MESSAGE },
      { status: 403 },
    );
  }

  let signalingResponse: Response;
  try {
    signalingResponse = await fetch(`${signalingUrl.replace(/\/+$/, '')}/pairings`, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${signalingSecret}`,
      },
      body: JSON.stringify({
        initiator,
        ttlSeconds: ttlSeconds ?? DEFAULT_TTL_SECONDS,
        metadata: {
          userId,
          desktopId: desktopId ?? null,
          initiator,
          ...readPairingWorkspaceSelector(request),
        },
        device: { role: initiator, id: deviceId },
      }),
      signal: AbortSignal.timeout(SIGNALING_TIMEOUT_MS),
    });
  } catch (error) {
    logger.error({ error }, 'Signaling server unreachable while creating a pairing');
    return NextResponse.json({ error: 'Signaling server unavailable' }, { status: 503 });
  }

  if (!signalingResponse.ok) {
    logger.error(
      { status: signalingResponse.status },
      'Signaling server refused the pairing request',
    );
    return NextResponse.json({ error: 'Failed to create pairing session' }, { status: 502 });
  }

  const payload = signalingResponseSchema.safeParse(
    await signalingResponse.json().catch(() => null),
  );
  if (!payload.success) {
    logger.error('Signaling server returned an unrecognised pairing payload');
    return NextResponse.json({ error: 'Invalid response from signaling server' }, { status: 502 });
  }

  const { code, expiresAt, expiresIn, httpUrl, wsUrl, pairTokens } = payload.data;
  const initiatorToken = pairTokens[initiator];
  if (!initiatorToken) {
    logger.error('Signaling server omitted the initiator credential');
    return NextResponse.json({ error: 'Invalid response from signaling server' }, { status: 502 });
  }

  // The desktop starting a pairing is the user taking remote work back on for
  // this device after a "Stop remote work"; nothing else re-enables it.
  if (initiator === 'desktop') {
    await db.execute(
      `update device_registrations
          set remote_enabled = true, updated_at = now()
        where id = $1 and user_id = $2 and not remote_enabled`,
      [deviceId, userId],
    );
  }

  await recordWorkspaceAuditEvent(db, request, {
    userId,
    eventType: 'remote_pairing_initiated',
    detail: {
      resourceType: 'remote_pairing',
      ...(desktopId ? { resourceId: desktopId } : {}),
      source: initiator,
    },
  });

  return NextResponse.json({
    code,
    expiresAt,
    expiresIn,
    qrData: `agiw:${code}`,
    signaling: { httpUrl, wsUrl },
    pairTokens: { [initiator]: initiatorToken },
  });
}
