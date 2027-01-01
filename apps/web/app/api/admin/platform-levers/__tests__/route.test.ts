import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType0 = typeof import('@/lib/api-auth');
type ImportedModuleType1 = typeof import('@/lib/server/staff-access');
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  PINO_LEVELS: vi.fn(),
  loggerOptions: vi.fn(),
  resolveLogLevel: vi.fn(),
  shouldUsePrettyLogTransport: vi.fn(),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: vi.fn(async () => null),
}));

interface StoredDefinition {
  key: string;
  description: string;
  killSwitch: boolean;
  variants: string[];
  defaultVariant: string;
  rules: unknown[];
  expiresAt: null;
  archivedAt: null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

const state = vi.hoisted(() => ({
  definitions: new Map<string, StoredDefinition>(),
  audits: [] as Array<{ userId: string; detail: Record<string, unknown>; severity?: string }>,
  admin: true,
  security: [] as Array<{ userId: string; details: Record<string, unknown> }>,
}));

vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType0>()),
  getClerkAuthUser: vi.fn(),
  assertAccountActive: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/staff-access', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType1>()),
  resolveStaffContext: vi.fn(),
}));

vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  BLOCK_APPEAL_PATH: '/support',
  logRateLimitExceeded: vi.fn(async () => undefined),
  recordAuditEvent: vi.fn(
    async (event: {
      userId: string;
      eventType: string;
      detail: Record<string, unknown>;
      severity?: string;
    }) => {
      if (!event.eventType.startsWith('step_up_')) state.audits.push(event);
    },
  ),
  logSecurityEvent: vi.fn(async (event: { userId: string; details: Record<string, unknown> }) => {
    state.security.push(event);
  }),
}));

vi.mock('@/lib/server/audit-last-change', async (importOriginal) => ({
  ...(await importOriginal<AuditLastChangeModule>()),
  readLastAuditedChanges: vi.fn(async (_type: string, ids: readonly string[]) => {
    const changes = new Map();
    for (const id of ids) {
      const last = [...state.audits].reverse().find((a) => a.detail['resourceId'] === id);
      if (last) {
        changes.set(id, {
          actorId: last.userId,
          actorLabel: last.userId,
          at: '2026-11-30T00:00:00.000Z',
          status: last.detail['status'],
          before: last.detail['changesBefore'],
          after: last.detail['changesAfter'],
        });
      }
    }
    return changes;
  }),
}));

vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({}),
}));

const keyValue = vi.hoisted(() => ({ getKeyValueStore: vi.fn() }));
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<KeyValueModule>()),
  getKeyValueStore: keyValue.getKeyValueStore,
}));

vi.mock('@/lib/feature-flags/flag-store', async (importOriginal) => ({
  ...(await importOriginal<FlagStoreModule>()),
  getFlagDefinition: vi.fn(async (key: string) => state.definitions.get(key) ?? null),
  ensureFlagDefinition: vi.fn(async (input: StoredDefinition) => {
    const existing = state.definitions.get(input.key);
    if (existing) return existing;
    const created = {
      ...input,
      archivedAt: null,
      version: 1,
      createdAt: 'now',
      updatedAt: 'now',
    };
    state.definitions.set(input.key, created);
    return created;
  }),
  updateFlagDefinition: vi.fn(async (input: StoredDefinition, expectedVersion: number) => {
    const existing = state.definitions.get(input.key);
    if (!existing || existing.version !== expectedVersion) return null;
    const updated = { ...existing, ...input, version: existing.version + 1 };
    state.definitions.set(input.key, updated);
    return updated;
  }),
}));

import { createMemoryKeyValueStore } from '@agiworkforce/key-value';
import { getFlagDefinition } from '@/lib/feature-flags/flag-store';
import {
  CHECKOUT_LEVER,
  PRODUCT_IMPROVEMENT_LEVER,
  SOFT_DELETED_PURGE_LEVER,
  SOFT_DELETED_PURGE_PHRASE,
  SUPPORT_AGENT_LEVER,
  platformLeverOn,
  platformLeverShownOn,
} from '@/lib/feature-flags/platform-levers';
import {
  actAs,
  capabilityOf,
  expectCapabilityGate,
  stepUpHeaders,
  userIdOf,
  type ActorName,
} from '../../__tests__/staff-actors';
import { GET, POST } from '../route';

type RateLimitModule = typeof import('@/lib/rate-limit');
type CsrfModule = typeof import('@/lib/csrf');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type AuditLastChangeModule = typeof import('@/lib/server/audit-last-change');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type KeyValueModule = typeof import('@/lib/server/key-value');
type FlagStoreModule = typeof import('@/lib/feature-flags/flag-store');

function post(body: unknown, options: { actor?: ActorName; proof?: boolean } = {}): NextRequest {
  const { actor = 'ceo', proof = true } = options;
  const { key } = body as { key?: string };
  return new NextRequest('http://localhost:3000/api/admin/platform-levers', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(proof ? stepUpHeaders(actor, 'admin.platform_lever', key ?? 'none') : {}),
    },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  state.definitions.clear();
  state.audits.length = 0;
  state.security.length = 0;
  actAs('ceo');
  vi.unstubAllEnvs();
  keyValue.getKeyValueStore.mockReturnValue(createMemoryKeyValueStore());
});

describe('platform levers route', () => {
  it('answers 404 to anyone who is not a platform admin', async () => {
    actAs('nobody');
    const res = await GET(new NextRequest('http://localhost:3000/api/admin/platform-levers'));
    expect(res.status).toBe(404);
  });

  it('refuses to turn the purge on without the typed phrase, and changes nothing', async () => {
    const res = await POST(post({ action: 'set', key: SOFT_DELETED_PURGE_LEVER, setting: 'on' }));
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(state.definitions.size).toBe(0);
    expect(state.audits).toHaveLength(0);
  });

  it('turns the purge on with the phrase and audits the old value, new value and actor', async () => {
    const res = await POST(
      post({
        action: 'set',
        key: SOFT_DELETED_PURGE_LEVER,
        setting: 'on',
        confirm: SOFT_DELETED_PURGE_PHRASE,
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { lever: { effective: string; rollbackTo: string } };
    expect(body.lever.effective).toBe('on');
    expect(body.lever.rollbackTo).toBe('off');
    expect(state.audits).toHaveLength(1);
    expect(state.audits[0]).toMatchObject({
      userId: userIdOf('ceo'),
      severity: 'critical',
      detail: {
        resourceId: SOFT_DELETED_PURGE_LEVER,
        changesBefore: ['off'],
        changesAfter: ['on'],
      },
    });
  });

  it('refuses to turn a lever on while the deployment variable pins it off', async () => {
    vi.stubEnv('SOFT_DELETED_RESOURCE_PURGE_ENABLED', 'false');
    const res = await POST(
      post({
        action: 'set',
        key: SOFT_DELETED_PURGE_LEVER,
        setting: 'on',
        confirm: SOFT_DELETED_PURGE_PHRASE,
      }),
    );
    expect(res.status).toBe(409);
    expect(state.audits).toHaveLength(0);
  });

  it('rolls a lever back to the value its last change replaced', async () => {
    await POST(
      post({
        action: 'set',
        key: SOFT_DELETED_PURGE_LEVER,
        setting: 'on',
        confirm: SOFT_DELETED_PURGE_PHRASE,
      }),
    );
    const res = await POST(post({ action: 'rollback', key: SOFT_DELETED_PURGE_LEVER }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { lever: { effective: string } };
    expect(body.lever.effective).toBe('off');
    expect(state.audits.at(-1)?.detail).toMatchObject({
      status: 'rolled_back',
      changesBefore: ['on'],
      changesAfter: ['off'],
    });
  });

  it('shows a change at once on a page that answers without the database in low power', async () => {
    vi.stubEnv('AGI_DB_LOW_POWER', '1');
    expect(await platformLeverShownOn(CHECKOUT_LEVER)).toBe(false);
    vi.mocked(getFlagDefinition).mockClear();
    expect(await platformLeverShownOn(CHECKOUT_LEVER)).toBe(false);
    expect(getFlagDefinition).not.toHaveBeenCalled();

    const res = await POST(post({ action: 'set', key: CHECKOUT_LEVER, setting: 'on' }));
    expect(res.status).toBe(200);
    expect(await platformLeverShownOn(CHECKOUT_LEVER)).toBe(true);

    vi.stubEnv('STRIPE_CHECKOUT_ENABLED', 'false');
    expect(await platformLeverShownOn(CHECKOUT_LEVER)).toBe(false);
  });
});

describe('a change the public pages could not be told', () => {
  const close = async () => {
    vi.stubEnv('AGI_DB_LOW_POWER', '1');
    const store = createMemoryKeyValueStore();
    keyValue.getKeyValueStore.mockReturnValue(store);
    await POST(post({ action: 'set', key: CHECKOUT_LEVER, setting: 'on' }));
    vi.spyOn(store, 'set').mockRejectedValue(new Error('store down'));
    return POST(post({ action: 'set', key: CHECKOUT_LEVER, setting: 'off' }));
  };

  it('is made, and its answer warns the operator', async () => {
    const res = await close();
    expect(res.status).toBe(200);
    const { lever } = (await res.json()) as { lever: { effective: string; warning?: string } };
    expect(lever.effective).toBe('off');
    expect(lever.warning).toContain('up to 15 minutes');
    expect(await platformLeverOn(CHECKOUT_LEVER)).toBe(false);
  });

  it('is on the pages fifteen minutes later', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      await close();
      expect(await platformLeverShownOn(CHECKOUT_LEVER)).toBe(true);
      vi.setSystemTime(Date.now() + 15 * 60_000);
      expect(await platformLeverShownOn(CHECKOUT_LEVER)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('is not claimed for a lever no public page speaks of', async () => {
    vi.stubEnv('AGI_DB_LOW_POWER', '1');
    keyValue.getKeyValueStore.mockImplementation(() => {
      throw new Error('store down');
    });
    const res = await POST(post({ action: 'set', key: SUPPORT_AGENT_LEVER, setting: 'off' }));
    expect(((await res.json()) as { lever: { warning?: string } }).lever.warning).toBeUndefined();
  });
});

describe('platform levers by staff role', () => {
  const SET = {
    action: 'set',
    key: SOFT_DELETED_PURGE_LEVER,
    setting: 'on',
    confirm: SOFT_DELETED_PURGE_PHRASE,
  };

  it('opens for the CEO, Operations and Engineering and 404s for everyone else', async () => {
    await expectCapabilityGate(capabilityOf('GET', 'admin/platform-levers'), () =>
      GET(new NextRequest('http://localhost:3000/api/admin/platform-levers')),
    );
    await expectCapabilityGate(capabilityOf('POST', 'admin/platform-levers'), () =>
      POST(post({ bad: true }, { proof: false })),
    );
  });

  it.each(['operations', 'engineering'] as const)(
    'lets %s change a lever with a proof, and records the role',
    async (actor) => {
      actAs(actor);

      const res = await POST(post(SET, { actor }));

      expect(res.status).toBe(200);
      expect(state.security.at(-1)).toMatchObject({
        userId: userIdOf(actor),
        details: {
          action: 'platform_lever_set',
          actorRole: actor,
          target: SOFT_DELETED_PURGE_LEVER,
          before: ['effective="off"'],
          after: ['effective="on"'],
        },
      });
    },
  );

  it.each(['operations', 'engineering'] as const)(
    'lets %s switch the improvement agents off and only the CEO switch them on',
    async (actor) => {
      const set = (setting: 'on' | 'off') => ({
        action: 'set',
        key: PRODUCT_IMPROVEMENT_LEVER,
        setting,
      });
      expect((await POST(post(set('on')))).status).toBe(200);

      actAs(actor);
      expect((await POST(post(set('off'), { actor }))).status).toBe(200);
      const audited = state.audits.length;
      const refused = await POST(post(set('on'), { actor }));
      expect(refused.status).toBe(403);
      expect(JSON.stringify(await refused.json())).toContain('Only the CEO can switch');
      // The list says so before anybody presses anything.
      const refusedOf = async () => {
        const request = new NextRequest('http://localhost:3000/api/admin/platform-levers');
        const { levers } = (await (await GET(request)).json()) as {
          levers: { key: string; refused: Record<string, string> }[];
        };
        return levers.find((entry) => entry.key === PRODUCT_IMPROVEMENT_LEVER)?.refused;
      };
      expect(await refusedOf()).toEqual({ on: expect.stringContaining('Only the CEO') });
      // Undoing the switch-off is switching it on.
      const undone = await POST(
        post({ action: 'rollback', key: PRODUCT_IMPROVEMENT_LEVER }, { actor }),
      );
      expect(undone.status).toBe(403);
      expect(state.audits).toHaveLength(audited);
      expect(state.definitions.get(PRODUCT_IMPROVEMENT_LEVER)?.defaultVariant).toBe('off');

      actAs('ceo');
      expect(await refusedOf()).toEqual({});
      expect((await POST(post(set('on')))).status).toBe(200);
    },
  );

  it('refuses a change without a fresh proof and changes nothing', async () => {
    const res = await POST(post(SET, { proof: false }));

    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: { code: 'STEP_UP_REQUIRED' } });
    expect(state.definitions.size).toBe(0);
    expect(state.audits).toHaveLength(0);
    expect(state.security).toHaveLength(0);
  });

  it('refuses a proof minted for a different lever', async () => {
    const wrong = new NextRequest('http://localhost:3000/api/admin/platform-levers', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...stepUpHeaders('ceo', 'admin.platform_lever', 'platform.something_else'),
      },
      body: JSON.stringify(SET),
    });

    expect((await POST(wrong)).status).toBe(403);
    expect(state.definitions.size).toBe(0);
  });

  it('writes no staff record when the typed phrase is wrong', async () => {
    const res = await POST(post({ ...SET, confirm: 'yes' }));

    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(state.security).toHaveLength(0);
  });
});
