import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type AuditLastChangeModule = typeof import('@/lib/server/audit-last-change');

vi.mock('server-only', () => ({}));

const state = vi.hoisted(() => ({
  rows: new Map<string, unknown>(),
  /** The audit records written, newest last, as the table would hold them. */
  audits: [] as Array<{
    user_id: string | null;
    created_at: string;
    details: Record<string, unknown>;
  }>,
  readFails: false,
  auditFails: false,
  queries: [] as string[],
  limits: {
    support_grant_max_microusd: 50_000_000,
    finance_refund_max_microusd: 100_000_000,
    test_account_override_days: 30,
  } as Record<string, number>,
  limitRollback: null as Record<string, number> | null,
  limitUpdates: [] as Array<{ patch: unknown; status: unknown }>,
}));

function handle(): DatabaseAdapter {
  const db = {
    query: vi.fn(async (sql: string, params?: unknown[]) => {
      state.queries.push(sql);
      if (sql.includes('pg_advisory_xact_lock')) return [];
      if (sql.startsWith('select key, value from public.platform_settings')) {
        if (state.readFails) throw new Error('relation does not exist');
        return [...state.rows].map(([key, value]) => ({ key, value }));
      }
      if (sql.includes('select value from public.platform_settings where key')) {
        const key = String(params?.[0]);
        return state.rows.has(key) ? [{ value: state.rows.get(key) }] : [];
      }
      if (sql.includes('from public.security_audit_logs')) {
        const keys = (params?.[2] as string[]) ?? [];
        const newest = new Map<string, (typeof state.audits)[number]>();
        for (const audit of state.audits) {
          const id = String(audit.details['resource_id']);
          if (keys.includes(id)) newest.set(id, audit);
        }
        return [...newest].map(([resource_id, audit]) => ({ resource_id, ...audit }));
      }
      return [];
    }),
    execute: vi.fn(async (sql: string, params?: unknown[]) => {
      if (sql.startsWith('insert into public.platform_settings')) {
        state.rows.set(String(params?.[0]), JSON.parse(String(params?.[1])));
        return 1;
      }
      if (sql.startsWith('delete from public.platform_settings')) {
        state.rows.delete(String(params?.[0]));
        return 1;
      }
      return 0;
    }),
    transaction: vi.fn(async (work: (tx: DatabaseAdapter) => Promise<unknown>) => {
      const snapshot = new Map(state.rows);
      const audits = state.audits.length;
      try {
        return await work(db);
      } catch (error) {
        state.rows = snapshot;
        state.audits.length = audits;
        throw error;
      }
    }),
  } as unknown as DatabaseAdapter;
  return db;
}

vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => handle(),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(
    async (event: { userId?: string; detail?: Record<string, unknown>; required?: boolean }) => {
      if (state.auditFails) throw new Error('audit insert failed');
      state.audits.push({
        user_id: event.userId ?? null,
        created_at: new Date(1_700_000_000_000 + state.audits.length * 1000).toISOString(),
        details: {
          ...event.detail,
          resource_type: event.detail?.['resourceType'],
          resource_id: event.detail?.['resourceId'],
        },
      });
    },
  ),
}));
vi.mock('@/lib/server/audit-last-change', async (importOriginal) => ({
  ...(await importOriginal<AuditLastChangeModule>()),
  resolveActorLabels: vi.fn(
    async (ids: string[]) => new Map(ids.map((id) => [id, `${id}@example.test`])),
  ),
  readLastAuditedChangesByChangedKey: vi.fn(async () => new Map()),
}));
vi.mock('@/lib/server/staff-limits', async (importOriginal) => ({
  ...(await importOriginal<StaffLimitsModule>()),
  readStaffLimitDefaults: vi.fn(async () => ({
    support_grant_max_microusd: 50_000_000,
    finance_refund_max_microusd: 100_000_000,
    test_account_override_days: 30,
  })),
  readStaffLimitsView: vi.fn(async () => ({
    limits: state.limits,
    lastChange: null,
    rollback: state.limitRollback,
  })),
  updateStaffLimits: vi.fn(
    async (_actor: unknown, patch: Record<string, number>, status: unknown) => {
      state.limitUpdates.push({ patch, status });
      Object.assign(state.limits, patch);
    },
  ),
}));

import {
  SETTINGS_CACHE_TTL_MS,
  SETTINGS_FAILURE_RETRY_MS,
  SETTINGS_SOURCE,
  clearSettingsCache,
  listSettings,
  readSetting,
  readSettingStrict,
  resolveSetting,
  rollBackSetting,
  rollbackSourceOf,
  setSetting,
  settingEnvKeys,
} from './settings-registry';
import {
  PRODUCT_ANALYTICS_RETENTION_KEY,
  SETTING_DEFINITIONS,
  settingDefinition,
} from '@/features/admin/lib/settings-definitions';
import type { StaffContext } from '@/lib/server/staff-access';
import { readStaffLimitsView, updateStaffLimits } from '@/lib/server/staff-limits';

type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type StaffLimitsModule = typeof import('@/lib/server/staff-limits');

const ceo: StaffContext = { kind: 'platform_admin' };
const engineer: StaffContext = { kind: 'staff', role: 'engineering', email: 'e@example.test' };
const finance: StaffContext = { kind: 'staff', role: 'finance', email: 'f@example.test' };
const operations: StaffContext = { kind: 'staff', role: 'operations', email: 'o@example.test' };
const request = new Request('http://localhost:3000/api/admin/settings');
const act = (staff: StaffContext, userId = 'user_actor') => ({ userId, staff, request });

const GATE = 'route_health_max_ttft_p95_ratio';
const RETENTION = PRODUCT_ANALYTICS_RETENTION_KEY;

beforeEach(() => {
  state.rows = new Map();
  state.audits = [];
  state.readFails = false;
  state.auditFails = false;
  state.queries = [];
  state.limitRollback = null;
  state.limitUpdates = [];
  state.limits = {
    support_grant_max_microusd: 50_000_000,
    finance_refund_max_microusd: 100_000_000,
    test_account_override_days: 30,
  };
  clearSettingsCache();
  vi.useRealTimers();
  delete process.env['AGI_PRODUCT_ANALYTICS_RETENTION_DAYS'];
});

afterEach(() => {
  vi.useRealTimers();
  delete process.env['AGI_PRODUCT_ANALYTICS_RETENTION_DAYS'];
});

describe('how a setting resolves', () => {
  const definition = settingDefinition(RETENTION);
  if (!definition) throw new Error('retention is not defined');

  it('takes the stored value, then the deployment variable, then the default', () => {
    expect(resolveSetting(definition, 90, '120')).toMatchObject({ value: 90, source: 'override' });
    expect(resolveSetting(definition, undefined, '120')).toMatchObject({
      value: 120,
      source: 'env',
    });
    expect(resolveSetting(definition, undefined, undefined)).toMatchObject({
      value: 180,
      source: 'default',
    });
  });

  it('ignores a stored value outside the bounds and says why, then falls to the next source', () => {
    const resolved = resolveSetting(definition, 9000, '120');
    expect(resolved).toMatchObject({ value: 120, source: 'env' });
    expect(resolved.problem).toContain('ignored');
    expect(resolveSetting(definition, 'soon', undefined)).toMatchObject({
      value: 180,
      source: 'default',
    });
  });

  it('ignores a deployment variable that does not fit, with the variable named', () => {
    const resolved = resolveSetting(definition, undefined, '9999');
    expect(resolved).toMatchObject({ value: 180, source: 'default' });
    expect(resolved.problem).toContain('AGI_PRODUCT_ANALYTICS_RETENTION_DAYS');
    expect(resolveSetting(definition, undefined, 'soon').value).toBe(180);
    expect(resolveSetting(definition, undefined, '  ').source).toBe('default');
  });

  it('has a reader for every deployment variable a definition names, and for no other', () => {
    const named = SETTING_DEFINITIONS.flatMap((entry) => (entry.envVar ? [entry.envVar] : []));
    expect(settingEnvKeys().sort()).toEqual(named.sort());
  });
});

describe('reading a setting from a server consumer', () => {
  it('returns the default when nothing is stored', async () => {
    expect(await readSetting(GATE)).toBe(1.25);
  });

  it('returns a stored value and reuses it for the cache window', async () => {
    state.rows.set(GATE, 1.5);
    expect(await readSetting(GATE)).toBe(1.5);
    state.rows.set(GATE, 2);
    expect(await readSetting(GATE)).toBe(1.5);
    expect(state.queries.filter((sql) => sql.startsWith('select key, value')).length).toBe(1);
  });

  it('sees a change after the cache window passes', async () => {
    vi.useFakeTimers();
    state.rows.set(GATE, 1.5);
    expect(await readSetting(GATE)).toBe(1.5);
    state.rows.set(GATE, 2);
    vi.advanceTimersByTime(SETTINGS_CACHE_TTL_MS + 1);
    expect(await readSetting(GATE)).toBe(2);
  });

  it('never throws when the store cannot be read: the default stands, and the store is left alone for a moment', async () => {
    vi.useFakeTimers();
    state.readFails = true;
    expect(await readSetting(GATE)).toBe(1.25);
    expect(await readSetting(GATE)).toBe(1.25);
    expect(state.queries.filter((sql) => sql.startsWith('select key, value')).length).toBe(1);
    state.readFails = false;
    state.rows.set(GATE, 1.5);
    vi.advanceTimersByTime(SETTINGS_FAILURE_RETRY_MS + 1);
    expect(await readSetting(GATE)).toBe(1.5);
  });

  it('keeps serving the last good value through an outage', async () => {
    vi.useFakeTimers();
    state.rows.set(GATE, 1.5);
    expect(await readSetting(GATE)).toBe(1.5);
    state.readFails = true;
    vi.advanceTimersByTime(SETTINGS_CACHE_TTL_MS + 1);
    expect(await readSetting(GATE)).toBe(1.5);
  });

  it('serves the default for a stored value that no longer fits, instead of an out-of-bounds number', async () => {
    state.rows.set(GATE, 40);
    expect(await readSetting(GATE)).toBe(1.25);
  });

  it('uses the deployment variable as the bootstrap value until one is stored', async () => {
    process.env['AGI_PRODUCT_ANALYTICS_RETENTION_DAYS'] = '120';
    expect(await readSetting(RETENTION)).toBe(120);
    state.rows.set(RETENTION, 30);
    clearSettingsCache();
    expect(await readSetting(RETENTION)).toBe(30);
  });

  it('refuses a key that is not a stored setting, which the types already prevent', async () => {
    await expect(readSetting('support_grant_max_microusd' as never)).rejects.toThrow(
      'not a stored setting',
    );
  });
});

describe('reading a setting for something that cannot be undone', () => {
  it('answers with the stored value, the variable or the default when the store was read', async () => {
    expect(await readSettingStrict(RETENTION)).toEqual({ value: 180 });
    state.rows.set(RETENTION, 90);
    clearSettingsCache();
    expect(await readSettingStrict(RETENTION)).toEqual({ value: 90 });
    state.rows.delete(RETENTION);
    clearSettingsCache();
    process.env['AGI_PRODUCT_ANALYTICS_RETENTION_DAYS'] = '120';
    expect(await readSettingStrict(RETENTION)).toEqual({ value: 120 });
  });

  it('answers null when the store cannot be read, never the default', async () => {
    state.readFails = true;
    expect(await readSettingStrict(RETENTION)).toBeNull();
  });

  it('does not trust the last good value that the failure fallback keeps serving', async () => {
    vi.useFakeTimers();
    state.rows.set(RETENTION, 90);
    expect(await readSetting(RETENTION)).toBe(90);
    state.readFails = true;
    vi.advanceTimersByTime(SETTINGS_CACHE_TTL_MS + 1);
    expect(await readSetting(RETENTION)).toBe(90);
    expect(await readSettingStrict(RETENTION)).toBeNull();
  });

  it('does not trust a degraded cache entry even inside its retry window', async () => {
    state.readFails = true;
    expect(await readSetting(RETENTION)).toBe(180);
    state.readFails = false;
    expect(await readSettingStrict(RETENTION)).toEqual({ value: 180 });
  });

  it('answers null when a stored value no longer fits, or the variable does not parse', async () => {
    state.rows.set(RETENTION, 99999);
    expect(await readSettingStrict(RETENTION)).toBeNull();
    state.rows.delete(RETENTION);
    clearSettingsCache();
    process.env['AGI_PRODUCT_ANALYTICS_RETENTION_DAYS'] = '1.5';
    expect(await readSettingStrict(RETENTION)).toBeNull();
    process.env['AGI_PRODUCT_ANALYTICS_RETENTION_DAYS'] = 'soon';
    expect(await readSettingStrict(RETENTION)).toBeNull();
  });
});

describe('changing a setting', () => {
  it('stores the value, audits it with the role and the value before and after, and the consumer reads it cold', async () => {
    const view = await setSetting(act(ceo), GATE, 1.5);
    expect(view).toMatchObject({ key: GATE, value: 1.5, source: 'override', default: 1.25 });
    expect(state.rows.get(GATE)).toBe(1.5);
    expect(state.audits).toHaveLength(1);
    expect(state.audits[0]?.user_id).toBe('user_actor');
    expect(state.audits[0]?.details).toMatchObject({
      resource_type: 'platform_setting',
      resource_id: GATE,
      actorRole: 'platform_admin',
      source: SETTINGS_SOURCE,
      status: 'set',
      changedKeys: [GATE],
      changesBefore: [`${GATE}=null`],
      changesAfter: [`${GATE}=1.5`],
    });
    // Another instance, which has never read the store, sees the new value.
    clearSettingsCache();
    expect(await readSetting(GATE)).toBe(1.5);
  });

  it('records the role of a staff owner, not the CEO', async () => {
    await setSetting(act(engineer), 'test_account_list_limit', 50);
    expect(state.audits[0]?.details).toMatchObject({
      actorRole: 'engineering',
      changesAfter: ['test_account_list_limit=50'],
    });
  });

  it('refuses a service this server has no key for, and stores one it can run', async () => {
    vi.stubEnv('PERPLEXITY_API_KEY', '');
    await expect(setSetting(act(ceo), 'service_web_search', 'perplexity-standard')).rejects.toThrow(
      'needs a key on this server. Nothing changed.',
    );
    expect(state.rows.size).toBe(0);
    expect(state.audits).toHaveLength(0);

    vi.stubEnv('PERPLEXITY_API_KEY', 'test-key');
    const view = await setSetting(act(ceo), 'service_web_search', 'perplexity-standard');
    expect(view.choices?.find((choice) => choice.value === view.value)?.cost).toBe('0.5¢ a search');
    vi.unstubAllEnvs();
  });

  it('refuses a value outside the bounds and writes nothing', async () => {
    await expect(setSetting(act(ceo), GATE, 9)).rejects.toThrow('from 1 to 3');
    await expect(setSetting(act(ceo), GATE, '1.5')).rejects.toThrow('must be a number');
    expect(state.rows.size).toBe(0);
    expect(state.audits).toHaveLength(0);
  });

  it('refuses a role that does not own the setting, and answers as if a setting it may not read is absent', async () => {
    await expect(setSetting(act(operations), 'test_account_list_limit', 50)).rejects.toThrow(
      'No setting by that name',
    );
    await expect(setSetting(act(engineer), GATE, 1.5)).rejects.toThrow('needs the CEO');
    await expect(setSetting(act(finance), GATE, 1.5)).rejects.toThrow('No setting by that name');
    await expect(setSetting(act(engineer), 'ADS_MAX_PER_DAY', 1)).rejects.toThrow(
      'No setting by that name',
    );
    await expect(setSetting(act(ceo), 'no_such_setting', 1)).rejects.toThrow(
      'No setting by that name',
    );
    expect(state.rows.size).toBe(0);
    expect(state.audits).toHaveLength(0);
  });

  it('does not write when the audit record cannot be written, so no setting moves unrecorded', async () => {
    state.auditFails = true;
    await expect(setSetting(act(ceo), GATE, 1.5)).rejects.toThrow('audit insert failed');
    expect(state.rows.size).toBe(0);
  });

  it('changes nothing and audits nothing when the stored value is already that value', async () => {
    await setSetting(act(ceo), GATE, 1.5);
    await setSetting(act(ceo), GATE, 1.5);
    expect(state.audits).toHaveLength(1);
  });

  it('refuses when the store cannot be read, with nothing changed', async () => {
    const db = handle();
    vi.spyOn(db, 'query').mockImplementation(async (sql: string) => {
      if (sql.includes('select value from public.platform_settings')) throw new Error('missing');
      return [];
    });
    await expect(setSetting(act(ceo), GATE, 1.5, undefined, db)).rejects.toThrow('cannot be read');
    expect(state.rows.size).toBe(0);
  });

  it('needs the typed phrase to shorten the analytics retention, and not to lengthen it', async () => {
    await expect(setSetting(act(ceo), RETENTION, 90)).rejects.toThrow(
      'Type "delete older analytics" to confirm.',
    );
    await expect(setSetting(act(ceo), RETENTION, 90, 'delete older')).rejects.toThrow('Type');
    expect(state.rows.size).toBe(0);
    await setSetting(act(ceo), RETENTION, 90, 'delete older analytics');
    expect(state.rows.get(RETENTION)).toBe(90);
    // Lengthening back toward the default is the safe direction.
    await setSetting(act(ceo), RETENTION, 120);
    expect(state.rows.get(RETENTION)).toBe(120);
  });

  it('delegates a staff limit to the staff limits owner, which audits it, and only for the CEO', async () => {
    await setSetting(act(ceo), 'finance_refund_max_microusd', 50_000_000);
    expect(updateStaffLimits).toHaveBeenCalledTimes(1);
    expect(state.limitUpdates).toEqual([
      { patch: { finance_refund_max_microusd: 50_000_000 }, status: 'set' },
    ]);
    expect(state.rows.size).toBe(0);
    await expect(setSetting(act(finance), 'finance_refund_max_microusd', 1)).rejects.toThrow(
      'needs the CEO',
    );
    await expect(setSetting(act(ceo), 'test_account_override_days', 400)).rejects.toThrow(
      '1 to 365',
    );
  });
});

describe('rolling a setting back', () => {
  it('restores the value the last change replaced, from the audit record, and audits the rollback', async () => {
    await setSetting(act(ceo), GATE, 1.5);
    await setSetting(act(ceo), GATE, 2);
    const view = (await listSettings(ceo)).settings.find((entry) => entry.key === GATE);
    expect(view?.rollback).toEqual({ value: 1.5, confirmPhrase: null });

    const restored = await rollBackSetting(act(ceo), GATE, 1.5);
    expect(restored.value).toBe(1.5);
    expect(state.audits.at(-1)?.details).toMatchObject({
      status: 'rolled_back',
      changesBefore: [`${GATE}=2`],
      changesAfter: [`${GATE}=1.5`],
    });
    clearSettingsCache();
    expect(await readSetting(GATE)).toBe(1.5);
  });

  it('clears the stored value when the first change is rolled back, so the default stands again', async () => {
    await setSetting(act(ceo), GATE, 1.5);
    const restored = await rollBackSetting(act(ceo), GATE, null);
    expect(restored).toMatchObject({ value: 1.25, source: 'default' });
    expect(state.rows.has(GATE)).toBe(false);
    clearSettingsCache();
    expect(await readSetting(GATE)).toBe(1.25);
  });

  it('asks for the typed phrase to roll back a retention change that would shorten it, and says so in the listing', async () => {
    await setSetting(act(ceo), RETENTION, 90, 'delete older analytics');
    await setSetting(act(ceo), RETENTION, 120);
    // Rolling the 120 back restores 90, which deletes events from days 90 to 120.
    const view = (await listSettings(ceo)).settings.find((entry) => entry.key === RETENTION);
    expect(view?.rollback).toEqual({ value: 90, confirmPhrase: 'delete older analytics' });
    await expect(rollBackSetting(act(ceo), RETENTION, 90)).rejects.toThrow(
      'Type "delete older analytics" to confirm.',
    );
    expect(state.rows.get(RETENTION)).toBe(120);
    await rollBackSetting(act(ceo), RETENTION, 90, 'delete older analytics');
    expect(state.rows.get(RETENTION)).toBe(90);
    // The next rollback restores 120, which keeps more than 90 and needs no phrase.
    const next = (await listSettings(ceo)).settings.find((entry) => entry.key === RETENTION);
    expect(next?.rollback).toEqual({ value: 120, confirmPhrase: null });
  });

  it('refuses when the value it was prepared for is not the one recorded', async () => {
    await setSetting(act(ceo), GATE, 1.5);
    await setSetting(act(ceo), GATE, 2);
    await expect(rollBackSetting(act(ceo), GATE, null)).rejects.toThrow('changed while');
    expect(state.rows.get(GATE)).toBe(2);
  });

  it('refuses when nothing was ever changed', async () => {
    await expect(rollBackSetting(act(ceo), GATE, null)).rejects.toThrow(
      'no recorded earlier value',
    );
  });

  it('is available only to someone who may change the setting', async () => {
    await setSetting(act(ceo), 'test_account_list_limit', 50);
    await expect(rollBackSetting(act(operations), 'test_account_list_limit', null)).rejects.toThrow(
      'No setting by that name',
    );
    await expect(rollBackSetting(act(engineer), GATE, null)).rejects.toThrow('needs the CEO');
    await rollBackSetting(act(engineer), 'test_account_list_limit', null);
    expect(state.rows.has('test_account_list_limit')).toBe(false);
  });

  it('restores a staff limit only when the last change touched that limit alone', async () => {
    state.limitRollback = { finance_refund_max_microusd: 100_000_000 };
    await rollBackSetting(act(ceo), 'finance_refund_max_microusd', 100_000_000);
    expect(state.limitUpdates.at(-1)).toEqual({
      patch: { finance_refund_max_microusd: 100_000_000 },
      status: 'rolled_back',
    });
    state.limitRollback = { finance_refund_max_microusd: 1, support_grant_max_microusd: 2 };
    await expect(rollBackSetting(act(ceo), 'finance_refund_max_microusd', 1)).rejects.toThrow(
      'no recorded earlier value',
    );
    state.limitRollback = { finance_refund_max_microusd: 5 };
    await expect(rollBackSetting(act(ceo), 'finance_refund_max_microusd', 6)).rejects.toThrow(
      'changed while',
    );
  });

  describe('what a record must look like to be restored from', () => {
    const definition = settingDefinition(GATE);
    if (!definition) throw new Error('gate is not defined');
    const good = {
      source: SETTINGS_SOURCE,
      status: 'set',
      actorRole: 'platform_admin',
      changesBefore: [`${GATE}=1.5`],
    };

    it('accepts a registry record by the CEO or a staff role', () => {
      expect(rollbackSourceOf(definition, good)).toEqual({ value: 1.5 });
      expect(rollbackSourceOf(definition, { ...good, actorRole: 'engineering' })).toEqual({
        value: 1.5,
      });
      expect(rollbackSourceOf(definition, { ...good, changesBefore: [`${GATE}=null`] })).toEqual({
        value: null,
      });
    });

    it('refuses a record from any other writer, state or actor, or with a value that no longer fits', () => {
      expect(rollbackSourceOf(definition, null)).toBeNull();
      expect(rollbackSourceOf(definition, { ...good, source: 'operator' })).toBeNull();
      expect(rollbackSourceOf(definition, { ...good, status: 'pending' })).toBeNull();
      expect(rollbackSourceOf(definition, { ...good, actorRole: 'someone' })).toBeNull();
      expect(rollbackSourceOf(definition, { ...good, changesBefore: [] })).toBeNull();
      expect(rollbackSourceOf(definition, { ...good, changesBefore: ['other=1.5'] })).toBeNull();
      expect(rollbackSourceOf(definition, { ...good, changesBefore: [`${GATE}=oops`] })).toBeNull();
      expect(rollbackSourceOf(definition, { ...good, changesBefore: [`${GATE}=40`] })).toBeNull();
    });
  });
});

describe('listing the settings a person may see', () => {
  it('gives the CEO every setting, with its source, default and who changed it last', async () => {
    await setSetting(act(ceo, 'user_ceo'), GATE, 1.5);
    const { settings, storeAvailable } = await listSettings(ceo);
    expect(storeAvailable).toBe(true);
    expect(settings.map((entry) => entry.key)).toEqual(
      SETTING_DEFINITIONS.map((entry) => entry.key),
    );
    const gate = settings.find((entry) => entry.key === GATE);
    expect(gate).toMatchObject({
      value: 1.5,
      default: 1.25,
      source: 'override',
      editable: true,
      min: 1,
      max: 3,
    });
    expect(gate?.lastChange).toMatchObject({
      actorLabel: 'user_ceo@example.test',
      status: 'set',
      before: [`${GATE}=null`],
      after: [`${GATE}=1.5`],
    });
    expect(settings.find((entry) => entry.key === 'finance_refund_max_microusd')).toMatchObject({
      value: 100_000_000,
      default: 100_000_000,
      source: 'default',
    });
    expect(settings.find((entry) => entry.key === 'ADS_MAX_PER_DAY')).toMatchObject({
      value: 3,
      consumer: null,
    });
  });

  it('filters on the server: a role is sent only the settings it may read, and told which it may change', async () => {
    const councilKeys = SETTING_DEFINITIONS.filter((entry) => entry.area === 'council').map(
      (entry) => entry.key,
    );
    expect(councilKeys.length).toBeGreaterThan(0);
    // Which service does each job: Engineering reads it, only the CEO changes it.
    const serviceKeys = SETTING_DEFINITIONS.filter((entry) => entry.area === 'services').map(
      (entry) => entry.key,
    );
    const forEngineer = (await listSettings(engineer)).settings;
    expect(forEngineer.map((entry) => entry.key)).toEqual([
      'test_account_override_days',
      ...serviceKeys,
      'route_health_max_success_rate_drop',
      'route_health_max_error_rate_rise',
      'route_health_max_ttft_p95_ratio',
      'test_account_list_limit',
      ...councilKeys,
      // What agents may do on their own: Engineering reads its limits, only the CEO changes them.
      'improvement_autonomy',
      'improvement_auto_merge_risk',
      'improvement_auto_deploy_risk',
      'improvement_link_confidence',
      'improvement_task_microusd',
      'improvement_task_attempts',
      'improvement_open_tasks',
      'improvement_monitor_hours',
      'improvement_notify_reporters',
    ]);
    expect(forEngineer.filter((entry) => entry.editable).map((entry) => entry.key)).toEqual([
      'test_account_list_limit',
    ]);
    const forFinance = (await listSettings(finance)).settings;
    expect(forFinance.map((entry) => entry.key)).toEqual([
      'finance_grant_max_microusd',
      'finance_refund_max_microusd',
      'finance_money_total_microusd_per_day',
      'finance_plan_changes_per_day',
      // The refund policy it applies (viewCapability billing.refund_read, D-2026-12-13-07).
      'REFUND_UNUSED_WINDOW_DAYS',
      'REFUND_DISCRETIONARY_PER_ACCOUNT',
      'REFUND_AUTO_CEILING_MICROUSD',
    ]);
    expect(forFinance.every((entry) => !entry.editable)).toBe(true);
    const forOperations = (await listSettings(operations)).settings;
    expect(forOperations.map((entry) => entry.key)).toEqual([
      'route_health_max_success_rate_drop',
      'route_health_max_error_rate_rise',
      'route_health_max_ttft_p95_ratio',
      ...councilKeys,
    ]);
    const serialised = JSON.stringify(forOperations);
    expect(serialised).not.toContain('ADS_MAX_PER_DAY');
    expect(serialised).not.toContain('support_grant_max_microusd');
  });

  it('shows the deployment variable beside a value it supplies', async () => {
    process.env['AGI_PRODUCT_ANALYTICS_RETENTION_DAYS'] = '120';
    const view = (await listSettings(ceo)).settings.find((entry) => entry.key === RETENTION);
    expect(view).toMatchObject({
      value: 120,
      source: 'env',
      envVar: RETENTION,
      envValue: '120',
      default: 180,
    });
  });

  it('shows defaults and says the store is unavailable when the table cannot be read, leaving the limits intact', async () => {
    state.readFails = true;
    const { settings, storeAvailable } = await listSettings(ceo);
    expect(storeAvailable).toBe(false);
    expect(settings.find((entry) => entry.key === GATE)).toMatchObject({
      value: 1.25,
      source: 'unavailable',
    });
    expect(settings.find((entry) => entry.key === 'finance_refund_max_microusd')).toMatchObject({
      value: 100_000_000,
      source: 'default',
    });
  });

  it('marks a limit that differs from its declared default as set, and offers a rollback only for a single-limit change', async () => {
    state.limits['finance_refund_max_microusd'] = 25_000_000;
    state.limitRollback = { finance_refund_max_microusd: 100_000_000 };
    const view = (await listSettings(ceo)).settings.find(
      (entry) => entry.key === 'finance_refund_max_microusd',
    );
    expect(view).toMatchObject({ value: 25_000_000, source: 'override' });
    expect(view?.rollback).toEqual({ value: 100_000_000, confirmPhrase: null });
    expect(readStaffLimitsView).toHaveBeenCalled();
    const other = (await listSettings(ceo)).settings.find(
      (entry) => entry.key === 'support_grant_max_microusd',
    );
    expect(other?.rollback).toBeNull();
  });

  it('flags a stored value that no longer fits instead of serving it', async () => {
    state.rows.set(GATE, 40);
    const view = (await listSettings(ceo)).settings.find((entry) => entry.key === GATE);
    expect(view).toMatchObject({ value: 1.25, source: 'default' });
    expect(view?.problem).toContain('ignored');
  });
});
