import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { CLOUD_AGENT_CANCELLATION_POLL_MS } from '@/lib/deadline-policy';
import { logger } from '@/lib/logger';
import { turnUnreadSince } from '@/lib/managed-turn-slots';
import { isCloudAgentRunCancellationRequested } from './cloud-agent-run-service';

interface CloudAgentRunCancellationInput {
  db: DatabaseAdapter;
  userId: string;
  runId: string;
  controller: AbortController;
  /** Overrides the poll: a durable step also stops once its run was handed elsewhere. */
  isStopRequested?: () => Promise<boolean>;
  /** Ends an answer that has been both silent and unread for `silenceMs`. Absent, it runs on. */
  unread?: { requestId: string; silenceMs: number } | undefined;
}

export async function* withCloudAgentRunCancellation<T>(
  generator: AsyncGenerator<T, unknown>,
  input: CloudAgentRunCancellationInput,
): AsyncGenerator<T, unknown> {
  let closed = false;
  let lastChunkAt = Date.now();
  const { unread } = input;
  const nobodyWaits = async (): Promise<boolean> => {
    if (!unread || Date.now() - lastChunkAt < unread.silenceMs) return false;
    const since = await turnUnreadSince(input.userId, [unread.requestId, input.runId]);
    return since !== null && Date.now() - since >= unread.silenceMs;
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = (): void => {
    closed = true;
    clearTimeout(timer);
  };
  const poll = async (): Promise<void> => {
    if (closed || input.controller.signal.aborted) return;
    try {
      const requested = input.isStopRequested
        ? await input.isStopRequested()
        : await isCloudAgentRunCancellationRequested(input.db, {
            userId: input.userId,
            runId: input.runId,
          });
      if (!closed && requested) input.controller.abort();
      else if (!closed && (await nobodyWaits()) && !closed) {
        logger.info(
          { runId: input.runId, silenceMs: unread?.silenceMs },
          'An answer that nobody reads sent nothing for too long and was ended',
        );
        input.controller.abort();
      }
    } catch (error) {
      if (!closed)
        logger.warn({ error, runId: input.runId }, 'Could not read the run cancellation request');
    }
    if (!closed && !input.controller.signal.aborted)
      timer = setTimeout(() => void poll(), CLOUD_AGENT_CANCELLATION_POLL_MS);
  };
  input.controller.signal.addEventListener('abort', stop, { once: true });
  if (!input.controller.signal.aborted)
    timer = setTimeout(() => void poll(), CLOUD_AGENT_CANCELLATION_POLL_MS);
  try {
    for (;;) {
      const step = await generator.next();
      if (step.done) return step.value;
      lastChunkAt = Date.now();
      yield step.value;
    }
  } finally {
    stop();
    await generator.return(undefined);
    input.controller.signal.removeEventListener('abort', stop);
  }
}
