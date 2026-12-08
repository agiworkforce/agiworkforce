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

import { getFlagDefinition } from '@/lib/feature-flags/flag-store';

import { ADS_FLAG_KEYS, ADS_HOLDOUT_EXPERIMENT_ID, type AdsFlagKey } from './flags';

/**
 * What an operator can do with the ads pilot, as plain server functions. Each
 * takes the owner connection, because the catalogue and the daily totals are
 * reachable by no person's own handle. None of them is a route: the admin
 * panel's route calls them behind its admin guard, and nothing else may.
 */

export interface AdsSwitchState {
  key: AdsFlagKey;
  /** A definition exists and is not archived. An absent one reads closed. */
  present: boolean;
  killSwitch: boolean;
  defaultVariant: string | null;
  ruleCount: number;
}

export interface AdsSwitchesReport {
  switches: AdsSwitchState[];
  holdout: { registered: boolean; runningNow: boolean };
}

export async function readAdsSwitchState(
  db: DatabaseAdapter,
  nowMs: number = Date.now(),
): Promise<AdsSwitchesReport> {
  const switches = await Promise.all(
    (Object.values(ADS_FLAG_KEYS) as AdsFlagKey[]).map(async (key): Promise<AdsSwitchState> => {
      const definition = await getFlagDefinition(key, db);
      const present = definition !== null && definition.archivedAt === null;
      return {
        key,
        present,
        killSwitch: present ? definition.killSwitch : false,
        defaultVariant: present ? definition.defaultVariant : null,
        ruleCount: present ? definition.rules.length : 0,
      };
    }),
  );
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
  };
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
  .refine((input) => !input.startsAt || !input.endsAt || input.endsAt > input.startsAt, {
    message: 'A creative must end after it starts',
  });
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
): Promise<HouseCreative> {
  const parsed = HouseCreativeInputSchema.parse(input);
  const [row] = await db.query<CreativeRow>(
    `insert into public.ad_house_creatives
       (status, locale, topics, title, body, cta_label, href, image_path, starts_at, ends_at)
     values ('draft', $1, $2::text[], $3, $4, $5, $6, $7, $8::timestamptz, $9::timestamptz)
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
    ],
  );
  return toCreative(row as CreativeRow);
}

export type CreativeTransition =
  | { ok: true; creative: HouseCreative }
  | { ok: false; reason: 'not_found' | 'not_reviewed' | 'wrong_status' };

const REVIEWER = z.string().trim().min(1).max(120);

/**
 * Records who reviewed a creative and when. The reviewer is free text naming
 * the person or role, never an account, so the catalogue ties to no user data.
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
      returning ${COLUMNS}`,
    [id, reviewedBy],
  );
  return row ? { ok: true, creative: toCreative(row) } : { ok: false, reason: 'not_found' };
}

async function refusalFor(
  db: DatabaseAdapter,
  id: string,
  action: 'approve' | 'pause',
): Promise<CreativeTransition> {
  const [row] = await db.query<CreativeRow>(
    `select ${COLUMNS} from public.ad_house_creatives where id = $1::uuid`,
    [id],
  );
  if (!row) return { ok: false, reason: 'not_found' };
  if (action === 'approve' && (row.reviewed_at === null || row.reviewed_by === null)) {
    return { ok: false, reason: 'not_reviewed' };
  }
  return { ok: false, reason: 'wrong_status' };
}

/** Approves a reviewed draft or a paused creative. An unreviewed one is refused. */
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

/** The per-ad kill switch: a paused creative is served to nobody. */
export async function pauseHouseCreative(
  db: DatabaseAdapter,
  id: string,
): Promise<CreativeTransition> {
  const [row] = await db.query<CreativeRow>(
    `update public.ad_house_creatives
        set status = 'paused'
      where id = $1::uuid
        and status = 'approved'
      returning ${COLUMNS}`,
    [id],
  );
  return row ? { ok: true, creative: toCreative(row) } : refusalFor(db, id, 'pause');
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
