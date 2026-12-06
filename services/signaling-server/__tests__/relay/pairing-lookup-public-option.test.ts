import { beforeAll, describe, expect, it } from 'vitest';

import {
  FakeStore,
  createPairing,
  startInProcessRelay,
  type InProcessRelay,
} from './in-process.js';

const ACCOUNT = '5b0c1a7e-0000-4000-8000-0000000000aa';

const store = new FakeStore();
let relay: InProcessRelay;

beforeAll(async () => {
  relay = await startInProcessRelay(store, { SIGNALING_PUBLIC_PAIRING_LOOKUP: 'true' });
});

describe('GET /pairings/:code with SIGNALING_PUBLIC_PAIRING_LOOKUP=true', () => {
  it('serves a caller without the internal secret', async () => {
    const created = await createPairing(relay, { metadata: { userId: ACCOUNT } });
    const code = String(created.json['code']);

    const response = await fetch(`${relay.http}/pairings/${code}`);

    expect(response.status).toBe(200);
  });
});
