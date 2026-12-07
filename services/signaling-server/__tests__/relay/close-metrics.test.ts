import { beforeAll, describe, expect, it } from 'vitest';

import { connectionManager } from '../../src/connection-manager.js';
import { metrics } from '../../src/metrics.js';
import { FakeStore, RelayClient, startInProcessRelay, type InProcessRelay } from './in-process.js';

const store = new FakeStore();
let relay: InProcessRelay;

beforeAll(async () => {
  relay = await startInProcessRelay(store);
});

async function disconnections(atLeast: number): Promise<number> {
  const deadline = Date.now() + 3_000;
  for (;;) {
    const seen = metrics.toJSON().messages['disconnection'] ?? 0;
    if (seen >= atLeast || Date.now() > deadline) return seen;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

describe('connection close metrics', () => {
  it('counts a normal close as a disconnection and not as an error', async () => {
    const before = metrics.toJSON();
    const baseline = before.messages['disconnection'] ?? 0;
    const normalBefore = before.errors['ws_close_1000'] ?? 0;
    const client = await RelayClient.connect(relay.ws);
    client.socket.close(1000, 'done');
    await client.closure();
    expect(await disconnections(baseline + 1)).toBe(baseline + 1);
    expect(metrics.toJSON().errors['ws_close_1000'] ?? 0).toBe(normalBefore);
    expect(metrics.toPrometheusFormat()).not.toContain(
      'signaling_errors_total{type="ws_close_1000"}',
    );
  });

  it('still counts an abnormal close as an error', async () => {
    const before = metrics.toJSON();
    const baseline = before.messages['disconnection'] ?? 0;
    const abnormalBefore = before.errors['ws_close_1001'] ?? 0;
    const client = await RelayClient.connect(relay.ws);
    client.socket.close(1001, 'client_failure');
    await client.closure();
    expect(await disconnections(baseline + 1)).toBe(baseline + 1);
    expect(metrics.toJSON().errors['ws_close_1001']).toBe(abnormalBefore + 1);
  });

  it('counts a close code outside the registry in one shared bucket', async () => {
    const before = metrics.toJSON();
    const baseline = before.messages['disconnection'] ?? 0;
    const otherBefore = before.errors['ws_close_other'] ?? 0;
    const client = await RelayClient.connect(relay.ws);
    client.socket.close(4001, 'client_failure');
    await client.closure();
    expect(await disconnections(baseline + 1)).toBe(baseline + 1);
    expect(metrics.toJSON().errors['ws_close_other']).toBe(otherBefore + 1);
    expect(metrics.toJSON().errors['ws_close_4001']).toBeUndefined();
  });

  it('a thousand distinct close reasons add no keys', async () => {
    const closeKeys = () => ({
      reasons: connectionManager.getStats().closeReasons.size,
      metrics: Object.keys(metrics.toJSON().errors).filter((key) => key.startsWith('ws_close_'))
        .length,
    });
    const baseline = metrics.toJSON().messages['disconnection'] ?? 0;
    const warm = await RelayClient.connect(relay.ws);
    warm.socket.close(3000, 'warm');
    await warm.closure();
    await disconnections(baseline + 1);
    const before = closeKeys();

    const total = 1000;
    const batch = 4;
    for (let start = 0; start < total; start += batch) {
      await Promise.all(
        Array.from({ length: Math.min(batch, total - start) }, async (_, offset) => {
          const index = start + offset;
          const client = await RelayClient.connect(relay.ws);
          client.socket.close(3000 + (index % 2000), `reason-${index}-${'x'.repeat(index % 90)}`);
          await client.closure();
        }),
      );
    }
    expect(await disconnections(baseline + 1 + total)).toBe(baseline + 1 + total);

    expect(closeKeys()).toEqual(before);
    const reasons = [...connectionManager.getStats().closeReasons.keys()];
    expect(reasons.some((reason) => reason.startsWith('reason-'))).toBe(false);
  }, 60_000);
});
