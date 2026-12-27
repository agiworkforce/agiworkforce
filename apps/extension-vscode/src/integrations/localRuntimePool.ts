import path from 'node:path';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { LocalRuntimeClient } from './localRuntimeClient';

export interface RestartableLocalRuntime {
  restart(): Promise<void>;
  requiresPermissionRestart(): boolean;
  runningWork(): number;
  onWorkChange(listener: () => void): { dispose(): void };
  confirmRunningWork(): Promise<void>;
  mayRunBackgroundCommands(): boolean;
  runningBackgroundCommands(): Promise<number | undefined>;
  dispose(reason?: string): Promise<void>;
}

export type LocalRuntimeFactory<T extends RestartableLocalRuntime = LocalRuntimeClient> = (
  cwd: string,
) => T;

export interface LocalRuntimeRestartResult {
  restartedWorkspaces: number;
}

export interface TurnLease {
  started(): void;
  done(): void;
}

interface WaitingRestart {
  promise: Promise<void>;
  wake: () => void;
  settledBy?: Promise<unknown>;
}

const RUNNING_WORK_CHECK_MS = 10_000;

async function unlessAborted(work: Promise<unknown>, signal?: AbortSignal): Promise<void> {
  if (signal === undefined) {
    await work;
    return;
  }
  signal.throwIfAborted();
  let abort = (): void => undefined;
  const aborted = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason as Error);
    signal.addEventListener('abort', abort, { once: true });
  });
  try {
    await Promise.race([work, aborted]);
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

export class LocalRuntimePool<T extends RestartableLocalRuntime = LocalRuntimeClient> {
  private readonly clients = new Map<string, { cwd: string; client: T }>();
  private readonly leases = new Map<string, Set<{ started: boolean }>>();
  private readonly waitingRestarts = new Map<string, WaitingRestart>();
  private readonly runningWorkCheckMs = RUNNING_WORK_CHECK_MS;
  private restartPromise?: Promise<LocalRuntimeRestartResult>;
  private shutdownPromise?: Promise<void>;

  constructor(private readonly factory: LocalRuntimeFactory<T>) {}

  forWorkspace(cwd: string): T {
    if (this.restartPromise !== undefined) {
      throw new Error('AGI local runtime is restarting; retry after restart completes');
    }
    if (this.shutdownPromise !== undefined) {
      throw new Error('AGI local runtime pool is shutting down');
    }
    const resolved = path.resolve(cwd);
    const key = this.keyFor(resolved);
    const existing = this.clients.get(key);
    if (existing !== undefined) return existing.client;
    const client = this.factory(resolved);
    this.clients.set(key, { cwd: resolved, client });
    client.onWorkChange(() => this.waitingRestarts.get(key)?.wake());
    return client;
  }

  /** The client already serving `cwd`, without starting one. */
  peekWorkspace(cwd: string): T | undefined {
    return this.clients.get(this.keyFor(cwd))?.client;
  }

  requiresPermissionRestart(): boolean {
    return [...this.clients.values()].some(({ client }) => client.requiresPermissionRestart());
  }

  async waitForRestart(): Promise<void> {
    await this.restartPromise?.catch(() => undefined);
  }

  runningReplies(): number {
    let replies = 0;
    for (const { client } of this.clients.values()) replies += client.runningWork();
    for (const leases of this.leases.values()) {
      for (const lease of leases) if (!lease.started) replies += 1;
    }
    return replies;
  }

  async confirmRunningWork(): Promise<void> {
    await Promise.all([...this.clients.values()].map(({ client }) => client.confirmRunningWork()));
  }

  mayRunBackgroundCommands(): boolean {
    return [...this.clients.values()].some(({ client }) => client.mayRunBackgroundCommands());
  }

  async runningBackgroundCommands(): Promise<number | undefined> {
    const counts = await Promise.all(
      [...this.clients.values()].map(({ client }) => client.runningBackgroundCommands()),
    );
    return counts.reduce<number | undefined>(
      (sum, count) => (sum === undefined || count === undefined ? undefined : sum + count),
      0,
    );
  }

  hasWork(): boolean {
    return [...this.clients.keys(), ...this.leases.keys()].some((key) => this.isBusy(key));
  }

  restartIsWaiting(cwd?: string): boolean {
    return cwd === undefined
      ? this.waitingRestarts.size > 0
      : this.waitingRestarts.has(this.keyFor(cwd));
  }

  async startingTurn(cwd: string, signal?: AbortSignal): Promise<TurnLease> {
    const key = this.keyFor(cwd);
    for (;;) {
      const pending = this.waitingRestarts.get(key)?.promise ?? this.restartPromise;
      if (pending === undefined) break;
      await unlessAborted(
        pending.catch(() => undefined),
        signal,
      );
    }
    const lease = { started: false };
    const leases = this.leases.get(key) ?? new Set<{ started: boolean }>();
    this.leases.set(key, leases.add(lease));
    return {
      started: () => {
        lease.started = true;
      },
      done: () => {
        leases.delete(lease);
        if (leases.size === 0 && this.leases.get(key) === leases) this.leases.delete(key);
        this.waitingRestarts.get(key)?.wake();
      },
    };
  }

  async restartWhenIdle(): Promise<LocalRuntimeRestartResult> {
    const keys = [...this.clients.keys()];
    await Promise.all(keys.map((key) => this.restartAfterWork(key)));
    return { restartedWorkspaces: keys.length };
  }

  restartAll(): Promise<LocalRuntimeRestartResult> {
    if (this.restartPromise !== undefined) return this.restartPromise;
    if (this.shutdownPromise !== undefined) {
      return Promise.reject(new Error('AGI local runtime pool is shutting down'));
    }

    const restart = this.beginRestart([...this.clients.entries()]);
    this.settleWaitingRestarts(this.waitingRestarts.keys(), restart);
    return restart;
  }

  private beginRestart(
    targets: Array<[string, { cwd: string; client: T }]>,
  ): Promise<LocalRuntimeRestartResult> {
    const restart = this.restartTargets(targets);
    this.restartPromise = restart;
    void restart.then(
      () => {
        if (this.restartPromise === restart) delete this.restartPromise;
      },
      () => {
        if (this.restartPromise === restart) delete this.restartPromise;
      },
    );
    return restart;
  }

  private restartAfterWork(key: string): Promise<void> {
    const waiting = this.waitingRestarts.get(key);
    if (waiting !== undefined) return waiting.promise;
    const entry: WaitingRestart = { promise: Promise.resolve(), wake: () => undefined };
    this.waitingRestarts.set(key, entry);
    entry.promise = this.restartOnceIdle(key, entry);
    return entry.promise;
  }

  private async restartOnceIdle(key: string, entry: WaitingRestart): Promise<void> {
    const check = setInterval(() => {
      void this.confirmWork(key).finally(() => entry.wake());
    }, this.runningWorkCheckMs);
    while (entry.settledBy === undefined && this.isBusy(key)) {
      await new Promise<void>((resolve) => {
        entry.wake = resolve;
      });
    }
    clearInterval(check);
    while (entry.settledBy === undefined && this.restartPromise !== undefined) {
      await this.restartPromise.catch(() => undefined);
    }
    if (entry.settledBy !== undefined) {
      await entry.settledBy;
      return;
    }
    this.waitingRestarts.delete(key);
    const target = this.clients.get(key);
    if (target === undefined || this.shutdownPromise !== undefined) return;
    await this.beginRestart([[key, target]]);
  }

  private async confirmWork(key: string): Promise<void> {
    const client = this.clients.get(key)?.client;
    await client?.confirmRunningWork();
    if ((client?.runningWork() ?? 0) > 0) return;
    const leases = this.leases.get(key);
    for (const lease of leases ?? []) if (lease.started) leases?.delete(lease);
  }

  private settleWaitingRestarts(keys: Iterable<string>, settledBy: Promise<unknown>): void {
    for (const key of [...keys]) {
      const entry = this.waitingRestarts.get(key);
      if (entry === undefined) continue;
      this.waitingRestarts.delete(key);
      entry.settledBy = settledBy;
      entry.wake();
    }
  }

  private isBusy(key: string): boolean {
    return (
      (this.leases.get(key)?.size ?? 0) > 0 ||
      (this.clients.get(key)?.client.runningWork() ?? 0) > 0
    );
  }

  /**
   * A workspace folder that is gone has no window left to own its server, so
   * its client is disposed rather than left holding a detached child process.
   */
  async retainWorkspaces(cwds: readonly string[]): Promise<void> {
    const retained = new Set(cwds.map((cwd) => this.keyFor(cwd)));
    const dropped = [...this.clients.entries()].filter(([key]) => !retained.has(key));
    for (const [key] of dropped) this.clients.delete(key);
    this.settleWaitingRestarts(
      dropped.map(([key]) => key),
      Promise.resolve(),
    );
    await Promise.all(
      dropped.map(([, target]) =>
        target.client
          .dispose(
            `The folder ${path.basename(target.cwd)} was closed, so its AGI local runtime stopped and its session ended.`,
          )
          .catch(() => undefined),
      ),
    );
  }

  dispose(): void {
    void this.shutdownAll();
  }

  shutdownAll(): Promise<void> {
    if (this.shutdownPromise !== undefined) return this.shutdownPromise;
    const shutdown = (async () => {
      if (this.restartPromise !== undefined) {
        await this.restartPromise.catch(() => undefined);
      }
      const targets = [...this.clients.entries()];
      await Promise.all(
        targets.map(([, target]) =>
          target.client.dispose(
            'The AGI local runtime stopped because the extension is shutting down.',
          ),
        ),
      );
      for (const [key, target] of targets) {
        if (this.clients.get(key)?.client === target.client) this.clients.delete(key);
      }
    })();
    this.shutdownPromise = shutdown;
    this.settleWaitingRestarts(this.waitingRestarts.keys(), Promise.resolve());
    return shutdown;
  }

  private keyFor(cwd: string): string {
    const resolved = path.resolve(cwd);
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  }

  private async restartTargets(
    targets: Array<[string, { cwd: string; client: T }]>,
  ): Promise<LocalRuntimeRestartResult> {
    const results = await Promise.allSettled(targets.map(([, target]) => target.client.restart()));
    const failed = targets.filter((_, index) => results[index]?.status === 'rejected');
    const failure = results.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );
    if (failure !== undefined) {
      for (const [key, target] of failed) {
        if (this.clients.get(key)?.client === target.client) this.clients.delete(key);
      }
      await Promise.allSettled(
        failed.map(([, target]) =>
          target.client.dispose(
            `The AGI local runtime could not restart. Check the AGI CLI, then run ${PRODUCT_NAMES.code}: Restart Local Runtime.`,
          ),
        ),
      );
      throw failure.reason;
    }
    return { restartedWorkspaces: targets.length };
  }
}
