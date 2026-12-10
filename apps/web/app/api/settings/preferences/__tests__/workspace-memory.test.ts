import { beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('@/lib/services/active-workspace-service');
type ScanModule1 = typeof import('@/lib/server/rls-db');
type ScanModule2 = typeof import('@/lib/rate-limit');
type ScanModule3 = typeof import('@/lib/csrf');
type ScanModule4 = typeof import('@/lib/logger');
type ScanModule5 = typeof import('@/lib/server/request-context-cache');

vi.mock('server-only', () => ({}));

const h = vi.hoisted(() => ({
  getUserScopedDb: vi.fn(),
  query: vi.fn(),
  txQuery: vi.fn(),
  resolveActiveOrganizationId: vi.fn(),
  stored: { settings: {} as Record<string, unknown>, version: 'v1' },
}));

vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  getUserScopedDb: h.getUserScopedDb,
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/services/active-workspace-service', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return { ...actual, resolveActiveOrganizationId: h.resolveActiveOrganizationId };
});
vi.mock('@/lib/server/request-context-cache', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  invalidateActiveOrganizationCache: vi.fn(),
  getCachedActiveOrganizationId: vi.fn(),
  setCachedActiveOrganizationId: vi.fn(),
}));

import { NextRequest } from 'next/server';
import { GET, PUT } from '../route';

const ORG = '11111111-1111-4111-8111-111111111111';
const OTHER_ORG = '22222222-2222-4222-8222-222222222222';

function putRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/settings/preferences', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function getRequest(query = ''): NextRequest {
  return new NextRequest(`http://localhost:3000/api/settings/preferences${query}`);
}

function writtenSettings(): Record<string, unknown> {
  const update = h.txQuery.mock.calls.find(([sql]) =>
    String(sql).includes('update public.user_settings'),
  );
  return JSON.parse(String((update?.[1] as unknown[])[1])) as Record<string, unknown>;
}

beforeEach(() => {
  vi.clearAllMocks();
  h.stored = {
    settings: {
      capabilities: { memory: true, searchPastChats: true, artifacts: true },
      general: { preferredName: 'Sid' },
    },
    version: 'v1',
  };
  h.query.mockImplementation(async (sql: string) => {
    if (sql.includes('organization_admin_policies')) {
      return [
        { allow_memory: null, allow_connector_context: null, allow_web_result_context: null },
      ];
    }
    if (sql.includes('from public.user_settings')) return [h.stored];
    throw new Error(`Unexpected query: ${sql}`);
  });
  h.txQuery.mockImplementation(async (sql: string, params: unknown[]) => {
    if (sql.includes('for update')) return [h.stored];
    if (sql.includes('update public.user_settings')) {
      return [
        { settings: { ...h.stored.settings, ...JSON.parse(String(params[1])) }, version: 'v2' },
      ];
    }
    throw new Error(`Unexpected transaction query: ${sql}`);
  });
  h.getUserScopedDb.mockResolvedValue({
    db: {
      query: h.query,
      transaction: async (callback: (tx: { query: typeof h.txQuery }) => Promise<unknown>) =>
        callback({ query: h.txQuery }),
    },
    userId: 'user-1',
  });
  h.resolveActiveOrganizationId.mockResolvedValue(null);
});

describe('the memory switches in a workspace', () => {
  it('start off for a member who turned memory on in a personal account', async () => {
    h.resolveActiveOrganizationId.mockResolvedValue(ORG);

    const body = await (await GET(getRequest('?namespace=capabilities'))).json();

    expect(body.settings).toEqual({
      artifacts: true,
      memory: false,
      generateFromHistory: true,
      allowToolAssistedGeneration: false,
      searchPastChats: false,
      includeSensitiveTopics: false,
    });
  });

  it('show the same off state in the whole snapshot', async () => {
    h.resolveActiveOrganizationId.mockResolvedValue(ORG);

    const body = await (await GET(getRequest())).json();

    expect(body.settings.capabilities).toMatchObject({ memory: false, artifacts: true });
  });

  it('are the personal ones in a personal account', async () => {
    const body = await (await GET(getRequest('?namespace=capabilities'))).json();

    expect(body.settings).toMatchObject({ memory: true, searchPastChats: true });
  });

  it('show a personal account all five with the values the server applies, whatever it never stored', async () => {
    h.stored.settings['capabilities'] = { artifacts: true };

    const body = await (await GET(getRequest('?namespace=capabilities'))).json();

    // A key missing here would leave a client showing the value it got in the workspace it
    // came from, while personal chats run with every switch off.
    expect(body.settings).toEqual({
      artifacts: true,
      memory: false,
      generateFromHistory: true,
      allowToolAssistedGeneration: false,
      searchPastChats: false,
      includeSensitiveTopics: false,
    });
  });

  it('leave the settings of another namespace as stored when a write does not touch capabilities', async () => {
    const response = await PUT(putRequest({ namespace: 'general', patch: { preferredName: 'S' } }));

    const body = await response.json();
    expect(body.settings.capabilities).toEqual({
      memory: true,
      searchPastChats: true,
      artifacts: true,
    });
  });

  it('show what the member turned on in that workspace, and nothing from another one', async () => {
    h.stored.settings['workspace_memory'] = {
      [ORG]: { memory: true, generateFromHistory: false },
      [OTHER_ORG]: { memory: true, searchPastChats: true },
    };
    h.resolveActiveOrganizationId.mockResolvedValue(ORG);

    const body = await (await GET(getRequest('?namespace=capabilities'))).json();

    expect(body.settings).toMatchObject({
      memory: true,
      generateFromHistory: false,
      searchPastChats: false,
    });
  });

  it('are saved for that workspace and leave the personal consent as it was', async () => {
    h.resolveActiveOrganizationId.mockResolvedValue(ORG);

    const response = await PUT(
      putRequest({ namespace: 'capabilities', patch: { memory: true, artifacts: false } }),
    );

    expect(response.status).toBe(200);
    const written = writtenSettings();
    expect(written['workspace_memory']).toEqual({ [ORG]: { memory: true } });
    expect(written['capabilities']).toEqual({
      memory: true,
      searchPastChats: true,
      artifacts: false,
    });
  });

  it('merge into what the member already chose in that workspace and in others', async () => {
    h.stored.settings['workspace_memory'] = {
      [ORG]: { memory: true },
      [OTHER_ORG]: { memory: true },
    };
    h.resolveActiveOrganizationId.mockResolvedValue(ORG);

    await PUT(putRequest({ namespace: 'capabilities', patch: { searchPastChats: true } }));

    expect(writtenSettings()['workspace_memory']).toEqual({
      [ORG]: { memory: true, searchPastChats: true },
      [OTHER_ORG]: { memory: true },
    });
  });

  it('never let a personal-account write carry into a workspace record', async () => {
    await PUT(putRequest({ namespace: 'capabilities', patch: { memory: false } }));

    const written = writtenSettings();
    expect(written['capabilities']).toMatchObject({ memory: false });
    expect(written).not.toHaveProperty('workspace_memory');
  });

  it('leave the personal switches alone when a workspace write has none', async () => {
    h.resolveActiveOrganizationId.mockResolvedValue(ORG);

    await PUT(putRequest({ namespace: 'capabilities', patch: { artifacts: false } }));

    const written = writtenSettings();
    expect(written).not.toHaveProperty('workspace_memory');
    expect(written['capabilities']).toMatchObject({ memory: true, artifacts: false });
  });

  it('cannot be written through the generic namespace route', async () => {
    const response = await PUT(
      putRequest({ namespace: 'workspace_memory', value: { [ORG]: { memory: true } } }),
    );

    expect(response.status).toBe(400);
    expect(h.txQuery).not.toHaveBeenCalled();
  });
});
