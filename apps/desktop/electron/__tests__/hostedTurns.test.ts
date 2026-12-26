import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHostedTurns } from '../hostedTurns';
import { stopReport, type StopOutcome } from '../stopReport';

const nothing = { running: [], onThisComputer: [] };

describe('the turns the hosted pages have working', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts a chat open in two windows once, and drops what a page had when it goes', () => {
    const changed = vi.fn();
    const turns = createHostedTurns(changed);
    turns.report(1, { running: ['a', 'b'], onThisComputer: ['b'] });
    turns.report(2, { running: ['b', 'c'], onThisComputer: [] });

    expect(turns.running()).toEqual(['a', 'b', 'c']);
    expect(turns.onThisComputer()).toEqual(['b']);
    turns.forget(1);
    expect(turns.running()).toEqual(['b', 'c']);
    expect(changed).toHaveBeenCalledTimes(3);
  });

  it('tells a page with nothing working from one that never said', () => {
    const turns = createHostedTurns(vi.fn());
    expect(turns.heardFrom(1)).toBe(false);
    turns.report(1, nothing);
    expect(turns.heardFrom(1)).toBe(true);
  });

  it('waits for the pages to say the work ended, and no longer than it was told', async () => {
    const turns = createHostedTurns(vi.fn());
    turns.report(1, { running: ['a', 'b'], onThisComputer: [] });
    const ended = turns.settled(['a', 'b'], 1_000);
    turns.report(1, { running: ['new'], onThisComputer: [] });
    await expect(ended).resolves.toEqual([]);

    turns.report(1, { running: ['a', 'b'], onThisComputer: [] });
    const cutOff = turns.settled(['a', 'b'], 1_000);
    turns.report(1, { running: ['b'], onThisComputer: [] });
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(cutOff).resolves.toEqual(['b']);
  });
});

describe('what Stop Agents says it did', () => {
  const outcome: StopOutcome = {
    turns: 0,
    hostedTurns: 0,
    unconfirmedTurns: 0,
    uncheckedWindows: 0,
    screenHeld: false,
  };

  it('names each kind it stopped', () => {
    expect(stopReport({ ...outcome, turns: 2, hostedTurns: 1 })).toEqual({
      title: 'Agents stopped',
      body: 'Stopped 2 running turns. Stopped 1 chat or task.',
    });
    expect(stopReport({ ...outcome, hostedTurns: 2 })).toEqual({
      title: 'Stopped',
      body: 'Stopped 2 chats and tasks.',
    });
  });

  it('says that nothing ran only when every window could be asked', () => {
    expect(stopReport(outcome)).toEqual({
      title: 'Nothing to stop',
      body: 'No agent, chat or task was running in this app.',
    });
    const unchecked = stopReport({ ...outcome, uncheckedWindows: 1 });
    expect(unchecked.title).toBe('Check your chats');
    expect(unchecked.body).not.toContain('No agent');
    expect(unchecked.body).toContain('did not say what it has working');
  });

  it('claims no stop that was not confirmed', () => {
    const { title, body } = stopReport({ ...outcome, unconfirmedTurns: 1, screenHeld: true });
    expect(title).toBe('Still stopping');
    expect(body).toContain('1 chat or task was told to stop and has not confirmed it yet');
    expect(body).toContain('Hand Back Screen Control');
    expect(body).not.toContain('Stopped');
  });
});
