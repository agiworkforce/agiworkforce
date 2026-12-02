import 'server-only';

import { after } from 'next/server';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { generateTitle } from '@/app/api/chat/conversations/[id]/messages/lib/generate-title';
import { logger } from '@/lib/logger';
import {
  getCloudCodeSession,
  isProvisionalCloudCodeTitle,
  replaceProvisionalCloudCodeSessionTitle,
  type CloudCodeOwner,
} from '@/lib/services/cloud-code-session-service';

async function nameSessionFromTask(
  db: DatabaseAdapter,
  owner: CloudCodeOwner,
  sessionId: string,
  goal: string,
): Promise<void> {
  const session = await getCloudCodeSession(db, owner, sessionId);
  // Only the first task of a session is named: a later turn finds a title the reader
  // or an earlier turn already settled, and would pay for a model call to change nothing.
  if (!isProvisionalCloudCodeTitle(session.title, goal)) return;

  const title = await generateTitle({
    db,
    conversationId: sessionId,
    userId: owner.userId,
    organizationId: owner.organizationId,
    content: goal,
  });
  if (!title) return;
  const replaced = await replaceProvisionalCloudCodeSessionTitle(db, owner, sessionId, goal, title);
  if (!replaced) {
    logger.info({ sessionId }, '[code-title] the title changed before the generated one arrived');
  }
}

/**
 * How long the turn's response waits for the name. A first task's turn runs for
 * seconds to minutes, so a few more seconds buy a title the reader's refresh
 * right after the turn already shows; a slower name lands whenever it is done.
 */
const NAME_WAIT_MS = 8_000;

/**
 * Names a Code session from its first task with the same title service chat
 * uses. It runs after the turn has settled its own usage, never beside it: the
 * two reserve usage for the same account and must not overlap. Every failure
 * leaves the placeholder title in place.
 */
export async function nameCodeSessionFromTask(
  input: {
    db: DatabaseAdapter;
    owner: CloudCodeOwner;
    sessionId: string;
    goal: string;
  },
  waitMs: number = NAME_WAIT_MS,
): Promise<void> {
  const work = nameSessionFromTask(input.db, input.owner, input.sessionId, input.goal).catch(
    (error: unknown) => {
      logger.warn(
        { error, sessionId: input.sessionId },
        '[code-title] naming the session failed; keeping the placeholder title',
      );
    },
  );
  // The framework keeps the work alive past the response when the wait runs out.
  after(work);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waited = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, waitMs);
  });
  try {
    await Promise.race([work, waited]);
  } finally {
    clearTimeout(timer);
  }
}
