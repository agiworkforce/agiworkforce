// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));

import {
  handOverSharedAgents,
  handOverSharedAgentsOfMembers,
} from '@/lib/server/shared-content-handover';

/**
 * 0490 against PostgreSQL: what is left of an agent for the person who built it
 * once they are out of the workspace. The fixture database holds the full chain
 * and every case rolls back; the reads and writes under test run as app_rls.
 */
const connectionString = process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
if (connectionString) {
  const address = new URL(connectionString);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error(
      'The departed member fixture runs only against a local database whose name ends in _test.',
    );
  }
}

const OWNER = 'departed_agents_owner';
const BUILDER = 'departed_agents_builder';
const FILE_HASH = 'a'.repeat(64);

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

interface Fixture {
  tx: DatabaseAdapter;
  organizationId: string;
  agentId: string;
}

async function inWorkspace(check: (fixture: Fixture) => Promise<void>): Promise<void> {
  await expect(
    db.transaction(async (tx) => {
      await tx.execute(
        `insert into public.profiles (id) values ($1), ($2) on conflict do nothing`,
        [OWNER, BUILDER],
      );
      const [organization] = await tx.query<{ id: string }>(
        `insert into public.organizations (name, slug, created_by, owner_user_id, licensed_seats)
         values ('Fixture', 'departed-member-agents', $1, $1, 5) returning id`,
        [OWNER],
      );
      const organizationId = organization!.id;
      await tx.execute(
        `insert into public.organization_members (organization_id, user_id, role)
         values ($1, $2, 'owner'), ($1, $3, 'member')`,
        [organizationId, OWNER, BUILDER],
      );
      const [agent] = await tx.query<{ id: string }>(
        `insert into public.user_agents
           (user_id, organization_id, name, visibility, published_version)
         values ($1, $2, 'Shared agent', 'workspace', 1) returning id`,
        [BUILDER, organizationId],
      );
      await check({ tx, organizationId, agentId: agent!.id });
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

async function asPerson(tx: DatabaseAdapter, userId: string, orgId = ''): Promise<void> {
  await tx.execute(`set local role app_rls`);
  await tx.execute(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
  await tx.execute(`select set_config('request.jwt.claim.org_id', $1, true)`, [orgId]);
}

async function removeBuilder({ tx, organizationId }: Fixture): Promise<void> {
  await tx.execute(
    `delete from public.organization_members where organization_id = $1 and user_id = $2`,
    [organizationId, BUILDER],
  );
}

const ADD_FILE = `insert into public.user_agent_files
     (agent_id, user_id, name, mime_type, content, content_hash, byte_size)
   values ($1, $2, 'policy.md', 'text/markdown', 'added', '${FILE_HASH}', 5)`;

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)('an agent after its builder left the workspace (0490)', () => {
  it('leaves a current member with everything they built, in the workspace and out of it', async () => {
    await inWorkspace(async ({ tx, agentId, organizationId }) => {
      for (const scope of [organizationId, '']) {
        await asPerson(tx, BUILDER, scope);
        await expect(
          tx.query(`select id from public.user_agents where id = $1`, [agentId]),
        ).resolves.toHaveLength(1);
      }
      await expect(tx.execute(ADD_FILE, [agentId, BUILDER])).resolves.toBe(1);
      await expect(
        tx.execute(`delete from public.user_agents where id = $1`, [agentId]),
      ).resolves.toBe(1);
    });
  });

  it('gives a removed member no read, no new file and no deletion', async () => {
    await inWorkspace(async (fixture) => {
      const { tx, agentId } = fixture;
      await removeBuilder(fixture);
      await asPerson(tx, BUILDER);

      await expect(
        tx.query(`select id from public.user_agents where id = $1`, [agentId]),
      ).resolves.toEqual([]);
      await expect(
        tx.execute(`delete from public.user_agents where id = $1`, [agentId]),
      ).resolves.toBe(0);
      await expect(tx.execute(ADD_FILE, [agentId, BUILDER])).rejects.toThrow(/row-level security/);
    });
  });

  it('keeps an agent built outside any workspace with its builder', async () => {
    await inWorkspace(async (fixture) => {
      const { tx } = fixture;
      await removeBuilder(fixture);
      await asPerson(tx, BUILDER);
      await expect(
        tx.query(
          `insert into public.user_agents (user_id, name) values ($1, 'My own') returning id`,
          [BUILDER],
        ),
      ).resolves.toHaveLength(1);
    });
  });

  it('gives the shared agent and its files to the workspace owner when its builder is removed', async () => {
    await inWorkspace(async (fixture) => {
      const { tx, agentId, organizationId } = fixture;
      await tx.execute(ADD_FILE, [agentId, BUILDER]);
      const [draft] = await tx.query<{ id: string }>(
        `insert into public.user_agents (user_id, organization_id, name)
         values ($1, $2, 'Private draft') returning id`,
        [BUILDER, organizationId],
      );
      const [elsewhere] = await tx.query<{ id: string }>(
        `insert into public.organizations (name, slug, created_by, owner_user_id, licensed_seats)
         values ('Other', 'departed-member-agents-2', $1, $1, 5) returning id`,
        [OWNER],
      );
      await tx.execute(
        `insert into public.organization_members (organization_id, user_id, role)
         values ($1, $2, 'owner'), ($1, $3, 'member')`,
        [elsewhere!.id, OWNER, BUILDER],
      );
      const [kept] = await tx.query<{ id: string }>(
        `insert into public.user_agents
           (user_id, organization_id, name, visibility, published_version)
         values ($1, $2, 'Shared elsewhere', 'workspace', 1) returning id`,
        [BUILDER, elsewhere!.id],
      );
      await removeBuilder(fixture);

      const bound = {
        query: tx.query.bind(tx),
        transaction: <T>(work: (inner: DatabaseAdapter) => Promise<T>) => work(tx),
      };
      await expect(handOverSharedAgents(bound, BUILDER, organizationId)).resolves.toBe(true);

      const owners = await tx.query<{ id: string; user_id: string }>(
        `select id, user_id from public.user_agents where id = any($1::uuid[])`,
        [[agentId, draft!.id, kept!.id]],
      );
      expect(new Map(owners.map((row) => [row.id, row.user_id]))).toEqual(
        new Map([
          [agentId, OWNER],
          [draft!.id, BUILDER],
          [kept!.id, BUILDER],
        ]),
      );
      const files = await tx.query<{ user_id: string }>(
        `select user_id from public.user_agent_files where agent_id = $1`,
        [agentId],
      );
      expect(files).toEqual([{ user_id: OWNER }]);
    });
  });

  it('finds the members with a shared agent among many who left at once', async () => {
    await inWorkspace(async (fixture) => {
      const { tx, agentId, organizationId } = fixture;
      await removeBuilder(fixture);
      const bound = {
        query: tx.query.bind(tx),
        transaction: <T>(work: (inner: DatabaseAdapter) => Promise<T>) => work(tx),
      };

      await expect(
        handOverSharedAgentsOfMembers(bound, ['left-without-agents', BUILDER], organizationId),
      ).resolves.toBe(true);

      await expect(
        tx.query(`select user_id from public.user_agents where id = $1`, [agentId]),
      ).resolves.toEqual([{ user_id: OWNER }]);
    });
  });
});
