import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgiCodePresence } from '@/features/desktop-host';
import { hostBridgeStub, hostPreferencesStub } from '@/test/host-bridge-stub';

const seen: AgiCodePresence[] = [];

/** A fresh module, because the answer is kept for as long as the page lives. */
async function follow() {
  vi.resetModules();
  const { useAgiCodePresence, noteAgiCodeSetting } =
    await import('@/features/desktop-host/lib/agi-code');
  function Probe() {
    const presence = useAgiCodePresence();
    seen.push(presence);
    return <output>{presence}</output>;
  }
  render(<Probe />);
  return { noteAgiCodeSetting };
}

const shown = () => screen.getByRole('status').textContent;

beforeEach(() => {
  seen.length = 0;
});
afterEach(() => {
  Reflect.deleteProperty(window, 'agiHost');
});

describe('whether AGI Code opens here', () => {
  it('is absent in a browser', async () => {
    await follow();
    await waitFor(() => expect(shown()).toBe('absent'));
  });

  it.each([
    [undefined, 'absent'],
    [false, 'off'],
    [true, 'on'],
  ] as const)('is what the app says: %s is %s', async (agiCode, expected) => {
    window.agiHost = hostBridgeStub({
      readPreferences: async () => hostPreferencesStub(agiCode === undefined ? {} : { agiCode }),
    });
    await follow();
    await waitFor(() => expect(shown()).toBe(expected));
    expect(seen[0]).toBe('reading');
  });

  it('keeps the hosted screens when the app cannot say', async () => {
    window.agiHost = hostBridgeStub({
      readPreferences: async () => Promise.reject(new Error('older app')),
    });
    await follow();
    await waitFor(() => expect(shown()).toBe('absent'));
  });

  it('follows the switch in Settings at once', async () => {
    window.agiHost = hostBridgeStub({
      readPreferences: async () => hostPreferencesStub({ agiCode: false }),
    });
    const { noteAgiCodeSetting } = await follow();
    await waitFor(() => expect(shown()).toBe('off'));
    act(() => noteAgiCodeSetting({ agiCode: true }));
    expect(shown()).toBe('on');
  });
});
