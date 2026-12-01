// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));

/**
 * Stopping a deleted agent against PostgreSQL, on the owner connection the
 * deletion uses. The stop must reach every member's active run of the agent in
 * every workspace, and must leave every other run as it was: another agent's
 * run, this agent's finished run, and a run that names no agent. Cases commit,
 * so the fixture uses its own people and removes them afterwards.
 */
const connectionString = process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
if (connectionString) {
  const address = new URL(connectionString);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error(
      'The ledger fixture runs only against a local database whose name ends in _test.',
    );
  }
}

const run = connectionString ? describe : describe.skip;
const SUFFIX = randomUUID().slice(0, 8);
const ALICE = `agent_stop_alice_${SUFFIX}`;
const BOB = `agent_stop_bob_${SUFFIX}`;

let service: DatabaseAdapter;
let organizationId: string;
let stoppedAgent: string;
let otherAgent: string;

type StopModule = typeof import('../agent-stop');
let stopActiveAgentRuns: StopModule['stopActiveAgentRuns'];

interface RunRow {
  id: string;
  cancellation_requested_at: string | null;
  updated_at: string;
}

async function insertRun(input: {
  userId: string;
  organizationId: string | null;
  agentId: string | null;
  state: string;
}): Promise<string> {
  const [row] = await service.query<{ id: string }>(
    `insert into public.cloud_agent_runs
       (user_id, organization_id, agent_id, state, request_id, origin_surface, work_mode,
        provider, model, updated_at)
     values ($1, $2::uuid, $3::uuid, $4, $5, 'web', 'chat', 'anthropic', 'stop-fixture',
             now() - interval '1 hour')
     returning id`,
    [input.userId, input.organizationId, input.agentId, input.state, `stop-${randomUUID()}`],
  );
  return row?.id as string;
}

async function readRuns(ids: string[]): Promise<Map<string, RunRow>> {
  const rows = await service.query<RunRow>(
    `select id, cancellation_requested_at::text, updated_at::text
       from public.cloud_agent_runs where id = any($1::uuid[])`,
    [ids],
  );
  return new Map(rows.map((row) => [row.id, row]));
}

beforeAll(async () => {
  if (!connectionString) return;
  service = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 2 });
  ({ stopActiveAgentRuns } = await import('../agent-stop'));
  await service.execute(`insert into public.profiles (id) values ($1), ($2)`, [ALICE, BOB]);
  const [org] = await service.query<{ id: string }>(
    `insert into public.organizations (name, slug, created_by, owner_user_id, licensed_seats)
     values ($1, $1, $2, $2, 5) returning id`,
    [`agent-stop-${SUFFIX}`, ALICE],
  );
  organizationId = org?.id as string;
  await service.execute(
    `insert into public.organization_members (organization_id, user_id, role)
     values ($1, $2, 'owner'), ($1, $3, 'member')`,
    [organizationId, ALICE, BOB],
  );
  const [stopped] = await service.query<{ id: string }>(
    `insert into public.user_agents (user_id, organization_id, name)
     values ($1, $2, 'Stopped helper') returning id`,
    [ALICE, organizationId],
  );
  const [other] = await service.query<{ id: string }>(
    `insert into public.user_agents (user_id, organization_id, name)
     values ($1, $2, 'Other helper') returning id`,
    [ALICE, organizationId],
  );
  stoppedAgent = stopped?.id as string;
  otherAgent = other?.id as string;
});

afterAll(async () => {
  if (!service) return;
  await service.execute(`delete from public.cloud_agent_runs where user_id = any($1::text[])`, [
    [ALICE, BOB],
  ]);
  await service.execute(`delete from public.user_agents where user_id = $1`, [ALICE]);
  await service.execute(`delete from public.organizations where id = $1`, [organizationId]);
  await service.execute(`delete from public.profiles where id = any($1::text[])`, [[ALICE, BOB]]);
  await service.dispose();
});

run('stopping a deleted agent', () => {
  it('reaches its active runs in two workspaces and touches no other run', async () => {
    const inOrganization = await insertRun({
      userId: BOB,
      organizationId,
      agentId: stoppedAgent,
      state: 'running',
    });
    const inPersonal = await insertRun({
      userId: ALICE,
      organizationId: null,
      agentId: stoppedAgent,
      state: 'running',
    });
    const otherAgentsRun = await insertRun({
      userId: BOB,
      organizationId,
      agentId: otherAgent,
      state: 'running',
    });
    const finished = await insertRun({
      userId: ALICE,
      organizationId,
      agentId: stoppedAgent,
      state: 'completed',
    });
    const noAgent = await insertRun({
      userId: BOB,
      organizationId: null,
      agentId: null,
      state: 'running',
    });
    const untouched = [otherAgentsRun, finished, noAgent];
    const before = await readRuns(untouched);

    const result = await stopActiveAgentRuns(service, stoppedAgent);

    expect(result.cloudRuns).toBe(2);
    const after = await readRuns([inOrganization, inPersonal, ...untouched]);
    expect(after.get(inOrganization)?.cancellation_requested_at).not.toBeNull();
    expect(after.get(inPersonal)?.cancellation_requested_at).not.toBeNull();
    for (const id of untouched) {
      expect(after.get(id), id).toEqual(before.get(id));
      expect(after.get(id)?.cancellation_requested_at, id).toBeNull();
    }
  });
});
