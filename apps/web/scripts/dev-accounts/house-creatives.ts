import type { DatabaseAdapter } from '@agiworkforce/data-layer';

/**
 * A few approved, reviewed house creatives for a LOCAL development database
 * only, so the ads pilot can be walked through with a seeded account. Production
 * ships with an empty catalogue: the founder runs a reviewed insert, and this
 * file is never part of a deployment (it lives with the dev-account seed, which
 * refuses any database that is not local).
 *
 * The ids are fixed and the insert skips what is there, so seeding twice
 * changes nothing. The review is recorded as the seed itself, not a person.
 */
export const LOCAL_HOUSE_CREATIVES = [
  {
    id: '00000000-0000-4000-8000-00000000ad01',
    locale: 'en',
    topics: ['travel'],
    title: 'Plan your next trip with AGI Workforce',
    body: 'Local development card for the travel topic. Not shown in production.',
    ctaLabel: 'See plans',
    href: '/pricing',
  },
  {
    id: '00000000-0000-4000-8000-00000000ad02',
    locale: 'en',
    topics: ['software', 'developer_tools'],
    title: 'Build faster with AGI Workforce',
    body: 'Local development card for the software and developer tools topics. Not shown in production.',
    ctaLabel: 'Learn more',
    href: '/pricing',
  },
  {
    id: '00000000-0000-4000-8000-00000000ad03',
    locale: 'es',
    topics: ['travel'],
    title: 'Planifica tu proximo viaje con AGI Workforce',
    body: 'Tarjeta de desarrollo local para el tema de viajes. No se muestra en produccion.',
    ctaLabel: 'Ver planes',
    href: '/pricing',
  },
] as const;

const REVIEWED_BY = 'local development seed';
const UNDEFINED_TABLE = '42P01';

/**
 * Returns how many creatives were added, or null when the ads migration is not
 * applied to this database yet. A missing table must not break `dev:accounts seed`
 * for everyone else.
 */
export async function seedLocalHouseCreatives(db: DatabaseAdapter): Promise<number | null> {
  try {
    let added = 0;
    for (const creative of LOCAL_HOUSE_CREATIVES) {
      const rows = await db.query<{ id: string }>(
        `insert into public.ad_house_creatives
           (id, status, locale, topics, title, body, cta_label, href, reviewed_by, reviewed_at)
         values ($1::uuid, 'approved', $2, $3::text[], $4, $5, $6, $7, $8, now())
         on conflict (id) do nothing
         returning id`,
        [
          creative.id,
          creative.locale,
          [...creative.topics],
          creative.title,
          creative.body,
          creative.ctaLabel,
          creative.href,
          REVIEWED_BY,
        ],
      );
      added += rows.length;
    }
    return added;
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === UNDEFINED_TABLE) return null;
    throw error;
  }
}
