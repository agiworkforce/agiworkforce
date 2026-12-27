import { chmodSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEVICE_STEP_TTL_MINUTES, runtimeSuccess } from '@agiworkforce/local-runtime-contract';

const showMessageBox = vi.fn();

vi.mock('electron', () => ({ dialog: { showMessageBox }, Notification: class {} }));

const { askNativeQuestion, resetNativeQuestions } = await import('../runtime/nativeQuestions');
const { configureDevicePrompts } = await import('../runtime/devicePrompts');
const {
  assertDeviceStepGoesOn,
  DeviceStepEnded,
  deviceStepSignal,
  deviceStepsAsking,
  endAllDeviceSteps,
  endDeviceStep,
  resetDeviceSteps,
  runDeviceStep,
} = await import('../runtime/deviceStepRuns');

const { closeWorkRecord, openWorkRecord } = await import('../runtime/workRecord');
const { blockStoreFile } = await import('./blockedStoreFile');

const options = {
  message: 'Run make in this folder?',
  buttons: ['Cancel', 'Run once'],
  cancelId: 0,
};
const subject = { group: 'shell /repo', key: 'make', quietAfterCancel: true };
const step = (stepId: string, startedBefore = false) => ({
  stepId,
  command: 'shell_run',
  startedBefore,
});
const ask = async () => {
  const { response } = await askNativeQuestion(null, subject, options);
  assertDeviceStepGoesOn();
  return runtimeSuccess(response);
};

/** A dialog as Electron draws it: a signal closes it with the cancel button's answer. */
function openDialogs() {
  const answers: ((response: number) => void)[] = [];
  showMessageBox.mockImplementation(
    ({ signal, cancelId }: { signal?: AbortSignal; cancelId: number }) =>
      new Promise((resolve) => {
        const close = (response: number) => resolve({ response, checkboxChecked: false });
        answers.push(close);
        signal?.addEventListener('abort', () => close(cancelId));
      }),
  );
  return answers;
}

beforeEach(() => {
  showMessageBox.mockReset();
  resetNativeQuestions();
  resetDeviceSteps();
  configureDevicePrompts(() => undefined);
});

describe('a device step asked for by more than one page', () => {
  it('is carried out once, and every page gets its answer', async () => {
    const work = vi.fn(async () => runtimeSuccess('done'));
    const first = runDeviceStep(step('run:1'), work);
    const second = runDeviceStep(step('run:1', true), work);
    expect(await first).toEqual(runtimeSuccess('done'));
    expect(await second).toEqual(runtimeSuccess('done'));
    expect(await runDeviceStep(step('run:1', true), work)).toEqual(runtimeSuccess('done'));
    expect(work).toHaveBeenCalledTimes(1);
  });

  it('is not started again when this app no longer knows how it went', async () => {
    const work = vi.fn(async () => runtimeSuccess('done'));
    const answer = await runDeviceStep(step('run:1', true), work);
    expect(answer).toMatchObject({ ok: false, error: { code: 'cancelled' } });
    expect(work).not.toHaveBeenCalled();
  });

  it('answers no other command with it', async () => {
    await runDeviceStep(step('run:1'), async () => runtimeSuccess('done'));
    const other = await runDeviceStep({ ...step('run:1'), command: 'file_read_text' }, async () =>
      runtimeSuccess('text'),
    );
    expect(other).toMatchObject({ ok: false, error: { code: 'invalid-arguments' } });
  });

  it('forgets the answer once the page says the chat has it', async () => {
    const work = vi.fn(async () => runtimeSuccess('done'));
    await runDeviceStep(step('run:1'), work);
    expect(endDeviceStep('run:1')).toBe(true);
    expect(endDeviceStep('run:1')).toBe(false);
    await runDeviceStep(step('run:1'), work);
    expect(work).toHaveBeenCalledTimes(2);
  });
});

describe('ending a device step', () => {
  it('closes its question, runs nothing and remembers no refusal', async () => {
    openDialogs();
    const run = runDeviceStep(step('run:1'), ask);
    await vi.waitFor(() => expect(deviceStepsAsking()).toEqual(['run:1']));
    endDeviceStep('run:1');
    await expect(run).rejects.toBeInstanceOf(DeviceStepEnded);
    expect(deviceStepsAsking()).toEqual([]);

    const answers = openDialogs();
    const again = askNativeQuestion(null, subject, options);
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    answers[0]!(1);
    expect(await again).toMatchObject({ response: 1 });
  });

  it('leaves a question another chat waits for open', async () => {
    const answers = openDialogs();
    const one = runDeviceStep(step('run:1'), ask);
    const two = runDeviceStep(step('run:2'), ask);
    await vi.waitFor(() => expect(deviceStepsAsking()).toEqual(['run:1', 'run:2']));
    expect(showMessageBox).toHaveBeenCalledTimes(1);
    endDeviceStep('run:1');
    await expect(one).rejects.toBeInstanceOf(DeviceStepEnded);
    answers[0]!(1);
    expect(await two).toEqual(runtimeSuccess(1));
  });

  it('says which steps are asking as questions open and close', async () => {
    const answers = openDialogs();
    const seen: [boolean, string[]][] = [];
    configureDevicePrompts((open, stepIds) => seen.push([open, stepIds]));
    const run = runDeviceStep(step('run:1'), ask);
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    expect(seen.at(-1)).toEqual([true, ['run:1']]);
    answers[0]!(1);
    await run;
    expect(seen.at(-1)).toEqual([false, []]);
  });
});

describe('the time of a device step', () => {
  const TTL_MS = DEVICE_STEP_TTL_MINUTES * 60_000;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('closes a question nobody answered, with no page to say so', async () => {
    const answers = openDialogs();
    const run = runDeviceStep(step('run:1'), ask);
    const ended = expect(run).rejects.toBeInstanceOf(DeviceStepEnded);
    await vi.advanceTimersByTimeAsync(TTL_MS - 1_000);
    expect(answers).toHaveLength(1);
    expect(deviceStepsAsking()).toEqual(['run:1']);
    await vi.advanceTimersByTimeAsync(1_000);
    await ended;
    expect(deviceStepsAsking()).toEqual([]);
  });

  it('ends the work that goes on for longer', async () => {
    let stopped = false;
    const run = runDeviceStep(step('run:1'), async () => {
      const signal = deviceStepSignal()!;
      await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve()));
      stopped = signal.aborted;
      return runtimeSuccess('killed');
    });
    await vi.advanceTimersByTimeAsync(TTL_MS);
    await run;
    expect(stopped).toBe(true);
  });

  it('takes no late yes after a sleep in which no timer ran', async () => {
    const answers = openDialogs();
    const run = runDeviceStep(step('run:1'), ask);
    const ended = expect(run).rejects.toBeInstanceOf(DeviceStepEnded);
    await vi.advanceTimersByTimeAsync(0);
    vi.setSystemTime(Date.now() + TTL_MS);
    answers[0]!(1);
    await ended;
  });

  it('leaves no timer behind a step that finished', async () => {
    await runDeviceStep(step('run:1'), async () => runtimeSuccess('done'));
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('the end of the account the steps are for', () => {
  it('ends every step, its question and its work', async () => {
    openDialogs();
    const asking = runDeviceStep(step('run:1'), ask);
    const working = runDeviceStep(step('run:2'), async () => {
      const signal = deviceStepSignal()!;
      await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve()));
      return runtimeSuccess('text of a file');
    });
    await vi.waitFor(() => expect(deviceStepsAsking()).toEqual(['run:1']));
    endAllDeviceSteps();
    await expect(asking).rejects.toBeInstanceOf(DeviceStepEnded);
    await working;
    expect(deviceStepsAsking()).toEqual([]);
  });

  it('keeps no answer, and begins no step again for whoever asks for it next', async () => {
    const work = vi.fn(async () => runtimeSuccess('text of a file'));
    await runDeviceStep(step('run:1'), work);
    const cut = runDeviceStep(step('run:2'), async () => {
      work();
      const signal = deviceStepSignal()!;
      await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve()));
      return runtimeSuccess('half of it');
    });
    endAllDeviceSteps();
    expect(await cut).toMatchObject({
      ok: false,
      error: { code: 'cancelled', message: expect.stringContaining('changed accounts') },
    });
    // A question that was still open was never acted on, which the chat is told.
    openDialogs();
    const asking = runDeviceStep(step('run:3'), ask);
    await vi.waitFor(() => expect(deviceStepsAsking()).toEqual(['run:3']));
    endAllDeviceSteps();
    await expect(asking).rejects.toBeInstanceOf(DeviceStepEnded);
    expect(await runDeviceStep(step('run:3'), work)).toMatchObject({
      error: { message: expect.stringMatching(/before this step started, so it did not start/u) },
    });
    for (const stepId of ['run:1', 'run:2']) {
      expect(await runDeviceStep(step(stepId), work)).toMatchObject({
        ok: false,
        error: { code: 'cancelled' },
      });
    }
    expect(work).toHaveBeenCalledTimes(2);
  });

  it('says the same of a step however often one sign-out ends them all', async () => {
    const work = vi.fn(async () => runtimeSuccess('done'));
    const message = async (stepId: string) => {
      const answer = await runDeviceStep(step(stepId), work);
      return answer.ok ? null : answer.error.message;
    };
    openDialogs();
    const asking = runDeviceStep(step('run:1'), ask);
    const ended = expect(asking).rejects.toBeInstanceOf(DeviceStepEnded);
    const working = runDeviceStep(step('run:2'), async () => {
      const signal = deviceStepSignal()!;
      await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve()));
      return runtimeSuccess('half of it');
    });
    await vi.waitFor(() => expect(deviceStepsAsking()).toEqual(['run:1']));

    endAllDeviceSteps();
    // The question is closing here, so the step is neither asking nor over.
    endAllDeviceSteps();
    await ended;
    await working;
    endAllDeviceSteps();

    expect(await message('run:1')).toContain('before this step started, so it did not start');
    expect(await message('run:2')).toContain('so what it gave was not kept');
    expect(work).not.toHaveBeenCalled();
  });
});

describe('a step the app before this one had taken on', () => {
  let folder: string;
  let file: string;

  /** The app ends with nothing more said, and the next one starts. */
  const crash = () => {
    resetDeviceSteps();
    openWorkRecord(file);
  };
  const onDisk = () =>
    Object.fromEntries(JSON.parse(readFileSync(file, 'utf8')) as [string, string][]);
  const command = { ...step('run:1'), program: 'sleep 180' };
  const work = vi.fn(async () => runtimeSuccess('done'));
  const never = () => new Promise<never>(() => undefined);
  const message = async (asked = command) => {
    const answer = await runDeviceStep(asked, work);
    expect(work).not.toHaveBeenCalled();
    return answer.ok ? null : answer.error.message;
  };

  beforeEach(() => {
    folder = mkdtempSync(path.join(os.tmpdir(), 'agi-device-work-'));
    file = path.join(folder, 'device-work.json');
    openWorkRecord(file);
    work.mockClear();
  });

  afterEach(() => {
    resetDeviceSteps();
    rmSync(folder, { recursive: true, force: true });
  });

  it('is on disk before anything of it is done, so a crash never has it asked for again', async () => {
    let seen: unknown;
    void runDeviceStep(command, () => {
      seen = onDisk();
      return never();
    });
    expect(seen).toEqual({ 'run:1': 'working' });
    crash();
    expect(await message()).toBe(
      'The app closed unexpectedly while "sleep 180" was running, so that command may still be running. It was not started again, and its result is not known. Check whether it still runs, and what it changed, before you ask for it again.',
    );
  });

  it('is on disk as begun before the yes to its question reaches it', async () => {
    const answers = openDialogs();
    let seen: unknown;
    void runDeviceStep(command, async () => {
      await askNativeQuestion(null, subject, options);
      seen = onDisk();
      return never();
    });
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    expect(onDisk()).toEqual({ 'run:1': 'asking' });
    answers[0]!(1);
    await vi.waitFor(() => expect(seen).toEqual({ 'run:1': 'working' }));
  });

  it('did not start when its question was still open', async () => {
    openDialogs();
    void runDeviceStep(command, ask);
    await vi.waitFor(() => expect(deviceStepsAsking()).toEqual(['run:1']));
    crash();
    expect(await message()).toContain(
      'waited for your answer on this computer, so it did not start',
    );
  });

  it('is not said to run still when the app was quit, which ends its programs', async () => {
    void runDeviceStep(command, never);
    closeWorkRecord();
    crash();
    const said = await message();
    expect(said).toContain('it is not known whether it finished');
    expect(said).not.toContain('still be running');
  });

  it('may still run after a later quit, which ended only what that app had started', async () => {
    void runDeviceStep(command, never);
    crash();
    void runDeviceStep({ ...command, stepId: 'run:2' }, never);
    closeWorkRecord();
    expect(onDisk()).toEqual({ 'run:1': 'working', 'run:2': 'stopped' });
    crash();
    expect(await message()).toContain('"sleep 180" was running, so that command may still be');
  });

  // llm-guardrail-allow: a folder that takes no new file is a POSIX mode, which root ignores
  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'is on disk as begun although the folder took no new file since its question opened',
    async () => {
      const answers = openDialogs();
      let begun = false;
      void runDeviceStep(command, async () => {
        await askNativeQuestion(null, subject, options);
        begun = true;
        return never();
      });
      await vi.waitFor(() => expect(answers).toHaveLength(1));
      chmodSync(folder, 0o555);
      try {
        answers[0]!(1);
        await vi.waitFor(() => expect(begun).toBe(true));
      } finally {
        chmodSync(folder, 0o755);
      }
      expect(onDisk()).toEqual({ 'run:1': 'working' });
      crash();
      expect(await message()).toContain('may still be running');
    },
  );

  it('does not start when the disk would go on saying that it waits for its answer', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const answers = openDialogs();
    const run = runDeviceStep(command, async () => {
      await askNativeQuestion(null, subject, options);
      return work();
    });
    const refused = expect(run).rejects.toThrow(
      'The app could not save on this computer that this step starts, so it did not start. Check whether the disk is full, then ask for it again.',
    );
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    const unblock = blockStoreFile(file);
    answers[0]!(1);
    await refused;
    expect(deviceStepsAsking()).toEqual([]);
    unblock();
    warn.mockRestore();
    expect(onDisk()).toEqual({ 'run:1': 'asking' });
    crash();
    expect(await message()).toContain('so it did not start');
  });

  it('that had ended is not done again, and one that keeps a program running says so', async () => {
    await runDeviceStep(step('run:1'), async () => runtimeSuccess('done'));
    await runDeviceStep({ ...command, stepId: 'run:2', command: 'shell_start' }, async () =>
      runtimeSuccess('done'),
    );
    crash();
    expect(await message(step('run:1') as typeof command)).toContain('has ended already');
    expect(await message({ ...command, stepId: 'run:2', command: 'shell_start' })).toContain(
      '"sleep 180" was started already and may still be running',
    );
  });

  it('is forgotten once the chat has its answer, and says that it was known', async () => {
    void runDeviceStep(command, never);
    crash();
    expect(endDeviceStep('run:1')).toBe(true);
    expect(onDisk()).toEqual({});
    expect(endDeviceStep('run:1')).toBe(false);
  });

  it('that changes nothing is not recorded and may be done again', async () => {
    void runDeviceStep({ ...step('run:1'), repeatable: true }, never);
    crash();
    expect(await runDeviceStep({ ...step('run:1'), repeatable: true }, work)).toEqual(
      runtimeSuccess('done'),
    );
  });

  it('still runs when the record cannot be written', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const unblock = blockStoreFile(file, false);
    expect(await runDeviceStep(command, work)).toEqual(runtimeSuccess('done'));
    expect(warn).toHaveBeenCalledTimes(1);
    unblock();
    warn.mockRestore();
  });

  it('keeps the record to the latest steps', async () => {
    for (let index = 0; index < 205; index += 1) {
      await runDeviceStep(step(`run:${index}`), async () => runtimeSuccess('done'));
    }
    expect(Object.keys(onDisk())).toHaveLength(200);
    expect(onDisk()).toHaveProperty('run:204');
  });
});
