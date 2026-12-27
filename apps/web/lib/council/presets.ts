import 'server-only';

import {
  COUNCIL_LIMITS,
  CouncilConfigSchema,
  type CouncilPreset,
  type CouncilPresetWrite,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { createError } from '@/lib/errors';

import type { CouncilOwner } from './store';

interface PresetRow {
  id: string;
  name: string;
  config: unknown;
  created_at: string | Date;
  updated_at: string | Date;
}

const COLUMNS = 'id, name, config, created_at, updated_at';

/** A saved configuration an older release wrote and this one cannot read is left out, not guessed at. */
function presetOf(row: PresetRow): CouncilPreset | null {
  const config = CouncilConfigSchema.safeParse(row.config);
  if (!config.success) return null;
  return {
    id: row.id,
    name: row.name,
    config: config.data,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export async function listCouncilPresets(
  db: DatabaseAdapter,
  owner: CouncilOwner,
): Promise<CouncilPreset[]> {
  const rows = await db.query<PresetRow>(
    `select ${COLUMNS} from public.council_presets
      where user_id = $1 and organization_id is not distinct from $2::uuid
      order by updated_at desc, id
      limit $3`,
    [owner.userId, owner.organizationId, COUNCIL_LIMITS.maxPresets],
  );
  return rows.flatMap((row) => presetOf(row) ?? []);
}

function saved(row: PresetRow | undefined): CouncilPreset {
  const preset = row ? presetOf(row) : null;
  if (!preset) throw createError.notFound('This saved council was not found').asUserSafe();
  return preset;
}

export async function createCouncilPreset(
  db: DatabaseAdapter,
  owner: CouncilOwner,
  input: CouncilPresetWrite,
): Promise<CouncilPreset> {
  return db.transaction(async (tx) => {
    // One at a time per person, so the count below is still true when the row is written.
    await tx.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [
      `council-presets:${owner.userId}`,
    ]);
    const [held] = await tx.query<{ total: number | string }>(
      `select count(*) as total from public.council_presets
        where user_id = $1 and organization_id is not distinct from $2::uuid`,
      [owner.userId, owner.organizationId],
    );
    if (Number(held?.total ?? 0) >= COUNCIL_LIMITS.maxPresets) {
      throw createError
        .conflict(`You can save ${COUNCIL_LIMITS.maxPresets} councils. Delete one to save another.`)
        .asUserSafe();
    }
    const [row] = await tx.query<PresetRow>(
      `insert into public.council_presets (user_id, organization_id, name, config)
       values ($1, $2::uuid, $3, $4::jsonb)
       returning ${COLUMNS}`,
      [owner.userId, owner.organizationId, input.name, JSON.stringify(input.config)],
    );
    return saved(row);
  });
}

export async function updateCouncilPreset(
  db: DatabaseAdapter,
  owner: CouncilOwner,
  id: string,
  input: CouncilPresetWrite,
): Promise<CouncilPreset> {
  const [row] = await db.query<PresetRow>(
    `update public.council_presets set name = $4, config = $5::jsonb
      where id = $3 and user_id = $1 and organization_id is not distinct from $2::uuid
      returning ${COLUMNS}`,
    [owner.userId, owner.organizationId, id, input.name, JSON.stringify(input.config)],
  );
  return saved(row);
}

export async function deleteCouncilPreset(
  db: DatabaseAdapter,
  owner: CouncilOwner,
  id: string,
): Promise<void> {
  const deleted = await db.execute(
    `delete from public.council_presets
      where id = $3 and user_id = $1 and organization_id is not distinct from $2::uuid`,
    [owner.userId, owner.organizationId, id],
  );
  if (deleted === 0) throw createError.notFound('This saved council was not found').asUserSafe();
}
