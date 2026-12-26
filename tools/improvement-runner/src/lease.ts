import type { RunnerApi } from './api.ts';
import type { RunnerTask } from './contract.ts';
import { messageOf, TaskStopped } from './errors.ts';
import { pause } from './http.ts';
import type { Log } from './log.ts';
import type { Spending } from './spending.ts';

const HEARTBEAT_MS = 20_000;

export interface Lease {
  /** Aborts with a `TaskStopped` reason when the work has to end. */
  readonly signal: AbortSignal;
  release(): void;
}

/**
 * Keeps a task while the work goes on. The work ends when the server says so, when its time is
 * over, or when no heartbeat got through for as long as the lease lasts: another runner may
 * hold the task by then, and two of them must never push the same fix.
 */
export function holdLease(input: {
  readonly api: RunnerApi;
  readonly task: RunnerTask;
  readonly spending: Spending;
  readonly shutdown: AbortSignal;
  readonly log: Log;
  readonly heartbeatMs?: number | undefined;
}): Lease {
  const { api, task, spending, log } = input;
  const work = new AbortController();
  const released = new AbortController();
  const stop = (reason: string) => work.abort(new TaskStopped(reason));

  const onShutdown = () => stop('The runner is shutting down');
  input.shutdown.addEventListener('abort', onShutdown, { once: true });
  if (input.shutdown.aborted) onShutdown();
  const timer = setTimeout(
    () => stop('The task took longer than allowed'),
    task.maxMinutes * 60_000,
  );

  const interval = Math.min(input.heartbeatMs ?? HEARTBEAT_MS, (task.leaseSeconds * 1_000) / 3);
  const beat = async () => {
    let lastHeard = Date.now();
    for (;;) {
      await pause(interval, released.signal);
      if (released.signal.aborted || work.signal.aborted) return;
      try {
        const answer = await api.heartbeat(task, spending.spent);
        lastHeard = Date.now();
        if (answer.stop) stop(answer.reason ?? 'The server stopped the task');
      } catch (error) {
        log(`task ${task.id}: a heartbeat failed (${messageOf(error)})`);
        if (Date.now() - lastHeard > task.leaseSeconds * 1_000 - interval) {
          stop('The server could not be reached for as long as the lease lasts');
        }
      }
    }
  };
  void beat();

  return {
    signal: work.signal,
    release() {
      released.abort();
      clearTimeout(timer);
      input.shutdown.removeEventListener('abort', onShutdown);
    },
  };
}

export function throwIfStopped(signal: AbortSignal): void {
  if (signal.aborted) {
    throw signal.reason instanceof Error ? signal.reason : new TaskStopped('The task was stopped');
  }
}
