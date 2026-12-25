import { beforeEach, describe, expect, it } from 'vitest';

import { useThinkingStore } from './thinking-store';

const KEY = 'agi-thinking-store';

async function rehydrateFrom(state: Record<string, unknown>, version: number) {
  localStorage.setItem(KEY, JSON.stringify({ state, version }));
  await useThinkingStore.persist.rehydrate();
  return useThinkingStore.getState();
}

describe('the stored thinking switch', () => {
  beforeEach(() => localStorage.clear());

  it('starts with no pick', () => {
    expect(useThinkingStore.getInitialState().enabled).toBeNull();
  });

  it('reads an off stored before the switch had a third state as no pick', async () => {
    const state = await rehydrateFrom(
      {
        enabled: false,
        effort: null,
        byConversation: {
          untouched: { enabled: false, effort: null },
          on: { enabled: true, effort: 'high' },
        },
      },
      1,
    );
    expect(state.enabled).toBeNull();
    expect(state.byConversation['untouched']?.enabled).toBeNull();
    expect(state.byConversation['on']).toEqual({ enabled: true, effort: 'high' });
  });

  it('keeps one chat turned off when the person had turned thinking on for all chats', async () => {
    const state = await rehydrateFrom(
      {
        enabled: true,
        effort: 'high',
        byConversation: { quiet: { enabled: false, effort: 'high' } },
      },
      1,
    );
    expect(state.enabled).toBe(true);
    expect(state.byConversation['quiet']?.enabled).toBe(false);
  });

  it('keeps an off picked since', async () => {
    const state = await rehydrateFrom({ enabled: false, effort: null, byConversation: {} }, 2);
    expect(state.enabled).toBe(false);
  });
});
