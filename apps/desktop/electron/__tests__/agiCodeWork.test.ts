import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AGI_CODE_WORK_CHECK_MS, createAgiCodeWork } from '../agiCodeWork';

let running = true;
let answer: number | null = 0;
const runningTurns = vi.fn(async () => answer);
const onChange = vi.fn();

const nextCheck = () => vi.advanceTimersByTimeAsync(AGI_CODE_WORK_CHECK_MS);

function watching() {
  const work = createAgiCodeWork({ isRunning: () => running, runningTurns, onChange });
  work.watch();
  return work;
}

beforeEach(() => {
  vi.useFakeTimers();
  running = true;
  answer = 0;
  runningTurns.mockClear();
  onChange.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('what AGI Code is doing, for the menu bar icon and the hold on sleep', () => {
  it('follows turns that start and end, and speaks only when the number changed', async () => {
    const work = watching();
    await nextCheck();
    expect(work.turns()).toBe(0);
    expect(onChange).not.toHaveBeenCalled();

    answer = 2;
    await nextCheck();
    await nextCheck();
    expect(work.turns()).toBe(2);
    expect(onChange).toHaveBeenCalledOnce();

    answer = 0;
    await nextCheck();
    expect(work.turns()).toBe(0);
    expect(onChange).toHaveBeenCalledTimes(2);
    work.release();
  });

  it('counts a missed answer as work in progress, and keeps the last number for the hold on sleep', async () => {
    answer = 1;
    const work = watching();
    await nextCheck();

    answer = null;
    await nextCheck();
    expect(work.turns()).toBeNull();
    expect(work.lastKnownTurns()).toBe(1);
    work.release();
  });

  it('is idle once AGI Code ended, and stops asking until it is watched again', async () => {
    answer = 1;
    const work = watching();
    await nextCheck();

    running = false;
    await nextCheck();
    expect(work.turns()).toBe(0);
    expect(work.lastKnownTurns()).toBe(0);

    const asked = runningTurns.mock.calls.length;
    await nextCheck();
    expect(runningTurns).toHaveBeenCalledTimes(asked);

    running = true;
    work.watch();
    await nextCheck();
    expect(work.turns()).toBe(1);
    work.release();
  });
});
