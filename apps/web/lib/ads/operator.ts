import 'server-only';

import {
  AD_LANGUAGES,
  AD_TOPICS,
  AdSameOriginPathSchema,
  AdTopicSchema,
  AD_BODY_MAX_CHARS,
  AD_CTA_LABEL_MAX_CHARS,
  AD_TITLE_MAX_CHARS,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { EXPERIMENT_DEFINITIONS, experimentBlockers } from '@agiworkforce/types';
import { z } from 'zod';

import type { FlagDefinition, FlagRule } from '@/lib/feature-flags/flag-definition';
import {
  ensureFlagDefinition,
  getFlagDefinition,
  listFlagOverrides,
} from '@/lib/feature-flags/flag-store';

import {
  ADS_FLAG_KEYS,
  ADS_HOLDOUT_EXPERIMENT_ID,
  adsFlagDefinition,
  type AdsFlagKey,
} from './flags';
import { AD_ARMS, AD_METRIC_ARM_ALL, AD_PURGE_BACKLOG_METRIC, type AdArm } from './constants';

/**
 * What an operator can do with the ads pilot, as plain server functions. Each
 * takes the owner connection, because the catalogue and the daily totals are
 * reachable by no person's own handle. None of them is a route: the admin
 * panel's route calls them behind its admin guard, and nothing else may.
 */

/** How a rule's rollout reads: a fixed share, or a share that ramps between two instants. */
export type AdsRuleRollout =
  | { kind: 'percentage'; percentage: number }
  | { kind: 'ramp'; fromPercentage: number; toPercentage: number; startAt: string; endAt: string };

/**
 * One targeting rule as the console shows it. Named accounts and workspaces are
 * only counted: the console never lists who a rule names.
 */
export interface AdsRuleSummary {
  id: string;
  serves: string;
  plans: string[];
  surfaces: string[];
  countries: string[];
  regions: string[];
  roles: string[];
  internalStaffOnly: boolean;
  namedAccounts: number;
  rollout: AdsRuleRollout | null;
}

export interface AdsSwitchState {
  key: AdsFlagKey;
  /** A definition exists and is not archived. An absent one reads closed. */
  present: boolean;
  killSwitch: boolean;
  defaultVariant: string | null;
  ruleCount: number;
  rules: AdsRuleSummary[];
  updatedAt: string | null;
}

/** How many accounts and workspaces something opens a switch for. Only counts: the console never names who. */
export interface AdsAudienceCount {
  accounts: number;
  workspaces: number;
}

export interface AdsSwitchesReport {
  switches: AdsSwitchState[];
  holdout: { registered: boolean; runningNow: boolean };
  /**
   * The accounts and workspaces that standing overrides open ads for while the
   * switches' defaults and rules do not: each is opened on every switch that
   * would otherwise stay closed. Zero while any of the switches is killed or expired.
   */
  overrideServed: AdsAudienceCount;
}

function summariseRule(rule: FlagRule): AdsRuleSummary {
  const { conditions, rollout } = rule;
  return {
    id: rule.id,
    serves:
      rule.variant ?? (rule.split ?? []).map((arm) => `${arm.variant} ${arm.weight}`).join(' / '),
    plans: conditions.plans ?? [],
    surfaces: conditions.surfaces ?? [],
    countries: conditions.countries ?? [],
    regions: conditions.regions ?? [],
    roles: conditions.roles ?? [],
    internalStaffOnly: conditions.internalStaffOnly === true,
    namedAccounts: (conditions.userIds?.length ?? 0) + (conditions.workspaceIds?.length ?? 0),
    rollout: !rollout
      ? null
      : 'percentage' in rollout
        ? { kind: 'percentage', percentage: rollout.percentage }
        : { kind: 'ramp', ...rollout.ramp },
  };
}

function activeDefinition(definition: FlagDefinition | null): FlagDefinition | null {
  return definition !== null && definition.archivedAt === null ? definition : null;
}

/** The switch lets somebody in by its own default or rules, with no override. */
function admitsWithoutOverride(definition: FlagDefinition | null): boolean {
  return (
    definition !== null &&
    !definition.killSwitch &&
    (definition.defaultVariant === 'on' || definition.rules.length > 0)
  );
}

function intersection(sets: ReadonlyArray<ReadonlySet<string>>): number {
  const [first, ...rest] = sets;
  if (!first) return 0;
  return [...first].filter((id) => rest.every((other) => other.has(id))).length;
}

export async function readAdsSwitchState(
  db: DatabaseAdapter,
  nowMs: number = Date.now(),
): Promise<AdsSwitchesReport> {
  const read = await Promise.all(
    (Object.values(ADS_FLAG_KEYS) as AdsFlagKey[]).map(async (key) => {
      const definition = activeDefinition(await getFlagDefinition(key, db));
      const overrides =
        definition === null
          ? []
          : (await listFlagOverrides(key, db)).filter(
              (override) =>
                override.variant !== 'off' &&
                (override.expiresAt === null || Date.parse(override.expiresAt) > nowMs),
            );
      return { key, definition, overrides };
    }),
  );
  const switches = read.map(({ key, definition }): AdsSwitchState => ({
    key,
    present: definition !== null,
    killSwitch: definition?.killSwitch ?? false,
    defaultVariant: definition?.defaultVariant ?? null,
    ruleCount: definition?.rules.length ?? 0,
    rules: (definition?.rules ?? []).map(summariseRule),
    updatedAt: definition?.updatedAt ?? null,
  }));
  // The evaluator turns a switch off for everyone, overrides included, once its kill switch is
  // engaged or its definition has expired, so a standing override then serves nobody.
  const stoppedForEveryone = read.some(
    ({ definition }) =>
      definition !== null &&
      (definition.killSwitch ||
        (definition.expiresAt !== null && Date.parse(definition.expiresAt) <= nowMs)),
  );
  const gated = read.filter((entry) => !admitsWithoutOverride(entry.definition));
  const idsOf = (entry: (typeof read)[number], subject: 'user' | 'workspace') =>
    new Set(
      entry.overrides.filter((override) => override.subject === subject).map((o) => o.subjectId),
    );
  const overrideServed: AdsAudienceCount = stoppedForEveryone
    ? { accounts: 0, workspaces: 0 }
    : {
        accounts: intersection(gated.map((entry) => idsOf(entry, 'user'))),
        workspaces: intersection(gated.map((entry) => idsOf(entry, 'workspace'))),
      };
  const experiment = EXPERIMENT_DEFINITIONS[ADS_HOLDOUT_EXPERIMENT_ID];
  return {
    switches,
    holdout: {
      registered: experiment !== undefined,
      runningNow:
        experiment !== undefined &&
        experimentBlockers(ADS_HOLDOUT_EXPERIMENT_ID, experiment, { policyAllows: true, nowMs })
          .length === 0,
    },
    overrideServed,
  };
}

/** Whether the master switch's kill switch is engaged now. An absent switch reads released. */
export async function readAdsKillSwitch(): Promise<boolean> {
  return activeDefinition(await getFlagDefinition(ADS_FLAG_KEYS.serving))?.killSwitch ?? false;
}

export type AdsKillSwitchPlan = { apply: true } | { apply: false; killSwitch: boolean };

/**
 * Readies the master switch for the kill switch to be engaged or released, and
 * says whether there is anything to flip. The caller flips it through the flag
 * service, which writes the audit event with the state before and after.
 *
 * A switch nobody defined yet is created closed and with no rule, never through
 * the generic kill-switch helper, whose definition defaults to on: releasing it
 * afterwards would open ads for everyone. Releasing a switch that was never
 * defined changes nothing.
 */
export async function prepareAdsKillSwitch(engaged: boolean): Promise<AdsKillSwitchPlan> {
  const key = ADS_FLAG_KEYS.serving;
  const existing = activeDefinition(await getFlagDefinition(key));
  if (!existing && !engaged) return { apply: false, killSwitch: false };
  const definition = existing ?? (await ensureFlagDefinition(adsFlagDefinition(key)));
  if (!definition) throw new Error('The ads switch could not be prepared. Nothing was changed.');
  return definition.killSwitch === engaged
    ? { apply: false, killSwitch: engaged }
    : { apply: true };
}

export const HouseCreativeInputSchema = z
  .object({
    locale: z.enum(AD_LANGUAGES),
    topics: z.array(AdTopicSchema).min(1).max(AD_TOPICS.length),
    title: z.string().trim().min(1).max(AD_TITLE_MAX_CHARS),
    body: z.string().trim().min(1).max(AD_BODY_MAX_CHARS),
    ctaLabel: z.string().trim().min(1).max(AD_CTA_LABEL_MAX_CHARS),
    href: AdSameOriginPathSchema,
    imagePath: AdSameOriginPathSchema.optional(),
    startsAt: z.string().datetime({ offset: true }).optional(),
    endsAt: z.string().datetime({ offset: true }).optional(),
  })
  .strict()
  .refine(
    (input) =>
      !input.startsAt || !input.endsAt || Date.parse(input.endsAt) > Date.parse(input.startsAt),
    { message: 'A creative must end after it starts' },
  );
export type HouseCreativeInput = z.infer<typeof HouseCreativeInputSchema>;

export const HOUSE_CREATIVE_STATUSES = ['draft', 'approved', 'paused'] as const;
export type HouseCreativeStatus = (typeof HOUSE_CREATIVE_STATUSES)[number];

export interface HouseCreative {
  id: string;
  status: HouseCreativeStatus;
  locale: string;
  topics: string[];
  title: string;
  body: string;
  ctaLabel: string;
  href: string;
  imagePath: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string;
}

interface CreativeRow {
  id: string;
  status: HouseCreativeStatus;
  locale: string;
  topics: string[];
  title: string;
  body: string;
  cta_label: string;
  href: string;
  image_path: string | null;
  reviewed_by: string | null;
  reviewed_at: string | Date | null;
  starts_at: string | Date | null;
  ends_at: string | Date | null;
  created_at: string | Date;
}

const COLUMNS = `id, status, locale, topics, title, body, cta_label, href, image_path,
  reviewed_by, reviewed_at, starts_at, ends_at, created_at`;

const iso = (value: string | Date | null): string | null =>
  value === null ? null : new Date(value).toISOString();

function toCreative(row: CreativeRow): HouseCreative {
  return {
    id: row.id,
    status: row.status,
    locale: row.locale,
    topics: row.topics,
    title: row.title,
    body: row.body,
    ctaLabel: row.cta_label,
    href: row.href,
    imagePath: row.image_path,
    reviewedBy: row.reviewed_by,
    reviewedAt: iso(row.reviewed_at),
    startsAt: iso(row.starts_at),
    endsAt: iso(row.ends_at),
    createdAt: iso(row.created_at) as string,
  };
}

export async function listHouseCreatives(
  db: DatabaseAdapter,
  filter: { status?: HouseCreativeStatus } = {},
): Promise<HouseCreative[]> {
  const rows = await db.query<CreativeRow>(
    `select ${COLUMNS}
       from public.ad_house_creatives
      where ($1::text is null or status = $1::text)
      order by created_at desc, id
      limit 500`,
    [filter.status ?? null],
  );
  return rows.map(toCreative);
}

/** A new creative is always a draft: nothing serves until it is reviewed and approved. */
export async function createHouseCreative(
  db: DatabaseAdapter,
  input: HouseCreativeInput,
  id?: string,
): Promise<HouseCreative> {
  const parsed = HouseCreativeInputSchema.parse(input);
  const [row] = await db.query<CreativeRow>(
    `insert into public.ad_house_creatives
       (id, status, locale, topics, title, body, cta_label, href, image_path, starts_at, ends_at)
     values (coalesce($10::uuid, gen_random_uuid()), 'draft', $1, $2::text[], $3, $4, $5, $6, $7,
             $8::timestamptz, $9::timestamptz)
     returning ${COLUMNS}`,
    [
      parsed.locale,
      parsed.topics,
      parsed.title,
      parsed.body,
      parsed.ctaLabel,
      parsed.href,
      parsed.imagePath ?? null,
      parsed.startsAt ?? null,
      parsed.endsAt ?? null,
      id ?? null,
    ],
  );
  return toCreative(row as CreativeRow);
}

export type CreativeRefusal = 'not_found' | 'not_reviewed' | 'wrong_status';

export type CreativeTransition =
  { ok: true; creative: HouseCreative } | { ok: false; reason: CreativeRefusal };

const REVIEWER = z.string().trim().min(1).max(120);

export async function getHouseCreative(
  db: DatabaseAdapter,
  id: string,
): Promise<HouseCreative | null> {
  const [row] = await db.query<CreativeRow>(
    `select ${COLUMNS} from public.ad_house_creatives where id = $1::uuid`,
    [id],
  );
  return row ? toCreative(row) : null;
}

/**
 * Changes a creative's content. Any edit voids the review and returns the
 * creative to draft, so an approved or paused ad is never served on content
 * nobody reviewed.
 */
export async function updateHouseCreative(
  db: DatabaseAdapter,
  id: string,
  input: HouseCreativeInput,
): Promise<CreativeTransition> {
  const parsed = HouseCreativeInputSchema.parse(input);
  const [row] = await db.query<CreativeRow>(
    `update public.ad_house_creatives
        set status = 'draft', reviewed_by = null, reviewed_at = null,
            locale = $2, topics = $3::text[], title = $4, body = $5, cta_label = $6,
            href = $7, image_path = $8, starts_at = $9::timestamptz, ends_at = $10::timestamptz
      where id = $1::uuid
      returning ${COLUMNS}`,
    [
      id,
      parsed.locale,
      parsed.topics,
      parsed.title,
      parsed.body,
      parsed.ctaLabel,
      parsed.href,
      parsed.imagePath ?? null,
      parsed.startsAt ?? null,
      parsed.endsAt ?? null,
    ],
  );
  return row ? { ok: true, creative: toCreative(row) } : { ok: false, reason: 'not_found' };
}

type CreativeAction = 'review' | 'approve' | 'pause';

async function refusalFor(
  db: DatabaseAdapter,
  id: string,
  action: CreativeAction,
): Promise<CreativeTransition> {
  const [row] = await db.query<CreativeRow>(
    `select ${COLUMNS} from public.ad_house_creatives where id = $1::uuid`,
    [id],
  );
  if (!row) return { ok: false, reason: 'not_found' };
  if (action === 'approve' && row.status !== 'approved' && !isReviewed(row)) {
    return { ok: false, reason: 'not_reviewed' };
  }
  return { ok: false, reason: 'wrong_status' };
}

const isReviewed = (row: Pick<CreativeRow, 'reviewed_at' | 'reviewed_by'>): boolean =>
  row.reviewed_at !== null && row.reviewed_by !== null;

/**
 * Records who reviewed a draft or a paused creative, and when. The reviewer is
 * the reviewing platform admin's account id, so the catalogue itself answers
 * "who approved this ad". An approved creative is not reviewed again: editing
 * it returns it to draft first.
 */
export async function reviewHouseCreative(
  db: DatabaseAdapter,
  id: string,
  reviewer: string,
): Promise<CreativeTransition> {
  const reviewedBy = REVIEWER.parse(reviewer);
  const [row] = await db.query<CreativeRow>(
    `update public.ad_house_creatives
        set reviewed_by = $2, reviewed_at = now()
      where id = $1::uuid
        and status in ('draft', 'paused')
      returning ${COLUMNS}`,
    [id, reviewedBy],
  );
  return row ? { ok: true, creative: toCreative(row) } : refusalFor(db, id, 'review');
}

/** Approves a reviewed draft or a reviewed paused creative. An unreviewed one is refused. */
export async function approveHouseCreative(
  db: DatabaseAdapter,
  id: string,
): Promise<CreativeTransition> {
  const [row] = await db.query<CreativeRow>(
    `update public.ad_house_creatives
        set status = 'approved'
      where id = $1::uuid
        and status in ('draft', 'paused')
        and reviewed_at is not null
        and reviewed_by is not null
      returning ${COLUMNS}`,
    [id],
  );
  return row ? { ok: true, creative: toCreative(row) } : refusalFor(db, id, 'approve');
}

/**
 * The per-ad kill switch: a paused creative is served to nobody. Pausing voids
 * the review, so resuming the ad takes a fresh one.
 */
export async function pauseHouseCreative(
  db: DatabaseAdapter,
  id: string,
): Promise<CreativeTransition> {
  const [row] = await db.query<CreativeRow>(
    `update public.ad_house_creatives
        set status = 'paused', reviewed_by = null, reviewed_at = null
      where id = $1::uuid
        and status = 'approved'
      returning ${COLUMNS}`,
    [id],
  );
  return row ? { ok: true, creative: toCreative(row) } : refusalFor(db, id, 'pause');
}

/** One catalogue step. A create carries the id it will be stored under, so its audit record can name it first. */
export type CreativeChange =
  | { action: 'create'; id: string; creative: HouseCreativeInput }
  | { action: 'update'; id: string; creative: HouseCreativeInput }
  | { action: 'review' | 'approve' | 'pause'; id: string };

/**
 * The creative as it will read once the step is applied, for the audit record
 * that is written before the step. A review's time is the moment of the
 * prediction; the database stamps its own a moment later.
 */
export function predictCreativeChange(
  before: HouseCreative | null,
  change: CreativeChange,
  actorId: string,
  nowIso: string,
): HouseCreative {
  const base: HouseCreative = before ?? {
    id: change.id,
    status: 'draft',
    locale: '',
    topics: [],
    title: '',
    body: '',
    ctaLabel: '',
    href: '',
    imagePath: null,
    reviewedBy: null,
    reviewedAt: null,
    startsAt: null,
    endsAt: null,
    createdAt: nowIso,
  };
  const unreviewed = { reviewedBy: null, reviewedAt: null } as const;
  switch (change.action) {
    case 'create':
    case 'update': {
      const { creative } = change;
      return {
        ...base,
        ...unreviewed,
        status: 'draft',
        locale: creative.locale,
        topics: creative.topics,
        title: creative.title,
        body: creative.body,
        ctaLabel: creative.ctaLabel,
        href: creative.href,
        imagePath: creative.imagePath ?? null,
        startsAt: creative.startsAt ?? null,
        endsAt: creative.endsAt ?? null,
      };
    }
    case 'review':
      return { ...base, reviewedBy: actorId, reviewedAt: nowIso };
    case 'approve':
      return { ...base, status: 'approved' };
    case 'pause':
      return { ...base, ...unreviewed, status: 'paused' };
  }
}

/** Applies one catalogue step. The database statement is the judge of whether it is allowed. */
export async function applyCreativeChange(
  db: DatabaseAdapter,
  change: CreativeChange,
  actorId: string,
): Promise<CreativeTransition> {
  switch (change.action) {
    case 'create':
      return { ok: true, creative: await createHouseCreative(db, change.creative, change.id) };
    case 'update':
      return updateHouseCreative(db, change.id, change.creative);
    case 'review':
      return reviewHouseCreative(db, change.id, actorId);
    case 'approve':
      return approveHouseCreative(db, change.id);
    case 'pause':
      return pauseHouseCreative(db, change.id);
  }
}

export interface AdMetricsDay {
  day: string;
  arm: string;
  metric: string;
  value: number;
}

export async function readAdMetricsDaily(
  db: DatabaseAdapter,
  range: { from: string; to: string },
): Promise<AdMetricsDay[]> {
  const rows = await db.query<{ day: string | Date; arm: string; metric: string; value: number }>(
    `select day, arm, metric, value
       from public.ad_metrics_daily
      where day between $1::date and $2::date
      order by day, arm, metric`,
    [range.from, range.to],
  );
  return rows.map((row) => ({
    day: new Date(row.day).toISOString().slice(0, 10),
    arm: row.arm,
    metric: row.metric,
    value: Number(row.value),
  }));
}

/** The counts a day carries per arm, by the metric name the rollup stores them under. */
const COUNT_METRICS = {
  exposedTurns: 'exposed_turns',
  classifierCalls: 'classifier_calls',
  adsShown: 'ads_shown',
  impressions: 'impressions',
  clicks: 'clicks',
  hides: 'hides',
  reports: 'reports',
  timeouts: 'timeouts',
  errors: 'errors',
} as const;
type CountField = keyof typeof COUNT_METRICS;

export const AD_COHORT_WINDOWS_DAYS = [7, 28] as const;

export interface AdArmDay {
  exposedTurns: number | null;
  classifierCalls: number | null;
  adsShown: number | null;
  fillRate: number | null;
  impressions: number | null;
  clicks: number | null;
  hides: number | null;
  reports: number | null;
  timeouts: number | null;
  errors: number | null;
  latencyP50Ms: number | null;
  latencyP95Ms: number | null;
}

export interface AdArmCohort {
  windowDays: (typeof AD_COHORT_WINDOWS_DAYS)[number];
  cohortSize: number;
  retained: number;
  upgraded: number;
  retentionRate: number | null;
  upgradeRate: number | null;
}

export interface AdArmTotals {
  exposedTurns: number;
  classifierCalls: number;
  adsShown: number;
  fillRate: number | null;
  classifierCallsPerAd: number | null;
  impressions: number;
  clicks: number;
  hides: number;
  reports: number;
  timeouts: number;
  errors: number;
  cohorts: AdArmCohort[];
}

export interface AdMetricsReport {
  from: string;
  to: string;
  days: Array<{ day: string; arms: Record<AdArm, AdArmDay> }>;
  totals: Record<AdArm, AdArmTotals>;
  /**
   * Rows past the 30-day window the nightly purge had left when it last ran in the range, or null
   * when no run wrote one. Zero is a clean purge; more means the purge is not keeping up.
   */
  purgeBacklog: { day: string; rows: number } | null;
}

const ratio = (numerator: number, denominator: number): number | null =>
  denominator > 0 ? numerator / denominator : null;

function emptyDay(): AdArmDay {
  return {
    exposedTurns: null,
    classifierCalls: null,
    adsShown: null,
    fillRate: null,
    impressions: null,
    clicks: null,
    hides: null,
    reports: null,
    timeouts: null,
    errors: null,
    latencyP50Ms: null,
    latencyP95Ms: null,
  };
}

/**
 * Arranges the stored rows into days and per-arm totals. Totals are summed from
 * counts and every rate is recomputed from those sums: a stored rate, and the
 * latency percentiles, cannot be added or averaged across days, so the totals
 * carry neither. Nothing here has a user in it, because the table has none.
 */
export function summariseAdMetrics(
  rows: readonly AdMetricsDay[],
  range: { from: string; to: string },
): AdMetricsReport {
  const byDay = new Map<string, Record<AdArm, AdArmDay>>();
  const sums = new Map<string, number>();
  const add = (arm: AdArm, metric: string, value: number) =>
    sums.set(`${arm}:${metric}`, (sums.get(`${arm}:${metric}`) ?? 0) + value);

  let purgeBacklog: AdMetricsReport['purgeBacklog'] = null;
  for (const row of rows) {
    if (row.arm === AD_METRIC_ARM_ALL) {
      if (
        row.metric === AD_PURGE_BACKLOG_METRIC &&
        (purgeBacklog === null || row.day >= purgeBacklog.day)
      ) {
        purgeBacklog = { day: row.day, rows: row.value };
      }
      continue;
    }
    if (!(AD_ARMS as readonly string[]).includes(row.arm)) continue;
    const arm = row.arm as AdArm;
    const day = byDay.get(row.day) ?? { control: emptyDay(), ads: emptyDay() };
    byDay.set(row.day, day);
    const cell = day[arm];
    const field = (Object.keys(COUNT_METRICS) as CountField[]).find(
      (name) => COUNT_METRICS[name] === row.metric,
    );
    if (field) cell[field] = row.value;
    else if (row.metric === 'fill_rate') cell.fillRate = row.value;
    else if (row.metric === 'latency_p50_ms') cell.latencyP50Ms = row.value;
    else if (row.metric === 'latency_p95_ms') cell.latencyP95Ms = row.value;
    add(arm, row.metric, row.value);
  }

  const total = (arm: AdArm, metric: string): number => sums.get(`${arm}:${metric}`) ?? 0;
  const totals = Object.fromEntries(
    AD_ARMS.map((arm): [AdArm, AdArmTotals] => {
      const count = (field: CountField) => total(arm, COUNT_METRICS[field]);
      const cohorts = AD_COHORT_WINDOWS_DAYS.flatMap((windowDays): AdArmCohort[] => {
        const cohortSize = total(arm, `cohort_size_d${windowDays}`);
        if (cohortSize === 0) return [];
        const retained = total(arm, `retained_d${windowDays}`);
        const upgraded = total(arm, `upgraded_d${windowDays}`);
        return [
          {
            windowDays,
            cohortSize,
            retained,
            upgraded,
            retentionRate: ratio(retained, cohortSize),
            upgradeRate: ratio(upgraded, cohortSize),
          },
        ];
      });
      return [
        arm,
        {
          exposedTurns: count('exposedTurns'),
          classifierCalls: count('classifierCalls'),
          adsShown: count('adsShown'),
          fillRate: ratio(count('adsShown'), count('exposedTurns')),
          classifierCallsPerAd: ratio(count('classifierCalls'), count('adsShown')),
          impressions: count('impressions'),
          clicks: count('clicks'),
          hides: count('hides'),
          reports: count('reports'),
          timeouts: count('timeouts'),
          errors: count('errors'),
          cohorts,
        },
      ];
    }),
  ) as Record<AdArm, AdArmTotals>;

  return {
    from: range.from,
    to: range.to,
    days: [...byDay.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([day, arms]) => ({ day, arms })),
    totals,
    purgeBacklog,
  };
}

const CHANGE_FIELDS = [
  'status',
  'locale',
  'topics',
  'title',
  'body',
  'ctaLabel',
  'href',
  'imagePath',
  'startsAt',
  'endsAt',
  'reviewedBy',
  'reviewedAt',
] as const satisfies readonly (keyof HouseCreative)[];

export interface CreativeChangeRecord {
  changedKeys: string[];
  before: string[];
  after: string[];
}

const describeValue = (value: unknown): string =>
  value === null || value === undefined
    ? 'none'
    : Array.isArray(value)
      ? value.join(',')
      : String(value);

/**
 * What an audit row says changed on a creative: the fields whose value differs,
 * each as `field: value` before and after. A creative has no user data, so
 * the text is safe to keep; the actor is recorded beside it by the caller.
 */
export function describeCreativeChange(
  before: HouseCreative | null,
  after: HouseCreative,
): CreativeChangeRecord {
  const changed = CHANGE_FIELDS.filter(
    (field) => before === null || describeValue(before[field]) !== describeValue(after[field]),
  );
  return {
    changedKeys: [...changed],
    before: before ? changed.map((field) => `${field}: ${describeValue(before[field])}`) : [],
    after: changed.map((field) => `${field}: ${describeValue(after[field])}`),
  };
}
