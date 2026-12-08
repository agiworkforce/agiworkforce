import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const store = vi.hoisted(() => ({ definitions: new Map<string, Record<string, unknown>>() }));
const ensured = vi.hoisted(() => ({ ensure: vi.fn() }));
type FlagStoreModule = typeof import('@/lib/feature-flags/flag-store');
vi.mock('@/lib/feature-flags/flag-store', async (importOriginal) => ({
  ...(await importOriginal<FlagStoreModule>()),
  getFlagDefinition: vi.fn(async (key: string) => store.definitions.get(key) ?? null),
  ensureFlagDefinition: (...args: unknown[]) => ensured.ensure(...args),
}));

import { adsFlagDefinition, ADS_FLAG_KEYS } from '../flags';
import {
  HouseCreativeInputSchema,
  approveHouseCreative,
  applyCreativeChange,
  createHouseCreative,
  describeCreativeChange,
  predictCreativeChange,
  readAdsKillSwitch,
  getHouseCreative,
  listHouseCreatives,
  pauseHouseCreative,
  prepareAdsKillSwitch,
  readAdMetricsDaily,
  readAdsSwitchState,
  reviewHouseCreative,
  summariseAdMetrics,
  updateHouseCreative,
  type HouseCreative,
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

beforeEach(() => {
  store.definitions.clear();
  ensured.ensure.mockReset();
});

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
      rules: [
        { id: 'a', conditions: {}, variant: 'on' },
        { id: 'b', conditions: {}, variant: 'on' },
      ],
    });
    store.definitions.set(ADS_FLAG_KEYS.surface, {
      ...adsFlagDefinition(ADS_FLAG_KEYS.surface),
      archivedAt: '2026-12-01T00:00:00.000Z',
    });

    const report = await readAdsSwitchState(fakeDb([[/from public\.feature_flags/, []]]));

    expect(report.switches.find((entry) => entry.key === ADS_FLAG_KEYS.serving)).toEqual({
      key: ADS_FLAG_KEYS.serving,
      present: true,
      killSwitch: true,
      defaultVariant: 'off',
      ruleCount: 2,
      rules: [expect.objectContaining({ id: 'a' }), expect.objectContaining({ id: 'b' })],
      updatedAt: null,
    });
    expect(report.switches.find((entry) => entry.key === ADS_FLAG_KEYS.surface)?.present).toBe(
      false,
    );
  });
});

describe('readAdsSwitchState: standing overrides', () => {
  const NOW = Date.parse('2026-12-08T12:00:00Z');
  const FUTURE = '2026-12-31T00:00:00.000Z';
  const PAST = '2026-12-01T00:00:00.000Z';

  const openRow = (
    flag: string,
    userId: string | null,
    variant: string | null = 'on',
    expiresAt: string | null = null,
    organizationId: string | null = null,
  ) => ({
    flag_name: flag,
    user_id: userId,
    organization_id: organizationId,
    variant,
    enabled: variant !== 'off',
    expires_at: expiresAt,
  });

  function define(...keys: string[]) {
    for (const key of keys) {
      store.definitions.set(key, { ...adsFlagDefinition(key as never), archivedAt: null });
    }
  }
  const ALL = Object.values(ADS_FLAG_KEYS);
  const rowsFor = (rows: ReturnType<typeof openRow>[]) =>
    fakeDb([
      [
        /from public\.feature_flags/,
        (_sql: string, params: unknown[]) => rows.filter((row) => row.flag_name === params[0]),
      ],
    ]);

  it('counts the accounts every closed switch is open for, and only counts them', async () => {
    define(...ALL);
    const rows = ALL.map((key) => openRow(key, 'user_a')).concat(
      ALL.map((key) => openRow(key, 'user_b')),
      [openRow(ADS_FLAG_KEYS.serving, 'user_c')],
    );

    const report = await readAdsSwitchState(rowsFor(rows), NOW);

    expect(report.overrideServed).toEqual({ accounts: 2, workspaces: 0 });
    expect(JSON.stringify(report)).not.toContain('user_a');
  });

  it('counts a workspace override on its own', async () => {
    define(...ALL);
    const rows = ALL.map((key) => openRow(key, null, 'on', null, 'org_1'));

    const report = await readAdsSwitchState(rowsFor(rows), NOW);

    expect(report.overrideServed).toEqual({ accounts: 0, workspaces: 1 });
  });

  it('ignores an expired override and one that serves off', async () => {
    define(...ALL);
    const rows = [
      ...ALL.map((key) => openRow(key, 'user_expired', 'on', PAST)),
      ...ALL.map((key) => openRow(key, 'user_off', 'off')),
      ...ALL.map((key) => openRow(key, 'user_live', 'on', FUTURE)),
    ];

    const report = await readAdsSwitchState(rowsFor(rows), NOW);

    expect(report.overrideServed).toEqual({ accounts: 1, workspaces: 0 });
  });

  it('counts nobody while any switch is killed or past its expiry', async () => {
    define(...ALL);
    const rows = ALL.map((key) => openRow(key, 'user_a'));
    store.definitions.set(ADS_FLAG_KEYS.region, {
      ...adsFlagDefinition(ADS_FLAG_KEYS.region),
      killSwitch: true,
      archivedAt: null,
    });
    expect((await readAdsSwitchState(rowsFor(rows), NOW)).overrideServed.accounts).toBe(0);

    store.definitions.set(ADS_FLAG_KEYS.region, {
      ...adsFlagDefinition(ADS_FLAG_KEYS.region),
      expiresAt: PAST,
      archivedAt: null,
    });
    expect((await readAdsSwitchState(rowsFor(rows), NOW)).overrideServed.accounts).toBe(0);
  });

  it('counts nobody while the kill switch is engaged, or when one closed switch has no override', async () => {
    define(...ALL);
    store.definitions.set(ADS_FLAG_KEYS.serving, {
      ...adsFlagDefinition(ADS_FLAG_KEYS.serving),
      killSwitch: true,
      archivedAt: null,
    });
    const rows = ALL.map((key) => openRow(key, 'user_a'));
    expect((await readAdsSwitchState(rowsFor(rows), NOW)).overrideServed).toEqual({
      accounts: 0,
      workspaces: 0,
    });

    store.definitions.set(ADS_FLAG_KEYS.serving, {
      ...adsFlagDefinition(ADS_FLAG_KEYS.serving),
      archivedAt: null,
    });
    const missingOne = rows.filter((row) => row.flag_name !== ADS_FLAG_KEYS.region);
    expect((await readAdsSwitchState(rowsFor(missingOne), NOW)).overrideServed).toEqual({
      accounts: 0,
      workspaces: 0,
    });
  });

  it('does not need an override on a switch that already lets people in by its own rule', async () => {
    define(...ALL);
    store.definitions.set(ADS_FLAG_KEYS.region, {
      ...adsFlagDefinition(ADS_FLAG_KEYS.region),
      defaultVariant: 'on',
      archivedAt: null,
    });
    const rows = ALL.filter((key) => key !== ADS_FLAG_KEYS.region).map((key) =>
      openRow(key, 'user_a'),
    );

    const report = await readAdsSwitchState(rowsFor(rows), NOW);

    expect(report.overrideServed).toEqual({ accounts: 1, workspaces: 0 });
  });

  it('counts nobody on an untouched deployment and reads no overrides for an absent switch', async () => {
    const db = fakeDb([]);

    const report = await readAdsSwitchState(db, NOW);

    expect(report.overrideServed).toEqual({ accounts: 0, workspaces: 0 });
    expect(db.calls).toEqual([]);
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
    expect(db.calls[0]?.sql).toMatch(/'draft', \$1, \$2::text\[\]/);
    expect(db.calls[0]?.params?.at(-1)).toBeNull();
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

  it('reviews only a draft or a paused creative, never one that is already approved', async () => {
    const db = fakeDb([
      [/update public\.ad_house_creatives\s+set reviewed_by/, []],
      [
        /select[\s\S]*from public\.ad_house_creatives/,
        [{ ...ROW, status: 'approved', reviewed_by: 'r', reviewed_at: '2026-12-08T10:00:00.000Z' }],
      ],
    ]);

    expect(await reviewHouseCreative(db, CREATIVE_ID, 'someone')).toEqual({
      ok: false,
      reason: 'wrong_status',
    });
    expect(db.calls[0]?.sql).toContain("status in ('draft', 'paused')");
  });

  it('refuses a blank reviewer and an unknown creative', async () => {
    await expect(reviewHouseCreative(fakeDb([]), CREATIVE_ID, '   ')).rejects.toThrow();
    const db = fakeDb([
      [/update public\.ad_house_creatives/, []],
      [/select[\s\S]*from public\.ad_house_creatives/, []],
    ]);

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

    const clearing = fakeDb([[/set status = 'paused'/, [{ ...ROW, status: 'paused' }]]]);
    await pauseHouseCreative(clearing, CREATIVE_ID);
    expect(clearing.calls[0]?.sql).toContain('reviewed_by = null, reviewed_at = null');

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

describe('editing a creative', () => {
  const EDITED = { ...ROW, title: 'A new title' };

  it('returns the creative to draft and voids the review in the same statement', async () => {
    const db = fakeDb([[/update public\.ad_house_creatives\s+set status = 'draft'/, [EDITED]]]);

    const result = await updateHouseCreative(db, CREATIVE_ID, { ...INPUT, title: 'A new title' });

    expect(result).toMatchObject({ ok: true, creative: { status: 'draft', reviewedBy: null } });
    expect(db.calls[0]?.sql).toContain('reviewed_by = null, reviewed_at = null');
    expect(db.calls[0]?.sql).not.toMatch(/status\s*=\s*'approved'/);
    expect(db.calls[0]?.params?.[0]).toBe(CREATIVE_ID);
    expect(db.calls[0]?.params).toContain('A new title');
  });

  it('answers not found for an id nothing holds, and refuses content the contract refuses', async () => {
    expect(
      await updateHouseCreative(
        fakeDb([[/update public\.ad_house_creatives/, []]]),
        CREATIVE_ID,
        INPUT,
      ),
    ).toEqual({ ok: false, reason: 'not_found' });
    await expect(
      updateHouseCreative(fakeDb([]), CREATIVE_ID, { ...INPUT, href: 'https://example.com' }),
    ).rejects.toThrow();
  });

  it('reads one creative by id', async () => {
    expect(
      await getHouseCreative(fakeDb([[/from public\.ad_house_creatives/, [ROW]]]), CREATIVE_ID),
    ).toMatchObject({ id: CREATIVE_ID });
    expect(
      await getHouseCreative(fakeDb([[/from public\.ad_house_creatives/, []]]), CREATIVE_ID),
    ).toBeNull();
  });

  it('compares a window by the instants it names, not by how they are written', () => {
    expect(
      HouseCreativeInputSchema.safeParse({
        ...INPUT,
        startsAt: '2026-12-10T00:00:00+14:00',
        endsAt: '2026-12-09T12:00:00Z',
      }).success,
    ).toBe(true);
    expect(
      HouseCreativeInputSchema.safeParse({
        ...INPUT,
        startsAt: '2026-12-09T00:00:00-14:00',
        endsAt: '2026-12-09T12:00:00Z',
      }).success,
    ).toBe(false);
  });
});

describe('the targeting a switch shows', () => {
  it('summarises plans, surfaces, countries and rollout, and only counts the accounts a rule names', async () => {
    store.definitions.set(ADS_FLAG_KEYS.serving, {
      ...adsFlagDefinition(ADS_FLAG_KEYS.serving),
      archivedAt: null,
      updatedAt: '2026-12-08T09:00:00.000Z',
      rules: [
        {
          id: 'pilot',
          variant: 'on',
          bucketBy: 'user',
          conditions: {
            plans: ['free'],
            surfaces: ['web'],
            countries: ['US', 'CA'],
            userIds: ['user_secret_a', 'user_secret_b'],
            workspaceIds: ['11111111-1111-4111-8111-111111111111'],
          },
          rollout: { percentage: 5 },
        },
        {
          id: 'ramp',
          split: [
            { variant: 'on', weight: 1 },
            { variant: 'off', weight: 9 },
          ],
          bucketBy: 'user',
          conditions: { internalStaffOnly: true },
          rollout: {
            ramp: {
              fromPercentage: 0,
              toPercentage: 50,
              startAt: '2026-12-10T00:00:00Z',
              endAt: '2026-12-20T00:00:00Z',
            },
          },
        },
      ],
    });

    const report = await readAdsSwitchState(fakeDb([[/from public\.feature_flags/, []]]));
    const master = report.switches.find((entry) => entry.key === ADS_FLAG_KEYS.serving);

    expect(master?.updatedAt).toBe('2026-12-08T09:00:00.000Z');
    expect(master?.rules[0]).toEqual({
      id: 'pilot',
      serves: 'on',
      plans: ['free'],
      surfaces: ['web'],
      countries: ['US', 'CA'],
      regions: [],
      roles: [],
      internalStaffOnly: false,
      namedAccounts: 3,
      rollout: { kind: 'percentage', percentage: 5 },
    });
    expect(master?.rules[1]).toMatchObject({
      serves: 'on 1 / off 9',
      internalStaffOnly: true,
      rollout: { kind: 'ramp', fromPercentage: 0, toPercentage: 50 },
    });
    expect(JSON.stringify(report)).not.toContain('user_secret');
  });
});

describe('prepareAdsKillSwitch', () => {
  it('creates a missing master switch closed, not open, before the kill switch is engaged', async () => {
    ensured.ensure.mockImplementation(async (input: { key: string }) => ({
      ...input,
      killSwitch: false,
      archivedAt: null,
    }));

    expect(await prepareAdsKillSwitch(true)).toEqual({ apply: true });

    const [created] = ensured.ensure.mock.calls[0] as [
      { key: string; defaultVariant: string; rules: unknown[]; killSwitch: boolean },
    ];
    expect(created).toMatchObject({
      key: ADS_FLAG_KEYS.serving,
      defaultVariant: 'off',
      rules: [],
      killSwitch: false,
    });
  });

  it('releasing a switch nobody defined changes nothing and creates nothing', async () => {
    expect(await prepareAdsKillSwitch(false)).toEqual({ apply: false, killSwitch: false });
    expect(ensured.ensure).not.toHaveBeenCalled();
  });

  it('leaves a switch alone when it is already in the requested state', async () => {
    store.definitions.set(ADS_FLAG_KEYS.serving, {
      ...adsFlagDefinition(ADS_FLAG_KEYS.serving),
      killSwitch: true,
      archivedAt: null,
    });

    expect(await prepareAdsKillSwitch(true)).toEqual({ apply: false, killSwitch: true });
    expect(await prepareAdsKillSwitch(false)).toEqual({ apply: true });
    expect(ensured.ensure).not.toHaveBeenCalled();
  });
});

describe('summariseAdMetrics', () => {
  const rows = [
    { day: '2026-12-06', arm: 'ads', metric: 'exposed_turns', value: 100 },
    { day: '2026-12-06', arm: 'ads', metric: 'ads_shown', value: 10 },
    { day: '2026-12-06', arm: 'ads', metric: 'classifier_calls', value: 30 },
    { day: '2026-12-06', arm: 'ads', metric: 'fill_rate', value: 0.1 },
    { day: '2026-12-06', arm: 'ads', metric: 'latency_p95_ms', value: 900 },
    { day: '2026-12-07', arm: 'ads', metric: 'exposed_turns', value: 300 },
    { day: '2026-12-07', arm: 'ads', metric: 'ads_shown', value: 90 },
    { day: '2026-12-07', arm: 'ads', metric: 'classifier_calls', value: 100 },
    { day: '2026-12-07', arm: 'ads', metric: 'fill_rate', value: 0.3 },
    { day: '2026-12-07', arm: 'control', metric: 'exposed_turns', value: 400 },
    { day: '2026-12-07', arm: 'control', metric: 'ads_shown', value: 0 },
    { day: '2026-12-07', arm: 'ads', metric: 'cohort_size_d7', value: 200 },
    { day: '2026-12-07', arm: 'ads', metric: 'retained_d7', value: 50 },
    { day: '2026-12-07', arm: 'ads', metric: 'upgraded_d7', value: 4 },
    { day: '2026-12-07', arm: 'control', metric: 'cohort_size_d7', value: 200 },
    { day: '2026-12-07', arm: 'control', metric: 'retained_d7', value: 60 },
    { day: '2026-12-07', arm: 'unknown', metric: 'exposed_turns', value: 5 },
  ];
  const report = summariseAdMetrics(rows, { from: '2026-12-01', to: '2026-12-08' });

  it('lists the days in order with both arms, and a metric nobody wrote as no value', () => {
    expect(report.days.map((entry) => entry.day)).toEqual(['2026-12-06', '2026-12-07']);
    expect(report.days[0]?.arms.ads).toMatchObject({
      exposedTurns: 100,
      adsShown: 10,
      fillRate: 0.1,
      latencyP95Ms: 900,
      latencyP50Ms: null,
    });
    expect(report.days[0]?.arms.control.exposedTurns).toBeNull();
  });

  it('recomputes every rate from summed counts, never from the stored daily rates', () => {
    expect(report.totals.ads).toMatchObject({
      exposedTurns: 400,
      adsShown: 100,
      classifierCalls: 130,
      fillRate: 0.25,
      classifierCallsPerAd: 1.3,
    });
    expect(report.totals.control).toMatchObject({
      exposedTurns: 400,
      adsShown: 0,
      fillRate: 0,
      classifierCallsPerAd: null,
    });
    expect(report.totals.ads).not.toHaveProperty('latencyP95Ms');
  });

  it('compares the cohorts that exist, for each arm, and omits a window nobody was measured in', () => {
    expect(report.totals.ads.cohorts).toEqual([
      {
        windowDays: 7,
        cohortSize: 200,
        retained: 50,
        upgraded: 4,
        retentionRate: 0.25,
        upgradeRate: 0.02,
      },
    ]);
    expect(report.totals.control.cohorts).toEqual([
      {
        windowDays: 7,
        cohortSize: 200,
        retained: 60,
        upgraded: 0,
        retentionRate: 0.3,
        upgradeRate: 0,
      },
    ]);
  });

  it('reports the purge backlog from the total that belongs to no arm, and keeps it out of the arms', () => {
    const withBacklog = summariseAdMetrics(
      [
        ...rows,
        { day: '2026-12-06', arm: 'all', metric: 'purge_backlog_rows', value: 120_000 },
        { day: '2026-12-07', arm: 'all', metric: 'purge_backlog_rows', value: 4_000 },
        { day: '2026-12-07', arm: 'all', metric: 'exposed_turns', value: 9_999 },
      ],
      { from: '2026-12-01', to: '2026-12-08' },
    );

    expect(withBacklog.purgeBacklog).toEqual({ day: '2026-12-07', rows: 4_000 });
    expect(withBacklog.totals.ads.exposedTurns).toBe(400);
    expect(withBacklog.totals.control.exposedTurns).toBe(400);
    expect(report.purgeBacklog).toBeNull();
  });

  it('reports an empty range as empty totals with no division by zero', () => {
    const empty = summariseAdMetrics([], { from: '2026-12-01', to: '2026-12-08' });

    expect(empty.days).toEqual([]);
    expect(empty.totals.ads).toMatchObject({ exposedTurns: 0, fillRate: null, cohorts: [] });
  });
});

describe('describeCreativeChange', () => {
  const before: HouseCreative = {
    id: CREATIVE_ID,
    status: 'approved',
    locale: 'en',
    topics: ['travel', 'home'],
    title: 'Old',
    body: 'A body.',
    ctaLabel: 'Go',
    href: '/pricing',
    imagePath: null,
    reviewedBy: 'Platform admin',
    reviewedAt: '2026-12-08T10:00:00.000Z',
    startsAt: null,
    endsAt: null,
    createdAt: '2026-12-08T00:00:00.000Z',
  };

  it('names only the fields that differ, each before and after', () => {
    const after = {
      ...before,
      status: 'draft' as const,
      title: 'New',
      reviewedBy: null,
      reviewedAt: null,
    };

    expect(describeCreativeChange(before, after)).toEqual({
      changedKeys: ['status', 'title', 'reviewedBy', 'reviewedAt'],
      before: [
        'status: approved',
        'title: Old',
        'reviewedBy: Platform admin',
        'reviewedAt: 2026-12-08T10:00:00.000Z',
      ],
      after: ['status: draft', 'title: New', 'reviewedBy: none', 'reviewedAt: none'],
    });
  });

  it('reads a creation as every field set from nothing', () => {
    const created = describeCreativeChange(null, before);

    expect(created.before).toEqual([]);
    expect(created.after).toEqual(
      expect.arrayContaining(['topics: travel,home', 'imagePath: none']),
    );
  });
});

describe('creating under an id chosen first', () => {
  it('stores the creative under the id its audit record already names', async () => {
    const db = fakeDb([[/insert into public\.ad_house_creatives/, [{ ...ROW, id: CREATIVE_ID }]]]);

    const created = await createHouseCreative(db, INPUT, CREATIVE_ID);

    expect(created.id).toBe(CREATIVE_ID);
    expect(db.calls[0]?.sql).toContain('coalesce($10::uuid, gen_random_uuid())');
    expect(db.calls[0]?.params?.at(-1)).toBe(CREATIVE_ID);
  });
});

describe('predictCreativeChange', () => {
  const NOW = '2026-12-08T12:00:00.000Z';
  const approved: HouseCreative = {
    id: CREATIVE_ID,
    status: 'approved',
    locale: 'en',
    topics: ['travel'],
    title: 'Old',
    body: 'A body.',
    ctaLabel: 'Go',
    href: '/pricing',
    imagePath: null,
    reviewedBy: 'user_admin_1',
    reviewedAt: '2026-12-08T10:00:00.000Z',
    startsAt: null,
    endsAt: null,
    createdAt: '2026-12-08T00:00:00.000Z',
  };

  it("reads a review as the acting admin's own account id and the moment of the request", () => {
    const draft = { ...approved, status: 'draft' as const, reviewedBy: null, reviewedAt: null };

    expect(
      predictCreativeChange(draft, { action: 'review', id: CREATIVE_ID }, 'user_admin_2', NOW),
    ).toMatchObject({
      status: 'draft',
      reviewedBy: 'user_admin_2',
      reviewedAt: NOW,
    });
  });

  it('reads an edit as a draft with no review, a pause as paused with no review, an approval as approved', () => {
    expect(
      predictCreativeChange(
        approved,
        { action: 'update', id: CREATIVE_ID, creative: { ...INPUT, title: 'New' } },
        'u',
        NOW,
      ),
    ).toMatchObject({ status: 'draft', title: 'New', reviewedBy: null, reviewedAt: null });
    expect(
      predictCreativeChange(approved, { action: 'pause', id: CREATIVE_ID }, 'u', NOW),
    ).toMatchObject({
      status: 'paused',
      reviewedBy: null,
    });
    expect(
      predictCreativeChange(approved, { action: 'approve', id: CREATIVE_ID }, 'u', NOW),
    ).toMatchObject({
      status: 'approved',
      reviewedBy: 'user_admin_1',
    });
  });

  it('reads a creation as a draft carrying the input, under the chosen id', () => {
    expect(
      predictCreativeChange(null, { action: 'create', id: CREATIVE_ID, creative: INPUT }, 'u', NOW),
    ).toMatchObject({
      id: CREATIVE_ID,
      status: 'draft',
      title: INPUT.title,
      topics: INPUT.topics,
      reviewedBy: null,
    });
  });
});

describe('applyCreativeChange', () => {
  it('sends each step to its own statement, with the acting admin as the reviewer', async () => {
    const review = fakeDb([
      [
        /set reviewed_by/,
        [{ ...ROW, reviewed_by: 'user_admin_1', reviewed_at: '2026-12-08T10:00:00.000Z' }],
      ],
    ]);

    expect(
      await applyCreativeChange(review, { action: 'review', id: CREATIVE_ID }, 'user_admin_1'),
    ).toMatchObject({
      ok: true,
      creative: { reviewedBy: 'user_admin_1' },
    });
    expect(review.calls[0]?.params).toEqual([CREATIVE_ID, 'user_admin_1']);

    const pause = fakeDb([[/set status = 'paused'/, [{ ...ROW, status: 'paused' }]]]);
    expect(
      await applyCreativeChange(pause, { action: 'pause', id: CREATIVE_ID }, 'u'),
    ).toMatchObject({ ok: true });
  });
});

describe('readAdsKillSwitch', () => {
  it('reads an absent or archived switch as released, and an engaged one as engaged', async () => {
    expect(await readAdsKillSwitch()).toBe(false);
    store.definitions.set(ADS_FLAG_KEYS.serving, {
      ...adsFlagDefinition(ADS_FLAG_KEYS.serving),
      killSwitch: true,
      archivedAt: '2026-12-01T00:00:00.000Z',
    });
    expect(await readAdsKillSwitch()).toBe(false);
    store.definitions.set(ADS_FLAG_KEYS.serving, {
      ...adsFlagDefinition(ADS_FLAG_KEYS.serving),
      killSwitch: true,
      archivedAt: null,
    });
    expect(await readAdsKillSwitch()).toBe(true);
  });
});
