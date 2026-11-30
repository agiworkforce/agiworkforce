import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const memory = new Map<string, unknown>();
let storeAvailable = true;
vi.mock('@/lib/server/key-value', () => ({
  getKeyValueStore: () =>
    storeAvailable
      ? {
          get: async (key: string) => memory.get(key) ?? null,
          set: async (key: string, value: unknown) => {
            memory.set(key, value);
            return true;
          },
          delete: async (key: string) => {
            memory.delete(key);
            return 1;
          },
        }
      : null,
}));

import {
  clearAgentHomeControl,
  readAgentHomeControl,
  setAgentHomeControl,
} from '../agent-home-control';

beforeEach(() => {
  memory.clear();
  storeAvailable = true;
});

describe('the cloud computer control lock', () => {
  it('starts with the agent holding control', async () => {
    expect(await readAgentHomeControl('u', 'a')).toEqual({
      ok: true,
      control: { holder: 'agent', epoch: 0, sinceMs: 0 },
    });
  });

  it('moves the epoch on every hand-over, per person and agent', async () => {
    expect(await setAgentHomeControl('u', 'a', 'person', 10)).toEqual({
      holder: 'person',
      epoch: 1,
      sinceMs: 10,
    });
    expect(await setAgentHomeControl('u', 'a', 'agent', 20)).toMatchObject({ epoch: 2 });
    expect((await readAgentHomeControl('u', 'other-agent')).ok && true).toBe(true);
    const other = await readAgentHomeControl('u', 'other-agent');
    expect(other.ok && other.control.holder).toBe('agent');
    await clearAgentHomeControl('u', 'a');
    const cleared = await readAgentHomeControl('u', 'a');
    expect(cleared.ok && cleared.control.epoch).toBe(0);
  });

  it('reads as unavailable, never as agent control, without a store or with a bad record', async () => {
    storeAvailable = false;
    expect(await readAgentHomeControl('u', 'a')).toEqual({ ok: false, reason: 'unavailable' });
    expect(await setAgentHomeControl('u', 'a', 'person')).toBeNull();
    storeAvailable = true;
    memory.set('agent-home:control:v1:u:a', { holder: 'someone', epoch: 'x' });
    expect(await readAgentHomeControl('u', 'a')).toEqual({ ok: false, reason: 'unavailable' });
  });
});
