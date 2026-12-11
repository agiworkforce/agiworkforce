import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { TARGETABLE_DEVICE_CLASSES, TARGETABLE_OPERATING_SYSTEMS } from '@/lib/advisory-dimensions';

/**
 * The columns and allowed values the staff console code reads and writes are the ones the
 * unapplied migrations 0470 to 0473 create. The SQL here is read as text, so a column
 * renamed on one side fails this before it fails in production.
 */
const NEON = join(
  existsSync(join(process.cwd(), 'db/neon')) ? process.cwd() : join(process.cwd(), 'apps/web'),
  'db/neon',
);
const read = (name: string) => readFileSync(join(NEON, name), 'utf8');

const SQL = {
  roles: read('0470_staff_roles.sql'),
  override: read('0471_test_account_plan_override.sql'),
  settings: read('0472_platform_settings.sql'),
  dimensions: read('0473_product_analytics_client_dimensions.sql'),
};

function listed(sql: string, column: string): string[] {
  const match = new RegExp(`${column}[^;]*?in \\(([^)]*)\\)`, 's').exec(sql);
  return [...(match?.[1] ?? '').matchAll(/'([a-z]+)'/g)].map((m) => m[1] as string);
}

describe('migrations 0470 to 0473 are a contiguous chain of their own', () => {
  it('numbers each file once, 0470 to 0473, each with a down file', () => {
    for (const name of [
      '0470_staff_roles',
      '0471_test_account_plan_override',
      '0472_platform_settings',
      '0473_product_analytics_client_dimensions',
    ]) {
      expect(existsSync(join(NEON, `${name}.sql`)), name).toBe(true);
      expect(existsSync(join(NEON, 'down', `${name}.down.sql`)), `${name} down`).toBe(true);
    }
  });
});

describe('what the code reads is what the migrations create', () => {
  it('gives test_accounts the override columns the entitlement owner and the writer use', () => {
    for (const column of [
      'plan_override',
      'override_expires_at',
      'override_updated_at',
      'override_updated_by',
    ]) {
      expect(SQL.override, column).toMatch(new RegExp(`add column if not exists ${column}\\b`));
    }
    expect(SQL.roles).toMatch(/test_account_override_days integer not null default 30/);
  });

  it('gives platform_settings the key, value and version the registry reads and writes', () => {
    for (const column of [
      'key text primary key',
      'value jsonb not null',
      'version integer not null',
      'updated_at timestamptz',
    ]) {
      expect(SQL.settings, column).toContain(column);
    }
  });

  it('gives product_analytics_events the two advisory columns, allowing exactly the targetable values', () => {
    expect(SQL.dimensions).toMatch(/add column if not exists client_device_class text/);
    expect(SQL.dimensions).toMatch(/add column if not exists client_os text/);
    expect(listed(SQL.dimensions, 'client_device_class')).toEqual([...TARGETABLE_DEVICE_CLASSES]);
    expect(listed(SQL.dimensions, 'client_os')).toEqual([...TARGETABLE_OPERATING_SYSTEMS]);
  });
});
