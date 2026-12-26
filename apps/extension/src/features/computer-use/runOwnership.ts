import type { ManagedCloudOwner } from '../cloud-bridge/managedCloudAuthority';

export const COMPUTER_USE_RUN_ID_PATTERN = /^cu_run_[A-Za-z0-9_-]{1,128}$/;

export type ComputerUseCancellationReason =
  | 'account_changed'
  | 'auth_unavailable'
  | 'debugger_detached'
  | 'panel_closed'
  | 'site_access_withdrawn'
  | 'site_blocked_by_user'
  | 'site_blocked_by_policy'
  | 'site_declined'
  | 'site_local_page'
  | 'site_not_approved'
  | 'site_task_approval_ended'
  | 'superseded'
  | 'tab_intent_changed'
  | 'tab_removed'
  | 'task_silent'
  | 'takeover_expired'
  | 'user_cleared'
  | 'user_stopped';

export const USER_TAKEOVER_MAX_MS = 15 * 60_000;
export const USER_TAKEOVER_MAX_MINUTES = String(USER_TAKEOVER_MAX_MS / 60_000);

/**
 * Longer than any step takes by itself: an unanswered card, a model request, a wait and a page that
 * does not answer all end well before it.
 */
export const LONGEST_TASK_SILENCE_MS = 15 * 60_000;

export interface ComputerUseRunLease {
  readonly runId: string;
  readonly generation: number;
  readonly tabId: number;
  readonly windowId?: number;
  readonly authOwner: ManagedCloudOwner;
  readonly initialCredential: string;
  /** The task this run belongs to, as the owner of a site allowed for one task (`siteTaskOf`). */
  readonly siteTask: string | undefined;
  readonly controller: AbortController;
  tabIntentUrl: string;
  /** The origins (scheme, host and port) the person allowed this task on a frame's card. */
  readonly frameSites: Set<string>;
  /**
   * The origins the task's own page was on under the site's own approval or a grant for this task. It
   * says where the task has been, never that it may act: that is asked of the live approval.
   */
  readonly workedSites: Set<string>;
  actionInFlight: boolean;
  /** When the action now in flight, or the last one, began. */
  actionStartedAt: number;
  lastActionEndedAt: number;
  /** When the task last reported a step, started, or was given its page back. */
  lastReportAt: number;
  completion: Promise<unknown> | null;
  takeover: ComputerUseTakeover | null;
}

export interface ComputerUseTakeover {
  readonly reason: string;
  readonly handedBack: Promise<void>;
  readonly handBack: () => void;
}

export interface ComputerUseStartIntent {
  readonly runId: string;
  readonly generation: number;
  readonly siteTask: string | undefined;
}

export class ComputerUseRunCancelledError extends Error {
  readonly reasonCode: ComputerUseCancellationReason;

  constructor(reasonCode: ComputerUseCancellationReason) {
    super(`Computer-use run cancelled: ${reasonCode.replace(/_/g, ' ')}`);
    this.name = 'ComputerUseRunCancelledError';
    this.reasonCode = reasonCode;
  }
}

/** A start refused because another browser task already holds the tab it would drive. */
export class ComputerUseTabBusyError extends Error {
  constructor(readonly tabId: number) {
    super('A browser task is already running in this tab. Stop it or wait for it to finish.');
    this.name = 'ComputerUseTabBusyError';
  }
}

/**
 * How many browser tasks may drive tabs at once on this device. A local resource bound, not a plan
 * entitlement: each running task holds a Chrome debugger session on its tab, runs its own model loop
 * and adds to the account's request rate. The plan's own concurrent-turn limit (read from the
 * account) can lower it further, never raise it.
 */
export const MAX_PARALLEL_BROWSER_TASKS = 3;

/**
 * Starts that have been asked for and not yet admitted, one per run. Each reserves its tab, so two
 * starts on one tab cannot both be admitted.
 */
export class ComputerUseStartCoordinator {
  private readonly pending = new Map<
    string,
    ComputerUseStartIntent & { readonly tabId?: number }
  >();

  begin(
    runId: string,
    generation: number,
    tabId: number | undefined,
    siteTask: string | undefined,
  ): ComputerUseStartIntent {
    if (tabId !== undefined && this.holdsTab(tabId, runId))
      throw new ComputerUseTabBusyError(tabId);
    const intent = { runId, generation, siteTask, ...(tabId === undefined ? {} : { tabId }) };
    this.pending.set(runId, intent);
    return intent;
  }

  getPending(runId?: string): ComputerUseStartIntent | null {
    if (runId !== undefined) return this.pending.get(runId) ?? null;
    return this.pending.values().next().value ?? null;
  }

  all(): ComputerUseStartIntent[] {
    return [...this.pending.values()];
  }

  /** Whether a start other than `exceptRunId` has reserved this tab. */
  holdsTab(tabId: number, exceptRunId?: string): boolean {
    for (const intent of this.pending.values())
      if (intent.tabId === tabId && intent.runId !== exceptRunId) return true;
    return false;
  }

  isCurrent(runId: string, generation: number): boolean {
    const intent = this.pending.get(runId);
    return intent?.generation === generation;
  }

  /** Cancels one start, or every start when no run is named. */
  cancel(expectedRunId?: string): ComputerUseStartIntent | null {
    if (expectedRunId === undefined) {
      const first = this.getPending();
      this.pending.clear();
      return first;
    }
    const intent = this.pending.get(expectedRunId) ?? null;
    if (intent) this.pending.delete(expectedRunId);
    return intent;
  }
}

/**
 * Every browser task now driving a tab, by run id and by the tab it holds. Tasks on different tabs
 * run side by side; a tab holds at most one task, and a task never moves into another task's tab.
 */
export class ComputerUseRunCoordinator {
  private readonly runs = new Map<string, ComputerUseRunLease>();
  private readonly targets = new WeakMap<
    ComputerUseRunLease,
    { tabId: number; pending: { token: symbol; tabId: number } | null }
  >();

  begin(input: {
    runId: string;
    generation: number;
    tabId: number;
    windowId?: number;
    tabIntentUrl: string;
    authOwner: ManagedCloudOwner;
    credential: string;
    siteTask: string | undefined;
  }): ComputerUseRunLease {
    if (this.forTab(input.tabId)) throw new ComputerUseTabBusyError(input.tabId);
    this.cancel('superseded', input.runId);
    const target = { tabId: input.tabId, pending: null as { token: symbol; tabId: number } | null };
    const lease: ComputerUseRunLease = {
      runId: input.runId,
      generation: input.generation,
      get tabId() {
        return target.tabId;
      },
      ...(input.windowId === undefined ? {} : { windowId: input.windowId }),
      tabIntentUrl: input.tabIntentUrl,
      frameSites: new Set<string>(),
      workedSites: new Set<string>(),
      authOwner: input.authOwner,
      initialCredential: input.credential,
      siteTask: input.siteTask,
      controller: new AbortController(),
      actionInFlight: false,
      actionStartedAt: 0,
      lastActionEndedAt: 0,
      lastReportAt: Date.now(),
      completion: null,
      takeover: null,
    };
    this.targets.set(lease, target);
    this.runs.set(lease.runId, lease);
    return lease;
  }

  beginTakeover(lease: ComputerUseRunLease, reason: string): ComputerUseTakeover {
    this.assertCurrent(lease);
    if (lease.takeover) return lease.takeover;
    let handBack: () => void = () => undefined;
    const handedBack = new Promise<void>((resolve) => {
      handBack = resolve;
    });
    lease.takeover = { reason, handedBack, handBack };
    return lease.takeover;
  }

  endTakeover(lease: ComputerUseRunLease): boolean {
    this.assertCurrent(lease);
    const takeover = lease.takeover;
    if (!takeover) return false;
    lease.takeover = null;
    lease.lastReportAt = Date.now();
    takeover.handBack();
    return true;
  }

  noteReport(lease: ComputerUseRunLease): void {
    if (this.isCurrent(lease)) lease.lastReportAt = Date.now();
  }

  /**
   * Whether a task is getting on: it is paused for the person, or reported a step not long ago. One
   * that hangs (a page that never answers) still holds its tab, so holding one proves nothing.
   */
  isAtWork(runId: string, now = Date.now()): boolean {
    const lease = this.runs.get(runId);
    return (
      lease !== undefined &&
      (lease.takeover !== null || now - lease.lastReportAt < LONGEST_TASK_SILENCE_MS)
    );
  }

  get(runId: string): ComputerUseRunLease | null {
    return this.runs.get(runId) ?? null;
  }

  /** The task holding this tab, if any. */
  forTab(tabId: number): ComputerUseRunLease | null {
    for (const lease of this.runs.values()) if (lease.tabId === tabId) return lease;
    return null;
  }

  all(): ComputerUseRunLease[] {
    return [...this.runs.values()];
  }

  get size(): number {
    return this.runs.size;
  }

  isCurrent(lease: ComputerUseRunLease): boolean {
    return this.runs.get(lease.runId) === lease && !lease.controller.signal.aborted;
  }

  assertCurrent(lease: ComputerUseRunLease): void {
    if (this.isCurrent(lease)) return;
    const reason = lease.controller.signal.reason;
    if (reason instanceof Error) throw reason;
    throw new ComputerUseRunCancelledError('superseded');
  }

  setActionInFlight(lease: ComputerUseRunLease, active: boolean): void {
    this.assertCurrent(lease);
    lease.actionInFlight = active;
    if (active) lease.actionStartedAt = Date.now();
    if (!active) {
      lease.lastActionEndedAt = Date.now();
      const state = this.targets.get(lease);
      if (state) state.pending = null;
    }
  }

  commitTabIntent(lease: ComputerUseRunLease, url: string): void {
    this.assertCurrent(lease);
    lease.tabIntentUrl = url;
  }

  beginTabTransition(lease: ComputerUseRunLease, tabId: number): symbol {
    this.assertCurrent(lease);
    const state = this.targets.get(lease);
    if (
      !state ||
      state.pending ||
      !lease.actionInFlight ||
      lease.windowId === undefined ||
      !Number.isSafeInteger(tabId) ||
      tabId < 0
    )
      throw new Error('A task tab transition requires one approved active action.');
    const holder = this.forTab(tabId);
    if (holder && holder !== lease) throw new ComputerUseTabBusyError(tabId);
    const token = Symbol('task-tab-transition');
    state.pending = { token, tabId };
    return token;
  }

  expectsTabActivation(lease: ComputerUseRunLease, tabId: number, windowId?: number): boolean {
    return (
      this.isCurrent(lease) &&
      lease.actionInFlight &&
      (lease.windowId === undefined || lease.windowId === windowId) &&
      this.targets.get(lease)?.pending?.tabId === tabId
    );
  }

  commitTabTransition(lease: ComputerUseRunLease, token: symbol, url: string): void {
    this.assertCurrent(lease);
    const state = this.targets.get(lease);
    if (!lease.actionInFlight || !state?.pending || state.pending.token !== token)
      throw new Error('The task tab transition is no longer current.');
    const holder = this.forTab(state.pending.tabId);
    if (holder && holder !== lease) throw new ComputerUseTabBusyError(state.pending.tabId);
    state.tabId = state.pending.tabId;
    state.pending = null;
    lease.tabIntentUrl = url;
  }

  abortTabTransition(lease: ComputerUseRunLease, token: symbol): void {
    const state = this.targets.get(lease);
    if (state?.pending?.token === token) state.pending = null;
  }

  trackCompletion(lease: ComputerUseRunLease, completion: Promise<unknown>): void {
    this.assertCurrent(lease);
    lease.completion = completion;
  }

  finish(lease: ComputerUseRunLease): boolean {
    if (this.runs.get(lease.runId) !== lease) return false;
    this.runs.delete(lease.runId);
    lease.actionInFlight = false;
    return true;
  }

  /** Cancels the named run. */
  cancel(reason: ComputerUseCancellationReason, runId: string): ComputerUseRunLease | null {
    const lease = this.runs.get(runId);
    if (!lease) return null;
    this.runs.delete(runId);
    lease.actionInFlight = false;
    lease.controller.abort(new ComputerUseRunCancelledError(reason));
    return lease;
  }
}

/**
 * Task slots: a run holds one from the moment it may start until it ends. Starts beyond the limit wait
 * in the order they asked and get a slot when a run releases one.
 */
export class ComputerUseSlotQueue {
  private readonly holders = new Set<string>();
  private readonly waiting: Array<{
    runId: string;
    resolve: () => void;
    reject: (error: Error) => void;
  }> = [];

  constructor(private readonly limit: () => number) {}

  private free(): boolean {
    return this.holders.size < Math.max(1, this.limit());
  }

  /** Resolves when the run holds a slot; rejects if it is withdrawn while waiting. */
  acquire(runId: string): Promise<void> {
    if (this.holders.has(runId)) return Promise.resolve();
    if (this.waiting.length === 0 && this.free()) {
      this.holders.add(runId);
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      this.waiting.push({ runId, resolve, reject });
    });
  }

  /** 1-based place in line, or 0 when the run is not waiting. */
  position(runId: string): number {
    return this.waiting.findIndex((entry) => entry.runId === runId) + 1;
  }

  queued(): string[] {
    return this.waiting.map((entry) => entry.runId);
  }

  /** Takes a waiting start out of line. */
  withdraw(runId: string, error: Error): boolean {
    const index = this.waiting.findIndex((entry) => entry.runId === runId);
    if (index < 0) return false;
    const [entry] = this.waiting.splice(index, 1);
    entry!.reject(error);
    return true;
  }

  /** Gives the run's slot back and lets the next waiting runs start; returns the ones released. */
  release(runId: string): string[] {
    this.holders.delete(runId);
    return this.pump();
  }

  /** Lets waiting runs start while slots are free (also after the limit rises). */
  pump(): string[] {
    const released: string[] = [];
    while (this.waiting.length > 0 && this.free()) {
      const entry = this.waiting.shift()!;
      this.holders.add(entry.runId);
      released.push(entry.runId);
      entry.resolve();
    }
    return released;
  }
}
