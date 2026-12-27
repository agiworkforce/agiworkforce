import 'server-only';

export const runtime = 'nodejs';
/** Long enough for the invocation to hear what a reply still being written used. */
export const maxDuration = 300;

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getClerkAuthUser } from '@/lib/api-auth';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { logger } from '@/lib/logger';
import { handleCorsPreflightRequest, getCorsHeaders, getSecurityHeaders } from '@/lib/cors';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { voiceJsonError } from '../../lib/voice-session-budget';
import { scheduleVoiceSessionFinish } from '@/app/api/voice/live/sessions/lib/voice-session-schedule';
import { LiveVoiceCloseRequestSchema } from '@agiworkforce/cloud-contracts';
import {
  closeVoiceSession,
  getVoiceSessionByProviderId,
  type VoiceSessionDb,
  type VoiceSessionRecord,
} from '../../lib/voice-session-store';

/**
 * What the settlement of a session another path closed stored, or null until
 * it has run. A span measured here would have no charge behind it.
 */
async function settledVoiceSeconds(
  db: VoiceSessionDb,
  userId: string,
  providerSessionId: string,
  read: VoiceSessionRecord,
): Promise<number | null> {
  if (read.status === 'closed' && read.billedSeconds !== null) return read.billedSeconds;
  try {
    const current = await getVoiceSessionByProviderId(db, userId, providerSessionId);
    return current?.status === 'closed' ? current.billedSeconds : null;
  } catch (error) {
    logger.warn(
      { error, userId, sessionId: providerSessionId },
      'The settled seconds of a voice session closed elsewhere could not be read',
    );
    return null;
  }
}

async function handleCloseLiveSession(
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

  let body: z.infer<typeof LiveVoiceCloseRequestSchema>;
  try {
    body = LiveVoiceCloseRequestSchema.parse(await request.json());
  } catch {
    return NextResponse.json(
      { error: { message: 'A usage report is required.', type: 'invalid_request_error' } },
      { status: 400, headers },
    );
  }

  const scoped = await getUserScopedDb(request);
  if (scoped.userId !== userId) {
    return NextResponse.json(
      { error: { message: 'Managed usage tenant mismatch.', type: 'invalid_request_error' } },
      { status: 403, headers },
    );
  }

  // The canonical record is read before anything settles: a tab that dropped
  // its connection reports only the last usage event it saw, possibly none, so
  // its report alone would bill the session at zero.
  let record: VoiceSessionRecord | null;
  try {
    record = await getVoiceSessionByProviderId(scoped.db, userId, sessionId);
  } catch (error) {
    logger.warn({ error, userId, sessionId }, 'Voice session record could not be read');
    return voiceJsonError(
      request,
      503,
      'voice_session_unreadable',
      'The voice session could not be read, so it was not closed. Try again.',
    );
  }
  if (!record) {
    return voiceJsonError(
      request,
      404,
      'voice_session_not_found',
      'No voice session with this id was started.',
    );
  }

  const reportedSeconds = Math.max(0, Math.ceil(body.seconds));
  let closedRecord: VoiceSessionRecord | null = null;
  try {
    closedRecord = await closeVoiceSession({
      db: scoped.db,
      userId,
      providerSessionId: sessionId,
      reason: body.reason ?? 'close_requested',
      ...(body.lastTurnId ? { lastTurnId: body.lastTurnId } : {}),
    });
  } catch (error) {
    logger.warn({ error, userId, sessionId }, 'Voice session record could not be closed');
    return voiceJsonError(
      request,
      503,
      'voice_session_unreadable',
      'The voice session could not be closed. Try again.',
    );
  }
  if (!closedRecord) {
    return NextResponse.json(
      { billedSeconds: await settledVoiceSeconds(scoped.db, userId, sessionId, record) },
      { headers },
    );
  }

  // The tab's word that it hung up is not proof the call ended: the server
  // ends the provider session itself, which also tells it what a reply still
  // being written used, and only then settles. No figure is known before that.
  await scheduleVoiceSessionFinish({
    db: scoped.db,
    record: closedRecord,
    report: { reportedSeconds, backend: body.backend ?? null },
  });
  logger.info({ userId, sessionId, reason: body.reason }, 'Live voice session closed by its tab');
  return NextResponse.json({ billedSeconds: null }, { headers });
}

export const POST = withErrorHandler(handleCloseLiveSession);

export function OPTIONS(request: NextRequest) {
  return (
    handleCorsPreflightRequest(request) ??
    new NextResponse(null, {
      status: 204,
      headers: { ...getCorsHeaders(request), ...getSecurityHeaders() },
    })
  );
}
