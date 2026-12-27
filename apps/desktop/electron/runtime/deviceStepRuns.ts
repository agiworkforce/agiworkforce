import { AsyncLocalStorage } from 'node:async_hooks';
import {
  DEVICE_STEP_TTL_MINUTES,
  runtimeFailure,
  type DesktopRuntimeResponse,
} from '@agiworkforce/local-runtime-contract';

/**
 * The device steps this computer carries out for chats, by the id their page
 * gives them.
 *
 * A step outlives the page that asked for it: a reload leaves its question on
 * screen and its command running, and the page that takes the chat over asks
 * for the same step. It joins the step that is under way, or gets the answer it
 * already had, so nothing is asked or run twice.
 */
interface DeviceStepRun {
  readonly command: string;
  readonly stopping: AbortController;
  readonly startedAtMs: number;
  questions: number;
  accountLeft: boolean;
  answer: Promise<DesktopRuntimeResponse>;
}

/** The server lets go of a step after this long, so nothing it gives later reaches its chat. */
const STEP_TTL_MS = DEVICE_STEP_TTL_MINUTES * 60_000;
/** Answers hold pictures of the screen, so only the latest few are kept. */
const MAX_KEPT_ANSWERS = 16;

const STEP_LOST =
  'The app was closed or restarted while this step ran, so it is not known whether it finished. Check what it changed before you ask for it again.';

const ACCOUNT_LEFT =
  'You signed out or changed accounts in the app after this step was asked for, so what it gave was not kept. Check what it changed before you ask for it again.';

const running = new Map<string, DeviceStepRun>();
const answered = new Map<
  string,
  { command: string; answer: DesktopRuntimeResponse; atMs: number }
>();
const currentStep = new AsyncLocalStorage<DeviceStepRun>();
let announce: () => void = () => undefined;

/** For what an account asked for on this computer and was not given before it left the app. */
export class AccountLeft extends Error {
  constructor() {
    super(ACCOUNT_LEFT);
  }
}

export class DeviceStepEnded extends Error {
  constructor() {
    super('This step was stopped before it finished.');
  }
}

export function configureDeviceStepQuestions(onChange: () => void): void {
  announce = onChange;
}

function dropOldAnswers(): void {
  const oldest = Date.now() - STEP_TTL_MS;
  for (const [stepId, { atMs }] of answered) {
    if (atMs >= oldest && answered.size <= MAX_KEPT_ANSWERS) return;
    answered.delete(stepId);
  }
}

export function runDeviceStep(
  { stepId, command, startedBefore }: { stepId: string; command: string; startedBefore: boolean },
  work: () => Promise<DesktopRuntimeResponse>,
): Promise<DesktopRuntimeResponse> {
  dropOldAnswers();
  const known = running.get(stepId) ?? answered.get(stepId);
  if (known) {
    if (known.command !== command) {
      return Promise.resolve(
        runtimeFailure('invalid-arguments', 'That step is another command already.'),
      );
    }
    announce();
    return Promise.resolve(known.answer);
  }
  if (startedBefore) return Promise.resolve(runtimeFailure('cancelled', STEP_LOST));

  const run: DeviceStepRun = {
    command,
    stopping: new AbortController(),
    startedAtMs: Date.now(),
    questions: 0,
    accountLeft: false,
    answer: Promise.resolve(runtimeFailure('cancelled', STEP_LOST)),
  };
  running.set(stepId, run);
  run.answer = currentStep.run(run, async () => {
    const timeOver = setTimeout(() => run.stopping.abort(), STEP_TTL_MS);
    try {
      const answer = await work();
      if (run.accountLeft) return runtimeFailure('cancelled', ACCOUNT_LEFT);
      if (!run.stopping.signal.aborted) {
        answered.set(stepId, { command, answer, atMs: Date.now() });
        dropOldAnswers();
      }
      return answer;
    } finally {
      clearTimeout(timeOver);
      running.delete(stepId);
    }
  });
  return run.answer;
}

/** Whether there was a step to end, or an answer to drop. */
export function endDeviceStep(stepId: string): boolean {
  const run = running.get(stepId);
  run?.stopping.abort();
  return answered.delete(stepId) || run !== undefined;
}

/**
 * Ends every step, because the account they are for is no longer the app's. What
 * they gave is dropped, and none is begun again if that account comes back.
 */
export function endAllDeviceSteps(): void {
  const answer = runtimeFailure('cancelled', ACCOUNT_LEFT);
  for (const [stepId, { command }] of [...answered, ...running]) {
    answered.set(stepId, { command, answer, atMs: Date.now() });
  }
  for (const run of running.values()) {
    run.accountLeft = true;
    run.stopping.abort();
  }
}

/** The end of the step this call is part of, for what cannot be interrupted by a throw. */
export function deviceStepSignal(): AbortSignal | undefined {
  return currentStep.getStore()?.stopping.signal;
}

export function assertDeviceStepGoesOn(): void {
  if (deviceStepSignal()?.aborted) throw new DeviceStepEnded();
}

/** The steps whose question is on screen. */
export function deviceStepsAsking(): string[] {
  return [...running].filter(([, { questions }]) => questions > 0).map(([stepId]) => stepId);
}

/** Holds the step this call is part of as asking until `question` is answered. */
export async function whileDeviceStepAsks<T>(question: Promise<T>): Promise<T> {
  const run = currentStep.getStore();
  if (!run) return question;
  run.questions += 1;
  announce();
  try {
    return await question;
  } finally {
    // No timer runs while the computer sleeps, so an answer may come after the step's time.
    if (Date.now() - run.startedAtMs >= STEP_TTL_MS) run.stopping.abort();
    run.questions -= 1;
    announce();
  }
}

export interface OpenQuestion<T> {
  answer: Promise<T>;
  leave: AbortController | null;
  askers: number;
}

/**
 * One question for everyone who asks it. It closes unanswered only once every
 * step that waits for it has ended, so stopping one chat never answers another.
 */
export function shareQuestion<T>(
  open: Map<string, OpenQuestion<T>>,
  key: string,
  ask: (signal: AbortSignal | undefined) => Promise<T>,
): Promise<T> {
  const signal = deviceStepSignal();
  if (signal?.aborted) return Promise.reject(new DeviceStepEnded());
  let question = open.get(key);
  if (!question) {
    const leave = signal ? new AbortController() : null;
    const created: OpenQuestion<T> = {
      leave,
      askers: 0,
      answer: ask(leave?.signal).finally(() => {
        if (open.get(key) === created) open.delete(key);
      }),
    };
    created.answer.catch(() => undefined);
    open.set(key, created);
    question = created;
  }
  const { answer, leave } = question;
  const shared = question;
  shared.askers += 1;
  if (!signal) return answer;
  return new Promise<T>((resolve, reject) => {
    const onEnd = (): void => {
      shared.askers -= 1;
      if (shared.askers === 0) leave?.abort();
      reject(new DeviceStepEnded());
    };
    signal.addEventListener('abort', onEnd, { once: true });
    whileDeviceStepAsks(answer)
      .then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', onEnd));
  });
}

export function resetDeviceSteps(): void {
  running.clear();
  answered.clear();
}
