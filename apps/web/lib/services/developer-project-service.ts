import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { DeveloperProject } from '@/features/developers/types';
import { createError } from '@/lib/errors';

export const DEVELOPER_PROJECT_LIMIT = 100;
export const DEVELOPER_PROJECT_NAME_MAX = 100;
export const DEVELOPER_PROJECT_CREDIT_LIMIT_MAX = 1_000_000_000;

const UNIQUE_VIOLATION = '23505';
const PROJECT_ADMISSION_LOCK_PREFIX = 'agi:developer-project-admission:';

interface DeveloperProjectRow {
  id: string;
  name: string;
  monthly_credit_limit: string | number | null;
  archived_at: string | Date | null;
  created_at: string | Date;
}

const PROJECT_COLUMNS = 'id, name, monthly_credit_limit, archived_at, created_at';

function isoOrNull(value: string | Date | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : value;
}

function toProject(row: DeveloperProjectRow): DeveloperProject {
  return {
    id: row.id,
    name: row.name,
    monthlyCreditLimit: row.monthly_credit_limit === null ? null : Number(row.monthly_credit_limit),
    archivedAt: isoOrNull(row.archived_at),
    createdAt: isoOrNull(row.created_at) ?? '',
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === UNIQUE_VIOLATION;
}

function duplicateNameError(name: string) {
  return createError.conflict(`You already have a project named ${name}.`);
}

export async function listDeveloperProjects(
  db: DatabaseAdapter,
  userId: string,
): Promise<DeveloperProject[]> {
  const rows = await db.query<DeveloperProjectRow>(
    `select ${PROJECT_COLUMNS}
       from public.developer_projects
      where user_id = $1
      order by archived_at is not null, created_at asc`,
    [userId],
  );
  return rows.map(toProject);
}

export async function readLiveDeveloperProject(
  db: DatabaseAdapter,
  userId: string,
  projectId: string,
): Promise<DeveloperProject | null> {
  const [row] = await db.query<DeveloperProjectRow>(
    `select ${PROJECT_COLUMNS}
       from public.developer_projects
      where id = $1
        and user_id = $2
        and archived_at is null
      limit 1`,
    [projectId, userId],
  );
  return row ? toProject(row) : null;
}

export async function admitLiveDeveloperProjectForKey(
  tx: DatabaseAdapter,
  userId: string,
  projectId: string,
): Promise<boolean> {
  // A row write, not just a lock, also conflicts with archive's older repeatable-read snapshot.
  const rows = await tx.query<{ id: string }>(
    `update public.developer_projects
        set updated_at = now()
      where id = $1
        and user_id = $2
        and archived_at is null
      returning id`,
    [projectId, userId],
  );
  return (
    rows.length === 1 &&
    typeof rows[0]?.id === 'string' &&
    rows[0].id.toLowerCase() === projectId.toLowerCase()
  );
}

export async function createDeveloperProject(
  db: DatabaseAdapter,
  userId: string,
  input: { name: string; monthlyCreditLimit: number | null },
): Promise<DeveloperProject> {
  const name = input.name.trim();
  try {
    return await db.transaction(async (tx) => {
      await tx.query(`select pg_advisory_xact_lock(hashtextextended($1, 0))`, [
        `${PROJECT_ADMISSION_LOCK_PREFIX}${userId}`,
      ]);
      const [count] = await tx.query<{ live: string | number }>(
        `select count(*) as live
           from public.developer_projects
          where user_id = $1
            and archived_at is null`,
        [userId],
      );
      if (Number(count?.live ?? 0) >= DEVELOPER_PROJECT_LIMIT) {
        throw createError.validation(
          `You can have ${DEVELOPER_PROJECT_LIMIT} projects at once. Archive one to make another.`,
        );
      }
      const [row] = await tx.query<DeveloperProjectRow>(
        `insert into public.developer_projects (user_id, name, monthly_credit_limit)
         values ($1, $2, $3)
         returning ${PROJECT_COLUMNS}`,
        [userId, name, input.monthlyCreditLimit],
      );
      if (!row) throw createError.internal('The project could not be created.');
      return toProject(row);
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw duplicateNameError(name);
    throw error;
  }
}

export async function updateDeveloperProject(
  db: DatabaseAdapter,
  userId: string,
  projectId: string,
  patch: { name?: string; monthlyCreditLimit?: number | null },
): Promise<DeveloperProject> {
  const name = patch.name?.trim();
  try {
    const [row] = await db.query<DeveloperProjectRow>(
      `update public.developer_projects
          set name = coalesce($3, name),
              monthly_credit_limit = case when $4::boolean then $5::bigint else monthly_credit_limit end
        where id = $1
          and user_id = $2
          and archived_at is null
        returning ${PROJECT_COLUMNS}`,
      [
        projectId,
        userId,
        name ?? null,
        patch.monthlyCreditLimit !== undefined,
        patch.monthlyCreditLimit ?? null,
      ],
    );
    if (!row) throw createError.notFound('That project does not exist or is archived.');
    return toProject(row);
  } catch (error) {
    if (isUniqueViolation(error) && name) throw duplicateNameError(name);
    throw error;
  }
}

/**
 * Takes the service connection: a project belongs to the person, but each of its keys belongs to
 * the workspace it was made in, and row security shows a request only the selected one.
 */
export async function archiveDeveloperProject(
  serviceDb: DatabaseAdapter,
  userId: string,
  projectId: string,
): Promise<{ project: DeveloperProject; revokedKeyIds: string[] }> {
  return serviceDb.transaction(async (tx) => {
    const [row] = await tx.query<DeveloperProjectRow>(
      `update public.developer_projects
          set archived_at = now()
        where id = $1
          and user_id = $2
          and archived_at is null
        returning ${PROJECT_COLUMNS}`,
      [projectId, userId],
    );
    if (!row) throw createError.notFound('That project does not exist or is already archived.');
    const revoked = await tx.query<{ id: string }>(
      `update public.api_keys
          set revoked_at = now()
        where project_id = $1
          and user_id = $2
          and revoked_at is null
        returning id`,
      [projectId, userId],
    );
    return { project: toProject(row), revokedKeyIds: revoked.map((key) => key.id) };
  });
}
