import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BROWSER_ACTIVITY_IDLE_MS,
  BROWSER_WATCH_GRACE_MS,
  createBrowserActivityTracker,
} from '../browserActivity';
import * as activity from '../browserActivity';
import * as desktopRuntime from '../desktop-index';

function browser() {
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const view = new EventTarget();
  const tracker = createBrowserActivityTracker({
    document: page as unknown as Document,
    window: view as unknown as Window,
  });
  return { page, view, tracker };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('browser activity', () => {
  it('exposes the same activity implementation through the desktop bundle entry point', () => {
    expect(desktopRuntime.isBrowserUserActive).toBe(activity.isBrowserUserActive);
    expect(desktopRuntime.subscribeBrowserActivity).toBe(activity.subscribeBrowserActivity);
    expect(desktopRuntime.createBrowserActivityTracker).toBe(activity.createBrowserActivityTracker);
    expect(desktopRuntime.BROWSER_ACTIVITY_IDLE_MS).toBe(activity.BROWSER_ACTIVITY_IDLE_MS);
  });

  it('expires by elapsed time even before a delayed idle timer runs, then notifies on return', () => {
    const { page, tracker } = browser();
    const changed = vi.fn();
    const stop = tracker.subscribe(changed);
    vi.setSystemTime(Date.now() + BROWSER_ACTIVITY_IDLE_MS + 1);
    expect(changed).not.toHaveBeenCalled();
    expect(tracker.isActive()).toBe(false);
    page.dispatchEvent(new Event('keydown'));
    expect(tracker.isActive()).toBe(true);
    expect(changed).toHaveBeenCalledTimes(1);
    stop();
  });

  it('marks a visible but untouched page idle and resumes on interaction', () => {
    const { page, tracker } = browser();
    const changed = vi.fn();
    const stop = tracker.subscribe(changed);
    expect(tracker.isActive()).toBe(true);
    vi.advanceTimersByTime(BROWSER_ACTIVITY_IDLE_MS);
    expect(tracker.isActive()).toBe(false);
    page.dispatchEvent(new Event('keydown'));
    expect(tracker.isActive()).toBe(true);
    expect(changed).toHaveBeenCalledTimes(2);
    stop();
  });

  it('extends activity without notifying every subscriber on every keystroke', () => {
    const { page, tracker } = browser();
    const changed = vi.fn();
    const stop = tracker.subscribe(changed);
    vi.advanceTimersByTime(BROWSER_ACTIVITY_IDLE_MS - 1);
    page.dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(BROWSER_ACTIVITY_IDLE_MS - 1);
    expect(tracker.isActive()).toBe(true);
    expect(changed).not.toHaveBeenCalled();
    stop();
  });

  it('stays inactive while hidden even if an input event arrives', () => {
    const { page, tracker } = browser();
    const stop = tracker.subscribe(vi.fn());
    page.visibilityState = 'hidden';
    page.dispatchEvent(new Event('visibilitychange'));
    page.dispatchEvent(new Event('pointerdown'));
    expect(tracker.isActive()).toBe(false);
    page.visibilityState = 'visible';
    page.dispatchEvent(new Event('visibilitychange'));
    expect(tracker.isActive()).toBe(true);
    stop();
  });

  it('pauses on blur and shares one deadline across subscribers', () => {
    const { view, tracker } = browser();
    const stopFirst = tracker.subscribe(vi.fn());
    const changed = vi.fn();
    const stopSecond = tracker.subscribe(changed);
    expect(vi.getTimerCount()).toBe(1);
    stopFirst();
    view.dispatchEvent(new Event('blur'));
    expect(tracker.isActive()).toBe(false);
    view.dispatchEvent(new Event('focus'));
    expect(tracker.isActive()).toBe(true);
    expect(changed).toHaveBeenCalledTimes(2);
    stopSecond();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('is still watched for a while after the last touch, then not until the next one', () => {
    const { page, view, tracker } = browser();
    const stop = tracker.subscribe(vi.fn());
    view.dispatchEvent(new Event('blur'));
    vi.advanceTimersByTime(BROWSER_WATCH_GRACE_MS - 1);
    expect(tracker.isActive()).toBe(false);
    expect(tracker.isWatched()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(tracker.isWatched()).toBe(false);
    page.dispatchEvent(new Event('keydown'));
    expect(tracker.isWatched()).toBe(true);
    page.visibilityState = 'hidden';
    expect(tracker.isWatched()).toBe(false);
    stop();
  });
});

describe('polling while someone watches', () => {
  const HOUR_MS = 60 * 60_000;

  function shownPage() {
    const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    vi.stubGlobal('document', page);
    vi.stubGlobal('window', new EventTarget());
    return page;
  }

  afterEach(() => vi.unstubAllGlobals());

  it('stops on an untouched page and reads at once on the next touch', async () => {
    const page = shownPage();
    const read = vi.fn();
    const stop = activity.pollWhileWatched(read, { intervalMs: 5_000 });
    await vi.advanceTimersByTimeAsync(BROWSER_WATCH_GRACE_MS);
    const followed = read.mock.calls.length;
    expect(followed).toBeGreaterThan(100);
    await vi.advanceTimersByTimeAsync(12 * HOUR_MS);
    expect(read).toHaveBeenCalledTimes(followed);
    page.dispatchEvent(new Event('keydown'));
    await vi.advanceTimersByTimeAsync(0);
    expect(read).toHaveBeenCalledTimes(followed + 1);
    stop();
    await vi.advanceTimersByTimeAsync(HOUR_MS);
    expect(read).toHaveBeenCalledTimes(followed + 1);
  });

  it('keeps following work that moves by itself while visible, and never while hidden', async () => {
    const page = shownPage();
    const read = vi.fn();
    const stop = activity.pollWhileWatched(read, { intervalMs: 60_000, selfAdvancing: true });
    await vi.advanceTimersByTimeAsync(HOUR_MS);
    expect(read).toHaveBeenCalledTimes(60);
    page.visibilityState = 'hidden';
    await vi.advanceTimersByTimeAsync(HOUR_MS);
    expect(read).toHaveBeenCalledTimes(60);
    stop();
  });

  it('never has two reads out at once', async () => {
    shownPage();
    let finish = () => {};
    const read = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const stop = activity.pollWhileWatched(read, { intervalMs: 1_000 });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(read).toHaveBeenCalledTimes(1);
    finish();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(read).toHaveBeenCalledTimes(2);
    stop();
  });
});
