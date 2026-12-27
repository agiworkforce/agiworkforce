import { AsyncLocalStorage } from 'node:async_hooks';
import {
  DEVICE_STEP_TTL_MINUTES,
  runtimeFailure,
  type DesktopRuntimeResponse,
} from '@agiworkforce/local-runtime-contract';
import { StoreWriteError } from './atomicStoreFile';
import { shownValue } from './dialogText';
import { forgetWork, noteWork, recordedWork, resetWorkRecord, type WorkStage } from './workRecord';

/**
 * The device steps this computer carries out for chats, by the id their page
 * gives them.
 *
 * A step outlives the page that asked for it: a reload leaves its question on
 * screen and its command running, and the page that takes the chat over asks
 * for the same step. It joins the step that is under way, or gets the answer it
 * already had, so nothing is asked or run twice. How far a step got is on disk
 * before it goes on (`workRecord.ts`), so that holds after a crash as well.
 */
interface DeviceStepRun {
  readonly stepId: string;
  readonly command: string;
  readonly stopping: AbortController;
  readonly startedAtMs: number;
  /** Whether how far it got is recorded. One that changes nothing may simply be done again. */
  readonly recorded: boolean;
  questions: number;
  /** What the chat is told of it once the account it was for has left the app. */
  accountLeft: string | null;
  answer: Promise<DesktopRuntimeResponse>;
}

/** The server lets go of a step after this long, so nothing it gives later reaches its chat. */
const STEP_TTL_MS = DEVICE_STEP_TTL_MINUTES * 60_000;
/** Answers hold pictures of the screen, so only the latest few are kept. */
const MAX_KEPT_ANSWERS = 16;

const STEP_LOST =
  'The app was closed or restarted while this step ran, so it is not known whether it finished. Check what it changed before you ask for it again.';

const STEP_NOT_STARTED =
  'This step ended while it waited for your answer on this computer, so it did not start. Ask for it again if you still want it.';

const STEP_ANSWER_LOST =
  'This step has ended already, but what it gave is no longer kept on this computer. Check what it changed before you ask for it again.';

const PROGRAM_SHOWN = { head: 160, tail: 40 };

const CHECK_PROGRAM =
  'Check whether it still runs, and what it changed, before you ask for it again.';

function programLost(program: string): string {
  return `The app closed unexpectedly while "${shownValue(program, PROGRAM_SHOWN)}" was running, so that command may still be running. It was not started again, and its result is not known. ${CHECK_PROGRAM}`;
}

function programLeftRunning(program: string): string {
  return `"${shownValue(program, PROGRAM_SHOWN)}" was started already and may still be running, but what it gave is no longer kept on this computer. It was not started again. ${CHECK_PROGRAM}`;
}

const ACCOUNT_LEFT_UNSTARTED =
  'You signed out or changed accounts in the app before this step started, so it did not start. Ask for it again if you still want it.';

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
  constructor({ started }: { started: boolean }) {
    super(started ? ACCOUNT_LEFT : ACCOUNT_LEFT_UNSTARTED);
  }
}

export class DeviceStepEnded extends Error {
  constructor() {
    super('This step was stopped before it finished.');
  }
}

/** The disk still says that the step waits for its answer, and would go on saying so after a crash. */
class StepNotRecorded extends StoreWriteError {
  constructor() {
    super(
      'The app could not save on this computer that this step starts, so it did not start. Check whether the disk is full, then ask for it again.',
    );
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

/** What a chat is told of a step this app, or the one before it, took on and gave no answer to. */
function lostStep(stage: WorkStage, { command, program }: DeviceStepAsked): string {
  if (stage === 'asking') return STEP_NOT_STARTED;
  if (program !== undefined) {
    if (stage === 'working') return programLost(program);
    if (stage === 'over' && command === 'shell_start') return programLeftRunning(program);
  }
  return stage === 'over' ? STEP_ANSWER_LOST : STEP_LOST;
}

export interface DeviceStepAsked {
  stepId: string;
  command: string;
  startedBefore: boolean;
  /** Carrying it out again changes nothing the first time did not. */
  repeatable?: boolean;
  /** The command line, for a step that starts a program, which can outlive the app. */
  program?: string | undefined;
}

export function runDeviceStep(
  asked: DeviceStepAsked,
  work: () => Promise<DesktopRuntimeResponse>,
): Promise<DesktopRuntimeResponse> {
  const { stepId, command, startedBefore } = asked;
  const recorded = asked.repeatable !== true;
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
  const left = recorded ? recordedWork(stepId) : undefined;
  if (left) return Promise.resolve(runtimeFailure('cancelled', lostStep(left, asked)));
  if (startedBefore) return Promise.resolve(runtimeFailure('cancelled', STEP_LOST));

  const run: DeviceStepRun = {
    stepId,
    command,
    stopping: new AbortController(),
    startedAtMs: Date.now(),
    recorded,
    questions: 0,
    accountLeft: null,
    answer: Promise.resolve(runtimeFailure('cancelled', STEP_LOST)),
  };
  running.set(stepId, run);
  if (recorded) noteWork(stepId, 'working');
  run.answer = currentStep.run(run, async () => {
    const timeOver = setTimeout(() => run.stopping.abort(), STEP_TTL_MS);
    try {
      const answer = await work();
      if (run.accountLeft !== null) {
        const left = saysUnstarted(answer) ? answer : runtimeFailure('cancelled', run.accountLeft);
        if (answered.has(stepId)) answered.set(stepId, { command, answer: left, atMs: Date.now() });
        return left;
      }
      if (!run.stopping.signal.aborted) {
        answered.set(stepId, { command, answer, atMs: Date.now() });
        dropOldAnswers();
      }
      return answer;
    } finally {
      clearTimeout(timeOver);
      running.delete(stepId);
      if (recordedWork(stepId) === 'working') {
        noteWork(stepId, run.stopping.signal.aborted ? 'stopped' : 'over');
      }
    }
  });
  return run.answer;
}

/** Whether there was a step to end, or an answer to drop. */
export function endDeviceStep(stepId: string): boolean {
  const run = running.get(stepId);
  run?.stopping.abort();
  const forgotten = forgetWork(stepId);
  return answered.delete(stepId) || run !== undefined || forgotten;
}

function saysUnstarted(answer: DesktopRuntimeResponse): boolean {
  return !answer.ok && answer.error.message === ACCOUNT_LEFT_UNSTARTED;
}

/**
 * Ends every step, because the account they are for is no longer the app's. What
 * they gave is dropped, and none is begun again if that account comes back. One
 * sign-out calls this more than once, and only the first call still sees which
 * questions were open, so what that one said of a step stays.
 */
export function endAllDeviceSteps(): void {
  const leave = (stepId: string, command: string, message: string): void => {
    const answer = runtimeFailure('cancelled', message);
    answered.set(stepId, { command, answer, atMs: Date.now() });
  };
  for (const [stepId, { command, answer }] of [...answered]) {
    if (!saysUnstarted(answer)) leave(stepId, command, ACCOUNT_LEFT);
  }
  for (const [stepId, run] of running) {
    if (run.accountLeft !== null) continue;
    run.accountLeft = run.questions > 0 ? ACCOUNT_LEFT_UNSTARTED : ACCOUNT_LEFT;
    leave(stepId, run.command, run.accountLeft);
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

/** False when the disk still holds an earlier stage of the step. */
function noteStage(run: DeviceStepRun, stage: WorkStage): boolean {
  if (!run.recorded || recordedWork(run.stepId) === undefined) return true;
  return noteWork(run.stepId, stage);
}

/** Holds the step this call is part of as asking until `question` is answered. */
export async function whileDeviceStepAsks<T>(question: Promise<T>): Promise<T> {
  const run = currentStep.getStore();
  if (!run) return question;
  run.questions += 1;
  if (run.questions === 1) noteStage(run, 'asking');
  announce();
  let answer: T;
  let mayStart = true;
  try {
    answer = await question;
  } finally {
    // No timer runs while the computer sleeps, so an answer may come after the step's time.
    if (Date.now() - run.startedAtMs >= STEP_TTL_MS) run.stopping.abort();
    run.questions -= 1;
    // Before the answer is acted on: from here on a crash may leave something done.
    if (run.questions === 0 && !run.stopping.signal.aborted) {
      mayStart = noteStage(run, 'working');
      if (!mayStart) noteStage(run, 'asking');
    }
    announce();
  }
  if (!mayStart) throw new StepNotRecorded();
  return answer;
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
  resetWorkRecord();
}
