import { ApiHttpError } from '@/services/apiErrors';

/** The server still works on the job; watching stopped, the job did not. */
export class MediaJobStillRunningError extends Error {
  constructor() {
    super('The job is still running on the server.');
    this.name = 'MediaJobStillRunningError';
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** No answer about the job, which says nothing about the job itself. */
export function isUnansweredJobRead(error: unknown): boolean {
  if (!(error instanceof ApiHttpError)) return true;
  return error.status >= 500 || error.status === 408 || error.status === 429;
}

/**
 * Reads a job until it ends. Checks are counted, not timed, because a locked phone runs none of
 * them: the time away must not count against a job that finished meanwhile.
 */
export async function watchMediaJob<T>(job: {
  first?: T;
  read: () => Promise<T>;
  isRunning: (state: T) => boolean;
  assertWanted: () => void;
  intervalMs: number;
  maxChecks: number;
}): Promise<T> {
  let last = job.first;
  let pause = last === undefined ? 0 : job.intervalMs;
  for (let check = 0; check < job.maxChecks; check += 1) {
    if (last !== undefined && !job.isRunning(last)) return last;
    job.assertWanted();
    if (pause > 0) await wait(pause);
    job.assertWanted();
    pause = job.intervalMs;
    try {
      last = await job.read();
    } catch (error) {
      if (!isUnansweredJobRead(error)) throw error;
      const asked = error instanceof ApiHttpError ? error.retryAfterSeconds : undefined;
      if (asked !== undefined) pause = Math.max(pause, asked * 1000);
    }
  }
  if (last !== undefined && !job.isRunning(last)) return last;
  throw new MediaJobStillRunningError();
}

const watched = new Set<string>();

export function isMediaJobWatched(messageId: string): boolean {
  return watched.has(messageId);
}

/** Says that someone already sees this message's job through; call the answer when done. */
export function claimMediaJobWatch(messageId: string): () => void {
  watched.add(messageId);
  return () => watched.delete(messageId);
}
