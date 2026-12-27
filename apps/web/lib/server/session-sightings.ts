import 'server-only';

import { randomUUID } from 'node:crypto';
import { after } from 'next/server';
import { PRODUCT_NAMES } from '@agiworkforce/types';

import { sessionStartedAt } from '@/lib/auth/session-age';
import { sessionAbsoluteLifetimeMs } from '@/lib/auth/session-policy';
import { logger } from '@/lib/logger';
import { getIdentityProvider } from '@/lib/server/identity';
import { getKeyValueStore } from '@/lib/server/key-value';
import { getNeonDb } from '@/lib/server/neon-db';
import { readRecentObservations } from '@/lib/server/risk-signals';

const SEEN_KEY_PREFIX = 'session-seen';
const MAX_REMEMBERED_SESSIONS = 5_000;
const NEW_SESSION_WINDOW_MS = 15 * 60 * 1000;

const rememberedSessions = new Set<string>();

function remember(key: string): void {
  if (rememberedSessions.size >= MAX_REMEMBERED_SESSIONS) rememberedSessions.clear();
  rememberedSessions.add(key);
}

function afterResponse(task: Promise<void>): void {
  try {
    after(task);
  } catch {
    void task;
  }
}

/**
 * Tells the account holder a desktop sign-in was handed over. The session it opens is announced
 * only when its own first request comes soon after it starts, which whoever holds it decides.
 * That notice still goes out: nothing ties a session to the ticket that opened it, so holding one
 * back here could hold back the notice of somebody else's sign-in.
 */
export function announceDesktopSignIn(userId: string): void {
  const notice = async () => {
    try {
      const { notifyIdentitySecurityEvent } =
        await import('@/lib/services/account-activity-notifications');
      await notifyIdentitySecurityEvent(getNeonDb(), {
        userId,
        event: 'new_sign_in',
        subjectRef: `desktop:${randomUUID()}`,
        context: `${PRODUCT_NAMES.desktop} was signed in from a browser already signed in to your account.`,
      });
    } catch (error) {
      logger.warn({ error, userId }, '[session-sightings] desktop sign-in notice failed');
    }
  };
  afterResponse(notice());
}

async function announceIfFirstSighting(
  userId: string,
  subject: string,
  sessionId: string,
  request: Request | undefined,
): Promise<boolean> {
  const startedAt = await sessionStartedAt(getIdentityProvider(), sessionId, subject);
  if (startedAt === null) return false;
  if (Date.now() - startedAt > NEW_SESSION_WINDOW_MS) return true;
  const store = getKeyValueStore();
  if (!store) return false;
  const first = await store.set(`${SEEN_KEY_PREFIX}:${sessionId}`, userId, {
    ttlSeconds: Math.ceil(sessionAbsoluteLifetimeMs() / 1000),
    onlyIfAbsent: true,
  });
  if (!first) return true;
  const { emitIdentitySecurityEvent } = await import('@/lib/services/identity-events');
  const db = getNeonDb();
  const hadEarlierSignIn = (await readRecentObservations(db, userId, 1)).length > 0;
  await emitIdentitySecurityEvent(db, {
    userId,
    event: 'new_sign_in',
    subjectRef: sessionId,
    request,
    notify: hadEarlierSignIn,
  });
  return true;
}

export function noteSessionSighting(
  userId: string,
  subject: string,
  sessionId: string | null,
  request: Request | undefined,
): void {
  if (!sessionId) return;
  const key = JSON.stringify([userId, subject, sessionId]);
  if (rememberedSessions.has(key)) return;
  remember(key);
  const task = announceIfFirstSighting(userId, subject, sessionId, request)
    .then((completed) => {
      if (!completed) rememberedSessions.delete(key);
    })
    .catch((error: unknown) => {
      rememberedSessions.delete(key);
      logger.warn({ error, userId }, '[session-sightings] new sign-in notice failed');
    });
  afterResponse(task);
}
