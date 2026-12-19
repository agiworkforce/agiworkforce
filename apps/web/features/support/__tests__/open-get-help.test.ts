import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getMessengerState,
  resetMessengerStateForTests,
  setMessengerAvailable,
} from '../lib/messenger-store';
import { openGetHelp } from '../lib/open-get-help';

afterEach(() => {
  resetMessengerStateForTests();
});

describe('openGetHelp', () => {
  it('opens the messenger in place where one is mounted', () => {
    const fallback = vi.fn();
    openGetHelp(fallback);
    expect(getMessengerState().open).toBe(true);
    expect(fallback).not.toHaveBeenCalled();
  });

  it('goes to the help centre where no messenger is mounted, so the control is never dead', () => {
    setMessengerAvailable(false);
    const fallback = vi.fn();
    openGetHelp(fallback);
    expect(fallback).toHaveBeenCalledTimes(1);
    expect(getMessengerState().open).toBe(false);
  });
});
