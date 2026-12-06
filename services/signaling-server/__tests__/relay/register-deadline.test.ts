import { beforeAll, describe, expect, it } from 'vitest';

import {
  FakeStore,
  RAISED_LIMITS,
  RelayClient,
  createPairing,
  startInProcessRelay,
  type InProcessRelay,
} from './in-process.js';

const DEADLINE_MS = 400;
const ACCOUNT = 'register-deadline-account';

const store = new FakeStore();
let relay: InProcessRelay;

beforeAll(async () => {
  relay = await startInProcessRelay(store, {
    ...RAISED_LIMITS,
    WS_REGISTER_DEADLINE_MS: String(DEADLINE_MS),
  });
});

describe('the registration deadline', () => {
  it('closes a socket that never registers, however much it sends', async () => {
    const idle = await RelayClient.connect(relay.ws);
    const chatter = setInterval(() => {
      if (idle.socket.readyState === idle.socket.OPEN) {
        idle.socket.ping();
        idle.send({ type: 'heartbeat' });
      }
    }, DEADLINE_MS / 8);
    try {
      expect(await idle.closure(DEADLINE_MS * 10)).toEqual({
        code: 1008,
        reason: 'register_timeout',
      });
    } finally {
      clearInterval(chatter);
    }
  });

  it('leaves a registered socket open past the deadline', async () => {
    const created = await createPairing(relay, {
      initiator: 'desktop',
      metadata: { userId: ACCOUNT },
    });
    expect(created.status).toBe(200);
    const desktop = await RelayClient.connect(relay.ws);
    try {
      desktop.send({
        type: 'register',
        code: created.json['code'],
        role: 'desktop',
        pairToken: (created.json['pairTokens'] as { desktop: string }).desktop,
      });
      await desktop.frame('registered');
      await new Promise((r) => setTimeout(r, DEADLINE_MS * 3));
      expect(desktop.closed).toBeNull();
    } finally {
      desktop.close();
    }
  });
});
