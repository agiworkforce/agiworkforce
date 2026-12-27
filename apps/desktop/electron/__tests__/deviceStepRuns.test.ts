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
    for (const stepId of ['run:1', 'run:2']) {
      expect(await runDeviceStep(step(stepId), work)).toMatchObject({
        ok: false,
        error: { code: 'cancelled' },
      });
    }
    expect(work).toHaveBeenCalledTimes(2);
  });
});
