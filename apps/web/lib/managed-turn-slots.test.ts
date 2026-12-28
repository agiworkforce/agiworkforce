import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryKeyValueStore } from '@agiworkforce/key-value';

const store = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<KeyValueModule>()),
  getKeyValueStore: () => store.current,
}));

import {
  managedTurnSlotMember,
  noteTurnRead,
  noteTurnReaderLeft,
  releaseManagedTurnSlotsOf,
  turnUnreadSince,
} from './managed-turn-slots';
import { acquireManagedTurnSlot } from './rate-limit';

type KeyValueModule = typeof import('@/lib/server/key-value');

const TURN = 'agi.chat.web.send.turn-1';
const RUN = '0190a000-0000-4000-8000-00000000000a';

const take = (turnKey?: string, planTier = 'free') =>
  acquireManagedTurnSlot({
    userId: 'user-1',
    planTier,
    turnId: managedTurnSlotMember(turnKey),
  });

beforeEach(() => {
  store.current = createMemoryKeyValueStore();
});

describe('the place of a cancelled turn', () => {
  it('is free for the next message before the stream that held it has closed', async () => {
    const cancelled = await take(TURN);
    expect((await take('agi.chat.web.send.turn-2')).admitted).toBe(false);

    await releaseManagedTurnSlotsOf('user-1', [TURN, RUN]);

    const next = await take('agi.chat.web.send.turn-2');
    expect(next.admitted).toBe(true);
    await cancelled.slot?.release();
    expect((await take('agi.chat.web.send.turn-3')).admitted).toBe(false);
  });

  it('is found by the run id when the turn went on from an approval', async () => {
    await take(RUN);
    await releaseManagedTurnSlotsOf('user-1', [TURN, RUN]);
    expect((await take(TURN)).admitted).toBe(true);
  });

  it('is the only one given back, however alike the names begin', async () => {
    await take(`${TURN}0`);
    await releaseManagedTurnSlotsOf('user-1', [TURN]);
    expect((await take(TURN)).admitted).toBe(false);
  });
});

describe('whether anybody reads an answer', () => {
  it.each(['free', 'max', 'enterprise'])(
    'is not in doubt while the stream is open, also when a second page follows it (%s)',
    async (planTier) => {
      expect(await turnUnreadSince('user-1', [TURN, RUN])).toBeNull();
      const open = await take(TURN, planTier);
      await noteTurnRead('user-1', TURN);
      expect(await turnUnreadSince('user-1', [TURN, RUN])).toBeNull();
      await open.slot?.release();
      expect(await turnUnreadSince('user-1', [TURN, RUN])).toBeNull();
      await noteTurnReaderLeft('user-1', TURN);
      expect(await turnUnreadSince('user-1', [TURN, RUN])).toEqual(expect.any(Number));
    },
  );

  it.each(['free', 'enterprise'])(
    'is not in doubt once the turn went on in another stream (%s)',
    async (planTier) => {
      await noteTurnReaderLeft('user-1', TURN);
      await take(RUN, planTier);
      expect(await turnUnreadSince('user-1', [TURN, RUN])).toBeNull();
    },
  );

  it('is put off by a page that follows it', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_000_000 });
    try {
      await noteTurnReaderLeft('user-1', TURN);
      vi.setSystemTime(1_030_000);
      await noteTurnRead('user-1', TURN);
      expect(await turnUnreadSince('user-1', [TURN, RUN])).toBe(1_030_000);
    } finally {
      vi.useRealTimers();
    }
  });
});
