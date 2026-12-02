import { beforeEach, describe, expect, it, vi } from 'vitest';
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
}));

vi.mock('@/lib/auth-guards', async () => {
  const { createError } = await import('@/lib/errors');
  return {
    requirePlatformAdmin: vi.fn(async () => {
      if (!state.admin) throw createError.notFound('Not found.');
      return { userId: 'operator_1' };
    }),
  };
});

vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  BLOCK_APPEAL_PATH: '/support',
  logRateLimitExceeded: vi.fn(async () => undefined),
  recordAuditEvent: vi.fn(
    async (event: { userId: string; detail: Record<string, unknown>; severity?: string }) => {
      state.audits.push(event);
    },
  ),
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

import {
  SOFT_DELETED_PURGE_LEVER,
  SOFT_DELETED_PURGE_PHRASE,
} from '@/lib/feature-flags/platform-levers';
import { GET, POST } from '../route';

type RateLimitModule = typeof import('@/lib/rate-limit');
type CsrfModule = typeof import('@/lib/csrf');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type AuditLastChangeModule = typeof import('@/lib/server/audit-last-change');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type FlagStoreModule = typeof import('@/lib/feature-flags/flag-store');

function post(body: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/admin/platform-levers', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  state.definitions.clear();
  state.audits.length = 0;
  state.admin = true;
  vi.unstubAllEnvs();
});

describe('platform levers route', () => {
  it('answers 404 to anyone who is not a platform admin', async () => {
    state.admin = false;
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
      userId: 'operator_1',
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
});
