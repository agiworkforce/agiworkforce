import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AGENT_COMPUTER_CONTROL_LEASE_MS } from '@agiworkforce/cloud-contracts';
import { createMemoryKeyValueStore, type KeyValueStore } from '@agiworkforce/key-value';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

let store: KeyValueStore | null = null;
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<KeyValueModule>()),
  getKeyValueStore: () => store,
}));

import {
  claimOwedContinuation,
  clearAgentHomeControl,
  markContinuationOwed,
  readAgentHomeControl,
  setAgentHomeControl,
  settleOwedContinuation,
} from '../agent-home-control';

type LoggerModule = typeof import('@/lib/logger');
type KeyValueModule = typeof import('@/lib/server/key-value');

beforeEach(() => {
  store = createMemoryKeyValueStore();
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
      leaseUntilMs: 10 + AGENT_COMPUTER_CONTROL_LEASE_MS,
    });
    expect(await setAgentHomeControl('u', 'a', 'agent', 20)).toMatchObject({ epoch: 2 });
    const other = await readAgentHomeControl('u', 'other-agent');
    expect(other.ok && other.control.holder).toBe('agent');
    await clearAgentHomeControl('u', 'a');
    const cleared = await readAgentHomeControl('u', 'a');
    expect(cleared.ok && cleared.control.epoch).toBe(0);
  });

  it('leaves the epoch alone when control goes to whoever already holds it', async () => {
    expect(await setAgentHomeControl('u', 'a', 'agent', 5)).toEqual({
      holder: 'agent',
      epoch: 0,
      sinceMs: 0,
    });
    await setAgentHomeControl('u', 'a', 'person', 10);
    await setAgentHomeControl('u', 'a', 'agent', 20);
    const again = await setAgentHomeControl('u', 'a', 'agent', 30);
    expect(again).toEqual({ holder: 'agent', epoch: 2, sinceMs: 20 });
  });

  it('moves the epoch once when two returns race', async () => {
    await setAgentHomeControl('u', 'a', 'person', 10);
    const results = await Promise.all([
      setAgentHomeControl('u', 'a', 'agent', 20),
      setAgentHomeControl('u', 'a', 'agent', 21),
    ]);
    const read = await readAgentHomeControl('u', 'a');
    expect(read.ok && read.control.epoch).toBe(2);
    // The loser either saw the winner's state or was told to try again.
    for (const result of results) expect(result === null || result.epoch === 2).toBe(true);
    expect(results.some((result) => result?.epoch === 2)).toBe(true);
  });

  it('reads as unavailable, never as agent control, without a store or with a bad record', async () => {
    store = null;
    expect(await readAgentHomeControl('u', 'a')).toEqual({ ok: false, reason: 'unavailable' });
    expect(await setAgentHomeControl('u', 'a', 'person')).toBeNull();
    store = createMemoryKeyValueStore();
    await store.set('agent-home:control:v1:u:a', { holder: 'someone', epoch: 'x' });
    expect(await readAgentHomeControl('u', 'a')).toEqual({ ok: false, reason: 'unavailable' });
  });
});

describe('the continuation owed after a take over', () => {
  it('is owed nothing until the person has taken over', async () => {
    expect(await claimOwedContinuation('u', 'a')).toBe('not-owed');
  });

  it('is claimed by exactly one caller however many race for it', async () => {
    await markContinuationOwed('u', 'a');
    const claims = await Promise.all([
      claimOwedContinuation('u', 'a'),
      claimOwedContinuation('u', 'a'),
      claimOwedContinuation('u', 'a'),
    ]);
    expect(claims.filter((claim) => claim === 'owed')).toHaveLength(1);
    expect(claims.filter((claim) => claim === 'in-progress')).toHaveLength(2);
  });

  it('is settled once a turn has started, so a later return starts nothing', async () => {
    await markContinuationOwed('u', 'a');
    expect(await claimOwedContinuation('u', 'a')).toBe('owed');
    await settleOwedContinuation('u', 'a', true);
    expect(await claimOwedContinuation('u', 'a')).toBe('not-owed');
  });

  it('stays owed when no turn could be started, so a retry can claim it again', async () => {
    await markContinuationOwed('u', 'a');
    expect(await claimOwedContinuation('u', 'a')).toBe('owed');
    await settleOwedContinuation('u', 'a', false);
    expect(await claimOwedContinuation('u', 'a')).toBe('owed');
  });

  it('is forgotten when the home is recreated, and is kept per agent', async () => {
    await markContinuationOwed('u', 'a');
    expect(await claimOwedContinuation('u', 'other')).toBe('not-owed');
    await clearAgentHomeControl('u', 'a');
    expect(await claimOwedContinuation('u', 'a')).toBe('not-owed');
  });

  it('reports an unreachable store as unavailable, not as nothing owed', async () => {
    store = null;
    expect(await claimOwedContinuation('u', 'a')).toBe('unavailable');
    expect(await markContinuationOwed('u', 'a')).toBe(false);
  });
});
