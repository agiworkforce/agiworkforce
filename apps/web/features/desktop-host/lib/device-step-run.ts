'use client';

import { useSyncExternalStore } from 'react';
import {
  clientHandshakeHeaders,
  DEVICE_STEP_RESUME_PATH,
  type ManagedCloudAgentRunClient,
} from '@agiworkforce/cloud-contracts';
import {
  DEVICE_STEP_END_COMMAND,
  DEVICE_STEP_TTL_MINUTES,
  deviceStepId,
  getHostBridge,
  isRepeatableDeviceStep,
} from '@agiworkforce/local-runtime-contract';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import type { AgentEventEnvelope } from '@agiworkforce/types/protocol';
import { createManagedChatIdempotencyKey } from '@agiworkforce/utils/managed-chat-idempotency';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { readChatHostContext } from '@/lib/device-steps/host-headers';
import {
  executeDeviceStep,
  readDeviceHostDeclaration,
  type DeviceStepIdentity,
  type DeviceStepOutcome,
} from './device-steps';

/**
 * A run that waits for a device: the steps it asked for, who carries them out,
 * and how the wait ends. The run is paused on the server until the device
 * answers, so a wait that ended without anybody saying so would leave its chat
 * working for ever.
 */

export interface PendingDeviceStep {
  toolCallId: string;
  name: string;
  deviceId: string;
  deviceName: string;
  summary: string;
  input: Record<string, unknown>;
}

export interface DeviceStepResult {
  tool_call_id: string;
  content: string;
  is_error: boolean;
  image?: { base64: string; mime_type: 'image/png' | 'image/jpeg' };
}

export type DeviceWaitEnd =
  /** This computer carried the steps out, and the run goes on in this response. */
  | { kind: 'answered'; response: Response }
  /** The run went on or ended without this page. */
  | { kind: 'moved-on' }
  | { kind: 'expired'; message: string };

type RunReader = Pick<ManagedCloudAgentRunClient, 'getRun'>;

const STEP_TTL_MS = DEVICE_STEP_TTL_MINUTES * 60_000;
/** As often as a chat asks after an approval that may be given elsewhere. */
const WATCH_INTERVAL_MS = 5_000;
const WATCH_MAX_BACKOFF_MS = 60_000;
/** The pause ends the journal, and it is one event for each step and two more. */
const PAUSE_EVENTS_READ = 12;
const SEND_RETRY_DELAYS_MS = [1_000, 2_000, 4_000];
const WAITING_STATES: ReadonlySet<string> = new Set(['awaiting_input', 'paused']);
const ANSWERED_ELSEWHERE_STATUSES: ReadonlySet<number> = new Set([404, 409]);
const EXPIRED_STATUS = 410;

/** Marks of steps that began and whose end this browser never heard of. */
const MAX_STARTED_STEPS = 200;

const RESULT_UNKNOWN: DeviceStepOutcome = {
  content:
    'The page was loaded again while this step ran, so it is not known whether it finished. Check what it changed before you ask for it again.',
  isError: true,
};

const MAY_HAVE_RUN_ADVICE =
  'It may have run before that, so check what it changed before you send your message again.';

export function readDeviceStepRequested(
  event: AgentEventEnvelope['event'],
): PendingDeviceStep | null {
  if (event.type !== 'device-step-requested') return null;
  const { toolCallId, toolName, deviceId, deviceName, summary, input } = event;
  return {
    toolCallId,
    name: toolName,
    deviceId,
    deviceName,
    summary,
    input:
      input && typeof input === 'object' && !Array.isArray(input)
        ? (input as Record<string, unknown>)
        : {},
  };
}

/** The steps a run is paused on, from its journal, which holds them whole. */
export async function readPendingDeviceSteps(
  runs: RunReader,
  runId: string,
  lastSequence: number,
): Promise<PendingDeviceStep[]> {
  const { events } = await runs.getRun(runId, {
    afterSequence: Math.max(-1, lastSequence - PAUSE_EVENTS_READ),
    limit: PAUSE_EVENTS_READ,
  });
  const pending = new Map<string, PendingDeviceStep>();
  for (const { event } of events) {
    const step = readDeviceStepRequested(event);
    if (step) pending.set(step.toolCallId, step);
    else if (event.type === 'device-step-resolved') pending.delete(event.toolCallId);
  }
  return [...pending.values()];
}

export interface DeviceStepProgress {
  /** A question of the operating system is open for the step. */
  asking: boolean;
}

interface StepHere extends DeviceStepProgress {
  conversationId: string;
  owner: object;
}

const stepsHere = new Map<string, StepHere>();
const progressListeners = new Set<() => void>();
let progressVersion = 0;

function progressChanged(): void {
  progressVersion += 1;
  for (const listener of [...progressListeners]) listener();
}

export function onDeviceStepProgress(listener: () => void): () => void {
  progressListeners.add(listener);
  return () => {
    progressListeners.delete(listener);
  };
}

/** What this computer does for a step now, or null when the step is not here. */
export function deviceStepProgress(toolCallId: string): DeviceStepProgress | null {
  const step = stepsHere.get(toolCallId);
  return step ? { asking: step.asking } : null;
}

/** Renders again when what this computer does for a step changes. */
export function useDeviceStepProgressVersion(): number {
  return useSyncExternalStore(
    onDeviceStepProgress,
    () => progressVersion,
    () => 0,
  );
}

/** The chats this window carries a step out for. */
export function conversationsWithStepsHere(): string[] {
  return [...new Set([...stepsHere.values()].map(({ conversationId }) => conversationId))];
}

function noteStepHere(toolCallId: string, step: StepHere): void {
  for (const [id, { owner }] of stepsHere) {
    if (owner === step.owner && id !== toolCallId) stepsHere.delete(id);
  }
  stepsHere.set(toolCallId, step);
  progressChanged();
}

function forgetStepsHere(owner: object): void {
  let changed = false;
  for (const [id, step] of stepsHere) {
    if (step.owner === owner) changed = stepsHere.delete(id) || changed;
  }
  if (changed) progressChanged();
}

/** `agi.` matches APP_STORAGE_KEY_PATTERNS in authentication-store.ts, so signing out removes it. */
const STARTED_KEY = 'agi.device-steps';

function readStarted(): Record<string, number> {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(STARTED_KEY) ?? 'null');
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {};
    return Object.fromEntries(
      Object.entries(stored).filter(([, at]) => typeof at === 'number'),
    ) as Record<string, number>;
  } catch {
    return {};
  }
}

function writeStarted(started: Record<string, number>): void {
  try {
    if (Object.keys(started).length === 0) window.localStorage.removeItem(STARTED_KEY);
    else window.localStorage.setItem(STARTED_KEY, JSON.stringify(started));
  } catch {
    // Storage that refuses the write keeps nothing for the next page, which then asks again.
  }
}

/**
 * Whether a page before this one, or this one, asked for the step already. The
 * mark stays until the run is known to be over or to have gone on, however long
 * that takes: without it a step that ran would look like a new one.
 */
function noteStarted(stepId: string): boolean {
  const started = readStarted();
  if (stepId in started) return true;
  const latest = Object.entries({ ...started, [stepId]: Date.now() })
    .sort(([, one], [, other]) => one - other)
    .slice(-MAX_STARTED_STEPS);
  writeStarted(Object.fromEntries(latest));
  return false;
}

function forgetStarted(stepIds: readonly string[]): void {
  const forgotten = new Set(stepIds);
  writeStarted(
    Object.fromEntries(Object.entries(readStarted()).filter(([stepId]) => !forgotten.has(stepId))),
  );
}

/** Whether the shell knew of the step, which it does also of one from before a crash. */
async function endStep(stepId: string, commandRunId?: string): Promise<boolean> {
  const host = getHostBridge();
  if (!host) return false;
  const ended = await host.invokeRuntime(DEVICE_STEP_END_COMMAND, { stepId });
  if (!ended.ok && commandRunId) await host.invokeRuntime('shell_cancel', { runId: commandRunId });
  return ended.ok && ended.value === true;
}

/** The runs a wait of this page looks after, with every step of them. */
const waitedForHere = new Set<string>();

/**
 * Ends what a page of this computer began for a run and left behind, when the
 * run is over or stopped and no wait of this page is there to end it.
 */
export function endStepsLeftBehind(runId: string): void {
  if (waitedForHere.has(runId)) return;
  for (const stepId of Object.keys(readStarted())) {
    if (stepId.startsWith(deviceStepId(runId, ''))) void endStep(stepId).catch(() => undefined);
  }
}

/** What a page that is loaded again starts with. */
export function __resetDeviceStepsHereForTests(): void {
  stepsHere.clear();
  waitedForHere.clear();
}

function watchDelay(failures: number): number {
  return Math.min(WATCH_INTERVAL_MS * 2 ** failures, WATCH_MAX_BACKOFF_MS);
}

function abortError(): DOMException {
  return new DOMException('The wait for the device ended', 'AbortError');
}

function untilAborted(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    if (signal.aborted) reject(abortError());
    signal.addEventListener('abort', () => reject(abortError()), { once: true });
  });
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** One page of this computer at a time carries the steps of a run out; the next one takes over. */
async function withRunLock<T>(
  runId: string,
  signal: AbortSignal,
  work: () => Promise<T>,
): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!locks) return work();
  const name = `${STARTED_KEY}:${runId}`;
  const atOnce = await locks.request(name, { ifAvailable: true }, async (lock) =>
    lock ? { value: await work() } : null,
  );
  if (atOnce) return atOnce.value;
  return locks.request(name, { signal }, work);
}

export interface DeviceWait {
  runId: string;
  conversationId: string;
  steps: readonly PendingDeviceStep[];
  /** The last event of the run this page has, which is its pause. */
  lastSequence: number;
  runs: RunReader;
  post: (deviceId: string, results: DeviceStepResult[]) => Promise<Response>;
  /** What to throw for an answer the server refuses. */
  refusal: (response: Response) => Promise<Error>;
  signal?: AbortSignal | undefined;
  /** Whether `signal` means that the turn is stopped, and not that its page is gone. */
  wasStopped: () => boolean;
  onStepHere?: (step: PendingDeviceStep, outcome: DeviceStepOutcome | null) => void;
  onStepElsewhere?: (step: PendingDeviceStep) => void;
}

/**
 * Sees a wait for a device through to its end.
 *
 * On the device itself the steps are carried out and the answers sent. Anywhere
 * else, and while another window of the same computer has them, the run is
 * watched until it goes on. Whoever waits hears of a run that was stopped from
 * somewhere else, and nobody waits past the time the server keeps the steps.
 */
export async function waitForDeviceSteps(wait: DeviceWait): Promise<DeviceWaitEnd> {
  const { runId, conversationId, steps, lastSequence, runs, signal } = wait;
  const [first] = steps;
  if (!first) return { kind: 'moved-on' };
  if (signal?.aborted) throw abortError();
  const over = new AbortController();
  const watching = new AbortController();
  const stepsEnded = new AbortController();
  const owner = {};
  const waitingSince = Date.now();
  const stepIds = steps.map(({ toolCallId }) => deviceStepId(runId, toolCallId));

  /**
   * How the wait ended, or null while the run still waits for the steps. The
   * server alone says when their time is over, because this clock may be wrong: a
   * run that waits and names no step any more has let them go, and it never ends
   * by itself.
   */
  const readEnd = async (): Promise<DeviceWaitEnd | null> => {
    const { run, events } = await runs.getRun(runId, { afterSequence: lastSequence, limit: 1 });
    if (!WAITING_STATES.has(run.state) || (lastSequence >= 0 && events.length > 0)) {
      return { kind: 'moved-on' };
    }
    return run.pendingDeviceStep ? null : expired();
  };

  const onAbort = (): void => {
    if (wait.wasStopped()) stepsEnded.abort();
    over.abort();
  };
  let underWay: DeviceStepIdentity | null = null;
  let ending: Promise<boolean[]> | null = null;
  /**
   * Ends every step of the wait, because a page before this one may have begun it,
   * and says which of them the shell knew.
   */
  const endSteps = (): Promise<boolean[]> => {
    ending ??= Promise.all(
      stepIds.map((stepId) => {
        const commandRunId = underWay?.stepId === stepId ? underWay.commandRunId : undefined;
        return endStep(stepId, commandRunId).catch(() => false);
      }),
    );
    return ending;
  };

  signal?.addEventListener('abort', onAbort, { once: true });
  const device = await readDeviceHostDeclaration().catch(() => null);
  if (over.signal.aborted) throw abortError();
  const here = device?.deviceId === first.deviceId;
  const expired = (advice = 'Send your message again to go on.'): DeviceWaitEnd => ({
    kind: 'expired',
    message: here
      ? `This step waited ${DEVICE_STEP_TTL_MINUTES} minutes on this computer without finishing, so it was stopped. ${advice}`
      : `${first.deviceName} did not carry this step out within ${DEVICE_STEP_TTL_MINUTES} minutes, so it was stopped. Open ${PRODUCT_NAMES.desktop} there and send your message again.`,
  });

  const watch = async (): Promise<DeviceWaitEnd> => {
    let failures = 0;
    for (;;) {
      await pause(watchDelay(failures), watching.signal);
      try {
        const end = await readEnd();
        failures = 0;
        if (end) return end;
      } catch {
        failures += 1;
        if (Date.now() - waitingSince >= STEP_TTL_MS) return expired();
      }
    }
  };

  const send = async (results: DeviceStepResult[]): Promise<DeviceWaitEnd> => {
    for (let attempt = 0; ; attempt += 1) {
      let response: Response;
      try {
        response = await wait.post(first.deviceId, results);
      } catch (error) {
        const delay = SEND_RETRY_DELAYS_MS[attempt];
        if (delay === undefined || over.signal.aborted) throw error;
        await pause(delay, over.signal);
        continue;
      }
      if (response.ok) return { kind: 'answered', response };
      if (response.status === EXPIRED_STATUS) return expired();
      const refusal = await wait.refusal(response);
      if (ANSWERED_ELSEWHERE_STATUSES.has(response.status)) {
        const ended = await readEnd().catch(() => null);
        if (ended?.kind === 'moved-on') return ended;
      }
      throw refusal;
    }
  };

  const carryOut = async (step: PendingDeviceStep): Promise<DeviceStepOutcome> => {
    if (over.signal.aborted) throw abortError();
    const host = getHostBridge();
    const stepId = deviceStepId(runId, step.toolCallId);
    const startedBefore = noteStarted(stepId) && !isRepeatableDeviceStep(step.name);
    if (startedBefore && !host?.deviceSteps?.rejoin) return RESULT_UNKNOWN;
    const identity: DeviceStepIdentity = {
      stepId,
      startedBefore,
      commandRunId: crypto.randomUUID(),
    };
    underWay = identity;
    noteStepHere(step.toolCallId, { conversationId, asking: false, owner });
    const release = host?.onRuntimeEvent((event) => {
      if (event.kind !== 'device-prompt-changed') return;
      const asking = event.stepIds ? event.stepIds.includes(stepId) : event.open;
      if (stepsHere.get(step.toolCallId)?.owner !== owner) return;
      if (stepsHere.get(step.toolCallId)?.asking === asking) return;
      noteStepHere(step.toolCallId, { conversationId, asking, owner });
    });
    try {
      return await Promise.race([
        executeDeviceStep(step.name, step.input, runId, identity),
        untilAborted(over.signal),
      ]);
    } finally {
      underWay = null;
      release?.();
    }
  };

  /** A chat opened days later still holds the step, so the run is asked before anything runs. */
  const readEndBeforeStart = async (): Promise<DeviceWaitEnd | null> => {
    for (let failures = 1; ; failures += 1) {
      try {
        return await readEnd();
      } catch {
        await pause(SEND_RETRY_DELAYS_MS[failures - 1] ?? watchDelay(failures), over.signal);
      }
    }
  };

  const answerHere = (): Promise<DeviceWaitEnd> =>
    withRunLock(runId, over.signal, async () => {
      const ended = await readEndBeforeStart();
      if (over.signal.aborted) throw abortError();
      if (ended) {
        if (ended.kind !== 'expired') return ended;
        // The mark of this page may not have reached the disk before a crash; the shell's has.
        const started = readStarted();
        const inShell = await endSteps();
        const mayHaveRun = steps.some(
          ({ name }, index) =>
            !isRepeatableDeviceStep(name) && (inShell[index] || stepIds[index]! in started),
        );
        return mayHaveRun ? expired(MAY_HAVE_RUN_ADVICE) : ended;
      }
      const results: DeviceStepResult[] = [];
      for (const step of steps) {
        wait.onStepHere?.(step, null);
        const outcome = await carryOut(step);
        wait.onStepHere?.(step, outcome);
        results.push({
          tool_call_id: step.toolCallId,
          content: outcome.content,
          is_error: outcome.isError,
          ...(outcome.image
            ? { image: { base64: outcome.image.base64, mime_type: outcome.image.mimeType } }
            : {}),
        });
      }
      // The answer moves the run on, which is not the news the watch looks for.
      watching.abort();
      const end = await send(results);
      if (end.kind === 'answered') void endSteps();
      return end;
    });

  if (here) {
    waitedForHere.add(runId);
    stepsEnded.signal.addEventListener('abort', () => void endSteps(), { once: true });
  }
  try {
    if (!here) for (const step of steps) wait.onStepElsewhere?.(step);
    const never = new Promise<never>(() => undefined);
    const end = await Promise.race([
      untilAborted(over.signal),
      watch().catch(() => never),
      ...(here ? [answerHere()] : []),
    ]);
    // Before the wait is over, so that ending the steps still reaches the one under way.
    if (end.kind !== 'answered') stepsEnded.abort();
    if (here) forgetStarted(stepIds);
    return end;
  } finally {
    signal?.removeEventListener('abort', onAbort);
    waitedForHere.delete(runId);
    watching.abort();
    over.abort();
    forgetStepsHere(owner);
  }
}

/** Hands what the device did to the run that waits for it. */
export async function postDeviceStepResults({
  runId,
  conversationId,
  deviceId,
  results,
  getToken,
  fetchImpl,
  signal,
}: {
  runId: string;
  conversationId: string;
  deviceId: string;
  results: DeviceStepResult[];
  getToken: () => Promise<string>;
  fetchImpl: typeof fetch;
  signal?: AbortSignal | undefined;
}): Promise<Response> {
  const hostContext = await readChatHostContext(conversationId);
  const headers = await addCsrfHeaders({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${await getToken()}`,
    ...clientHandshakeHeaders({ surface: hostContext.surface, version: undefined }),
    'Idempotency-Key': createManagedChatIdempotencyKey({
      surface: hostContext.surface,
      purpose: 'tool-resume',
      operationId: crypto.randomUUID(),
    }),
    ...hostContext.headers,
  });
  return fetchImpl(DEVICE_STEP_RESUME_PATH, {
    method: 'POST',
    headers,
    body: JSON.stringify({ run_id: runId, device_id: deviceId, device_results: results }),
    ...(signal ? { signal } : {}),
  });
}
