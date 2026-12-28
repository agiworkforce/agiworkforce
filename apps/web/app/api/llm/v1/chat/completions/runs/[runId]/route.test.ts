import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(() => null),
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({ db: {}, userId: 'user-1' })),
}));
vi.mock('@/lib/managed-turn-slots', async (importOriginal) => ({
  ...(await importOriginal<ManagedTurnSlotsModule>()),
  noteTurnRead: vi.fn(async () => undefined),
}));
vi.mock('@/lib/services/cloud-agent-run-service', async (importOriginal) => ({
  ...(await importOriginal<CloudAgentRunServiceModule>()),
  getCloudAgentRun: vi.fn(),
}));

import { noteTurnRead } from '@/lib/managed-turn-slots';
import { getCloudAgentRun } from '@/lib/services/cloud-agent-run-service';
import { GET } from './route';

type CloudAgentRunServiceModule = typeof import('@/lib/services/cloud-agent-run-service');
type ManagedTurnSlotsModule = typeof import('@/lib/managed-turn-slots');

const RUN_ID = '0190a000-0000-7000-8000-000000000001';

async function follow(state: string, events: unknown[]): Promise<void> {
  vi.mocked(getCloudAgentRun).mockResolvedValue({
    run: { id: RUN_ID, requestId: 'agi.chat.web.send.turn-1', state },
    events,
  } as never);
  const response = await GET(
    new NextRequest(`http://localhost/api/llm/v1/chat/completions/runs/${RUN_ID}?after=4`),
    { params: Promise.resolve({ runId: RUN_ID }) },
  );
  expect(response.status).toBe(200);
}

type RateLimitModule = typeof import('@/lib/rate-limit');
type RlsDbModule = typeof import('@/lib/server/rls-db');

describe('a page that follows a run', () => {
  beforeEach(() => vi.mocked(noteTurnRead).mockClear());

  it('counts as its reader while the run is silent', async () => {
    await follow('running', []);
    expect(noteTurnRead).toHaveBeenCalledExactlyOnceWith('user-1', 'agi.chat.web.send.turn-1');
  });

  it('is not noted while the run writes, nor once it is over', async () => {
    await follow('running', [{ sequence: 5 }]);
    await follow('completed', []);
    expect(noteTurnRead).not.toHaveBeenCalled();
  });
});
