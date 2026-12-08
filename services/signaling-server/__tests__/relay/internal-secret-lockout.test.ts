import { beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';

import { MAX_AUTH_FAILURES_DEFAULT, RATE_LIMIT_PAIRING_CREATE } from '../../src/constants.js';
import {
  FakeStore,
  INTERNAL_SECRET,
  RAISED_LIMITS,
  startInProcessRelay,
  type InProcessRelay,
} from './in-process.js';

const store = new FakeStore();
let relay: InProcessRelay;

beforeAll(async () => {
  relay = await startInProcessRelay(store, { ...RAISED_LIMITS, TRUST_PROXY: 'true' });
});

async function createFrom(address: string, bearer: string | null, account: string) {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'x-forwarded-for': address,
  };
  if (bearer !== null) headers['authorization'] = `Bearer ${bearer}`;
  const response = await fetch(`${relay.http}/pairings`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ metadata: { userId: account } }),
  });
  const body = (await response.json()) as Record<string, unknown>;
  const { retryAfter: _retryAfter, code: _code, expiresAt: _expiresAt, ...stable } = body;
  return {
    status: response.status,
    body: stable,
    remaining: response.headers.get('ratelimit-remaining'),
  };
}

async function lockOut(address: string) {
  for (let attempt = 0; attempt < MAX_AUTH_FAILURES_DEFAULT; attempt++) {
    expect((await createFrom(address, 'wrong-secret', 'lock-account')).status).toBe(401);
  }
}

describe('the internal secret on a locked-out address', () => {
  it('a locked address still serves the correct secret and refuses wrong guesses', async () => {
    const address = '198.51.100.20';
    await lockOut(address);

    for (let round = 0; round < 3; round++) {
      const wrong = await createFrom(address, 'wrong-secret', 'guess-account');
      expect(wrong.status).toBe(429);
      expect(wrong.body).toMatchObject({ error: 'TOO_MANY_AUTH_FAILURES' });
      expect((await createFrom(address, INTERNAL_SECRET, `served-${round}`)).status).toBe(200);
    }
  });

  it('keeps serving the correct secret with its per-account limits while guesses lock the address', async () => {
    const address = '198.51.100.10';
    expect((await createFrom(address, INTERNAL_SECRET, 'served-account-a')).status).toBe(200);
    await lockOut(address);
    expect((await createFrom(address, 'wrong-secret', 'served-account-a')).status).toBe(429);

    const statuses: number[] = [];
    for (let attempt = 0; attempt <= RATE_LIMIT_PAIRING_CREATE; attempt++) {
      statuses.push((await createFrom(address, INTERNAL_SECRET, 'served-account-b')).status);
    }
    expect(statuses.slice(0, RATE_LIMIT_PAIRING_CREATE).every((status) => status === 200)).toBe(
      true,
    );
    expect(statuses[RATE_LIMIT_PAIRING_CREATE]).toBe(429);
    expect((await createFrom(address, INTERNAL_SECRET, 'served-account-c')).status).toBe(200);
  });

  it('never counts a request without a bearer as a guess', async () => {
    const address = '198.51.100.30';
    for (let attempt = 0; attempt < MAX_AUTH_FAILURES_DEFAULT; attempt++) {
      expect((await createFrom(address, null, 'anonymous-account')).status).toBe(401);
    }
    expect((await createFrom(address, INTERNAL_SECRET, 'first-use-account')).status).toBe(200);
  });

  it('counts wrong secrets on the pairing lookup in the same lockout, and serves the right one', async () => {
    const address = '198.51.100.40';
    const lookup = (bearer: string) =>
      fetch(`${relay.http}/pairings/ABCDEFGHJKLM`, {
        headers: { authorization: `Bearer ${bearer}`, 'x-forwarded-for': address },
      });
    for (let attempt = 0; attempt < MAX_AUTH_FAILURES_DEFAULT; attempt++) {
      expect((await lookup('wrong-secret')).status).toBe(401);
    }
    const locked = await lookup('wrong-secret');
    expect(locked.status).toBe(429);
    expect(await locked.json()).toMatchObject({ error: 'TOO_MANY_AUTH_FAILURES' });
    expect((await lookup(INTERNAL_SECRET)).status).toBe(404);
    expect((await createFrom(address, 'wrong-secret', 'lookup-account')).status).toBe(429);
  });

  it('counts wrong secrets on a no-Origin WebSocket in the same lockout, and admits the right one', async () => {
    const address = '198.51.100.50';
    const handshake = (secret: string) =>
      new Promise<{ outcome: 'open' } | { outcome: 'closed'; code: number; reason: string }>(
        (resolveHandshake) => {
          const socket = new WebSocket(relay.ws, {
            headers: { 'x-signaling-internal-secret': secret, 'x-forwarded-for': address },
          });
          socket.on('error', () => undefined);
          socket.on('close', (code, reason) =>
            resolveHandshake({ outcome: 'closed', code, reason: String(reason) }),
          );
          socket.on('open', () => {
            setTimeout(() => {
              if (socket.readyState !== WebSocket.OPEN) return;
              socket.terminate();
              resolveHandshake({ outcome: 'open' });
            }, 250);
          });
        },
      );
    for (let attempt = 0; attempt < MAX_AUTH_FAILURES_DEFAULT; attempt++) {
      expect(await handshake('wrong-secret')).toEqual({
        outcome: 'closed',
        code: 1008,
        reason: 'origin_required',
      });
    }
    expect(await handshake('wrong-secret')).toEqual({
      outcome: 'closed',
      code: 1008,
      reason: 'too_many_auth_failures',
    });
    expect(await handshake(INTERNAL_SECRET)).toEqual({ outcome: 'open' });
    expect((await createFrom(address, 'wrong-secret', 'socket-account')).status).toBe(429);
  });
});
