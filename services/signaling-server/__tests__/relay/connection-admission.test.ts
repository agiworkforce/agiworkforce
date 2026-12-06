import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';

import { MAX_CONNECTIONS_PER_IP } from '../../src/constants.js';
import {
  ALLOWED_ORIGIN,
  FakeStore,
  RAISED_LIMITS,
  startInProcessRelay,
  type InProcessRelay,
} from './in-process.js';

const RELAY_CAPACITY = MAX_CONNECTIONS_PER_IP + 4;

type Admission =
  { outcome: 'open'; socket: WebSocket } | { outcome: 'closed'; code: number; reason: string };

const store = new FakeStore();
let relay: InProcessRelay;
const held: WebSocket[] = [];

beforeAll(async () => {
  relay = await startInProcessRelay(store, {
    ...RAISED_LIMITS,
    TRUST_PROXY: 'true',
    WS_MAX_CONNECTIONS: String(RELAY_CAPACITY),
  });
});

afterEach(async () => {
  await Promise.all(held.splice(0).map(closeAndWait));
});

function closeAndWait(socket: WebSocket): Promise<void> {
  return new Promise((resolveClose) => {
    if (socket.readyState === WebSocket.CLOSED) return resolveClose();
    socket.once('close', () => resolveClose());
    socket.close();
  });
}

function admit(clientAddress: string, settleMs = 250): Promise<Admission> {
  return new Promise((resolveAdmission) => {
    const socket = new WebSocket(relay.ws, {
      headers: { origin: ALLOWED_ORIGIN, 'x-forwarded-for': clientAddress },
    });
    let settled = false;
    const finish = (admission: Admission) => {
      if (settled) return;
      settled = true;
      resolveAdmission(admission);
    };
    socket.on('error', () => undefined);
    socket.on('close', (code, reason) =>
      finish({ outcome: 'closed', code, reason: String(reason) }),
    );
    socket.on('open', () => {
      setTimeout(() => {
        if (socket.readyState !== WebSocket.OPEN) return;
        held.push(socket);
        finish({ outcome: 'open', socket });
      }, settleMs);
    });
  });
}

describe('WebSocket admission keys', () => {
  it('addresses in one IPv6 /56 share one per-client connection budget', async () => {
    for (let index = 1; index <= MAX_CONNECTIONS_PER_IP; index++) {
      const admission = await admit(`2001:db8:0:${index.toString(16)}::1`);
      expect(admission.outcome).toBe('open');
    }

    const sameNetwork = await admit('2001:db8:0:ab::7');
    expect(sameNetwork).toMatchObject({
      outcome: 'closed',
      code: 1008,
      reason: 'connection_limit_exceeded',
    });

    const otherNetwork = await admit('2001:db8:1::1');
    expect(otherNetwork.outcome).toBe('open');
  });
});

describe('the relay-wide connection limit', () => {
  it('refuses a socket retryably once the relay holds its limit, and admits after one leaves', async () => {
    for (let index = 1; index <= RELAY_CAPACITY; index++) {
      const admission = await admit(`198.51.100.${index}`);
      expect(admission.outcome).toBe('open');
    }

    const overflow = await admit('203.0.113.50');
    expect(overflow).toMatchObject({ outcome: 'closed', code: 1013, reason: 'try_again_later' });

    const leaving = held.pop();
    if (leaving) await closeAndWait(leaving);
    await new Promise((r) => setTimeout(r, 100));

    const after = await admit('203.0.113.51');
    expect(after.outcome).toBe('open');
  });
});
