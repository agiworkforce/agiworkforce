import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QuickWriteKey, QuickWriteMode } from '@agiworkforce/local-runtime-contract';
import {
  DOUBLE_TAP_MS,
  HOLD_TO_TALK_MS,
  HOLD_TO_TYPE_MS,
  SHORTCUT_WINDOW_MS,
  createGestures,
} from '../quickWrite/gestures';

const CHORDS = {
  dictate: 'right-command',
  speak: 'right-command+right-option',
  type: 'right-option',
};
const COMMAND: QuickWriteKey[] = ['right-command'];
const OPTION: QuickWriteKey[] = ['right-option'];
const BOTH: QuickWriteKey[] = ['right-command', 'right-option'];

const handlers = {
  begin: vi.fn((_mode: QuickWriteMode, _handsFree: boolean) => true),
  change: vi.fn(),
  finish: vi.fn(),
  abandon: vi.fn(),
};

function listening(twoTaps = false) {
  const gestures = createGestures(handlers);
  gestures.setChords(CHORDS, twoTaps);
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
    expect(handlers.begin).toHaveBeenCalledExactlyOnceWith('dictate', false);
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
      expect(handlers.begin).toHaveBeenCalledExactlyOnceWith('speak', false);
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
    expect(handlers.begin).toHaveBeenCalledExactlyOnceWith('type', false);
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
    expect(handlers.begin).toHaveBeenCalledExactlyOnceWith('dictate', false);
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
describe('another key or a click during a hold', () => {
  it('early means a shortcut and throws the recording away, later keeps what was said', () => {
    const gestures = listening();
    gestures.keys(COMMAND);
    vi.advanceTimersByTime(HOLD_TO_TALK_MS + SHORTCUT_WINDOW_MS - 1);
    gestures.otherKey();
    expect(handlers.abandon).toHaveBeenCalledOnce();
    expect(handlers.finish).not.toHaveBeenCalled();
    gestures.keys([]);

    vi.clearAllMocks();
    gestures.keys(COMMAND);
    vi.advanceTimersByTime(HOLD_TO_TALK_MS + SHORTCUT_WINDOW_MS);
    gestures.otherKey();
    expect(handlers.finish).toHaveBeenCalledOnce();
    expect(handlers.abandon).not.toHaveBeenCalled();
    gestures.keys([]);
    expect(handlers.finish).toHaveBeenCalledOnce();
  });
});

describe('two taps', () => {
  type Listening = ReturnType<typeof listening>;
  const tap = (gestures: Listening, held = COMMAND) => {
    gestures.keys(held);
    vi.advanceTimersByTime(40);
    gestures.keys([]);
  };
  function handsFree() {
    const gestures = listening(true);
    tap(gestures);
    vi.advanceTimersByTime(100);
    tap(gestures);
    expect(handlers.begin).toHaveBeenCalledExactlyOnceWith('dictate', true);
    return gestures;
  }

  it('start listening without a held key, and one more tap ends it', () => {
    const gestures = handsFree();
    vi.advanceTimersByTime(60_000);
    expect(handlers.finish).not.toHaveBeenCalled();
    gestures.keys(COMMAND);
    expect(handlers.finish).not.toHaveBeenCalled();
    gestures.keys([]);
    expect(handlers.finish).toHaveBeenCalledOnce();
    expect(handlers.begin).toHaveBeenCalledOnce();
    vi.runAllTimers();

    tap(gestures);
    vi.advanceTimersByTime(100);
    tap(gestures);
    expect(handlers.begin).toHaveBeenCalledTimes(2);
  });

  it('end when the key comes up, when the second tap was a hold', () => {
    const gestures = listening(true);
    tap(gestures);
    gestures.keys(COMMAND);
    vi.advanceTimersByTime(DOUBLE_TAP_MS);
    expect(handlers.finish).not.toHaveBeenCalled();
    gestures.keys([]);
    expect(handlers.finish).toHaveBeenCalledOnce();

    vi.clearAllMocks();
    vi.advanceTimersByTime(DOUBLE_TAP_MS + 1);
    tap(gestures);
    gestures.keys(COMMAND);
    vi.advanceTimersByTime(DOUBLE_TAP_MS - 1);
    gestures.keys([]);
    expect(handlers.begin).toHaveBeenCalledOnce();
    expect(handlers.finish).not.toHaveBeenCalled();
  });

  it('are two single taps when they are too far apart, and nothing when it is off', () => {
    const slow = listening(true);
    tap(slow);
    vi.advanceTimersByTime(DOUBLE_TAP_MS + 1);
    tap(slow);
    vi.runAllTimers();
    const off = listening(false);
    tap(off);
    tap(off);
    vi.runAllTimers();
    expect(handlers.begin).not.toHaveBeenCalled();
  });

  it('leave a held second tap to be an ordinary hold when the first was long ago', () => {
    const gestures = listening(true);
    tap(gestures);
    vi.advanceTimersByTime(DOUBLE_TAP_MS + 1);
    gestures.keys(COMMAND);
    vi.advanceTimersByTime(HOLD_TO_TALK_MS);
    expect(handlers.begin).toHaveBeenCalledExactlyOnceWith('dictate', false);
    gestures.keys([]);
    expect(handlers.finish).toHaveBeenCalledOnce();
  });

  it('do not count a tap that was part of a shortcut', () => {
    const gestures = listening(true);
    gestures.keys(COMMAND);
    gestures.otherKey();
    gestures.keys([]);
    tap(gestures);
    vi.runAllTimers();
    expect(handlers.begin).not.toHaveBeenCalled();
  });

  it('do not count when something was typed between them', () => {
    const gestures = listening(true);
    tap(gestures);
    gestures.otherKey();
    tap(gestures);
    vi.runAllTimers();
    expect(handlers.begin).not.toHaveBeenCalled();
  });

  it('are given up when the second one becomes a shortcut', () => {
    const gestures = listening(true);
    tap(gestures);
    gestures.keys(COMMAND);
    expect(handlers.begin).toHaveBeenCalledOnce();
    gestures.otherKey();
    expect(handlers.abandon).toHaveBeenCalledOnce();
    gestures.keys([]);
    vi.runAllTimers();
    expect(handlers.finish).not.toHaveBeenCalled();
    expect(handlers.begin).toHaveBeenCalledOnce();
  });

  it('leave the hands free to type, click and use shortcuts', () => {
    const gestures = handsFree();
    gestures.otherKey();
    gestures.otherKey();
    gestures.keys(COMMAND);
    gestures.otherKey();
    gestures.keys([]);
    gestures.keys(OPTION);
    gestures.keys([]);
    vi.runAllTimers();
    expect(handlers.finish).not.toHaveBeenCalled();
    expect(handlers.abandon).not.toHaveBeenCalled();
    tap(gestures);
    expect(handlers.finish).toHaveBeenCalledOnce();
  });

  it('listen for the dictation key only', () => {
    const gestures = listening(true);
    tap(gestures, OPTION);
    tap(gestures, OPTION);
    tap(gestures, BOTH);
    tap(gestures, BOTH);
    vi.runAllTimers();
    expect(handlers.begin).not.toHaveBeenCalled();
  });

  it('end by themselves when the press ends otherwise, and the next tap starts nothing', () => {
    const gestures = handsFree();
    gestures.ended();
    tap(gestures);
    vi.runAllTimers();
    expect(handlers.finish).not.toHaveBeenCalled();
    expect(handlers.begin).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(DOUBLE_TAP_MS + 1);
    gestures.keys(COMMAND);
    vi.advanceTimersByTime(HOLD_TO_TALK_MS);
    expect(handlers.begin).toHaveBeenLastCalledWith('dictate', false);
  });
});

describe('the keys being changed while someone speaks', () => {
  it('finishes a hold, and what is still held starts nothing', () => {
    const gestures = listening();
    gestures.keys(COMMAND);
    vi.advanceTimersByTime(HOLD_TO_TALK_MS);
    gestures.setChords({ ...CHORDS, dictate: 'right-control' });
    expect(handlers.finish).toHaveBeenCalledOnce();
    gestures.keys(OPTION);
    vi.advanceTimersByTime(HOLD_TO_TYPE_MS);
    gestures.keys([]);
    expect(handlers.finish).toHaveBeenCalledOnce();
    expect(handlers.begin).toHaveBeenCalledOnce();
  });

  it('finishes a hands-free dictation, whose key may be gone', () => {
    const gestures = listening(true);
    gestures.keys(COMMAND);
    gestures.keys([]);
    gestures.keys(COMMAND);
    gestures.keys([]);
    gestures.setChords({ ...CHORDS, dictate: '' }, true);
    expect(handlers.finish).toHaveBeenCalledOnce();
  });

  it('leaves the typing field open', () => {
    const gestures = listening();
    gestures.keys(OPTION);
    vi.advanceTimersByTime(HOLD_TO_TYPE_MS);
    gestures.setChords(CHORDS);
    expect(handlers.finish).not.toHaveBeenCalled();
  });
});

describe('a tap and then a long hold', () => {
  it('ends when something else is pressed after a second, and not again on release', () => {
    const gestures = listening(true);
    gestures.keys(COMMAND);
    gestures.keys([]);
    gestures.keys(COMMAND);
    vi.advanceTimersByTime(SHORTCUT_WINDOW_MS + 1);
    gestures.otherKey();
    expect(handlers.finish).toHaveBeenCalledOnce();
    gestures.keys([]);
    expect(handlers.finish).toHaveBeenCalledOnce();
    expect(handlers.abandon).not.toHaveBeenCalled();
  });
});

describe('a press that ended while its key is down', () => {
  it('ignores the rest of the hold, and the next hold counts', () => {
    const gestures = listening();
    gestures.keys(COMMAND);
    vi.advanceTimersByTime(HOLD_TO_TALK_MS);
    gestures.ended();
    gestures.keys(BOTH);
    gestures.otherKey();
    gestures.keys([]);
    expect(handlers.change).not.toHaveBeenCalled();
    expect(handlers.finish).not.toHaveBeenCalled();
    expect(handlers.abandon).not.toHaveBeenCalled();

    gestures.keys(COMMAND);
    vi.advanceTimersByTime(HOLD_TO_TALK_MS);
    expect(handlers.begin).toHaveBeenCalledTimes(2);
  });

  it('forgets a hold that was still waiting when the listener restarted', () => {
    const gestures = listening();
    gestures.keys(COMMAND);
    gestures.reset();
    vi.runAllTimers();
    gestures.keys([]);
    expect(handlers.begin).not.toHaveBeenCalled();
    expect(handlers.finish).not.toHaveBeenCalled();
  });
});
