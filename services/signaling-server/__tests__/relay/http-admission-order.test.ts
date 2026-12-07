import { beforeAll, describe, expect, it } from 'vitest';

import { clientKey } from '../../src/client-ip.js';
import { RATE_LIMIT_ADMIN } from '../../src/constants.js';
import {
  FakeStore,
  INTERNAL_SECRET,
  startInProcessRelay,
  type InProcessRelay,
} from './in-process.js';

const ADMIN_KEY = 'test-admin-api-key';
const MALFORMED = '{"role": "mobile",';

const store = new FakeStore();
let relay: InProcessRelay;

beforeAll(async () => {
  relay = await startInProcessRelay(store);
});

function post(path: string, body: string, headers: Record<string, string> = {}) {
  return fetch(`${relay.http}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body,
  });
}

describe('request bodies are parsed only after the credential', () => {
  it('a body from a caller without the secret is never parsed', async () => {
    for (const path of [
      '/pairings',
      '/pairings/ABCDEFGHJKLM/claim',
      '/devices/b0b50204-7477-43b7-a323-a0d026e23c88/revoke',
    ]) {
      const response = await post(path, MALFORMED);
      expect({ path, status: response.status }).toEqual({ path, status: 401 });
      expect(await response.json()).toEqual({ error: 'Unauthorized' });
    }
  });

  it('still refuses a malformed body from the internal caller as invalid JSON', async () => {
    const response = await post('/pairings', MALFORMED, {
      authorization: `Bearer ${INTERNAL_SECRET}`,
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: 'INVALID_JSON' });
  });

  it('never parses an admin body before the admin key is checked', async () => {
    const response = await post('/admin/blacklist', MALFORMED);
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: 'UNAUTHORIZED' });
  });
});

describe('admin limits key on the credential before the address', () => {
  it('a served admin key is not limited or locked out by anonymous requests from its address', async () => {
    const served = await fetch(`${relay.http}/admin/status`, {
      headers: { authorization: `Bearer ${ADMIN_KEY}` },
    });
    expect(served.status).toBe(200);

    const anonymous: number[] = [];
    for (let attempt = 0; attempt <= RATE_LIMIT_ADMIN; attempt++) {
      const response = await fetch(`${relay.http}/admin/status`, {
        headers: { authorization: 'Bearer wrong-key' },
      });
      anonymous.push(response.status);
    }
    expect(anonymous.at(-1)).toBe(429);

    const operator = await fetch(`${relay.http}/admin/status`, {
      headers: { authorization: `Bearer ${ADMIN_KEY}` },
    });
    expect(operator.status).toBe(200);
  });

  it('keys a manual blacklist entry the way connections are keyed', async () => {
    const admin = { authorization: `Bearer ${ADMIN_KEY}` };
    const refused = await post(
      '/admin/blacklist',
      JSON.stringify({ ip: 'not-an-ip', reason: 'test' }),
      admin,
    );
    expect(refused.status).toBe(400);

    const accepted = await post(
      '/admin/blacklist',
      JSON.stringify({ ip: '2001:db8:0:1::5', reason: 'test', durationMs: 1000 }),
      admin,
    );
    expect(accepted.status).toBe(200);
    expect(await accepted.json()).toMatchObject({ key: clientKey('2001:db8:0:9::1') });
  });
});
