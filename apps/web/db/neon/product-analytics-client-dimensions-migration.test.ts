import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { TARGETABLE_DEVICE_CLASSES, TARGETABLE_OPERATING_SYSTEMS } from '@/lib/advisory-dimensions';

const MIGRATION = '0472_product_analytics_client_dimensions.sql';

const migration = fs.readFileSync(path.resolve(import.meta.dirname, MIGRATION), 'utf8');
const reversal = fs.readFileSync(
  path.resolve(import.meta.dirname, 'down', MIGRATION.replace(/\.sql$/, '.down.sql')),
  'utf8',
);

function listedValues(column: string): string[] {
  const match = new RegExp(`${column} in \\(([^)]*)\\)`).exec(migration);
  return (match?.[1] ?? '').split(',').map((value) => value.trim().replace(/'/g, ''));
}

describe('product analytics client dimensions migration', () => {
  it('is marked as not yet applied, like every other unapplied draft', () => {
    expect(migration).toContain('NOT YET APPLIED');
  });

  it('only adds two nullable columns, so it expands and removes nothing', () => {
    expect(migration).toMatch(/add column if not exists client_device_class text/);
    expect(migration).toMatch(/add column if not exists client_os text/);
    expect(migration).not.toMatch(/not null|drop |delete |update /i);
  });

  it('allows exactly the targetable names the web app stores, never unknown', () => {
    expect(listedValues('client_device_class')).toEqual([...TARGETABLE_DEVICE_CLASSES]);
    expect(listedValues('client_os')).toEqual([...TARGETABLE_OPERATING_SYSTEMS]);
    expect(migration).not.toContain("'unknown'");
  });

  it('is reversed by removing both columns and its ledger row', () => {
    expect(reversal).toContain('drop column if exists client_os');
    expect(reversal).toContain('drop column if exists client_device_class');
    expect(reversal).toContain(`filename = '${MIGRATION}'`);
  });
});
