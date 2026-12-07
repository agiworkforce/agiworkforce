import { beforeAll, describe, expect, it } from 'vitest';

import { MAX_AUTH_FAILURES_DEFAULT, RATE_LIMIT_ADMIN } from '../../src/constants.js';
import { FakeStore, startInProcessRelay, type InProcessRelay } from './in-process.js';

const ADMIN_KEY = 'test-admin-api-key';

const store = new FakeStore();
let relay: InProcessRelay;

beforeAll(async () => {
  relay = await startInProcessRelay(store);
});

async function adminStatus(key: string) {
  const response = await fetch(`${relay.http}/admin/status`, {
    headers: { authorization: `Bearer ${key}` },
  });
  return {
    status: response.status,
    body: (await response.json()) as Record<string, unknown>,
    remaining: response.headers.get('ratelimit-remaining'),
  };
}

function withoutRetry(body: Record<string, unknown>) {
  const { retryAfter: _retryAfter, ...rest } = body;
  return rest;
}

describe('a locked-out address that was never served', () => {
  it('learns nothing from presenting the valid key, before or after its limit is spent', async () => {
    for (let attempt = 0; attempt < MAX_AUTH_FAILURES_DEFAULT; attempt++) {
      expect((await adminStatus('wrong-key')).status).toBe(401);
    }

    const lockedWrong = await adminStatus('wrong-key');
    const lockedValid = await adminStatus(ADMIN_KEY);
    expect(lockedWrong.status).toBe(429);
    expect(lockedValid.status).toBe(429);
    expect(withoutRetry(lockedValid.body)).toEqual(withoutRetry(lockedWrong.body));
    expect(Number(lockedValid.remaining)).toBe(Number(lockedWrong.remaining) - 1);

    for (let attempt = MAX_AUTH_FAILURES_DEFAULT + 2; attempt < RATE_LIMIT_ADMIN; attempt++) {
      await adminStatus('wrong-key');
    }
    const spentWrong = await adminStatus('wrong-key');
    const spentValid = await adminStatus(ADMIN_KEY);
    expect(spentWrong.status).toBe(429);
    expect(spentValid).toEqual({ ...spentWrong, body: spentValid.body });
    expect(withoutRetry(spentValid.body)).toEqual(withoutRetry(spentWrong.body));
  });
});
