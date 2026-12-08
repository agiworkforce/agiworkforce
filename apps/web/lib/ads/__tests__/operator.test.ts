import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const store = vi.hoisted(() => ({ definitions: new Map<string, Record<string, unknown>>() }));
vi.mock('@/lib/feature-flags/flag-store', () => ({
  getFlagDefinition: vi.fn(async (key: string) => store.definitions.get(key) ?? null),
}));

import { adsFlagDefinition, ADS_FLAG_KEYS } from '../flags';
import {
  HouseCreativeInputSchema,
  approveHouseCreative,
  createHouseCreative,
  listHouseCreatives,
  pauseHouseCreative,
  readAdMetricsDaily,
  readAdsSwitchState,
  reviewHouseCreative,
} from '../operator';
import { CREATIVE_ID, fakeDb } from './fakes';

const ROW = {
  id: CREATIVE_ID,
  status: 'draft',
  locale: 'en',
  topics: ['travel'],
  title: 'Plan your next trip',
  body: 'A body.',
  cta_label: 'Learn more',
  href: '/pricing',
  image_path: null,
  reviewed_by: null,
  reviewed_at: null,
  starts_at: null,
  ends_at: null,
  created_at: '2026-12-08T00:00:00.000Z',
};

const INPUT = {
  locale: 'en' as const,
  topics: ['travel' as const],
  title: 'Plan your next trip',
  body: 'A body.',
  ctaLabel: 'Learn more',
  href: '/pricing',
};

beforeEach(() => store.definitions.clear());

describe('readAdsSwitchState', () => {
  it('reports every switch absent, and no experiment, on an untouched deployment', async () => {
    const report = await readAdsSwitchState(fakeDb([]));

    expect(report.switches.map((entry) => [entry.key, entry.present])).toEqual(
      Object.values(ADS_FLAG_KEYS).map((key) => [key, false]),
    );
    expect(report.holdout).toEqual({ registered: false, runningNow: false });
  });

  it('reports a present, killed and ruled switch', async () => {
    store.definitions.set(ADS_FLAG_KEYS.serving, {
      ...adsFlagDefinition(ADS_FLAG_KEYS.serving),
      killSwitch: true,
      archivedAt: null,
      rules: [{ id: 'a' }, { id: 'b' }],
    });
    store.definitions.set(ADS_FLAG_KEYS.surface, {
      ...adsFlagDefinition(ADS_FLAG_KEYS.surface),
      archivedAt: '2026-12-01T00:00:00.000Z',
    });

    const report = await readAdsSwitchState(fakeDb([]));

    expect(report.switches.find((entry) => entry.key === ADS_FLAG_KEYS.serving)).toEqual({
      key: ADS_FLAG_KEYS.serving,
      present: true,
      killSwitch: true,
      defaultVariant: 'off',
      ruleCount: 2,
    });
    expect(report.switches.find((entry) => entry.key === ADS_FLAG_KEYS.surface)?.present).toBe(
      false,
    );
  });
});

describe('the house catalogue, as an operator uses it', () => {
  it('lists creatives, newest first, optionally by status', async () => {
    const db = fakeDb([[/from public\.ad_house_creatives/, [ROW]]]);

    const creatives = await listHouseCreatives(db, { status: 'draft' });

    expect(creatives).toEqual([
      expect.objectContaining({
        id: CREATIVE_ID,
        status: 'draft',
        ctaLabel: 'Learn more',
        reviewedBy: null,
      }),
    ]);
    expect(db.calls[0]?.params).toEqual(['draft']);
  });

  it('creates only drafts, which nothing serves until they are reviewed and approved', async () => {
    const db = fakeDb([[/insert into public\.ad_house_creatives/, [ROW]]]);

    const created = await createHouseCreative(db, INPUT);

    expect(created.status).toBe('draft');
    expect(db.calls[0]?.sql).toContain("values ('draft'");
    expect(db.calls[0]?.sql.split('returning')[0]).not.toMatch(/reviewed_/);
  });

  it.each([
    ['a link off this origin', { href: 'https://example.com' }],
    ['a protocol-relative link', { href: '//example.com' }],
    ['an image off this origin', { imagePath: 'https://example.com/a.png' }],
    ['a language the product does not have', { locale: 'xx' }],
    ['a topic outside the taxonomy', { topics: ['astrology'] }],
    ['no topics', { topics: [] }],
    ['a title over the limit', { title: 'x'.repeat(91) }],
    [
      'a window that ends before it starts',
      { startsAt: '2026-12-10T00:00:00Z', endsAt: '2026-12-09T00:00:00Z' },
    ],
  ])('refuses %s', (_label, change) => {
    expect(HouseCreativeInputSchema.safeParse({ ...INPUT, ...change }).success).toBe(false);
  });

  it('records the reviewer and the time, never an account', async () => {
    const reviewed = {
      ...ROW,
      reviewed_by: 'platform review',
      reviewed_at: '2026-12-08T10:00:00.000Z',
    };
    const db = fakeDb([[/update public\.ad_house_creatives\s+set reviewed_by/, [reviewed]]]);

    const result = await reviewHouseCreative(db, CREATIVE_ID, '  platform review ');

    expect(result).toMatchObject({
      ok: true,
      creative: { reviewedBy: 'platform review', reviewedAt: '2026-12-08T10:00:00.000Z' },
    });
    expect(db.calls[0]?.sql).toContain('reviewed_at = now()');
    expect(db.calls[0]?.params).toEqual([CREATIVE_ID, 'platform review']);
  });

  it('refuses a blank reviewer and an unknown creative', async () => {
    await expect(reviewHouseCreative(fakeDb([]), CREATIVE_ID, '   ')).rejects.toThrow();
    const db = fakeDb([[/update public\.ad_house_creatives/, []]]);

    expect(await reviewHouseCreative(db, CREATIVE_ID, 'someone')).toEqual({
      ok: false,
      reason: 'not_found',
    });
  });

  it('approves only what was reviewed, and says why when it refuses', async () => {
    const approved = {
      ...ROW,
      status: 'approved',
      reviewed_by: 'platform review',
      reviewed_at: '2026-12-08T10:00:00.000Z',
    };
    const ok = fakeDb([[/set status = 'approved'/, [approved]]]);
    expect(await approveHouseCreative(ok, CREATIVE_ID)).toMatchObject({
      ok: true,
      creative: { status: 'approved' },
    });
    expect(ok.calls[0]?.sql).toContain('reviewed_at is not null');
    expect(ok.calls[0]?.sql).toContain('reviewed_by is not null');

    const unreviewed = fakeDb([
      [/set status = 'approved'/, []],
      [/select[\s\S]*from public\.ad_house_creatives/, [ROW]],
    ]);
    expect(await approveHouseCreative(unreviewed, CREATIVE_ID)).toEqual({
      ok: false,
      reason: 'not_reviewed',
    });

    const already = fakeDb([
      [/set status = 'approved'/, []],
      [/select[\s\S]*from public\.ad_house_creatives/, [approved]],
    ]);
    expect(await approveHouseCreative(already, CREATIVE_ID)).toEqual({
      ok: false,
      reason: 'wrong_status',
    });

    const missing = fakeDb([
      [/set status = 'approved'/, []],
      [/select[\s\S]*from public\.ad_house_creatives/, []],
    ]);
    expect(await approveHouseCreative(missing, CREATIVE_ID)).toEqual({
      ok: false,
      reason: 'not_found',
    });
  });

  it('pauses an approved creative, and refuses to pause anything else', async () => {
    const paused = {
      ...ROW,
      status: 'paused',
      reviewed_by: 'r',
      reviewed_at: '2026-12-08T10:00:00.000Z',
    };
    expect(
      await pauseHouseCreative(fakeDb([[/set status = 'paused'/, [paused]]]), CREATIVE_ID),
    ).toMatchObject({ ok: true, creative: { status: 'paused' } });

    const draft = fakeDb([
      [/set status = 'paused'/, []],
      [/select[\s\S]*from public\.ad_house_creatives/, [ROW]],
    ]);
    expect(await pauseHouseCreative(draft, CREATIVE_ID)).toEqual({
      ok: false,
      reason: 'wrong_status',
    });
  });
});

describe('readAdMetricsDaily', () => {
  it('returns the daily totals, with numbers as numbers and days as dates', async () => {
    const db = fakeDb([
      [
        /from public\.ad_metrics_daily/,
        [{ day: new Date('2026-12-06T00:00:00Z'), arm: 'ads', metric: 'fill_rate', value: '0.25' }],
      ],
    ]);

    expect(await readAdMetricsDaily(db, { from: '2026-12-01', to: '2026-12-08' })).toEqual([
      { day: '2026-12-06', arm: 'ads', metric: 'fill_rate', value: 0.25 },
    ]);
    expect(db.calls[0]?.params).toEqual(['2026-12-01', '2026-12-08']);
  });
});
