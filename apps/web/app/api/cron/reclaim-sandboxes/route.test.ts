import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createMemoryKeyValueStore } from '@agiworkforce/key-value';

type CronAuthModule = typeof import('@/lib/server/cron-auth');
type KeyValueModule = typeof import('@/lib/server/key-value');
type LoggerModule = typeof import('@/lib/logger');
type GateModule = typeof import('@/lib/e2b/gate');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
const mocks = vi.hoisted(() => ({
  verifyCronRequest: vi.fn(),
  getNeonDb: vi.fn(),
  getKeyValueStore: vi.fn(),
  kill: vi.fn(),
  listed: [] as unknown[],
}));
vi.mock('@/lib/server/cron-auth', async (importOriginal) => ({
  ...(await importOriginal<CronAuthModule>()),
  verifyCronRequest: mocks.verifyCronRequest,
}));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: mocks.getNeonDb,
  getStripeWebhookDb: mocks.getNeonDb,
}));
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<KeyValueModule>()),
  getKeyValueStore: mocks.getKeyValueStore,
}));
vi.mock('@/lib/e2b/gate', async (importOriginal) => ({
  ...(await importOriginal<GateModule>()),
  e2bExecutionEnabled: () => true,
}));
vi.mock('@e2b/code-interpreter', () => ({
  Sandbox: {
    kill: mocks.kill,
    list: () => {
      let served = false;
      return {
        get hasNext() {
          return !served;
        },
        nextItems: async () => {
          served = true;
          return mocks.listed;
        },
      };
    },
  },
}));

import { saveE2BSession } from '@/lib/e2b/session-store';
import { GET } from './route';

const SCOPE = { tenantId: 'managed-cloud', userId: 'user-1', conversationId: 'chat-1' };
const request = () => new NextRequest('https://agiworkforce.test/api/cron/reclaim-sandboxes');

beforeEach(() => {
  vi.clearAllMocks();
  mocks.verifyCronRequest.mockReturnValue(true);
  mocks.getNeonDb.mockImplementation(() => {
    throw new Error('the sweep asked for the database');
  });
  mocks.getKeyValueStore.mockReturnValue(createMemoryKeyValueStore());
  mocks.listed = [];
});

describe('GET /api/cron/reclaim-sandboxes', () => {
  it('refuses a caller without the cron secret', async () => {
    mocks.verifyCronRequest.mockReturnValue(false);
    expect((await GET(request())).status).toBe(401);
  });

  it('leaves the database asleep when no sandbox is running', async () => {
    const response = await GET(request());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ inspected: 0, control: { failed: 0 } });
    expect(mocks.getNeonDb).not.toHaveBeenCalled();
  });

  it('leaves the database asleep when every sandbox may stay', async () => {
    await saveE2BSession(SCOPE, { sandboxId: 'sbx-1', contexts: {} });
    mocks.listed = [
      {
        sandboxId: 'sbx-1',
        startedAt: new Date(),
        metadata: { userId: 'user-1', conversationId: 'chat-1' },
        state: 'running',
      },
    ];

    const response = await GET(request());

    await expect(response.json()).resolves.toMatchObject({ inspected: 1, retained: 1 });
    expect(mocks.kill).not.toHaveBeenCalled();
    expect(mocks.getNeonDb).not.toHaveBeenCalled();
  });
});
