/** @vitest-environment node */
import { describe, expect, it } from 'vitest';
import {
  ASK_BEFORE_ACTING_KEY,
  browserPermissionModeToStored,
  trackBrowserPermissionMode,
  type BrowserPermissionModeStorage,
} from '../src/features/computer-use/askBeforeActing';

type Listener = Parameters<BrowserPermissionModeStorage['onChanged']['addListener']>[0];

function fakeStorage(initial: unknown, options: { failReads?: boolean } = {}) {
  let stored = initial;
  const listeners = new Set<Listener>();
  const storage: BrowserPermissionModeStorage = {
    get: async () => {
      if (options.failReads) throw new Error('storage unavailable');
      return { [ASK_BEFORE_ACTING_KEY]: stored };
    },
    onChanged: {
      addListener: (listener) => listeners.add(listener),
      removeListener: (listener) => listeners.delete(listener),
    },
  };
  return {
    storage,
    listeners,
    change(next: unknown, area = 'local') {
      stored = next;
      for (const listener of [...listeners])
        listener({ [ASK_BEFORE_ACTING_KEY]: { newValue: next } }, area);
    },
    setSilently(next: unknown) {
      stored = next;
    },
  };
}

describe('trackBrowserPermissionMode (EXT-ACTIVE-TASK-APPROVAL-STALE-01)', () => {
  it('applies a stricter choice made while the task runs to the very next action', async () => {
    const fake = fakeStorage(browserPermissionModeToStored('full'));
    const live = trackBrowserPermissionMode('full', fake.storage);
    expect(live.current).toBe('full');

    fake.change(browserPermissionModeToStored('ask'));

    expect(live.current).toBe('ask');
    expect(await live.refresh()).toBe('ask');
  });

  it('re-reads storage when a change event was missed', async () => {
    const fake = fakeStorage(browserPermissionModeToStored('yolo'));
    const live = trackBrowserPermissionMode('yolo', fake.storage);
    fake.setSilently(browserPermissionModeToStored('ask'));

    expect(await live.refresh()).toBe('ask');
    expect(live.current).toBe('ask');
  });

  it('settles on Ask when the preference cannot be read', async () => {
    const fake = fakeStorage(browserPermissionModeToStored('full'), { failReads: true });
    const live = trackBrowserPermissionMode('full', fake.storage);

    expect(await live.refresh()).toBe('ask');
  });

  it('ignores other storage areas and stops listening when the task ends', () => {
    const fake = fakeStorage(browserPermissionModeToStored('full'));
    const live = trackBrowserPermissionMode('full', fake.storage);

    fake.change(browserPermissionModeToStored('ask'), 'sync');
    expect(live.current).toBe('full');

    live.stop();
    expect(fake.listeners.size).toBe(0);
  });
});
