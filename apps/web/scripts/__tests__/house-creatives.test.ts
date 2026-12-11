import { AdUnitSchema } from '@agiworkforce/cloud-contracts';
import { describe, expect, it, vi } from 'vitest';

import { LOCAL_HOUSE_CREATIVES, seedLocalHouseCreatives } from '../dev-accounts/house-creatives';

const db = (query: (sql: string, params: unknown[]) => Promise<unknown[]>) =>
  ({ query: vi.fn(query), execute: vi.fn(), transaction: vi.fn() }) as never;

describe('the local house-creative seed', () => {
  it('seeds approved, reviewed rows with fixed ids and skips what is there', async () => {
    const handle = db(async () => [{ id: 'x' }]);

    expect(await seedLocalHouseCreatives(handle)).toBe(LOCAL_HOUSE_CREATIVES.length);

    const [sql, params] = (
      handle as unknown as { query: { mock: { calls: [string, unknown[]][] } } }
    ).query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("'approved'");
    expect(sql).toContain('reviewed_at');
    expect(sql).toContain('on conflict (id) do nothing');
    expect(params[0]).toBe(LOCAL_HOUSE_CREATIVES[0].id);
  });

  it('adds nothing the second time', async () => {
    expect(await seedLocalHouseCreatives(db(async () => []))).toBe(0);
  });

  it('is skipped, not a failure, where the ads migration is not applied', async () => {
    const missing = db(async () => {
      throw Object.assign(new Error('relation does not exist'), { code: '42P01' });
    });

    expect(await seedLocalHouseCreatives(missing)).toBeNull();
  });

  it('still fails on any other database error', async () => {
    await expect(
      seedLocalHouseCreatives(
        db(async () => {
          throw new Error('connection lost');
        }),
      ),
    ).rejects.toThrow('connection lost');
  });

  it('seeds only cards the ad contract accepts, with same-origin links', () => {
    for (const creative of LOCAL_HOUSE_CREATIVES) {
      expect(
        AdUnitSchema.safeParse({
          id: creative.id,
          advertiser: 'AGI Workforce',
          title: creative.title,
          body: creative.body,
          ctaLabel: creative.ctaLabel,
          href: creative.href,
        }).success,
        creative.id,
      ).toBe(true);
    }
  });

  it('is part of the seed command, which refuses a non-local database before it runs', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const commands = readFileSync(join(__dirname, '../dev-accounts/commands.ts'), 'utf8');
    const seed = commands.slice(commands.indexOf('export async function seed'));

    expect(seed).toContain('seedLocalHouseCreatives(localDatabase())');
    expect(seed.indexOf('withDatabase')).toBeLessThan(seed.indexOf('seedLocalHouseCreatives'));
  });
});
