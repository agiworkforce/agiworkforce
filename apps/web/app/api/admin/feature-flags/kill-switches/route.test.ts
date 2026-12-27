import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType0 = typeof import('@/lib/api-auth');
type ImportedModuleType1 = typeof import('@/lib/server/staff-access');
import { NextRequest } from 'next/server';
type ScanModule0 = typeof import('@/lib/logger');
type ScanModule1 = typeof import('@/lib/rate-limit');
type ScanModule2 = typeof import('@/lib/csrf');
type ScanModule4 = typeof import('@/lib/security-audit');
type ScanModule5 = typeof import('@/lib/feature-flags/tenant-lockdown');

vi.mock('server-only', () => ({}));

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  withRateLimit: vi.fn(async () => null),
}));

vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  requireCsrfToken: vi.fn(async () => null),
}));

const mocks = vi.hoisted(() => ({
  logSecurityEvent: vi.fn(async (..._args: unknown[]) => undefined),
  recordAuditEvent: vi.fn(async (..._args: unknown[]) => undefined),
  ensureFlagDefinition: vi.fn(),
  getFlagDefinition: vi.fn(),
  updateFlagDefinition: vi.fn(),
  setFlagKillSwitch: vi.fn(),
  listFlagDefinitions: vi.fn(async (..._args: unknown[]) => []),
  listLockedDownTenants: vi.fn(async (..._args: unknown[]) => []),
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
  ...(await importOriginal<ScanModule4>()),
  logRateLimitExceeded: vi.fn(async () => undefined),
  recordAuditEvent: (...args: unknown[]) => mocks.recordAuditEvent(...args),
  logSecurityEvent: (...args: unknown[]) => mocks.logSecurityEvent(...args),
}));

vi.mock('@/lib/feature-flags/flag-store', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  ensureFlagDefinition: (...args: unknown[]) => mocks.ensureFlagDefinition(...args),
  getFlagDefinition: (...args: unknown[]) => mocks.getFlagDefinition(...args),
  updateFlagDefinition: (...args: unknown[]) => mocks.updateFlagDefinition(...args),
  setFlagKillSwitch: (...args: unknown[]) => mocks.setFlagKillSwitch(...args),
  listFlagDefinitions: (...args: unknown[]) => mocks.listFlagDefinitions(...args),
  archiveFlagDefinition: vi.fn(),
  deleteFlagOverride: vi.fn(),
  getActiveFlagDefinitions: vi.fn(async () => []),
  getSubjectOverrides: vi.fn(async () => []),
  insertFlagDefinition: vi.fn(),
  listFlagOverrides: vi.fn(),
  resetFlagDefinitionCache: vi.fn(),
  restoreFlagDefinition: vi.fn(),
  upsertFlagOverride: vi.fn(),
}));

vi.mock('@/lib/feature-flags/tenant-lockdown', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  listLockedDownTenants: (...args: unknown[]) => mocks.listLockedDownTenants(...args),
}));

const audits = vi.hoisted(() => ({
  readLastAuditedChanges: vi.fn(async (..._args: unknown[]) => new Map()),
  readRecentAuditedChanges: vi.fn(async (..._args: unknown[]) => [] as unknown[]),
}));
vi.mock('@/lib/server/audit-last-change', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ...audits,
}));

import { modelRegistry } from '@agiworkforce/model-registry';
import { getModelMetadataById, normalizeModelId } from '@agiworkforce/types';
import { killSwitchConfirmation } from '@/features/admin/lib/operator-actions';
import { CEO_VIEWER } from '@/lib/server/audit-last-change';
import { killSwitchReleaseConfirmation } from '@/features/admin/lib/kill-switch-phrase';
import {
  actAs,
  capabilityOf,
  expectCapabilityGate,
  stepUpHeaders,
  userIdOf,
  type ActorName,
} from '../../__tests__/staff-actors';
import {
  describeKillSwitchKey,
  killSwitchDefinition,
  modelKillSwitchKey,
  providerKillSwitchKey,
  routeKillSwitchKey,
} from '@/lib/feature-flags/kill-switches';
import { DELETE as clearRange, GET as list, POST as engage } from './route';

const SUBJECT = 'can_use_voice';
const KEY = 'capability.can_use_voice';
const REASON = 'Voice stops responding on this build and a fix is on its way.';
const CONFIRM = killSwitchConfirmation(SUBJECT);
const RELEASE = killSwitchReleaseConfirmation(SUBJECT);

const STORED = {
  key: KEY,
  description: 'Open unless the voice capability is switched off.',
  killSwitch: false,
  variants: ['on', 'off'],
  defaultVariant: 'on',
  rules: [] as unknown[],
  expiresAt: null,
  archivedAt: null,
  version: 1,
  createdAt: '2026-09-20T00:00:00.000Z',
  updatedAt: '2026-09-20T00:00:00.000Z',
};

/** The page binds its proof to `scope:subject`, and a lifted range to its capability. */
function proofTarget(method: string, body: unknown): string {
  const { scope = 'capability', subject = SUBJECT } = (body ?? {}) as {
    scope?: string;
    subject?: string;
  };
  return method === 'DELETE' ? `capability:${subject}` : `${scope}:${subject}`;
}

function request(
  method: string,
  body?: unknown,
  options: { actor?: ActorName; proof?: boolean } = {},
): NextRequest {
  const { actor = 'ceo', proof = true } = options;
  return new NextRequest('http://localhost:3000/api/admin/feature-flags/kill-switches', {
    method,
    headers: {
      'content-type': 'application/json',
      ...(method !== 'GET' && proof
        ? stepUpHeaders(actor, 'admin.kill_switch', proofTarget(method, body))
        : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function versionRule(id: string) {
  return { id, conditions: { clientVersion: { max: '3.2' } }, bucketBy: 'user', variant: 'off' };
}

beforeEach(() => {
  vi.clearAllMocks();
  actAs('ceo');
  mocks.ensureFlagDefinition.mockResolvedValue(STORED);
  mocks.updateFlagDefinition.mockImplementation(async (input: unknown) => ({
    ...STORED,
    ...(input as object),
    version: 2,
  }));
});

describe('closing one capability for one range of builds', () => {
  it('writes the range, the surfaces and the sentence the caller will be shown', async () => {
    const response = await engage(
      request('POST', {
        scope: 'capability',
        subject: SUBJECT,
        engaged: true,
        confirm: CONFIRM,
        range: { max: '3.2', surfaces: ['ios'], reason: REASON, incident: 'INC-42' },
      }),
    );

    expect(response.status).toBe(200);
    const [written] = mocks.updateFlagDefinition.mock.calls[0] as [
      { key: string; description: string; rules: { id: string; conditions: unknown }[] },
    ];
    expect(written.key).toBe(KEY);
    expect(written.description).toBe(`${REASON} (incident INC-42)`);
    expect(written.rules).toEqual([
      {
        id: 'disabled-inc-42',
        conditions: { clientVersion: { max: '3.2' }, surfaces: ['ios'] },
        bucketBy: 'user',
        variant: 'off',
      },
    ]);
    expect(mocks.setFlagKillSwitch).not.toHaveBeenCalled();
  });

  it('records the incident on the audit trail', async () => {
    await engage(
      request('POST', {
        scope: 'capability',
        subject: SUBJECT,
        engaged: true,
        confirm: CONFIRM,
        range: { min: '3.0', max: '3.2', reason: REASON, incident: 'INC-42' },
      }),
    );

    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: userIdOf('ceo'),
        detail: expect.objectContaining({
          resourceId: KEY,
          status: 'disabled_for_versions:INC-42',
        }),
      }),
    );
  });

  it('leaves a second incident on the same switch closed', async () => {
    mocks.ensureFlagDefinition.mockResolvedValue({
      ...STORED,
      rules: [versionRule('disabled-inc-7')],
    });

    await engage(
      request('POST', {
        scope: 'capability',
        subject: SUBJECT,
        engaged: true,
        confirm: CONFIRM,
        range: { max: '3.2', reason: REASON, incident: 'INC-42' },
      }),
    );

    const [written] = mocks.updateFlagDefinition.mock.calls[0] as [{ rules: { id: string }[] }];
    expect(written.rules.map((rule) => rule.id)).toEqual(['disabled-inc-7', 'disabled-inc-42']);
  });

  it('refuses a range on anything but a capability', async () => {
    const response = await engage(
      request('POST', {
        scope: 'model',
        subject: 'some-model',
        engaged: true,
        confirm: CONFIRM,
        range: { max: '3.2', reason: REASON, incident: 'INC-42' },
      }),
    );

    expect(response.status).toBe(400);
    expect(mocks.updateFlagDefinition).not.toHaveBeenCalled();
  });

  it('refuses a range that says it is opening something', async () => {
    const response = await engage(
      request('POST', {
        scope: 'capability',
        subject: SUBJECT,
        engaged: false,
        range: { max: '3.2', reason: REASON, incident: 'INC-42' },
      }),
    );

    expect(response.status).toBe(400);
    expect(mocks.updateFlagDefinition).not.toHaveBeenCalled();
  });

  it('refuses a range with no reason to show the person who hits it', async () => {
    const response = await engage(
      request('POST', {
        scope: 'capability',
        subject: SUBJECT,
        engaged: true,
        confirm: CONFIRM,
        range: { max: '3.2', reason: 'broken', incident: 'INC-42' },
      }),
    );

    expect(response.status).toBe(400);
    expect(mocks.updateFlagDefinition).not.toHaveBeenCalled();
  });

  it('still throws the whole switch when no range is given', async () => {
    mocks.setFlagKillSwitch.mockResolvedValue({ ...STORED, killSwitch: true, version: 2 });

    const response = await engage(
      request('POST', { scope: 'capability', subject: SUBJECT, engaged: true, confirm: CONFIRM }),
    );

    expect(response.status).toBe(200);
    expect(mocks.setFlagKillSwitch).toHaveBeenCalledWith(KEY, true);
    expect(mocks.updateFlagDefinition).not.toHaveBeenCalled();
  });

  it('answers not found to anyone who is not a platform operator', async () => {
    actAs('nobody');

    const response = await engage(
      request('POST', {
        scope: 'capability',
        subject: SUBJECT,
        engaged: true,
        confirm: CONFIRM,
        range: { max: '3.2', reason: REASON, incident: 'INC-42' },
      }),
    );

    expect(response.status).toBe(404);
    expect(mocks.updateFlagDefinition).not.toHaveBeenCalled();
  });
});

describe('lifting one incident off a capability', () => {
  it('removes that incident and leaves every other range closed', async () => {
    mocks.getFlagDefinition.mockResolvedValue({
      ...STORED,
      rules: [versionRule('disabled-inc-7'), versionRule('disabled-inc-42')],
    });

    const response = await clearRange(
      request('DELETE', { subject: SUBJECT, incident: 'INC-42', confirm: RELEASE }),
    );

    expect(response.status).toBe(200);
    const [written] = mocks.updateFlagDefinition.mock.calls[0] as [{ rules: { id: string }[] }];
    expect(written.rules.map((rule) => rule.id)).toEqual(['disabled-inc-7']);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        detail: expect.objectContaining({ status: 'version_disable_cleared:INC-42' }),
      }),
    );
  });

  it('changes nothing when that incident held nothing off', async () => {
    mocks.getFlagDefinition.mockResolvedValue({
      ...STORED,
      rules: [versionRule('disabled-inc-7')],
    });

    const response = await clearRange(
      request('DELETE', { subject: SUBJECT, incident: 'INC-42', confirm: RELEASE }),
    );

    expect(response.status).toBe(404);
    expect(mocks.updateFlagDefinition).not.toHaveBeenCalled();
  });

  it('refuses a capability the registry does not name', async () => {
    const response = await clearRange(
      request('DELETE', { subject: 'can_do_anything', incident: 'INC-42' }),
    );

    expect(response.status).toBe(400);
    expect(mocks.getFlagDefinition).not.toHaveBeenCalled();
  });
});

type ImportedModule0 = typeof import('@/lib/feature-flags/flag-store');

describe('typed confirmation for switching something off', () => {
  it('refuses to switch a capability off without the typed phrase and writes nothing', async () => {
    const response = await engage(
      request('POST', { scope: 'capability', subject: SUBJECT, engaged: true }),
    );

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(mocks.setFlagKillSwitch).not.toHaveBeenCalled();
    expect(mocks.updateFlagDefinition).not.toHaveBeenCalled();
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
  });

  it('refuses a phrase that names a different subject', async () => {
    const response = await engage(
      request('POST', {
        scope: 'capability',
        subject: SUBJECT,
        engaged: true,
        confirm: killSwitchConfirmation('something_else'),
      }),
    );

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(mocks.setFlagKillSwitch).not.toHaveBeenCalled();
  });

  it('asks for a phrase to switch back on as well, since that reaches everyone it covers', async () => {
    mocks.ensureFlagDefinition.mockResolvedValue({ ...STORED, killSwitch: true });
    mocks.setFlagKillSwitch.mockResolvedValue({ ...STORED, killSwitch: false, version: 2 });

    for (const confirm of [undefined, CONFIRM, 'turn on something_else']) {
      const refused = await engage(
        request('POST', {
          scope: 'capability',
          subject: SUBJECT,
          engaged: false,
          ...(confirm === undefined ? {} : { confirm }),
        }),
      );
      expect(refused.status).toBe(400);
    }
    expect(mocks.setFlagKillSwitch).not.toHaveBeenCalled();

    const response = await engage(
      request('POST', { scope: 'capability', subject: SUBJECT, engaged: false, confirm: RELEASE }),
    );

    expect(response.status).toBe(200);
    expect(mocks.setFlagKillSwitch).toHaveBeenCalledWith(KEY, false);
  });

  it('asks for the phrase before lifting a range too', async () => {
    mocks.getFlagDefinition.mockResolvedValue({
      ...STORED,
      rules: [versionRule('disabled-inc-42')],
    });

    const response = await clearRange(request('DELETE', { subject: SUBJECT, incident: 'INC-42' }));

    expect(response.status).toBe(400);
    expect(mocks.updateFlagDefinition).not.toHaveBeenCalled();
  });
});

describe('kill switch listing', () => {
  const CHANGE = {
    actorId: 'operator_1',
    actorLabel: 'ops@example.com',
    at: '2026-11-30T10:00:00.000Z',
    status: 'restored',
    before: ['engaged'],
    after: ['released'],
  };

  it('lists who last changed each switch, including a released one that can be rolled back', async () => {
    actAs('ceo');
    mocks.listFlagDefinitions.mockResolvedValue([]);
    audits.readRecentAuditedChanges.mockResolvedValue([
      { resourceId: KEY, change: CHANGE },
      { resourceId: 'composer.voice_mode', change: CHANGE },
    ]);

    const response = await list(
      new NextRequest('http://localhost:3000/api/admin/feature-flags/kill-switches'),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.recent).toEqual([
      { key: KEY, scope: 'capability', subject: SUBJECT, lastChange: CHANGE },
    ]);
    expect(audits.readRecentAuditedChanges).toHaveBeenCalledWith(
      'feature_flag_changed',
      ['killed', 'restored'],
      expect.any(Number),
      undefined,
      CEO_VIEWER,
    );
  });
});

describe('kill switches by staff role', () => {
  const ENGAGE = { scope: 'capability', subject: SUBJECT, engaged: true, confirm: CONFIRM };

  beforeEach(() => {
    mocks.setFlagKillSwitch.mockResolvedValue({ ...STORED, killSwitch: true, version: 2 });
    mocks.listLockedDownTenants.mockResolvedValue(['tenant_9'] as never);
  });

  it('opens for the CEO, Operations and Engineering and 404s for everyone else', async () => {
    const list404 = () =>
      list(new NextRequest('http://localhost:3000/api/admin/feature-flags/kill-switches'));
    await expectCapabilityGate(capabilityOf('GET', 'admin/feature-flags/kill-switches'), list404);
    await expectCapabilityGate(capabilityOf('POST', 'admin/feature-flags/kill-switches'), () =>
      engage(request('POST', { bad: true }, { proof: false })),
    );
    await expectCapabilityGate(capabilityOf('DELETE', 'admin/feature-flags/kill-switches'), () =>
      clearRange(request('DELETE', { bad: true }, { proof: false })),
    );
  });

  it('shows the locked-down workspaces to the CEO only', async () => {
    const read = async (actor: ActorName) => {
      actAs(actor);
      const response = await list(
        new NextRequest('http://localhost:3000/api/admin/feature-flags/kill-switches'),
      );
      return (await response.json()) as { lockedDownTenants: string[] };
    };

    expect((await read('ceo')).lockedDownTenants).toEqual(['tenant_9']);
    expect((await read('operations')).lockedDownTenants).toEqual([]);
    expect((await read('engineering')).lockedDownTenants).toEqual([]);
  });

  it.each(['operations', 'engineering'] as const)(
    'lets %s switch off with a proof',
    async (actor) => {
      actAs(actor);

      const response = await engage(request('POST', ENGAGE, { actor }));

      expect(response.status).toBe(200);
      expect(mocks.setFlagKillSwitch).toHaveBeenCalledWith(KEY, true);
      expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: userIdOf(actor),
          details: expect.objectContaining({
            action: 'kill_switch_engaged',
            actorRole: actor,
            target: `capability:${SUBJECT}`,
            before: ['engaged=false'],
            after: ['engaged=true'],
          }),
        }),
        { required: true },
      );
    },
  );

  it('records a release with the state it replaced', async () => {
    mocks.ensureFlagDefinition.mockResolvedValue({ ...STORED, killSwitch: true });
    mocks.setFlagKillSwitch.mockResolvedValue({ ...STORED, killSwitch: false, version: 2 });
    mocks.listFlagDefinitions.mockResolvedValue([{ ...STORED, killSwitch: true }] as never);

    await engage(request('POST', { ...ENGAGE, engaged: false, confirm: RELEASE }));

    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        details: expect.objectContaining({
          action: 'kill_switch_released',
          actorRole: 'platform_admin',
          before: ['engaged=true'],
          after: ['engaged=false'],
        }),
      }),
      { required: true },
    );
  });

  it('records nothing when the switch already holds the requested state', async () => {
    mocks.ensureFlagDefinition.mockResolvedValue({ ...STORED, killSwitch: true });
    mocks.listFlagDefinitions.mockResolvedValue([{ ...STORED, killSwitch: true }] as never);

    const response = await engage(request('POST', ENGAGE));

    expect(response.status).toBe(200);
    expect(mocks.setFlagKillSwitch).not.toHaveBeenCalled();
    expect(mocks.logSecurityEvent).not.toHaveBeenCalled();
  });

  it('refuses switching off, back on and lifting a range without a fresh proof', async () => {
    const bare = { proof: false } as const;
    const attempts = [
      engage(request('POST', ENGAGE, bare)),
      engage(request('POST', { ...ENGAGE, engaged: false, confirm: RELEASE }, bare)),
      clearRange(
        request('DELETE', { subject: SUBJECT, incident: 'INC-42', confirm: RELEASE }, bare),
      ),
    ];
    for (const response of await Promise.all(attempts)) {
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ error: { code: 'STEP_UP_REQUIRED' } });
    }
    expect(mocks.setFlagKillSwitch).not.toHaveBeenCalled();
    expect(mocks.updateFlagDefinition).not.toHaveBeenCalled();
    expect(mocks.logSecurityEvent).not.toHaveBeenCalled();
  });

  it('refuses a proof minted for another subject', async () => {
    const request404 = new NextRequest(
      'http://localhost:3000/api/admin/feature-flags/kill-switches',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...stepUpHeaders('ceo', 'admin.kill_switch', 'capability:something_else'),
        },
        body: JSON.stringify(ENGAGE),
      },
    );

    expect((await engage(request404)).status).toBe(403);
    expect(mocks.setFlagKillSwitch).not.toHaveBeenCalled();
  });
});

describe('switching a model, provider or route off and back on', () => {
  const MODEL_KEYS = Object.keys(modelRegistry.models);
  const ROUTES: Record<string, { provider: string }> = modelRegistry.routes;
  const READ_KEYS = [
    ...MODEL_KEYS.map(modelKillSwitchKey),
    ...Object.keys(ROUTES).map(routeKillSwitchKey),
    ...new Set(Object.values(ROUTES).map((route) => providerKillSwitchKey(route.provider))),
  ];
  const providerIds = MODEL_KEYS.flatMap((key) => {
    const apiModelId = getModelMetadataById(key)?.apiModelId;
    return apiModelId &&
      normalizeModelId(apiModelId) === key &&
      !READ_KEYS.includes(modelKillSwitchKey(apiModelId))
      ? [{ apiModelId, key }]
      : [];
  });

  function send(scope: string, subject: string, engaged: boolean) {
    const phrase = engaged ? killSwitchConfirmation : killSwitchReleaseConfirmation;
    return engage(request('POST', { scope, subject, engaged, confirm: phrase(subject) }));
  }

  beforeEach(() => {
    mocks.ensureFlagDefinition.mockImplementation(async (input: { key: string }) => ({
      ...STORED,
      ...input,
    }));
    mocks.setFlagKillSwitch.mockImplementation(async (key: string, killSwitch: boolean) => ({
      ...STORED,
      key,
      killSwitch,
    }));
  });

  function storeSwitchedOff(key: string) {
    const stored = { ...STORED, ...killSwitchDefinition(key, key), killSwitch: true };
    mocks.listFlagDefinitions.mockResolvedValue([stored] as never);
    mocks.ensureFlagDefinition.mockResolvedValue(stored);
  }

  it('refuses the id a provider uses and names the catalog id, since no reader reads the first', async () => {
    expect(providerIds.length).toBeGreaterThan(0);
    const { apiModelId, key } = providerIds[0]!;

    const response = await send('model', apiModelId, true);

    expect(response.status).toBe(400);
    expect(JSON.stringify(await response.json())).toContain(key);
    expect(mocks.setFlagKillSwitch).not.toHaveBeenCalled();
  });

  it('refuses a provider no route runs through', async () => {
    const response = await send('provider', 'ollama', true);

    expect(response.status).toBe(400);
    expect(mocks.setFlagKillSwitch).not.toHaveBeenCalled();
  });

  it.each([
    ['model', MODEL_KEYS],
    ['route', Object.keys(ROUTES)],
    ['provider', [...new Set(Object.values(ROUTES).map((route) => route.provider))]],
  ])('switches off every %s under a key the inference reader reads', async (scope, subjects) => {
    for (const subject of subjects) {
      mocks.setFlagKillSwitch.mockClear();
      expect((await send(scope, subject, true)).status).toBe(200);
      expect(READ_KEYS).toContain(mocks.setFlagKillSwitch.mock.calls[0]?.[0]);
    }
  });

  it('switches every one back on, and off again, from the subject the list shows', async () => {
    for (const key of READ_KEYS) {
      const { scope, subject } = describeKillSwitchKey(key);
      storeSwitchedOff(key);
      mocks.setFlagKillSwitch.mockClear();
      expect((await send(scope, subject, false)).status).toBe(200);
      expect(mocks.setFlagKillSwitch).toHaveBeenCalledWith(key, false);

      mocks.listFlagDefinitions.mockResolvedValue([]);
      mocks.ensureFlagDefinition.mockResolvedValue({ ...STORED, key });
      expect((await send(scope, subject, true)).status).toBe(200);
      expect(mocks.setFlagKillSwitch).toHaveBeenCalledWith(key, true);
    }
  });

  it('switches back on a subject the catalog no longer holds', async () => {
    storeSwitchedOff('model.retired-model');

    expect((await send('model', 'retired-model', false)).status).toBe(200);
    expect(mocks.setFlagKillSwitch).toHaveBeenCalledWith('model.retired-model', false);
  });

  it('answers not found, before asking for a proof, when that switch is not stored', async () => {
    mocks.listFlagDefinitions.mockResolvedValue([]);

    const response = await engage(
      request(
        'POST',
        {
          scope: 'model',
          subject: 'retired-model',
          engaged: false,
          confirm: killSwitchReleaseConfirmation('retired-model'),
        },
        { proof: false },
      ),
    );

    expect(response.status).toBe(404);
    expect(mocks.ensureFlagDefinition).not.toHaveBeenCalled();
  });
});
