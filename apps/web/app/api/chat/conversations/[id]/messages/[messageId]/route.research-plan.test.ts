import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { managedCloudMessagePath } from '@agiworkforce/cloud-contracts';

const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111';
const MESSAGE_ID = '22222222-2222-4222-8222-222222222222';
const CANCELLED = { phase: 'interrupted' };

const mocks = vi.hoisted(() => ({
  query: vi.fn<(sql: string, params?: unknown[]) => Promise<unknown[]>>(),
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: { query: mocks.query },
    userId: 'user-1',
    organizationId: null,
  })),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));

import { PATCH } from './route';

async function cancel(rows: { cancelled: unknown[]; standing: unknown[] }) {
  mocks.query.mockImplementation(async (sql) => {
    if (/^update web_messages/.test(sql)) return rows.cancelled;
    return /from web_conversations/.test(sql) ? [{ id: CONVERSATION_ID }] : rows.standing;
  });
  const response = await PATCH(
    new NextRequest(
      new URL(managedCloudMessagePath(CONVERSATION_ID, MESSAGE_ID), 'http://localhost'),
      { method: 'PATCH', body: JSON.stringify({ researchPlan: { decision: 'cancel' } }) },
    ),
    { params: Promise.resolve({ id: CONVERSATION_ID, messageId: MESSAGE_ID }) },
  );
  return { status: response.status, body: await response.json() };
}

type RlsDbModule = typeof import('@/lib/server/rls-db');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');

describe('cancelling a research plan', () => {
  beforeEach(() => mocks.query.mockReset());

  it('returns the plan as it stands, also when another tab cancelled it first', async () => {
    expect(await cancel({ cancelled: [{ research: CANCELLED }], standing: [] })).toEqual({
      status: 200,
      body: { research: CANCELLED },
    });
    expect(
      await cancel({ cancelled: [], standing: [{ research: CANCELLED, cancelled: true }] }),
    ).toEqual({ status: 200, body: { research: CANCELLED } });
  });

  it('says that it was started or replaced when no plan waits there any more', async () => {
    const { status, body } = await cancel({
      cancelled: [],
      standing: [{ research: { phase: 'complete' }, cancelled: false }],
    });
    expect(status).toBe(409);
    expect(JSON.stringify(body)).toContain('already started or replaced');
  });
});
