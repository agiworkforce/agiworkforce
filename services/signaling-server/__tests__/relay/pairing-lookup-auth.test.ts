import { beforeAll, describe, expect, it } from 'vitest';

import {
  FakeStore,
  INTERNAL_SECRET,
  createPairing,
  startInProcessRelay,
  type InProcessRelay,
} from './in-process.js';

const ACCOUNT = '5b0c1a7e-0000-4000-8000-0000000000aa';

const store = new FakeStore();
let relay: InProcessRelay;
let code: string;

beforeAll(async () => {
  relay = await startInProcessRelay(store, { SIGNALING_PUBLIC_PAIRING_LOOKUP: undefined });
  const created = await createPairing(relay, { metadata: { userId: ACCOUNT } });
  expect(created.status).toBe(200);
  code = String(created.json['code']);
});

describe('GET /pairings/:code by default (A-F103, A-F206)', () => {
  it('refuses a caller that presents no internal secret', async () => {
    const response = await fetch(`${relay.http}/pairings/${code}`);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'Unauthorized' });
  });

  it('refuses a wrong internal secret', async () => {
    const response = await fetch(`${relay.http}/pairings/${code}`, {
      headers: { authorization: 'Bearer not-the-secret' },
    });
    expect(response.status).toBe(401);
  });

  it('refuses a HEAD request without the secret', async () => {
    const response = await fetch(`${relay.http}/pairings/${code}`, { method: 'HEAD' });
    expect(response.status).toBe(401);
  });

  it('answers the internal caller', async () => {
    const response = await fetch(`${relay.http}/pairings/${code}`, {
      headers: { authorization: `Bearer ${INTERNAL_SECRET}` },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ code });
  });
});
