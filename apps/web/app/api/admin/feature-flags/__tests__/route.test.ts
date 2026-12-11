import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType0 = typeof import('@/lib/api-auth');
type ImportedModuleType1 = typeof import('@/lib/server/staff-access');
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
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

const mocks = vi.hoisted(() => ({
  logSecurityEvent: vi.fn(async (..._args: unknown[]) => undefined),
  recordAuditEvent: vi.fn(async (..._args: unknown[]) => undefined),
  listFlagDefinitions: vi.fn(),
  getFlagDefinition: vi.fn(),
  insertFlagDefinition: vi.fn(),
  updateFlagDefinition: vi.fn(),
  setFlagKillSwitch: vi.fn(),
  archiveFlagDefinition: vi.fn(),
  listFlagOverrides: vi.fn(),
  upsertFlagOverride: vi.fn(),
  deleteFlagOverride: vi.fn(),
  archiveStaleFlagDefinition: vi.fn(),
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
  recordAuditEvent: (...args: unknown[]) => mocks.recordAuditEvent(...args),
  logSecurityEvent: (...args: unknown[]) => mocks.logSecurityEvent(...args),
}));

vi.mock('@/lib/feature-flags/flag-store', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  ensureFlagDefinition: vi.fn(async () => undefined),
  listFlagDefinitions: (...args: unknown[]) => mocks.listFlagDefinitions(...args),
  getFlagDefinition: (...args: unknown[]) => mocks.getFlagDefinition(...args),
  insertFlagDefinition: (...args: unknown[]) => mocks.insertFlagDefinition(...args),
  updateFlagDefinition: (...args: unknown[]) => mocks.updateFlagDefinition(...args),
  setFlagKillSwitch: (...args: unknown[]) => mocks.setFlagKillSwitch(...args),
  archiveFlagDefinition: (...args: unknown[]) => mocks.archiveFlagDefinition(...args),
  listFlagOverrides: (...args: unknown[]) => mocks.listFlagOverrides(...args),
  upsertFlagOverride: (...args: unknown[]) => mocks.upsertFlagOverride(...args),
  deleteFlagOverride: (...args: unknown[]) => mocks.deleteFlagOverride(...args),
  archiveStaleFlagDefinition: (...args: unknown[]) => mocks.archiveStaleFlagDefinition(...args),
}));

import {
  actAs,
  capabilityOf,
  expectCapabilityGate,
  stepUpHeaders,
  userIdOf,
  type ActorName,
} from '../../__tests__/staff-actors';
import { flagOverrideResource } from '@/features/admin/lib/step-up-resources';
import { GET as listFlags, POST as createFlag } from '../route';
import { GET as listStale, POST as cleanUpStale } from '../stale/route';
import {
  DELETE as archiveFlag,
  GET as readFlag,
  PATCH as killSwitch,
  PUT as updateFlag,
} from '../[key]/route';
import { DELETE as removeOverride, PUT as setOverride } from '../[key]/overrides/route';

type LoggerModule = typeof import('@/lib/logger');
type RateLimitModule = typeof import('@/lib/rate-limit');
type CsrfModule = typeof import('@/lib/csrf');
type SecurityAuditModule = typeof import('@/lib/security-audit');

const KEY = 'composer.voice_mode';
const ENGAGE_PHRASE = `turn off ${KEY}`;
const WORKSPACE_ID = '11111111-1111-4111-8111-111111111111';

const STORED = {
  key: KEY,
  description: 'Voice mode in the composer',
  killSwitch: false,
  variants: ['on', 'off'],
  defaultVariant: 'off',
  rules: [],
  expiresAt: null,
  archivedAt: null,
  version: 1,
  createdAt: '2026-09-17T00:00:00.000Z',
  updatedAt: '2026-09-17T00:00:00.000Z',
};

/** What the page binds its proof to: the flag a request names, and a kill switch is its own action. */
function proofFor(method: string, path: string, body: unknown, actor: ActorName) {
  const named = path.split('/')[4];
  const key =
    named === 'stale'
      ? 'stale-flags'
      : (named ?? (body as { key?: string } | undefined)?.key ?? KEY);
  const overrideBody = body as { subject?: string; subjectId?: string } | undefined;
  const resource =
    path.split('/')[5] === 'overrides' && overrideBody?.subject && overrideBody.subjectId
      ? flagOverrideResource(key, overrideBody.subject, overrideBody.subjectId)
      : key;
  return stepUpHeaders(
    actor,
    method === 'PATCH' ? 'admin.kill_switch' : 'admin.flag_change',
    resource,
  );
}

function request(
  method: string,
  path: string,
  body?: unknown,
  options: { actor?: ActorName; proof?: boolean } = {},
): NextRequest {
  const { actor = 'ceo', proof = true } = options;
  return new NextRequest(`http://localhost:3000${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(method !== 'GET' && proof ? proofFor(method, path, body, actor) : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

const params = { params: Promise.resolve({ key: KEY }) };

beforeEach(() => {
  vi.clearAllMocks();
  actAs('ceo');
  mocks.listFlagOverrides.mockResolvedValue([]);
});

describe('feature flag admin API', () => {
  it('answers not found to anyone who is not a platform operator', async () => {
    actAs('nobody');
    const response = await listFlags(request('GET', '/api/admin/feature-flags'));
    expect(response.status).toBe(404);
    expect(mocks.listFlagDefinitions).not.toHaveBeenCalled();
  });

  it('creates a targeted flag and records who created it', async () => {
    mocks.insertFlagDefinition.mockResolvedValue(STORED);
    const response = await createFlag(
      request('POST', '/api/admin/feature-flags', {
        key: KEY,
        description: 'Voice mode in the composer',
        rules: [
          {
            id: 'enterprise-canary',
            conditions: { plans: ['enterprise'], clientVersion: { min: '2.4' } },
            rollout: { percentage: 5 },
            variant: 'on',
          },
        ],
      }),
    );
    expect(response.status).toBe(201);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: userIdOf('ceo'),
        eventType: 'feature_flag_changed',
        detail: expect.objectContaining({ resourceId: KEY, status: 'created' }),
      }),
    );
  });

  it('refuses a definition under a reserved prefix that no reader spells', async () => {
    const response = await createFlag(
      request('POST', '/api/admin/feature-flags', {
        key: 'capability.browser',
        description: 'Browser automation',
      }),
    );
    expect(response.status).toBe(400);
    expect(mocks.insertFlagDefinition).not.toHaveBeenCalled();
  });

  it('refuses a ring definition whose default the ring gate would misread', async () => {
    const response = await createFlag(
      request('POST', '/api/admin/feature-flags', {
        key: 'rollout.web.beta.wave_one',
        description: 'Beta wave one on web',
        defaultVariant: 'on',
      }),
    );
    expect(response.status).toBe(400);
    expect(mocks.insertFlagDefinition).not.toHaveBeenCalled();
  });

  it('refuses a definition whose rules serve an undeclared variant', async () => {
    const response = await createFlag(
      request('POST', '/api/admin/feature-flags', {
        key: KEY,
        rules: [{ id: 'arm', variant: 'purple' }],
      }),
    );
    expect(response.status).toBe(400);
    expect(mocks.insertFlagDefinition).not.toHaveBeenCalled();
  });

  it('refuses a stale update rather than overwriting a newer definition', async () => {
    mocks.getFlagDefinition.mockResolvedValue(STORED);
    mocks.updateFlagDefinition.mockResolvedValue(null);
    const response = await updateFlag(
      request('PUT', `/api/admin/feature-flags/${KEY}`, {
        expectedVersion: 1,
        flag: { key: KEY, description: 'changed' },
      }),
      params,
    );
    expect(response.status).toBe(409);
    expect(mocks.recordAuditEvent).not.toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'feature_flag_changed' }),
    );
    expect(mocks.logSecurityEvent).not.toHaveBeenCalled();
  });

  it('audits which fields an update changed', async () => {
    mocks.getFlagDefinition.mockResolvedValue(STORED);
    mocks.updateFlagDefinition.mockResolvedValue({
      ...STORED,
      version: 2,
      expiresAt: '2026-10-01T00:00:00.000Z',
    });
    const response = await updateFlag(
      request('PUT', `/api/admin/feature-flags/${KEY}`, {
        expectedVersion: 1,
        flag: {
          key: KEY,
          description: 'Voice mode in the composer',
          expiresAt: '2026-10-01T00:00:00.000Z',
        },
      }),
      params,
    );
    expect(response.status).toBe(200);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        detail: expect.objectContaining({ status: 'updated', changedKeys: ['expiresAt'] }),
      }),
    );
  });

  it('engages the kill switch and audits it as a warning', async () => {
    mocks.setFlagKillSwitch.mockResolvedValue({ ...STORED, killSwitch: true, version: 2 });
    const response = await killSwitch(
      request('PATCH', `/api/admin/feature-flags/${KEY}`, {
        killSwitch: true,
        confirm: ENGAGE_PHRASE,
      }),
      params,
    );
    expect(response.status).toBe(200);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'warning',
        detail: expect.objectContaining({ status: 'killed', enabled: false }),
      }),
    );
  });

  it.each([
    undefined,
    '',
    'turn off',
    'turn on composer.voice_mode',
    'TURN OFF composer.voice_mode',
  ])(
    'refuses to engage the kill switch on the typed phrase %j, and changes nothing',
    async (confirm) => {
      const response = await killSwitch(
        request('PATCH', `/api/admin/feature-flags/${KEY}`, {
          killSwitch: true,
          ...(confirm === undefined ? {} : { confirm }),
        }),
        params,
      );
      expect(response.status).toBe(400);
      expect(JSON.stringify(await response.json())).toContain(ENGAGE_PHRASE);
      expect(mocks.setFlagKillSwitch).not.toHaveBeenCalled();
    },
  );

  it('releases the kill switch with the proof alone, no phrase', async () => {
    mocks.getFlagDefinition.mockResolvedValue({ ...STORED, killSwitch: true });
    mocks.setFlagKillSwitch.mockResolvedValue({ ...STORED, killSwitch: false, version: 3 });
    const response = await killSwitch(
      request('PATCH', `/api/admin/feature-flags/${KEY}`, { killSwitch: false }),
      params,
    );
    expect(response.status).toBe(200);
  });

  it('records the old and the new kill switch state, so a change can be rolled back', async () => {
    mocks.getFlagDefinition.mockResolvedValue(STORED);
    mocks.setFlagKillSwitch.mockResolvedValue({ ...STORED, killSwitch: true, version: 2 });
    await killSwitch(
      request('PATCH', `/api/admin/feature-flags/${KEY}`, {
        killSwitch: true,
        confirm: ENGAGE_PHRASE,
      }),
      params,
    );
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        detail: expect.objectContaining({
          changesBefore: ['released'],
          changesAfter: ['engaged'],
        }),
      }),
    );
  });

  it('leaves a platform lever to its own route, so its typed phrase and env pin cannot be skipped', async () => {
    const lever = 'platform.soft_deleted_purge';
    const leverParams = { params: Promise.resolve({ key: lever }) };
    mocks.getFlagDefinition.mockResolvedValue({ ...STORED, key: lever });

    const update = await updateFlag(
      request('PUT', `/api/admin/feature-flags/${lever}`, {
        flag: { key: lever, description: 'Purge', variants: ['on', 'off'], defaultVariant: 'on' },
        expectedVersion: 1,
      }),
      leverParams,
    );
    const archive = await archiveFlag(
      request('DELETE', `/api/admin/feature-flags/${lever}`),
      leverParams,
    );
    const kill = await killSwitch(
      request('PATCH', `/api/admin/feature-flags/${lever}`, {
        killSwitch: true,
        confirm: `turn off ${lever}`,
      }),
      leverParams,
    );

    expect([update.status, archive.status, kill.status]).toEqual([409, 409, 409]);
    expect(mocks.updateFlagDefinition).not.toHaveBeenCalled();
    expect(mocks.archiveFlagDefinition).not.toHaveBeenCalled();
    expect(mocks.setFlagKillSwitch).not.toHaveBeenCalled();
  });

  it('archives a flag', async () => {
    mocks.archiveFlagDefinition.mockResolvedValue({
      ...STORED,
      archivedAt: '2026-09-17T01:00:00.000Z',
    });
    const response = await archiveFlag(
      request('DELETE', `/api/admin/feature-flags/${KEY}`),
      params,
    );
    expect(response.status).toBe(200);
  });

  it('sets a workspace override and audits it against that workspace', async () => {
    mocks.getFlagDefinition.mockResolvedValue(STORED);
    const response = await setOverride(
      request('PUT', `/api/admin/feature-flags/${KEY}/overrides`, {
        subject: 'workspace',
        subjectId: WORKSPACE_ID,
        variant: 'on',
      }),
      params,
    );
    expect(response.status).toBe(200);
    expect(mocks.upsertFlagOverride).toHaveBeenCalledWith(
      KEY,
      expect.objectContaining({ subject: 'workspace', subjectId: WORKSPACE_ID, variant: 'on' }),
    );
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'feature_flag_override_changed',
        organizationId: WORKSPACE_ID,
      }),
    );
  });

  it('refuses an override naming a variant the flag does not declare', async () => {
    mocks.getFlagDefinition.mockResolvedValue(STORED);
    const response = await setOverride(
      request('PUT', `/api/admin/feature-flags/${KEY}/overrides`, {
        subject: 'user',
        subjectId: 'user_9',
        variant: 'treatment',
      }),
      params,
    );
    expect(response.status).toBe(400);
    expect(mocks.upsertFlagOverride).not.toHaveBeenCalled();
  });

  it('answers not found when removing an override that does not exist', async () => {
    mocks.deleteFlagOverride.mockResolvedValue(0);
    const response = await removeOverride(
      request('DELETE', `/api/admin/feature-flags/${KEY}/overrides`, {
        subject: 'user',
        subjectId: 'user_9',
      }),
      params,
    );
    expect(response.status).toBe(404);
  });
});

type ImportedModule0 = typeof import('@/lib/feature-flags/flag-store');

const CREATE_BODY = { key: KEY, description: 'Voice mode in the composer' };
const OVERRIDE_BODY = { subject: 'user', subjectId: 'user_9', variant: 'on' };

describe('feature flag admin API by staff role', () => {
  beforeEach(() => {
    mocks.getFlagDefinition.mockResolvedValue(STORED);
    mocks.insertFlagDefinition.mockResolvedValue(STORED);
    mocks.updateFlagDefinition.mockResolvedValue({ ...STORED, version: 2, description: 'changed' });
    mocks.setFlagKillSwitch.mockResolvedValue({ ...STORED, killSwitch: true, version: 2 });
    mocks.archiveFlagDefinition.mockResolvedValue({
      ...STORED,
      archivedAt: '2026-09-17T01:00:00Z',
    });
    mocks.listFlagDefinitions.mockResolvedValue([]);
  });

  it('opens reads to Engineering and the Analyst and writes to Engineering alone, as the registry says', async () => {
    const reads: Array<[string, () => Promise<Response>]> = [
      ['admin/feature-flags', () => listFlags(request('GET', '/api/admin/feature-flags'))],
      [
        'admin/feature-flags/[key]',
        () => readFlag(request('GET', `/api/admin/feature-flags/${KEY}`), params),
      ],
      [
        'admin/feature-flags/stale',
        () => listStale(request('GET', '/api/admin/feature-flags/stale')),
      ],
    ];
    for (const [route, call] of reads) {
      await expectCapabilityGate(capabilityOf('GET', route), call);
    }
    const writes: Array<[HttpMethodName, string, () => Promise<Response>]> = [
      [
        'POST',
        'admin/feature-flags',
        () => createFlag(request('POST', '/api/admin/feature-flags', {}, { proof: false })),
      ],
      [
        'PUT',
        'admin/feature-flags/[key]',
        () =>
          updateFlag(
            request('PUT', `/api/admin/feature-flags/${KEY}`, {}, { proof: false }),
            params,
          ),
      ],
      [
        'PATCH',
        'admin/feature-flags/[key]',
        () =>
          killSwitch(
            request('PATCH', `/api/admin/feature-flags/${KEY}`, {}, { proof: false }),
            params,
          ),
      ],
      [
        'DELETE',
        'admin/feature-flags/[key]',
        () =>
          archiveFlag(
            request('DELETE', `/api/admin/feature-flags/${KEY}`, {}, { proof: false }),
            params,
          ),
      ],
      [
        'PUT',
        'admin/feature-flags/[key]/overrides',
        () =>
          setOverride(
            request('PUT', `/api/admin/feature-flags/${KEY}/overrides`, {}, { proof: false }),
            params,
          ),
      ],
      [
        'DELETE',
        'admin/feature-flags/[key]/overrides',
        () =>
          removeOverride(
            request('DELETE', `/api/admin/feature-flags/${KEY}/overrides`, {}, { proof: false }),
            params,
          ),
      ],
      [
        'POST',
        'admin/feature-flags/stale',
        () => cleanUpStale(request('POST', '/api/admin/feature-flags/stale', {}, { proof: false })),
      ],
    ];
    for (const [method, route, call] of writes) {
      await expectCapabilityGate(capabilityOf(method, route), call);
    }
  });

  it('lets Engineering create, update, release, archive and override with a proof', async () => {
    actAs('engineering');
    const as = { actor: 'engineering' } as const;

    expect(
      (await createFlag(request('POST', '/api/admin/feature-flags', CREATE_BODY, as))).status,
    ).toBe(201);
    expect(
      (
        await updateFlag(
          request(
            'PUT',
            `/api/admin/feature-flags/${KEY}`,
            { expectedVersion: 1, flag: { ...CREATE_BODY, description: 'changed' } },
            as,
          ),
          params,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await killSwitch(
          request(
            'PATCH',
            `/api/admin/feature-flags/${KEY}`,
            { killSwitch: true, confirm: ENGAGE_PHRASE },
            as,
          ),
          params,
        )
      ).status,
    ).toBe(200);
    expect(
      (await archiveFlag(request('DELETE', `/api/admin/feature-flags/${KEY}`, {}, as), params))
        .status,
    ).toBe(200);
    expect(
      (
        await setOverride(
          request('PUT', `/api/admin/feature-flags/${KEY}/overrides`, OVERRIDE_BODY, as),
          params,
        )
      ).status,
    ).toBe(200);
  });

  it('keeps the Analyst read only: a write is a 404 and nothing is stored', async () => {
    actAs('analyst');
    const as = { actor: 'analyst' } as const;

    const response = await createFlag(request('POST', '/api/admin/feature-flags', CREATE_BODY, as));

    expect(response.status).toBe(404);
    expect(mocks.insertFlagDefinition).not.toHaveBeenCalled();
    expect((await listFlags(request('GET', '/api/admin/feature-flags'))).status).toBe(200);
  });

  it('refuses every write without a fresh proof, and writes nothing', async () => {
    const bare = { proof: false } as const;
    const calls: Array<() => Promise<Response>> = [
      () => createFlag(request('POST', '/api/admin/feature-flags', CREATE_BODY, bare)),
      () =>
        updateFlag(
          request(
            'PUT',
            `/api/admin/feature-flags/${KEY}`,
            { expectedVersion: 1, flag: CREATE_BODY },
            bare,
          ),
          params,
        ),
      () =>
        killSwitch(
          request(
            'PATCH',
            `/api/admin/feature-flags/${KEY}`,
            { killSwitch: true, confirm: ENGAGE_PHRASE },
            bare,
          ),
          params,
        ),
      () => archiveFlag(request('DELETE', `/api/admin/feature-flags/${KEY}`, {}, bare), params),
      () =>
        setOverride(
          request('PUT', `/api/admin/feature-flags/${KEY}/overrides`, OVERRIDE_BODY, bare),
          params,
        ),
      () =>
        removeOverride(
          request(
            'DELETE',
            `/api/admin/feature-flags/${KEY}/overrides`,
            { subject: 'user', subjectId: 'user_9' },
            bare,
          ),
          params,
        ),
      () => cleanUpStale(request('POST', '/api/admin/feature-flags/stale', {}, bare)),
    ];
    for (const call of calls) {
      const response = await call();
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ error: { code: 'STEP_UP_REQUIRED' } });
    }
    expect(mocks.insertFlagDefinition).not.toHaveBeenCalled();
    expect(mocks.updateFlagDefinition).not.toHaveBeenCalled();
    expect(mocks.setFlagKillSwitch).not.toHaveBeenCalled();
    expect(mocks.archiveFlagDefinition).not.toHaveBeenCalled();
    expect(mocks.upsertFlagOverride).not.toHaveBeenCalled();
    expect(mocks.deleteFlagOverride).not.toHaveBeenCalled();
    expect(mocks.logSecurityEvent).not.toHaveBeenCalled();
  });

  it('refuses a proof minted for a different flag or a different action', async () => {
    const otherFlag = new NextRequest(`http://localhost:3000/api/admin/feature-flags/${KEY}`, {
      method: 'DELETE',
      headers: stepUpHeaders('ceo', 'admin.flag_change', 'some.other_flag'),
    });
    expect((await archiveFlag(otherFlag, params)).status).toBe(403);

    const wrongAction = new NextRequest(`http://localhost:3000/api/admin/feature-flags/${KEY}`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        ...stepUpHeaders('ceo', 'admin.flag_change', KEY),
      },
      body: JSON.stringify({ killSwitch: true, confirm: ENGAGE_PHRASE }),
    });
    expect((await killSwitch(wrongAction, params)).status).toBe(403);
    expect(mocks.archiveFlagDefinition).not.toHaveBeenCalled();
    expect(mocks.setFlagKillSwitch).not.toHaveBeenCalled();
  });

  it.each([
    'billing.upgrades_open',
    'billing.store_test_purchases',
    'platform.soft_deleted_purge',
    'routing.canary',
    'capability.web_search',
    'model.example',
    'tenant.lockdown',
  ])('refuses Engineering every write to %s, which another control owns', async (flagKey) => {
    actAs('engineering');
    mocks.getFlagDefinition.mockResolvedValue({ ...STORED, key: flagKey });
    const owned = { params: Promise.resolve({ key: flagKey }) };
    const path = `/api/admin/feature-flags/${flagKey}`;
    const opts = { actor: 'engineering' } as const;
    const responses = await Promise.all([
      createFlag(
        request(
          'POST',
          '/api/admin/feature-flags',
          { key: flagKey, description: 'x', variants: ['on', 'off'], defaultVariant: 'off' },
          opts,
        ),
      ),
      updateFlag(
        request(
          'PUT',
          path,
          {
            expectedVersion: 1,
            flag: {
              key: flagKey,
              description: 'x',
              variants: ['on', 'off'],
              defaultVariant: 'off',
            },
          },
          opts,
        ),
        owned,
      ),
      killSwitch(
        request('PATCH', path, { killSwitch: true, confirm: `turn off ${flagKey}` }, opts),
        owned,
      ),
      archiveFlag(request('DELETE', path, {}, opts), owned),
      setOverride(
        request(
          'PUT',
          `${path}/overrides`,
          { subject: 'user', subjectId: 'user_9', variant: 'on' },
          opts,
        ),
        owned,
      ),
      setOverride(
        request(
          'PUT',
          `${path}/overrides`,
          { subject: 'workspace', subjectId: WORKSPACE_ID, variant: 'on' },
          opts,
        ),
        owned,
      ),
      removeOverride(
        request('DELETE', `${path}/overrides`, { subject: 'user', subjectId: 'user_9' }, opts),
        owned,
      ),
    ]);
    // A new flag in a family's namespace may already fail the family's own config check.
    expect(responses[0]?.status).toBeGreaterThanOrEqual(400);
    expect(responses.slice(1).map((response) => response.status)).toEqual(Array(6).fill(403));
    expect(JSON.stringify(await responses[1]?.json())).toContain('CEO');
    expect(mocks.insertFlagDefinition).not.toHaveBeenCalled();
    expect(mocks.updateFlagDefinition).not.toHaveBeenCalled();
    expect(mocks.setFlagKillSwitch).not.toHaveBeenCalled();
    expect(mocks.archiveFlagDefinition).not.toHaveBeenCalled();
  });

  it('still lets the CEO change a flag another control owns, from the generic route', async () => {
    const owned = { params: Promise.resolve({ key: 'billing.upgrades_open' }) };
    mocks.getFlagDefinition.mockResolvedValue({ ...STORED, key: 'billing.upgrades_open' });
    const response = await archiveFlag(
      request('DELETE', '/api/admin/feature-flags/billing.upgrades_open', {}),
      owned,
    );
    expect(response.status).toBe(200);
  });

  it('records the acting role with the values an update replaced and wrote', async () => {
    actAs('engineering');

    await updateFlag(
      request(
        'PUT',
        `/api/admin/feature-flags/${KEY}`,
        { expectedVersion: 1, flag: { ...CREATE_BODY, description: 'changed' } },
        { actor: 'engineering' },
      ),
      params,
    );

    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: userIdOf('engineering'),
        eventType: 'admin_action',
        details: expect.objectContaining({
          action: 'flag_updated',
          actorRole: 'engineering',
          target: KEY,
          before: ['description="Voice mode in the composer"'],
          after: ['description="changed"'],
        }),
      }),
      { required: true },
    );
  });

  it('archives stale flags for Engineering with a proof bound to the clean-up, and records each one', async () => {
    actAs('engineering');
    const expired = { ...STORED, key: 'old.flag', expiresAt: '2020-01-01T00:00:00.000Z' };
    mocks.listFlagDefinitions.mockResolvedValue([expired]);
    mocks.archiveStaleFlagDefinition.mockResolvedValue({
      ...expired,
      archivedAt: '2026-09-17T01:00:00.000Z',
    });

    const response = await cleanUpStale(
      request('POST', '/api/admin/feature-flags/stale', {}, { actor: 'engineering' }),
    );

    expect(response.status).toBe(200);
    expect(mocks.archiveStaleFlagDefinition).toHaveBeenCalledTimes(1);
    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: userIdOf('engineering'),
        details: expect.objectContaining({
          action: 'stale_flags_archived',
          actorRole: 'engineering',
          before: ['archived:old.flag=false'],
          after: ['archived:old.flag=true'],
        }),
      }),
      { required: true },
    );
  });

  it('records nothing when a request changes nothing', async () => {
    mocks.setFlagKillSwitch.mockResolvedValue({ ...STORED, killSwitch: false });
    mocks.listFlagDefinitions.mockResolvedValue([]);
    mocks.getFlagDefinition.mockResolvedValue(STORED);

    await cleanUpStale(request('POST', '/api/admin/feature-flags/stale', {}));

    expect(mocks.logSecurityEvent).not.toHaveBeenCalled();
  });

  it('records the kill switch and override changes with before and after', async () => {
    mocks.listFlagOverrides.mockResolvedValue([
      { subject: 'user', subjectId: 'user_9', variant: 'off' },
    ]);

    await killSwitch(
      request('PATCH', `/api/admin/feature-flags/${KEY}`, {
        killSwitch: true,
        confirm: ENGAGE_PHRASE,
      }),
      params,
    );
    await setOverride(
      request('PUT', `/api/admin/feature-flags/${KEY}/overrides`, OVERRIDE_BODY),
      params,
    );

    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        details: expect.objectContaining({
          action: 'flag_kill_switch_engaged',
          actorRole: 'platform_admin',
          before: ['killSwitch=false'],
          after: ['killSwitch=true'],
        }),
      }),
      { required: true },
    );
    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        details: expect.objectContaining({
          action: 'flag_override_set',
          before: ['variant="off"'],
          after: ['variant="on"'],
          subjectId: 'user_9',
        }),
      }),
      { required: true },
    );
  });
});

type HttpMethodName = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
