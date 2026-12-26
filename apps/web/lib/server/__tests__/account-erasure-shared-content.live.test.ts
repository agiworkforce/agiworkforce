import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

type KnowledgeStorageModule = typeof import('@/lib/server/project-knowledge-object-storage');

const storage = vi.hoisted(() => ({
  objects: new Map<string, string>(),
  deleted: [] as string[],
  refusesCopies: false,
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/project-knowledge-object-storage', async (importOriginal) => ({
  ...(await importOriginal<KnowledgeStorageModule>()),
  isProjectKnowledgeObjectStorageConfigured: () => true,
  getProjectKnowledgeObject: async (key: string) => {
    const text = storage.objects.get(key);
    return text === undefined
      ? null
      : { data: Buffer.from(text), contentType: 'text/plain', etag: undefined };
  },
  sealProjectKnowledgeObject: async (input: { key: string; etag?: string; bytes: Buffer }) => {
    if (storage.refusesCopies) throw new Error('storage unavailable');
    const { sealedProjectKnowledgeKey } = await importOriginal<KnowledgeStorageModule>();
    const key = sealedProjectKnowledgeKey(input.key);
    if (key === null || !input.etag) return null;
    storage.objects.set(key, input.bytes.toString());
    return { key, targets: {} };
  },
  deleteProjectKnowledgeObject: async (key: string) => {
    storage.objects.delete(key);
    storage.deleted.push(key);
  },
}));

// What account erasure leaves of a workspace's shared projects and agents, and when a hold on the
// workspace stops it, executed by Postgres with the real triggers. Runs only against a loopback
// AGI_LIVE_DATABASE_URL at a migrated database (CI's test job sets one); every case commits rows
// under ids it makes up, since erasure opens its own transactions, and deletes them after.

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

const live = isLoopbackDatabase(liveDatabaseUrl);
if (live) {
  process.env['AGI_DATABASE_URL'] = liveDatabaseUrl;
  process.env['DATABASE_URL'] = liveDatabaseUrl;
  process.env['AGI_DATABASE_PROVIDER'] = process.env['AGI_LIVE_DATABASE_PROVIDER'] ?? 'postgres';
  process.env['AGI_KV_PROVIDER'] = 'none';
}
const db = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null!;

interface Team {
  organizationId: string;
  owner: string;
  creator: string;
  teammate: string;
}

const teams: Team[] = [];

async function seedTeam(): Promise<Team> {
  const id = randomUUID();
  const team: Team = {
    organizationId: id,
    owner: `erasure-owner-${id}`,
    creator: `erasure-creator-${id}`,
    teammate: `erasure-teammate-${id}`,
  };
  teams.push(team);
  await db.execute(
    `insert into public.organizations (id, name, slug, licensed_seats)
     values ($1::uuid, 'Erasure probe', $2, 5)`,
    [id, `erasure-${id}`],
  );
  for (const [userId, role] of [
    [team.owner, 'owner'],
    [team.creator, 'member'],
    [team.teammate, 'member'],
  ]) {
    await db.execute(`insert into public.profiles (id, email) values ($1, $2)`, [
      userId,
      `${userId}@example.test`,
    ]);
    await db.execute(
      `insert into public.organization_members (organization_id, user_id, role) values ($1, $2, $3)`,
      [id, userId, role],
    );
  }
  return team;
}

async function removeMember(team: Team, userId: string): Promise<void> {
  await db.execute(
    `delete from public.organization_members where organization_id = $1 and user_id = $2`,
    [team.organizationId, userId],
  );
}

async function insertProject(
  userId: string,
  organizationId: string | null,
  storageKey: string,
  addedBy: string,
): Promise<string> {
  const [project] = await db.query<{ id: string }>(
    `insert into public.user_projects (user_id, organization_id, name)
     values ($1, $2, 'Shared plan') returning id`,
    [userId, organizationId],
  );
  storage.objects.set(storageKey, 'notes');
  await db.execute(
    `insert into public.project_knowledge_files
       (project_id, file_name, mime_type, byte_count, storage_uri, extracted_text, added_by_user_id)
     values ($1, 'notes.txt', 'text/plain', 5, $2, 'notes', $3)`,
    [project!.id, storageKey, addedBy],
  );
  return project!.id;
}

async function share(team: Team, projectId: string): Promise<void> {
  await db.execute(
    `insert into public.organization_shared_projects (organization_id, project_id, shared_by_user_id)
     values ($1, $2, $3)`,
    [team.organizationId, projectId, team.creator],
  );
}

async function erase(userId: string) {
  const { eraseUserAccountData } = await import('../account-erasure');
  return eraseUserAccountData(userId);
}

async function projectState(projectId: string) {
  const [row] = await db.query(
    `select project.user_id, project.organization_id, share.shared_by_user_id,
            object.user_id as ledger_user, object.state as ledger_state,
            document.user_id as indexed_for, file.added_by_user_id
       from public.user_projects project
       left join public.organization_shared_projects share on share.project_id = project.id
       left join public.project_knowledge_files file on file.project_id = project.id
       left join public.project_knowledge_objects object on object.object_key = file.storage_uri
       left join public.retrieval_documents document on document.project_knowledge_file_id = file.id
      where project.id = $1`,
    [projectId],
  );
  return row;
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case deletes the rows it made under ids of its own.
describe.skipIf(!live)('account erasure and what a workspace shares, live PostgreSQL', () => {
  // The first import loads most of the server, which outlasts one test's own time limit.
  beforeAll(async () => {
    await import('../account-erasure');
  }, 60_000);

  afterEach(async () => {
    storage.objects.clear();
    storage.deleted.length = 0;
    storage.refusesCopies = false;
    for (const team of teams.splice(0)) {
      const people = [team.owner, team.creator, team.teammate];
      await db.execute(`delete from public.legal_holds where organization_id = $1`, [
        team.organizationId,
      ]);
      await db.execute(`delete from public.user_agents where user_id = any($1::text[])`, [people]);
      await db.execute(`delete from public.scheduled_tasks where user_id = any($1::text[])`, [
        people,
      ]);
      await db.execute(`delete from public.user_memories where user_id = any($1::text[])`, [
        people,
      ]);
      await db.execute(`delete from public.web_conversations where user_id = any($1::text[])`, [
        people,
      ]);
      await db.execute(`delete from public.user_projects where user_id = any($1::text[])`, [
        people,
      ]);
      await db.execute(`delete from public.organizations where id = $1`, [team.organizationId]);
      await db.execute(`delete from public.profiles where id = any($1::text[])`, [people]);
    }
  });

  afterAll(async () => {
    await db?.dispose();
  });

  it.each([
    ['a member', false],
    ['a former member', true],
  ])('keeps a shared project and its files when %s who made it is erased', async (_case, left) => {
    const team = await seedTeam();
    const key = `knowledge-files/projects/${randomUUID()}/notes.txt`;
    const ownKey = `knowledge-files/projects/${randomUUID()}/private.txt`;
    const shared = await insertProject(team.creator, team.organizationId, key, team.teammate);
    await share(team, shared);
    const copy = await insertProject(team.creator, team.organizationId, key, team.creator);
    const unshared = await insertProject(team.creator, null, ownKey, team.creator);
    if (left) await removeMember(team, team.creator);

    await expect(erase(team.creator)).resolves.toMatchObject({ complete: true });

    expect(await projectState(shared)).toEqual({
      user_id: team.owner,
      organization_id: team.organizationId,
      shared_by_user_id: team.owner,
      ledger_user: team.owner,
      ledger_state: 'referenced',
      indexed_for: team.owner,
      added_by_user_id: team.teammate,
    });
    expect(await projectState(copy)).toBeUndefined();
    expect(await projectState(unshared)).toBeUndefined();
    expect(storage.deleted).toEqual([ownKey]);
  });

  it('puts a personal project that was shared into the workspace it was shared with', async () => {
    const team = await seedTeam();
    const project = await insertProject(
      team.creator,
      null,
      `knowledge-files/projects/${randomUUID()}/notes.txt`,
      team.creator,
    );
    await share(team, project);

    await expect(erase(team.creator)).resolves.toMatchObject({ complete: true });

    expect(await projectState(project)).toMatchObject({
      user_id: team.owner,
      organization_id: team.organizationId,
      ledger_user: team.owner,
    });
  });

  /** One person's project and its copy, on the same stored file, each shared with its own workspace. */
  async function seedCopiesInTwoWorkspaces() {
    const [first, second] = [await seedTeam(), await seedTeam()];
    await db.execute(
      `insert into public.organization_members (organization_id, user_id, role) values ($1, $2, 'member')`,
      [second.organizationId, first.creator],
    );
    const key = `knowledge-files/projects/${randomUUID()}/notes.txt`;
    const projects: string[] = [];
    for (const team of [first, second]) {
      const project = await insertProject(first.creator, null, key, first.creator);
      await share(team, project);
      projects.push(project);
    }
    return { creator: first.creator, teams: [first, second], projects, key };
  }

  async function storedFile(projectId: string) {
    const [row] = await db.query<{
      key: string;
      owner: string;
      organization_id: string | null;
      ledger_user: string;
      ledger_organization: string | null;
      is_archived: boolean;
      indexed: boolean;
    }>(
      `select file.storage_uri as key, project.user_id as owner, project.organization_id,
              object.user_id as ledger_user, object.organization_id as ledger_organization,
              project.is_archived, document.id is not null as indexed
         from public.user_projects project
         join public.project_knowledge_files file on file.project_id = project.id
         join public.project_knowledge_objects object on object.object_key = file.storage_uri
         left join public.retrieval_documents document on document.project_knowledge_file_id = file.id
        where project.id = $1`,
      [projectId],
    );
    return row!;
  }

  async function unshare(projectId: string): Promise<void> {
    await db.execute(`delete from public.organization_shared_projects where project_id = $1`, [
      projectId,
    ]);
  }

  it.each([
    ['two projects', false],
    ['two archived projects', true],
  ])(
    'gives each workspace its own file when %s that shared one go to both',
    async (_c, archived) => {
      const { creator, teams, projects } = await seedCopiesInTwoWorkspaces();
      if (archived) {
        await db.execute(
          `update public.user_projects set is_archived = true where id = any($1::uuid[])`,
          [projects],
        );
      }

      await expect(erase(creator)).resolves.toMatchObject({ complete: true });

      const files = [await storedFile(projects[0]!), await storedFile(projects[1]!)];
      files.forEach((file, index) => {
        const { owner, organizationId } = teams[index]!;
        expect(file).toMatchObject({
          owner,
          organization_id: organizationId,
          ledger_user: owner,
          ledger_organization: organizationId,
          is_archived: archived,
          indexed: !archived,
        });
        expect(storage.objects.get(file.key)).toBe('notes');
      });
      expect(files[0]!.key).not.toBe(files[1]!.key);

      await unshare(projects[1]!);
      await erase(teams[1]!.owner);

      expect(storage.objects.has(files[1]!.key)).toBe(false);
      expect(storage.objects.get(files[0]!.key)).toBe('notes');
    },
  );

  it('keeps a file and its search index while a project that uses it still waits for its handover', async () => {
    const { creator, teams, projects, key } = await seedCopiesInTwoWorkspaces();
    storage.refusesCopies = true;

    await expect(erase(creator)).resolves.toMatchObject({ complete: false, profileRetained: true });

    const owners = [await storedFile(projects[0]!), await storedFile(projects[1]!)].map(
      (file) => file.owner,
    );
    const waiting = owners.indexOf(creator);
    const moved = 1 - waiting;
    expect(owners[moved]).toBe(teams[moved]!.owner);
    expect(await storedFile(projects[waiting]!)).toMatchObject({ key, indexed: true });

    await unshare(projects[moved]!);
    await erase(teams[moved]!.owner);
    expect(storage.objects.get(key)).toBe('notes');

    storage.refusesCopies = false;
    await expect(erase(creator)).resolves.toMatchObject({ complete: true });
    const kept = await storedFile(projects[waiting]!);
    expect(kept).toMatchObject({ owner: teams[waiting]!.owner, indexed: true });
    expect(storage.objects.get(kept.key)).toBe('notes');

    const settled = await erase(teams[moved]!.owner);
    expect(settled.anonymized['project_knowledge_objects']).toEqual({ updated: true });
    expect([...storage.objects.keys()]).toEqual([kept.key]);
  });

  it('erases a shared project when nobody else is left in the workspace', async () => {
    const team = await seedTeam();
    await db.execute(
      `update public.organization_members set status = 'suspended'
        where organization_id = $1 and user_id <> $2`,
      [team.organizationId, team.creator],
    );
    const key = `knowledge-files/projects/${randomUUID()}/notes.txt`;
    const project = await insertProject(team.creator, team.organizationId, key, team.creator);
    await share(team, project);

    await erase(team.creator);

    expect(await projectState(project)).toBeUndefined();
    expect(storage.deleted).toEqual([key]);
  });

  it('refuses the handover to the application role and to a person outside the workspace', async () => {
    const team = await seedTeam();
    const outsider = await seedTeam();
    const project = await insertProject(
      team.creator,
      team.organizationId,
      `knowledge-files/projects/${randomUUID()}/notes.txt`,
      team.creator,
    );
    await share(team, project);

    const [refused] = await db.query<{ moved: boolean }>(
      `select public.hand_over_shared_project($1, $2) as moved`,
      [project, outsider.owner],
    );
    expect(refused?.moved).toBe(false);
    await expect(
      db.transaction(async (tx) => {
        await tx.execute('set local role app_rls');
        await tx.query(`select public.hand_over_shared_project($1, $2)`, [project, team.owner]);
      }),
    ).rejects.toThrow(/permission denied/);
    await expect(
      db.transaction(async (tx) => {
        await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [team.creator]);
        await tx.execute(`update public.user_projects set user_id = $2 where id = $1`, [
          project,
          team.owner,
        ]);
      }),
    ).rejects.toThrow(/reviewed source transfer/);
    expect(await projectState(project)).toMatchObject({ user_id: team.creator });
  });

  it("leaves a teammate's thread, memory and schedule with a shared agent when its maker is erased", async () => {
    const team = await seedTeam();
    const agentOf = async (visibility: string): Promise<string> => {
      const [agent] = await db.query<{ id: string }>(
        `insert into public.user_agents
           (user_id, organization_id, name, visibility, published_version, created_by)
         values ($1, $2, 'Reporter', $3, 1, $1) returning id`,
        [team.creator, team.organizationId, visibility],
      );
      return agent!.id;
    };
    const agent = await agentOf('workspace');
    const personal = await agentOf('private');
    await db.execute(
      `insert into public.user_agent_files (agent_id, user_id, name, mime_type, content, content_hash, byte_size)
       values ($1, $2, 'policy.md', 'text/markdown', 'rules', repeat('a', 64), 5)`,
      [agent, team.creator],
    );
    const [thread] = await db.query<{ id: string }>(
      `insert into public.web_conversations (user_id, organization_id, title, agent_id)
       values ($1, $2, 'Home', $3) returning id`,
      [team.teammate, team.organizationId, agent],
    );
    await db.execute(
      `insert into public.user_agent_threads (agent_id, user_id, conversation_id) values ($1, $2, $3)`,
      [agent, team.teammate, thread!.id],
    );
    await db.execute(
      `insert into public.user_memories (user_id, organization_id, agent_id, content)
       values ($1, $2, $3, 'Send it on Fridays')`,
      [team.teammate, team.organizationId, agent],
    );
    await db.execute(
      `insert into public.scheduled_tasks (user_id, organization_id, name, schedule_type, action_type, agent_id)
       values ($1, $2, 'Weekly', 'once', 'agent', $3)`,
      [team.teammate, team.organizationId, agent],
    );
    await removeMember(team, team.creator);

    await expect(erase(team.creator)).resolves.toMatchObject({ complete: true });

    const [kept] = await db.query(
      `select agent.user_id as agent_owner, agent.created_by, file.user_id as file_owner,
              conversation.deleted_at, memory.content, memory.is_deleted,
              (select count(*)::int from public.scheduled_tasks where agent_id = agent.id) as schedules,
              (select count(*)::int from public.user_agents where id = $2) as private_agents
         from public.user_agents agent
         join public.user_agent_files file on file.agent_id = agent.id
         join public.user_agent_threads thread on thread.agent_id = agent.id
         join public.web_conversations conversation on conversation.id = thread.conversation_id
         join public.user_memories memory on memory.agent_id = agent.id
        where agent.id = $1`,
      [agent, personal],
    );
    expect(kept).toEqual({
      agent_owner: team.owner,
      created_by: null,
      file_owner: team.owner,
      deleted_at: null,
      content: 'Send it on Fridays',
      is_deleted: false,
      schedules: 1,
      private_agents: 0,
    });
  });

  it('refuses to erase a former member whose workspace chats a workspace hold covers', async () => {
    const team = await seedTeam();
    await db.execute(
      `insert into public.web_conversations (user_id, organization_id, title) values ($1, $2, 'Evidence')`,
      [team.creator, team.organizationId],
    );
    await removeMember(team, team.creator);
    const [hold] = await db.query<{ id: string }>(
      `insert into public.legal_holds (organization_id, name, scope, created_by_user_id)
       values ($1, 'Matter', 'organization', $2) returning id`,
      [team.organizationId, team.owner],
    );
    const chats = async (): Promise<number> => {
      const [row] = await db.query<{ count: number }>(
        `select count(*)::int as count from public.web_conversations where user_id = $1`,
        [team.creator],
      );
      return row!.count;
    };

    const held = await erase(team.creator);
    expect(held).toMatchObject({ complete: false, profileRetained: true });
    expect(held.tables['legal_holds']).toMatchObject({ deleted: false });
    expect(await chats()).toBe(1);

    await db.execute(`update public.legal_holds set resource_types = '{file}' where id = $1`, [
      hold!.id,
    ]);
    await expect(erase(team.creator)).resolves.toMatchObject({ complete: true });
    expect(await chats()).toBe(0);
  });
});
