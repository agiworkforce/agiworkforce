import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const h = vi.hoisted(() => ({
  query: vi.fn(),
  organizationId: null as string | null,
}));

type RateLimitModule = typeof import('@/lib/rate-limit');
type CsrfModule = typeof import('@/lib/csrf');
type LoggerModule = typeof import('@/lib/logger');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type RequestContextCacheModule = typeof import('@/lib/server/request-context-cache');

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: { query: (...args: unknown[]) => h.query(...args) },
    userId: 'user-1',
    organizationId: h.organizationId,
  })),
}));
vi.mock('@/lib/server/request-context-cache', async (importOriginal) => ({
  ...(await importOriginal<RequestContextCacheModule>()),
  invalidateActiveOrganizationCache: vi.fn(),
}));

import { GET, POST, filterCloudSafeSettings } from '../route';

const ORG = '11111111-1111-4111-8111-111111111111';
const OTHER_ORG = '22222222-2222-4222-8222-222222222222';

const SWITCHES = [
  'memory',
  'generateFromHistory',
  'allowToolAssistedGeneration',
  'searchPastChats',
  'includeSensitiveTopics',
];

const STORED = {
  capabilities: {
    memory: true,
    searchPastChats: true,
    generateFromHistory: false,
    includeSensitiveTopics: true,
    allowToolAssistedGeneration: true,
    cloudCodeExecution: true,
  },
  workspace_memory: { [OTHER_ORG]: { memory: true } },
  appearance: { theme: 'dark' },
};

function push(settings: Record<string, unknown>): Request {
  return new Request('http://localhost:3000/api/settings/sync', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ settings, baseVersion: '4' }),
  });
}

function pushed(): { sql: string; params: unknown[]; incoming: Record<string, unknown> } {
  const call = h.query.mock.calls[0] as [string, unknown[]];
  return {
    sql: call[0],
    params: call[1],
    incoming: JSON.parse(String(call[1][1])) as Record<string, unknown>,
  };
}

function pull(): Promise<Request> {
  return Promise.resolve(new Request('http://localhost:3000/api/settings/sync?since=0'));
}

beforeEach(() => {
  vi.clearAllMocks();
  h.organizationId = null;
  h.query.mockResolvedValue([{ server_version: '5' }]);
});

describe('settings sync never carries the memory switches, in either scope', () => {
  it.each([
    ['a workspace is active', ORG],
    ['no workspace is active', null],
  ])(
    'drops them from a push when %s, so the push cannot write consent anywhere',
    async (_name, org) => {
      h.organizationId = org;

      const res = await POST(
        push({
          capabilities: {
            memory: true,
            searchPastChats: true,
            generateFromHistory: true,
            allowToolAssistedGeneration: true,
            includeSensitiveTopics: true,
          },
          appearance: { theme: 'light' },
        }) as never,
      );

      expect(res.status).toBe(200);
      const { sql, params, incoming } = pushed();
      expect(incoming).toEqual({ appearance: { theme: 'light' } });
      expect(params).toHaveLength(3);
      expect(sql).not.toContain('workspace_memory');
    },
  );

  it('keeps the other capabilities a client sends with them', async () => {
    h.organizationId = ORG;

    await POST(push({ capabilities: { memory: false, cloudCodeExecution: false } }) as never);

    expect(pushed().incoming).toEqual({ capabilities: { cloudCodeExecution: false } });
  });

  it('lets an old desktop push for an unrelated change without moving consent after a workspace change', async () => {
    // The desktop pulled in workspace W and holds W's values. The member is no longer in W, so
    // this push resolves to the personal account. Nothing it carries may reach personal consent.
    h.organizationId = null;

    await POST(
      push({
        capabilities: { memory: false, allowToolAssistedGeneration: false },
        appearance: { theme: 'light' },
      }) as never,
    );

    const { incoming } = pushed();
    expect(incoming).toEqual({ appearance: { theme: 'light' } });
    expect(JSON.stringify(incoming)).not.toMatch(/memory|allowToolAssistedGeneration/);
  });

  it.each([
    ['a workspace is active', ORG],
    ['no workspace is active', null],
  ])('shows none of the five on a pull when %s', async (_name, org) => {
    h.organizationId = org;
    h.query.mockResolvedValue([{ settings: STORED, server_version: '9' }]);

    const body = await (await GET((await pull()) as never)).json();

    expect(body.settings.capabilities).toEqual({ cloudCodeExecution: true });
    for (const key of SWITCHES) expect(body.settings.capabilities).not.toHaveProperty(key);
    expect(body.settings).not.toHaveProperty('workspace_memory');
    expect(body.settings.appearance).toEqual({ theme: 'dark' });
  });

  it('leaves out an empty capabilities namespace once the switches are gone', async () => {
    h.query.mockResolvedValue([
      {
        settings: { capabilities: { memory: true }, chat: { compactMode: true } },
        server_version: '9',
      },
    ]);

    const body = await (await GET((await pull()) as never)).json();

    expect(body.settings).toEqual({ chat: { compactMode: true } });
  });
});

describe('filterCloudSafeSettings and the memory switches', () => {
  it('removes the five switches from capabilities and keeps what else is there', () => {
    const safe = filterCloudSafeSettings({
      capabilities: Object.fromEntries([...SWITCHES.map((key) => [key, true]), ['other', 1]]),
    });

    expect(safe).toEqual({ capabilities: { other: 1 } });
  });

  it('removes a switch whatever its value, so a malformed one is not read as consent', () => {
    expect(filterCloudSafeSettings({ capabilities: { memory: 'yes' } })).toEqual({});
  });

  it('keeps an empty capabilities object the client sent on its own', () => {
    expect(filterCloudSafeSettings({ capabilities: {} })).toEqual({ capabilities: {} });
  });
});
