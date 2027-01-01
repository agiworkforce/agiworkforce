// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));

import {
  deprecatePluginVersion,
  rollbackPlugin,
  suspendPluginVersion,
} from '@/lib/services/plugin-lifecycle';
import { allowOnlyTestDatabase } from './fixtures/local-only-network';

/**
 * Stopping a pack that installs on the web, against PostgreSQL with the full
 * chain: 0109 lets such a pack exist only while it is published. Every case
 * rolls back.
 */
const connectionString = allowOnlyTestDatabase(
  process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'],
);

const PACK = 'research-pack';
const OPERATOR = 'plugin_stop_operator';
const PERSON = 'plugin_stop_person';

class RolledBack extends Error {}

let db: DatabaseAdapter;

beforeAll(() => {
  if (connectionString) {
    db = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 1 });
  }
});
afterAll(async () => {
  await db?.dispose();
});

interface PackState {
  status: string;
  web_installable: boolean;
  release: string;
  enabled: boolean;
}

/** The operator's action opens its own transaction, which here is the one that rolls back. */
function insideOf(tx: DatabaseAdapter): DatabaseAdapter {
  return new Proxy(tx, {
    get: (target, key) => {
      if (key === 'transaction') return (run: (db: DatabaseAdapter) => unknown) => run(target);
      const value: unknown = Reflect.get(target, key);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

async function withInstalledPack(
  check: (tx: DatabaseAdapter, version: string, read: () => Promise<PackState>) => Promise<void>,
): Promise<void> {
  await expect(
    db.transaction(async (tx) => {
      await tx.execute(
        `insert into public.profiles (id) values ($1), ($2) on conflict do nothing`,
        [OPERATOR, PERSON],
      );
      const [entry] = await tx.query<{ version: string }>(
        `select version from public.plugin_registry_entries where id = $1`,
        [PACK],
      );
      const version = entry!.version;
      await tx.execute(
        `insert into public.plugin_installations (user_id, plugin_id, installed_version, enabled)
         values ($1, $2, $3, true)`,
        [PERSON, PACK, version],
      );
      const read = async () => {
        const [state] = await tx.query<PackState>(
          `select entry.status, entry.web_installable, release.status as release, install.enabled
             from public.plugin_registry_entries entry
             join public.plugin_registry_versions release
               on release.plugin_id = entry.id and release.version = $2
             join public.plugin_installations install
               on install.plugin_id = entry.id and install.user_id = $3
            where entry.id = $1`,
          [PACK, version, PERSON],
        );
        return state!;
      };
      expect(await read()).toMatchObject({ status: 'published', web_installable: true });
      await check(insideOf(tx), version, read);
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

// llm-guardrail-allow: needs a loopback or local-socket AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL at a migrated Postgres; every case rolls its transaction back.
describe.skipIf(!connectionString)('stopping a pack that installs on the web', () => {
  it('stops the release, the entry, the web install and every installation', async () => {
    await withInstalledPack(async (tx, version, read) => {
      const result = await suspendPluginVersion(tx, {
        pluginId: PACK,
        version,
        reason: 'A finding in this release.',
        actorUserId: OPERATOR,
      });
      expect(result.installationsStopped).toBe(1);
      expect(await read()).toEqual({
        status: 'deprecated',
        web_installable: false,
        release: 'suspended',
        enabled: false,
      });
    });
  });

  it('takes a deprecated pack off the web and leaves its installations', async () => {
    await withInstalledPack(async (tx, version, read) => {
      await deprecatePluginVersion(tx, {
        pluginId: PACK,
        version,
        reason: 'Replaced by another pack.',
        actorUserId: OPERATOR,
      });
      expect(await read()).toEqual({
        status: 'deprecated',
        web_installable: false,
        release: 'deprecated',
        enabled: true,
      });
    });
  });

  it('offers the pack on the web again once an operator goes back to a published release', async () => {
    await withInstalledPack(async (tx, version, read) => {
      await tx.execute(
        `insert into public.plugin_registry_versions
         select (jsonb_populate_record(release, jsonb_build_object(
                  'id', gen_random_uuid(), 'version', '0.9.0', 'status', 'published'))).*
           from public.plugin_registry_versions release
          where plugin_id = $1 and version = $2`,
        [PACK, version],
      );
      await suspendPluginVersion(tx, {
        pluginId: PACK,
        version,
        reason: 'A finding in this release.',
        actorUserId: OPERATOR,
      });
      await rollbackPlugin(tx, {
        pluginId: PACK,
        actorUserId: OPERATOR,
        from: version,
        to: '0.9.0',
      });
      expect(await read()).toMatchObject({ status: 'published', web_installable: true });
    });
  });
});
