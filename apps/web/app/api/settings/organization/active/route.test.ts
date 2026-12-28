import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { createMemoryKeyValueStore, type KeyValueStore } from '@agiworkforce/key-value';

type KeyValueModule = typeof import('@/lib/server/key-value');

vi.mock('server-only', () => ({}));

const { mockQuery, mockExecute, mockTransaction } = vi.hoisted(() => ({
  mockQuery: vi.fn(),
  mockExecute: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({
    db: { transaction: mockTransaction },
    userId: 'user-1',
    organizationId: null,
  })),
}));

const cache = vi.hoisted(() => ({ store: null as KeyValueStore | null }));
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<KeyValueModule>()),
  getKeyValueStore: () => cache.store,
}));

import { resolveActiveOrganizationId } from '@/lib/services/active-workspace-service';

import { PUT } from './route';

const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';

function request(organizationId: unknown) {
  return new Request('http://localhost:3000/api/settings/organization/active', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ organizationId }),
  }) as never;
}

describe('PUT /api/settings/organization/active', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cache.store = createMemoryKeyValueStore();
    mockTransaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({ query: mockQuery, execute: mockExecute }),
    );
  });

  it('persists an exact membership-owned organization selection', async () => {
    mockQuery
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ organization_id: ORGANIZATION_ID }]);

    const response = await PUT(request(ORGANIZATION_ID));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      activeOrganizationId: ORGANIZATION_ID,
      scope: 'organization',
    });
    expect(mockExecute).toHaveBeenCalledWith(
      expect.stringContaining('insert into public.user_settings'),
      ['user-1', ORGANIZATION_ID],
    );
  });

  const SELECTED = [{ organization_id: ORGANIZATION_ID }];
  const page = (query: () => Promise<unknown[]>) =>
    resolveActiveOrganizationId({ query } as unknown as DatabaseAdapter, 'user-1');

  it('reaches the next page although an older page read the choice before it', async () => {
    let answerOldPage: (rows: unknown[]) => void = () => undefined;
    const oldPage = page(() => new Promise((resolve) => (answerOldPage = resolve)));
    await vi.waitFor(() => expect(answerOldPage.length).toBe(1));
    mockQuery.mockResolvedValueOnce([]).mockResolvedValueOnce(SELECTED);

    expect((await PUT(request(ORGANIZATION_ID))).status).toBe(200);
    answerOldPage([]);

    await expect(oldPage).resolves.toBeNull();
    await expect(page(async () => SELECTED)).resolves.toBe(ORGANIZATION_ID);
  });

  it('is put in the cache once it is committed, and has arrived when the answer goes out', async () => {
    const store = cache.store!;
    const set = vi.spyOn(store, 'set');
    let committed = false;
    mockQuery.mockResolvedValueOnce([]).mockResolvedValueOnce(SELECTED);
    mockTransaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => {
      const result = await callback({ query: mockQuery, execute: mockExecute });
      expect(set).not.toHaveBeenCalled();
      committed = true;
      return result;
    });
    let arrived = false;
    set.mockImplementation(async () => {
      expect(committed).toBe(true);
      await new Promise((resolve) => setTimeout(resolve, 5));
      arrived = true;
      return true;
    });

    await PUT(request(ORGANIZATION_ID));

    expect(arrived).toBe(true);
  });

  it('rejects a selection outside the authenticated account memberships', async () => {
    mockQuery.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    const response = await PUT(request(ORGANIZATION_ID));

    expect(response.status).toBe(403);
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('switches to Personal without requiring an organization membership', async () => {
    mockQuery.mockResolvedValueOnce([]);

    const response = await PUT(request(null));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      activeOrganizationId: null,
      scope: 'personal',
    });
    expect(mockExecute).toHaveBeenCalledWith(expect.any(String), ['user-1', 'personal']);
  });

  it('rejects malformed workspace identifiers before opening a transaction', async () => {
    const response = await PUT(request('not-a-workspace-id'));

    expect(response.status).toBe(400);
    expect(mockTransaction).not.toHaveBeenCalled();
  });
});
