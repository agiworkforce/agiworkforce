// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));

/**
 * 0489 against PostgreSQL: whatever refers to a chat, a message, a file, or one of the many things
 * a chat makes, is found by index when that row is deleted. A partial index counts only when it
 * leaves out nothing but nulls, because the delete looks for every row that refers to it. The test
 * only reads the catalogue.
 */
const connectionString = process.env['AGI_LIVE_DATABASE_URL'];

let db: DatabaseAdapter;

beforeAll(() => {
  if (connectionString) {
    db = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 1 });
  }
});
afterAll(async () => {
  await db?.dispose();
});

// llm-guardrail-allow: needs AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; it only reads the catalogue.
describe.skipIf(!connectionString)('references that deleting a chat has to look up (0489)', () => {
  it('has an index that starts with the column of each of them', async () => {
    const references = await db.query<{ reference: string; indexed: boolean }>(
      `select con.conrelid::regclass || '.' || col.attname as reference,
              exists (
                select 1 from pg_index i
                 where i.indrelid = con.conrelid
                   and i.indisvalid
                   and i.indkey[0] = col.attnum
                   and (i.indpred is null
                        or pg_get_expr(i.indpred, i.indrelid) = format('(%I IS NOT NULL)', col.attname))
              ) as indexed
         from pg_constraint con
         join pg_attribute col on col.attrelid = con.conrelid and col.attnum = con.conkey[1]
        where con.contype = 'f'
          and (con.confrelid in ('public.web_conversations'::regclass,
                                 'public.web_messages'::regclass,
                                 'public.media_assets'::regclass)
               or (con.conrelid in ('public.retrieval_documents'::regclass,
                                    'public.web_artifact_index'::regclass)
                   and con.confrelid <> 'public.organizations'::regclass))`,
    );

    expect(references.length).toBeGreaterThan(40);
    expect(references.filter(({ indexed }) => !indexed).map(({ reference }) => reference)).toEqual(
      [],
    );
  });
});
