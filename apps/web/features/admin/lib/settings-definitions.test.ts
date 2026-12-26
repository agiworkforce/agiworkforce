import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  PRODUCT_ANALYTICS_RETENTION_KEY,
  SETTING_AREAS,
  SETTING_AUDIT_ENTRY_LIMIT,
  SETTING_DEFINITIONS,
  SETTING_KEY_MAX_LENGTH,
  actorMayChangeSetting,
  actorMayReadSetting,
  describeSettingValue,
  encodeSettingValue,
  isSettingKey,
  isValidSettingKeyShape,
  settingDefinition,
  validateSettingValue,
  type SettingDefinition,
} from './settings-definitions';
import {
  CAPABILITY_DEFINITIONS,
  STAFF_ROLES,
  isCapability,
  roleHasCapability,
  type StaffRole,
} from './staff-capabilities';
import {
  STAFF_LIMIT_DEFINITIONS,
  TEST_ACCOUNT_OVERRIDE_DAYS_RANGE,
} from './staff-limit-definitions';

function definition(key: string): SettingDefinition {
  const found = settingDefinition(key);
  if (!found) throw new Error(`${key} is not defined`);
  return found;
}

const ceo = { kind: 'platform_admin' } as const;
const staff = (role: StaffRole) => ({ kind: 'staff', role }) as const;

describe('the settings definitions', () => {
  it('names every setting once, in a shape the audit record keeps whole', () => {
    const keys = SETTING_DEFINITIONS.map((entry) => entry.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) {
      expect(isValidSettingKeyShape(key), key).toBe(true);
      expect(key.length, key).toBeLessThanOrEqual(SETTING_KEY_MAX_LENGTH);
      // The audit scrubber hides any run of 40 name characters as a possible secret.
      expect(/[A-Za-z0-9_-]{40,}/.test(key), key).toBe(false);
    }
  });

  it('gives each one a real capability, an area, a step-up and an audit label', () => {
    for (const entry of SETTING_DEFINITIONS) {
      expect(isCapability(entry.manageCapability), entry.key).toBe(true);
      if (entry.viewCapability !== null)
        expect(isCapability(entry.viewCapability), entry.key).toBe(true);
      expect(SETTING_AREAS).toContain(entry.area);
      expect(entry.stepUp).toBe(true);
      expect(entry.auditLabel.length).toBeGreaterThan(0);
      expect(entry.description.length).toBeGreaterThan(20);
    }
  });

  it('keeps every declared default inside its own bounds', () => {
    for (const entry of SETTING_DEFINITIONS) {
      if (entry.type === 'integer' || entry.type === 'decimal') {
        expect(entry.min, entry.key).toBeLessThanOrEqual(entry.max);
      }
      if (entry.default !== null) {
        expect(validateSettingValue(entry, entry.default), entry.key).toMatchObject({ ok: true });
      } else {
        expect(entry.store, entry.key).toBe('staff_limits');
      }
    }
  });

  it('lists every staff limit, from the one file that names them, with the table’s own bounds', () => {
    for (const limit of STAFF_LIMIT_DEFINITIONS) {
      const entry = definition(limit.key);
      expect(entry.store).toBe('staff_limits');
      expect(entry.area).toBe('staff_limits');
    }
    const days = definition('test_account_override_days');
    expect(days).toMatchObject({ ...TEST_ACCOUNT_OVERRIDE_DAYS_RANGE, type: 'integer' });
    const migration = join(
      process.cwd().endsWith('apps/web') ? '.' : 'apps/web',
      'db/neon/0470_staff_roles.sql',
    );
    if (existsSync(migration)) {
      expect(readFileSync(migration, 'utf8')).toContain(
        `test_account_override_days between ${TEST_ACCOUNT_OVERRIDE_DAYS_RANGE.min} and ${TEST_ACCOUNT_OVERRIDE_DAYS_RANGE.max}`,
      );
    }
  });

  it('keeps staff limits changeable by the CEO alone, whoever may read them', () => {
    for (const limit of STAFF_LIMIT_DEFINITIONS) {
      const entry = definition(limit.key);
      for (const role of STAFF_ROLES) expect(actorMayChangeSetting(staff(role), entry)).toBe(false);
      expect(actorMayChangeSetting(ceo, entry)).toBe(true);
    }
    // A role reads the limits that bound it and no other role's.
    expect(actorMayReadSetting(staff('finance'), definition('finance_refund_max_microusd'))).toBe(
      true,
    );
    expect(actorMayReadSetting(staff('finance'), definition('support_grant_max_microusd'))).toBe(
      false,
    );
    expect(
      actorMayReadSetting(staff('engineering'), definition('test_account_override_days')),
    ).toBe(true);
    expect(
      actorMayReadSetting(staff('operations'), definition('finance_refund_max_microusd')),
    ).toBe(false);
  });

  it('lets only the CEO move the route health gate, which gates a CEO-only action, and shows it to the roles that read health', () => {
    for (const key of [
      'route_health_max_success_rate_drop',
      'route_health_max_error_rate_rise',
      'route_health_max_ttft_p95_ratio',
    ]) {
      const entry = definition(key);
      for (const role of STAFF_ROLES) expect(actorMayChangeSetting(staff(role), entry)).toBe(false);
      expect(actorMayChangeSetting(ceo, entry)).toBe(true);
      expect(actorMayReadSetting(staff('engineering'), entry)).toBe(true);
      expect(actorMayReadSetting(staff('operations'), entry)).toBe(true);
      expect(actorMayReadSetting(staff('finance'), entry)).toBe(false);
    }
  });

  it('shows ads settings to the CEO only and says nothing reads them yet', () => {
    const ads = SETTING_DEFINITIONS.filter((entry) => entry.area === 'ads');
    expect(ads.map((entry) => entry.key)).toEqual([
      'ADS_MAX_PER_DAY',
      'ADS_MAX_PER_CONVERSATION',
      'ADS_MIN_ANSWERS_BETWEEN',
      'ADS_CLASSIFIER_INPUT_CHARS',
      'ADS_CLASSIFIER_MAX_PER_USER_PER_DAY',
      'ADS_CLASSIFIER_MAX_PER_DAY',
    ]);
    for (const entry of ads) {
      expect(entry.consumer).toBeNull();
      expect(entry.manageCapability).toBe('ads.manage');
      for (const role of STAFF_ROLES) expect(actorMayReadSetting(staff(role), entry)).toBe(false);
    }
  });

  it('leaves every improvement limit to the CEO, shows it to engineering, and starts with agents doing least', () => {
    const improvement = SETTING_DEFINITIONS.filter((entry) => entry.area === 'improvement');
    expect(Object.fromEntries(improvement.map((entry) => [entry.key, entry.default]))).toEqual({
      improvement_autonomy: 'triage',
      improvement_auto_merge_risk: 'none',
      improvement_auto_deploy_risk: 'none',
      improvement_link_confidence: 0.8,
      improvement_task_microusd: 5_000_000,
      improvement_task_attempts: 2,
      improvement_open_tasks: 2,
      improvement_monitor_hours: 72,
      improvement_notify_reporters: false,
    });
    for (const entry of improvement) {
      for (const role of STAFF_ROLES) {
        expect(actorMayChangeSetting(staff(role), entry), `${role} ${entry.key}`).toBe(false);
      }
      expect(actorMayReadSetting(staff('engineering'), entry)).toBe(true);
      expect(actorMayReadSetting(staff('operations'), entry)).toBe(false);
    }
  });

  it('has a role that owns each setting that is not the CEO’s, so the path is exercised', () => {
    const owned = SETTING_DEFINITIONS.filter((entry) =>
      STAFF_ROLES.some((role) => roleHasCapability(role, entry.manageCapability)),
    );
    expect(owned.map((entry) => entry.key)).toEqual(['test_account_list_limit']);
    expect(CAPABILITY_DEFINITIONS['test_account.manage'].roles).toEqual(['engineering']);
  });

  it('opens the registry to the roles that read settings and no one else', () => {
    expect(CAPABILITY_DEFINITIONS['settings.view'].roles).toEqual([
      'finance',
      'operations',
      'engineering',
    ]);
    expect(CAPABILITY_DEFINITIONS['settings.manage_platform'].roles).toEqual([]);
  });

  it('recognises a key only when it is registered', () => {
    expect(isSettingKey('ADS_MAX_PER_DAY')).toBe(true);
    expect(isSettingKey('NOT_A_SETTING')).toBe(false);
    expect(isSettingKey(7)).toBe(false);
  });
});

describe('validating a value against its definition', () => {
  const integer = definition('ADS_MAX_PER_DAY');
  const decimal = definition('route_health_max_ttft_p95_ratio');

  it('accepts a whole number inside the bounds and refuses everything else', () => {
    expect(validateSettingValue(integer, 3)).toEqual({ ok: true, value: 3 });
    expect(validateSettingValue(integer, 0)).toEqual({ ok: true, value: 0 });
    expect(validateSettingValue(integer, 50)).toEqual({ ok: true, value: 50 });
    for (const bad of [
      51,
      -1,
      2.5,
      '3',
      null,
      undefined,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      [3],
    ]) {
      expect(validateSettingValue(integer, bad), String(bad)).toMatchObject({ ok: false });
    }
  });

  it('names the bounds in the refusal', () => {
    const refusal = validateSettingValue(integer, 99);
    expect(refusal).toMatchObject({ ok: false });
    expect(refusal.ok ? '' : refusal.message).toContain('0 to 50');
  });

  it('accepts a decimal inside the bounds with at most the declared places, and never rounds', () => {
    expect(validateSettingValue(decimal, 1.25)).toEqual({ ok: true, value: 1.25 });
    expect(validateSettingValue(decimal, 3)).toEqual({ ok: true, value: 3 });
    expect(validateSettingValue(decimal, 1.2345)).toMatchObject({ ok: false });
    expect(validateSettingValue(decimal, 0.99)).toMatchObject({ ok: false });
    expect(validateSettingValue(decimal, 3.01)).toMatchObject({ ok: false });
    expect(validateSettingValue(decimal, Number.NaN)).toMatchObject({ ok: false });
  });

  const base = {
    key: 'example_setting',
    label: 'Example',
    description: 'An example setting for a type no live setting uses yet.',
    area: 'admin',
    unit: null,
    manageCapability: 'settings.manage_platform',
    viewCapability: null,
    stepUp: true,
    auditLabel: 'example changed',
    store: 'platform_settings',
    consumer: null,
  } as const;

  it('accepts a boolean only as true or false', () => {
    const entry: SettingDefinition = { ...base, type: 'boolean', default: false };
    expect(validateSettingValue(entry, true)).toEqual({ ok: true, value: true });
    expect(validateSettingValue(entry, 'true')).toMatchObject({ ok: false });
    expect(validateSettingValue(entry, 1)).toMatchObject({ ok: false });
  });

  it('accepts an enum only as one of its options', () => {
    const entry: SettingDefinition = { ...base, type: 'enum', options: ['a', 'b'], default: 'a' };
    expect(validateSettingValue(entry, 'b')).toEqual({ ok: true, value: 'b' });
    expect(validateSettingValue(entry, 'c')).toMatchObject({ ok: false });
    expect(validateSettingValue(entry, 2)).toMatchObject({ ok: false });
  });

  it('accepts a string list within its size, characters and uniqueness, and one the audit can record whole', () => {
    const entry: SettingDefinition = {
      ...base,
      type: 'string_list',
      maxItems: 4,
      maxItemLength: 12,
      default: [],
    };
    expect(validateSettingValue(entry, ['us', 'de'])).toEqual({ ok: true, value: ['us', 'de'] });
    expect(validateSettingValue(entry, [])).toEqual({ ok: true, value: [] });
    expect(validateSettingValue(entry, ['a', 'a'])).toMatchObject({ ok: false });
    expect(validateSettingValue(entry, ['a b'])).toMatchObject({ ok: false });
    expect(validateSettingValue(entry, [''])).toMatchObject({ ok: false });
    expect(validateSettingValue(entry, ['x'.repeat(13)])).toMatchObject({ ok: false });
    expect(validateSettingValue(entry, ['a', 'b', 'c', 'd', 'e'])).toMatchObject({ ok: false });
    expect(validateSettingValue(entry, 'a,b')).toMatchObject({ ok: false });
    const wide: SettingDefinition = { ...entry, maxItems: 100, maxItemLength: 30 };
    const long = Array.from({ length: 20 }, (_, index) => `entry_number_${index}_pad`);
    expect(encodeSettingValue(long).length).toBeGreaterThan(SETTING_AUDIT_ENTRY_LIMIT);
    expect(validateSettingValue(wide, long)).toMatchObject({ ok: false });
  });

  it('describes a value the way a person reads it', () => {
    expect(describeSettingValue(definition('finance_refund_max_microusd'), 100_000_000)).toBe(
      '$100',
    );
    expect(describeSettingValue(definition('finance_plan_changes_per_day'), 20)).toBe('20 a day');
    expect(describeSettingValue(definition('test_account_override_days'), 30)).toBe('30 days');
    expect(describeSettingValue(definition('route_health_max_ttft_p95_ratio'), 1.25)).toBe('1.25');
  });
});

describe('the change that cannot be undone by changing it back', () => {
  const retention = definition(PRODUCT_ANALYTICS_RETENTION_KEY);

  it('asks for a typed phrase only when the retention window is shortened', () => {
    if (retention.type !== 'integer') throw new Error('expected an integer');
    expect(retention.confirmPhrase?.(180, 90)).toBe('delete older analytics');
    expect(retention.confirmPhrase?.(90, 180)).toBeNull();
    expect(retention.confirmPhrase?.(90, 90)).toBeNull();
  });

  it('accepts any whole number of days from one day to ten years, as the variable always did', () => {
    expect(validateSettingValue(retention, 0)).toMatchObject({ ok: false });
    expect(validateSettingValue(retention, 1)).toMatchObject({ ok: true });
    expect(validateSettingValue(retention, 365)).toMatchObject({ ok: true });
    expect(validateSettingValue(retention, 3651)).toMatchObject({ ok: false });
  });
});
