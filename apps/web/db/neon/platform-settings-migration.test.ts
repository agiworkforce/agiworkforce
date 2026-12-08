import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  SETTING_DEFINITIONS,
  isValidSettingKeyShape,
} from '@/features/admin/lib/settings-definitions';

const MIGRATION = '0471_platform_settings.sql';

const migration = fs.readFileSync(path.resolve(import.meta.dirname, MIGRATION), 'utf8');
const reversal = fs.readFileSync(
  path.resolve(import.meta.dirname, 'down', MIGRATION.replace(/\.sql$/, '.down.sql')),
  'utf8',
);

describe('platform settings migration', () => {
  it('is marked as not yet applied, like every other unapplied draft', () => {
    expect(migration).toContain('NOT YET APPLIED');
  });

  it('creates one table, keyed by setting name, holding only the stored value and its bookkeeping', () => {
    expect(migration.match(/create table/gi)).toHaveLength(1);
    expect(migration).toMatch(/key text primary key/);
    expect(migration).toMatch(/value jsonb not null/);
    expect(migration).toMatch(
      /jsonb_typeof\(value\) in \('number', 'boolean', 'string', 'array'\)/,
    );
    expect(migration).toMatch(/created_at timestamptz not null default now\(\)/);
    expect(migration).toMatch(/updated_at timestamptz not null default now\(\)/);
  });

  it('accepts the key of every setting stored in it, as the definitions write them', () => {
    const pattern = /key ~ '([^']+)'/.exec(migration)?.[1];
    expect(pattern).toBeDefined();
    const accepts = new RegExp(pattern ?? '$^');
    const stored = SETTING_DEFINITIONS.filter((entry) => entry.store === 'platform_settings');
    expect(stored.length).toBeGreaterThan(0);
    for (const entry of stored) {
      expect(isValidSettingKeyShape(entry.key), entry.key).toBe(true);
      expect(accepts.test(entry.key), entry.key).toBe(true);
    }
  });

  it('gives the application role nothing and forces row-level security with no policy', () => {
    expect(migration).toContain('revoke all on public.platform_settings from public, app_rls');
    expect(migration).toContain('alter table public.platform_settings enable row level security');
    expect(migration).toContain('alter table public.platform_settings force row level security');
    expect(migration).not.toMatch(/create policy|grant /i);
  });

  it('is reversed by dropping the table and its ledger row', () => {
    expect(reversal).toContain('drop table if exists public.platform_settings');
    expect(reversal).toContain(`filename = '${MIGRATION}'`);
  });
});
