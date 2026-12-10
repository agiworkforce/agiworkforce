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

import { GET, POST } from '../route';
import {
  routeSyncedMemorySwitches,
  withWorkspaceMemorySwitches,
} from '@/lib/services/workspace-memory-switches';

const ORG = '11111111-1111-4111-8111-111111111111';
const OTHER_ORG = '22222222-2222-4222-8222-222222222222';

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

function pushedParams(): { incoming: Record<string, unknown>; switches: unknown; org: unknown } {
  const params = h.query.mock.calls[0]?.[1] as unknown[];
  return {
    incoming: JSON.parse(String(params[1])) as Record<string, unknown>,
    switches: JSON.parse(String(params[3])),
    org: params[4],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.organizationId = null;
  h.query.mockResolvedValue([{ server_version: '5' }]);
});

describe('settings sync follows the workspace rule for the memory switches', () => {
  it('sends a push made in a workspace to that workspace and keeps it out of the personal account', async () => {
    h.organizationId = ORG;

    const res = await POST(
      push({
        capabilities: { memory: true, searchPastChats: true, generateFromHistory: true },
        appearance: { theme: 'light' },
      }) as never,
    );

    expect(res.status).toBe(200);
    const { incoming, switches, org } = pushedParams();
    expect(switches).toEqual({ memory: true, searchPastChats: true, generateFromHistory: true });
    expect(org).toBe(ORG);
    expect(incoming).toEqual({ appearance: { theme: 'light' } });
  });

  it('keeps the other capabilities a client sends with them', async () => {
    h.organizationId = ORG;

    await POST(push({ capabilities: { memory: false, cloudCodeExecution: false } }) as never);

    const { incoming, switches } = pushedParams();
    expect(switches).toEqual({ memory: false });
    expect(incoming).toEqual({ capabilities: { cloudCodeExecution: false } });
  });

  it('writes the personal account as before when no workspace is active', async () => {
    const res = await POST(
      push({ capabilities: { memory: true, searchPastChats: true } }) as never,
    );

    expect(res.status).toBe(200);
    const { incoming, switches, org } = pushedParams();
    expect(incoming).toEqual({ capabilities: { memory: true, searchPastChats: true } });
    expect(switches).toEqual({});
    expect(org).toBeNull();
  });

  it('merges the workspace record inside the one statement, beside the other workspaces', async () => {
    h.organizationId = ORG;

    await POST(push({ capabilities: { memory: true } }) as never);

    const sql = String(h.query.mock.calls[0]?.[0]);
    expect(sql).toContain("jsonb_build_object(\n                     'workspace_memory'");
    expect(sql).toMatch(/user_settings\.settings -> 'workspace_memory' -> \$5::text/);
    expect(sql).toMatch(/user_settings\.server_version = \$3::bigint/);
  });

  it('shows a workspace its own switches on a pull, all five, never the personal ones', async () => {
    h.organizationId = ORG;
    h.query.mockResolvedValue([{ settings: STORED, server_version: '9' }]);

    const body = await (
      await GET(new Request('http://localhost:3000/api/settings/sync?since=0') as never)
    ).json();

    expect(body.settings.capabilities).toEqual({
      cloudCodeExecution: true,
      memory: false,
      generateFromHistory: true,
      allowToolAssistedGeneration: false,
      searchPastChats: false,
      includeSensitiveTopics: false,
    });
    expect(body.settings).not.toHaveProperty('workspace_memory');
    expect(body.settings.appearance).toEqual({ theme: 'dark' });
  });

  it('shows what the member turned on in that workspace on a pull', async () => {
    h.organizationId = OTHER_ORG;
    h.query.mockResolvedValue([{ settings: STORED, server_version: '9' }]);

    const body = await (
      await GET(new Request('http://localhost:3000/api/settings/sync?since=0') as never)
    ).json();

    expect(body.settings.capabilities).toMatchObject({ memory: true, searchPastChats: false });
  });

  it('shows the personal switches on a pull when no workspace is active', async () => {
    h.query.mockResolvedValue([{ settings: STORED, server_version: '9' }]);

    const body = await (
      await GET(new Request('http://localhost:3000/api/settings/sync?since=0') as never)
    ).json();

    expect(body.settings.capabilities).toMatchObject({
      memory: true,
      searchPastChats: true,
      generateFromHistory: false,
    });
  });
});

describe('the memory switch helpers', () => {
  it('emit all five switches with the values the server applies for an unset workspace', () => {
    const view = withWorkspaceMemorySwitches(STORED, ORG).capabilities as Record<string, unknown>;

    expect(view).toMatchObject({
      memory: false,
      generateFromHistory: true,
      allowToolAssistedGeneration: false,
      searchPastChats: false,
      includeSensitiveTopics: false,
    });
  });

  it('leave a personal account untouched', () => {
    expect(withWorkspaceMemorySwitches(STORED, null)).toBe(STORED);
    expect(routeSyncedMemorySwitches({ capabilities: { memory: true } }, null)).toEqual({
      safeIncoming: { capabilities: { memory: true } },
      workspaceMemorySwitches: {},
    });
  });

  it('drop an empty capabilities object once the switches are routed away', () => {
    expect(
      routeSyncedMemorySwitches(
        { capabilities: { memory: true }, chat: { autoListen: true } },
        ORG,
      ),
    ).toEqual({
      safeIncoming: { chat: { autoListen: true } },
      workspaceMemorySwitches: { memory: true },
    });
  });

  it('ignore a switch that is not a boolean rather than reading it as consent', () => {
    expect(routeSyncedMemorySwitches({ capabilities: { memory: 'yes' } }, ORG)).toEqual({
      safeIncoming: {},
      workspaceMemorySwitches: {},
    });
  });
});
