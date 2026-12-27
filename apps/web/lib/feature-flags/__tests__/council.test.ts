import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BILLING_PLAN_CAPABILITY_TIERS } from '@agiworkforce/types';

type FlagStoreModule = typeof import('../flag-store');
type SecurityAuditModule = typeof import('@/lib/security-audit');

const store = vi.hoisted(() => ({
  ensureFlagDefinition: vi.fn(),
  getActiveFlagDefinitions: vi.fn(),
  getFlagDefinition: vi.fn(),
  getSubjectOverrides: vi.fn(),
  upsertFlagOverride: vi.fn(),
}));
const settings = vi.hoisted(() => ({ plans: [] as readonly string[] }));
const neonQuery = vi.hoisted(() => vi.fn());

type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type SettingsRegistryModule = typeof import('@/lib/server/settings-registry');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({ query: neonQuery }),
}));
vi.mock('../flag-store', async (importOriginal) => ({
  ...(await importOriginal<FlagStoreModule>()),
  ...store,
}));
vi.mock('@/lib/server/settings-registry', async (importOriginal) => ({
  ...(await importOriginal<SettingsRegistryModule>()),
  readSetting: vi.fn(async (key: string) => {
    if (key !== 'council_plans') throw new Error(`unexpected setting ${key}`);
    return settings.plans;
  }),
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(async () => undefined),
}));

import { COUNCIL_RELEASE_FLAG_KEY, councilReleaseDefinition } from '../council';
import {
  clearCouncilTablesCache,
  closedCouncilCapabilities,
  readCouncilPlanOpen,
  readCouncilReleased,
} from '../council-gate';
import type { FlagSubject } from '../evaluate-flags';
import { setFlagOverride } from '../flag-admin-service';
import { FeatureFlagConfigSchema } from '../flag-config';
import { FlagDefinitionInputSchema, type FlagDefinition, type FlagRule } from '../flag-definition';
import { archivableStaleFlags, findStaleFlags } from '../stale-flags';

const NOW = Date.parse('2026-12-26T12:00:00.000Z');
const DAY_MS = 86_400_000;

const subject = (overrides: Partial<FlagSubject> = {}): FlagSubject => ({
  userId: 'user-1',
  workspaceId: null,
  role: null,
  plan: 'premium',
  region: 'us',
  country: null,
  surface: 'web',
  clientVersion: null,
  ...overrides,
});

function flag(patch: Partial<FlagDefinition> = {}): FlagDefinition {
  return {
    ...councilReleaseDefinition(),
    version: 1,
    archivedAt: null,
    createdAt: new Date(NOW - 400 * DAY_MS).toISOString(),
    updatedAt: new Date(NOW - 300 * DAY_MS).toISOString(),
    ...patch,
  };
}

function rule(patch: Partial<FlagRule>): FlagRule {
  return { id: 'r1', conditions: {}, bucketBy: 'user', variant: 'on', ...patch };
}

beforeEach(() => {
  vi.clearAllMocks();
  clearCouncilTablesCache();
  neonQuery.mockReset();
  neonQuery.mockResolvedValue([{ ready: true }]);
  store.getActiveFlagDefinitions.mockResolvedValue([]);
  store.getSubjectOverrides.mockResolvedValue([]);
  settings.plans = BILLING_PLAN_CAPABILITY_TIERS.council;
});

describe('the Council release flag', () => {
  it('is released while nobody created the flag', async () => {
    await expect(readCouncilReleased(subject(), NOW)).resolves.toBe(true);
    expect(store.getActiveFlagDefinitions).toHaveBeenCalledWith(
      NOW,
      expect.objectContaining({ failClosed: true }),
    );
  });

  it('is refused when the flag store or its overrides cannot be read', async () => {
    store.getActiveFlagDefinitions.mockRejectedValue(new Error('store down'));
    await expect(readCouncilReleased(subject(), NOW)).resolves.toBe(false);

    store.getActiveFlagDefinitions.mockResolvedValue([flag()]);
    store.getSubjectOverrides.mockRejectedValue(new Error('store down'));
    await expect(readCouncilReleased(subject(), NOW)).resolves.toBe(false);
  });

  it('is off for everyone when the flag is off or its kill switch is pulled', async () => {
    store.getActiveFlagDefinitions.mockResolvedValue([flag({ defaultVariant: 'off' })]);
    await expect(readCouncilReleased(subject(), NOW)).resolves.toBe(false);

    store.getActiveFlagDefinitions.mockResolvedValue([flag({ killSwitch: true })]);
    await expect(readCouncilReleased(subject(), NOW)).resolves.toBe(false);
  });

  it('narrows by plan, workspace, person and percentage', async () => {
    const only = async (conditions: FlagRule['conditions'], who: FlagSubject) => {
      store.getActiveFlagDefinitions.mockResolvedValue([
        flag({ defaultVariant: 'off', rules: [rule({ conditions })] }),
      ]);
      return readCouncilReleased(who, NOW);
    };

    expect(await only({ plans: ['ultra'] }, subject())).toBe(false);
    expect(await only({ plans: ['ultra'] }, subject({ plan: 'ultra' }))).toBe(true);
    expect(await only({ workspaceIds: ['w1'] }, subject())).toBe(false);
    expect(await only({ workspaceIds: ['w1'] }, subject({ workspaceId: 'w1' }))).toBe(true);
    expect(await only({ userIds: ['user-2'] }, subject())).toBe(false);
    expect(await only({ userIds: ['user-1'] }, subject())).toBe(true);

    store.getActiveFlagDefinitions.mockResolvedValue([
      flag({ defaultVariant: 'off', rules: [rule({ rollout: { percentage: 50 } })] }),
    ]);
    const answers = await Promise.all(
      Array.from({ length: 60 }, (_unused, index) =>
        readCouncilReleased(subject({ userId: `user-${index}` }), NOW),
      ),
    );
    expect(new Set(answers)).toEqual(new Set([true, false]));
  });

  it('is created on when staff name one account, so the rest keep Council', async () => {
    const definition = councilReleaseDefinition();
    expect(FlagDefinitionInputSchema.safeParse(definition).success).toBe(true);
    store.ensureFlagDefinition.mockResolvedValue(flag());
    const off = {
      subject: 'user' as const,
      subjectId: 'user-1',
      variant: 'off',
      expiresAt: null,
    };

    await setFlagOverride(
      { userId: 'operator-1', request: new Request('https://agiworkforce.com/api/admin') },
      COUNCIL_RELEASE_FLAG_KEY,
      off,
    );

    expect(store.ensureFlagDefinition).toHaveBeenCalledWith(
      expect.objectContaining({ key: COUNCIL_RELEASE_FLAG_KEY, defaultVariant: 'on', rules: [] }),
    );
    store.getActiveFlagDefinitions.mockResolvedValue([flag()]);
    store.getSubjectOverrides.mockResolvedValue([{ ...off, flagKey: COUNCIL_RELEASE_FLAG_KEY }]);
    await expect(readCouncilReleased(subject(), NOW)).resolves.toBe(false);
    await expect(readCouncilReleased(subject({ userId: 'user-2' }), NOW)).resolves.toBe(true);
  });

  it('is never archived by the cleanup, which would open what it closed', () => {
    const config = FeatureFlagConfigSchema.parse({});
    expect(findStaleFlags([flag()], NOW, config)).toEqual([]);

    const expired = findStaleFlags(
      [flag({ defaultVariant: 'off', expiresAt: new Date(NOW - DAY_MS).toISOString() })],
      NOW,
      config,
    );
    expect(expired).toEqual([expect.objectContaining({ reason: 'expired' })]);
    expect(archivableStaleFlags(expired, config)).toEqual([]);
  });
});

describe('Council before its tables exist', () => {
  it('is closed, and asks again only after a minute, until the migration lands', async () => {
    neonQuery.mockResolvedValue([{ ready: false }]);
    await expect(readCouncilReleased(subject(), NOW)).resolves.toBe(false);
    await expect(closedCouncilCapabilities(subject(), NOW + 1_000)).resolves.toEqual([
      'canUseCouncil',
    ]);
    expect(neonQuery).toHaveBeenCalledTimes(1);

    neonQuery.mockResolvedValue([{ ready: true }]);
    await expect(readCouncilReleased(subject(), NOW + 59_000)).resolves.toBe(false);
    await expect(readCouncilReleased(subject(), NOW + 60_000)).resolves.toBe(true);
    expect(neonQuery).toHaveBeenCalledTimes(2);
  });

  it('asks once when they exist, however many callers and however long the process lives', async () => {
    const together = await Promise.all([
      readCouncilReleased(subject(), NOW),
      readCouncilReleased(subject({ userId: 'user-2' }), NOW),
    ]);
    expect(together).toEqual([true, true]);
    await expect(readCouncilReleased(subject(), NOW + 30 * DAY_MS)).resolves.toBe(true);
    expect(neonQuery).toHaveBeenCalledTimes(1);
    expect(String(neonQuery.mock.calls[0]?.[0])).toContain("to_regclass('public.councils')");
  });

  it('is refused when the question fails, and asked again on the next call', async () => {
    neonQuery.mockRejectedValueOnce(new Error('connection reset'));
    await expect(readCouncilReleased(subject(), NOW)).resolves.toBe(false);
    await expect(readCouncilReleased(subject(), NOW)).resolves.toBe(true);
  });

  it('does not open a council the flag closed', async () => {
    store.getActiveFlagDefinitions.mockResolvedValue([flag({ defaultVariant: 'off' })]);
    await expect(readCouncilReleased(subject(), NOW)).resolves.toBe(false);
  });
});

describe('the plans staff leave Council on for', () => {
  it('opens every plan that includes it by default, and never a plan that does not', async () => {
    for (const plan of BILLING_PLAN_CAPABILITY_TIERS.council) {
      await expect(readCouncilPlanOpen(plan), plan).resolves.toBe(true);
    }
    settings.plans = ['free', 'premium'];
    for (const plan of ['free', 'local-only', 'byok', '', null]) {
      await expect(readCouncilPlanOpen(plan), String(plan)).resolves.toBe(false);
    }
  });

  it('closes a plan staff took off', async () => {
    settings.plans = ['max', 'ultra'];
    await expect(readCouncilPlanOpen('premium')).resolves.toBe(false);
    await expect(readCouncilPlanOpen('ultra')).resolves.toBe(true);
  });
});

describe('what the handshake is told to close', () => {
  it('is nothing while Council is released on the plan', async () => {
    await expect(closedCouncilCapabilities(subject(), NOW)).resolves.toEqual([]);
  });

  it('is Council when it is not released, or staff took the plan off', async () => {
    store.getActiveFlagDefinitions.mockResolvedValue([flag({ defaultVariant: 'off' })]);
    await expect(closedCouncilCapabilities(subject(), NOW)).resolves.toEqual(['canUseCouncil']);

    store.getActiveFlagDefinitions.mockResolvedValue([]);
    settings.plans = ['ultra'];
    await expect(closedCouncilCapabilities(subject(), NOW)).resolves.toEqual(['canUseCouncil']);
  });

  it('leaves a plan without Council to the plan layer, unless no plan is open', async () => {
    const free = subject({ plan: 'free' });
    await expect(closedCouncilCapabilities(free, NOW)).resolves.toEqual([]);

    settings.plans = [];
    await expect(closedCouncilCapabilities(free, NOW)).resolves.toEqual(['canUseCouncil']);
  });
});
