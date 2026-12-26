import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QuickWriteKey, QuickWriteMode } from '@agiworkforce/local-runtime-contract';
import { HOLD_TO_TALK_MS, HOLD_TO_TYPE_MS, createGestures } from '../quickWrite/gestures';

const CHORDS = {
  dictate: 'right-command',
  speak: 'right-command+right-option',
  type: 'right-option',
};
const COMMAND: QuickWriteKey[] = ['right-command'];
const OPTION: QuickWriteKey[] = ['right-option'];
const BOTH: QuickWriteKey[] = ['right-command', 'right-option'];

const handlers = {
  begin: vi.fn((_mode: QuickWriteMode) => true),
  change: vi.fn(),
  finish: vi.fn(),
  abandon: vi.fn(),
};

function listening() {
  const gestures = createGestures(handlers);
  gestures.setChords(CHORDS);
  gestures.keys([]);
  return gestures;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  handlers.begin.mockReturnValue(true);
});

afterEach(() => vi.useRealTimers());

describe('holding a key to talk', () => {
  it('begins after the hold and finishes when the key comes up', () => {
    const gestures = listening();
    gestures.keys(COMMAND);
    vi.advanceTimersByTime(HOLD_TO_TALK_MS - 1);
    expect(handlers.begin).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(handlers.begin).toHaveBeenCalledExactlyOnceWith('dictate');
    expect(handlers.finish).not.toHaveBeenCalled();
    gestures.keys([]);
    expect(handlers.finish).toHaveBeenCalledOnce();
  });

  it('does nothing for a tap', () => {
    const gestures = listening();
    gestures.keys(COMMAND);
    vi.advanceTimersByTime(HOLD_TO_TALK_MS - 20);
    gestures.keys([]);
    vi.runAllTimers();
    expect(handlers.begin).not.toHaveBeenCalled();
    expect(handlers.finish).not.toHaveBeenCalled();
  });

  it('leaves an ordinary shortcut alone, before and after the hold is long enough', () => {
    const gestures = listening();
    gestures.keys(COMMAND);
    gestures.otherKey();
    vi.runAllTimers();
    expect(handlers.begin).not.toHaveBeenCalled();
    gestures.keys([]);

    gestures.keys(COMMAND);
    vi.advanceTimersByTime(HOLD_TO_TALK_MS);
    gestures.otherKey();
    expect(handlers.abandon).toHaveBeenCalledOnce();
    gestures.keys([]);
    expect(handlers.finish).not.toHaveBeenCalled();
  });

  it('reports a repeated key-down once', () => {
    const gestures = listening();
    gestures.keys(COMMAND);
    vi.advanceTimersByTime(HOLD_TO_TALK_MS);
    gestures.keys(COMMAND);
    gestures.keys(COMMAND);
    vi.runAllTimers();
    expect(handlers.begin).toHaveBeenCalledOnce();
  });
});

describe('two keys together', () => {
  it('becomes a spoken request, whichever key came first', () => {
    for (const first of [COMMAND, OPTION]) {
      vi.clearAllMocks();
      const gestures = listening();
      gestures.keys(first);
      vi.advanceTimersByTime(60);
      gestures.keys(BOTH);
      vi.advanceTimersByTime(HOLD_TO_TALK_MS);
      expect(handlers.begin).toHaveBeenCalledExactlyOnceWith('speak');
      gestures.keys([]);
    }
  });

  it('turns a dictation that already began into a request', () => {
    const gestures = listening();
    gestures.keys(COMMAND);
    vi.advanceTimersByTime(HOLD_TO_TALK_MS);
    gestures.keys(BOTH);
    expect(handlers.change).toHaveBeenCalledExactlyOnceWith('speak');
  });

  it('finishes when either key comes up and ignores the one still held', () => {
    const gestures = listening();
    gestures.keys(BOTH);
    vi.advanceTimersByTime(HOLD_TO_TALK_MS);
    gestures.keys(OPTION);
    expect(handlers.finish).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(HOLD_TO_TYPE_MS * 2);
    expect(handlers.begin).toHaveBeenCalledOnce();
    gestures.keys([]);
    expect(handlers.finish).toHaveBeenCalledOnce();
  });
});

describe('the typing key', () => {
  it('opens the field on a longer hold and leaves it open', () => {
    const gestures = listening();
    gestures.keys(OPTION);
    vi.advanceTimersByTime(HOLD_TO_TALK_MS);
    expect(handlers.begin).not.toHaveBeenCalled();
    vi.advanceTimersByTime(HOLD_TO_TYPE_MS);
    expect(handlers.begin).toHaveBeenCalledExactlyOnceWith('type');
    gestures.otherKey();
    gestures.keys([]);
    expect(handlers.finish).not.toHaveBeenCalled();
    expect(handlers.abandon).not.toHaveBeenCalled();
  });
});

describe('the first hold after the keys were set', () => {
  it('counts, at the start and when the keys are set again', () => {
    const gestures = createGestures(handlers);
    gestures.setChords(CHORDS);
    gestures.keys(COMMAND);
    vi.advanceTimersByTime(HOLD_TO_TALK_MS);
    expect(handlers.begin).toHaveBeenCalledExactlyOnceWith('dictate');
    gestures.keys([]);

    gestures.setChords(CHORDS);
    gestures.keys(COMMAND);
    vi.advanceTimersByTime(HOLD_TO_TALK_MS);
    expect(handlers.begin).toHaveBeenCalledTimes(2);
  });

  it('does not begin again from a hold that was under way', () => {
    const gestures = listening();
    gestures.keys(COMMAND);
    vi.advanceTimersByTime(HOLD_TO_TALK_MS);
    gestures.setChords(CHORDS);
    gestures.keys(BOTH);
    vi.advanceTimersByTime(HOLD_TO_TALK_MS);
    expect(handlers.begin).toHaveBeenCalledOnce();
  });
});

describe('what the listener is told to watch', () => {
  it('names each key once and none for an action that is off', () => {
    const gestures = createGestures(handlers);
    gestures.setChords({ dictate: 'fn', speak: '', type: '' });
    expect(gestures.watchedKeys()).toEqual(['fn']);
    gestures.setChords(CHORDS);
    expect(gestures.watchedKeys()).toEqual(BOTH);
  });

  it('ignores the rest of a hold that started nothing', () => {
    handlers.begin.mockReturnValue(false);
    const gestures = listening();
    gestures.keys(COMMAND);
    vi.advanceTimersByTime(HOLD_TO_TALK_MS);
    gestures.keys([]);
    expect(handlers.finish).not.toHaveBeenCalled();
  });
});
