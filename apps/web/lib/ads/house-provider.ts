import 'server-only';

import { AdTopicSchema, AdUnitSchema, type AdUnit } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { COMPANY_SITE_NAME } from '@agiworkforce/types';

import { logger } from '@/lib/logger';

import { AD_PROVIDER_HOUSE } from './constants';
import type { AdProvider, AdSelection, AdSelectionRequest } from './provider';

interface CreativeRow {
  id: string;
  locale: string;
  topics: string[];
  title: string;
  body: string;
  cta_label: string;
  href: string;
  image_path: string | null;
}

/**
 * A creative is served only when it is approved, someone recorded a review of
 * it, and it is inside its dates. The row-level policy repeats the first two
 * conditions, so the person's own handle could not read a draft even by
 * mistake.
 */
const SERVABLE = `status = 'approved'
    and reviewed_at is not null
    and reviewed_by is not null
    and (starts_at is null or starts_at <= now())
    and (ends_at is null or ends_at > now())`;

const COLUMNS = 'id, locale, topics, title, body, cta_label, href, image_path';

function toAdUnit(row: CreativeRow): AdUnit | null {
  const parsed = AdUnitSchema.safeParse({
    id: row.id,
    advertiser: COMPANY_SITE_NAME,
    title: row.title,
    body: row.body,
    ctaLabel: row.cta_label,
    href: row.href,
    ...(row.image_path ? { imageUrl: row.image_path } : {}),
  });
  if (!parsed.success) {
    // The id only: a creative that fails the contract is a catalogue defect.
    logger.error({ creativeId: row.id }, '[ads] a house creative does not satisfy the ad contract');
    return null;
  }
  return parsed.data;
}

/**
 * The house catalogue as a provider. `db` is the person's own handle: it can
 * read approved, reviewed rows and can never write, so nothing a request does
 * changes what is served.
 */
export function createHouseProvider(db: DatabaseAdapter): AdProvider {
  return {
    id: AD_PROVIDER_HOUSE,

    async availableTopics(signal) {
      signal.throwIfAborted();
      const rows = await db.query<{ topic: string }>(
        `select distinct unnest(topics) as topic
           from public.ad_house_creatives
          where ${SERVABLE}`,
      );
      return rows
        .map((row) => AdTopicSchema.safeParse(row.topic))
        .flatMap((parsed) => (parsed.success ? [parsed.data] : []));
    },

    async select(request: AdSelectionRequest, signal): Promise<AdSelection | null> {
      signal.throwIfAborted();
      if (request.hiddenTopics.includes(request.topic)) return null;
      const rows = await db.query<CreativeRow>(
        `select ${COLUMNS}
           from public.ad_house_creatives
          where ${SERVABLE}
            and locale = $1
            and $2 = any(topics)
            and not (topics && $3::text[])
            and not (id::text = any($4::text[]))
          order by random()
          limit 1`,
        [request.locale, request.topic, [...request.hiddenTopics], [...request.excludedAdIds]],
      );
      const row = rows[0];
      const ad = row ? toAdUnit(row) : null;
      return ad ? { ad, topic: request.topic } : null;
    },

    async find(adId, signal) {
      signal.throwIfAborted();
      if (!/^[0-9a-f-]{36}$/i.test(adId)) return null;
      const rows = await db.query<CreativeRow>(
        `select ${COLUMNS}
           from public.ad_house_creatives
          where id = $1::uuid
            and ${SERVABLE}`,
        [adId],
      );
      const row = rows[0];
      return row ? toAdUnit(row) : null;
    },
  };
}
