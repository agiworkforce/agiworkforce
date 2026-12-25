import 'server-only';

import { createHash } from 'node:crypto';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  PLUGIN_SCAN_REVIEW_REFUSAL,
  type PluginMarketplaceInstallation,
  type PluginMarketplaceSourceKind,
} from '@agiworkforce/cloud-contracts';

import { describePluginScan, type PluginScanResult } from '@agiworkforce/client-runtime/plugins';
import { buildSkillMarkdown, parseSkillDraftFromMarkdown } from '@agiworkforce/skills';

import { CLAUDE_SKILL_FILE_NAME } from '@/features/plugins/server/directory/constants';
import {
  parsePluginDependencies,
  type PluginDependencyRef,
} from '@/lib/services/plugin-dependencies';
import { getMarketplaceInstallation } from '@/lib/services/plugin-marketplace-installation-service';
import {
  PluginPackageRefusedError,
  scanAndRecordPluginPackage,
} from '@/lib/services/plugin-marketplace-service';

const HASH_ALGORITHM = 'sha256';
const SOURCE_STATUS_ACTIVE = 'active';
const HASH_FIELD_SEPARATOR = '\u0000';

export interface OwnedPluginSkillFile {
  path: string;
  content: string;
}

export interface OwnedPluginSkill {
  name: string;
  path: string;
  content: string;
  files?: readonly OwnedPluginSkillFile[];
}

export interface OwnedPluginInput {
  key: string;
  name: string;
  description: string;
  version: string;
  skills: readonly OwnedPluginSkill[];
  dependencies?: readonly PluginDependencyRef[];
}

export interface StoreOwnedPluginsInput {
  kind: Exclude<PluginMarketplaceSourceKind, 'repository'>;
  sourceName: string;
  plugins: readonly OwnedPluginInput[];
  acknowledgedScans?: readonly string[];
  allowlist?: readonly string[];
  installAlongside?: (tx: DatabaseAdapter) => Promise<void>;
}

export interface StoredOwnedPlugin {
  entryId: string;
  pluginKey: string;
  name: string;
  skills: string[];
  installation: PluginMarketplaceInstallation;
}

interface EntryFileRow {
  entry_id: string;
  path: string;
  content: string;
}

export interface OwnedEntryFile {
  path: string;
  content: string;
}

/**
 * A pack a member uploads installs itself, so the content scanner runs before
 * the install rather than at a review step there is none of. The verdict is
 * recorded against the same content hash the entry stores, so a re-upload of
 * identical bytes reads the same answer and changed bytes are a new row.
 */
export async function assertOwnedPluginsScanned(
  db: DatabaseAdapter,
  plugins: readonly OwnedPluginInput[],
  hashes: readonly string[],
  acknowledged: ReadonlySet<string>,
): Promise<PluginScanResult[]> {
  const scans: Array<{ hash: string; result: PluginScanResult }> = [];
  for (const [index, plugin] of plugins.entries()) {
    const hash = hashes[index] ?? '';
    scans.push({
      hash,
      result: await scanAndRecordPluginPackage(db, plugin.key, hash, entryFilesOf(plugin.skills)),
    });
  }
  const blocked = scans.find((scan) => scan.result.verdict === 'block');
  if (blocked) {
    throw new PluginPackageRefusedError('scan_blocked', describePluginScan(blocked.result), {
      findings: blocked.result.findings,
    });
  }
  const unacknowledged = scans.filter(
    (scan) => scan.result.verdict === 'review' && !acknowledged.has(scan.hash),
  );
  const first = unacknowledged[0];
  if (!first) return scans.map((scan) => scan.result);
  const findings = unacknowledged.flatMap((scan) => scan.result.findings);
  throw new PluginPackageRefusedError(
    PLUGIN_SCAN_REVIEW_REFUSAL,
    describePluginScan({ ...first.result, findings }),
    { findings, acknowledgements: unacknowledged.map((scan) => scan.hash) },
  );
}

export function entryFilesOf(skills: readonly OwnedPluginSkill[]): OwnedPluginSkillFile[] {
  return skills.flatMap((skill) => [
    { path: skill.path, content: skill.content },
    ...(skill.files ?? []),
  ]);
}

export function ownedPluginContentHash(plugin: OwnedPluginInput): string {
  const hash = createHash(HASH_ALGORITHM);
  hash.update(plugin.key);
  hash.update(HASH_FIELD_SEPARATOR);
  hash.update(plugin.version);
  for (const skill of [...plugin.skills].sort((left, right) =>
    left.path.localeCompare(right.path),
  )) {
    hash.update(HASH_FIELD_SEPARATOR);
    hash.update(skill.path);
    hash.update(HASH_FIELD_SEPARATOR);
    hash.update(skill.content);
    for (const file of [...(skill.files ?? [])].sort((left, right) =>
      left.path.localeCompare(right.path),
    )) {
      hash.update(HASH_FIELD_SEPARATOR);
      hash.update(file.path);
      hash.update(HASH_FIELD_SEPARATOR);
      hash.update(file.content);
    }
  }
  return hash.digest('hex');
}

async function upsertOwnedSource(
  tx: DatabaseAdapter,
  userId: string,
  input: StoreOwnedPluginsInput,
  contentHash: string,
): Promise<string> {
  const allowlist = JSON.stringify(input.allowlist ?? []);
  const existing = await tx.query<{ id: string }>(
    `select id from public.plugin_marketplace_sources
      where user_id = $1 and kind = $2 and name = $3
      order by created_at asc
      limit 1`,
    [userId, input.kind, input.sourceName],
  );
  const found = existing[0];
  if (found) {
    await tx.execute(
      `update public.plugin_marketplace_sources
          set status = $2, last_error = null, content_hash = $3,
              allow_cross_marketplace_dependencies_on = $5::jsonb,
              last_synced_at = now(), updated_at = now()
        where id = $1 and user_id = $4`,
      [found.id, SOURCE_STATUS_ACTIVE, contentHash, userId, allowlist],
    );
    return found.id;
  }
  const inserted = await tx.query<{ id: string }>(
    `insert into public.plugin_marketplace_sources
       (user_id, name, kind, repository_url, ref, status, content_hash,
        allow_cross_marketplace_dependencies_on, last_synced_at)
     values ($1, $2, $3, null, null, $4, $5, $6::jsonb, now())
     returning id`,
    [userId, input.sourceName, input.kind, SOURCE_STATUS_ACTIVE, contentHash, allowlist],
  );
  const row = inserted[0];
  if (!row) throw new Error('Could not store the plugin source.');
  return row.id;
}

async function upsertOwnedEntry(
  tx: DatabaseAdapter,
  userId: string,
  sourceId: string,
  plugin: OwnedPluginInput,
  contentHash: string,
): Promise<string> {
  const rows = await tx.query<{ id: string }>(
    `insert into public.plugin_marketplace_entries
       (source_id, plugin_key, name, description, version,
        declared_skills, required_connectors, agents, example_prompts, permissions,
        dependencies, content_hash, updated_at)
     select sources.id, $2, $3, $4, $5, $6::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb,
            $9::jsonb, $7, now()
       from public.plugin_marketplace_sources sources
      where sources.id = $1 and sources.user_id = $8
     on conflict (source_id, plugin_key) do update
       set name = excluded.name,
           description = excluded.description,
           version = excluded.version,
           declared_skills = excluded.declared_skills,
           dependencies = excluded.dependencies,
           content_hash = excluded.content_hash,
           updated_at = now()
     returning id`,
    [
      sourceId,
      plugin.key,
      plugin.name,
      plugin.description,
      plugin.version,
      JSON.stringify(plugin.skills.map((skill) => skill.name)),
      contentHash,
      userId,
      JSON.stringify(plugin.dependencies ?? []),
    ],
  );
  const row = rows[0];
  if (!row) throw new Error('Could not store the plugin.');
  return row.id;
}

async function replaceEntryFiles(
  tx: DatabaseAdapter,
  userId: string,
  entryId: string,
  skills: readonly OwnedPluginSkill[],
): Promise<void> {
  const files = entryFilesOf(skills);
  for (const file of files) {
    const bytes = Buffer.byteLength(file.content, 'utf8');
    await tx.execute(
      `insert into public.plugin_marketplace_entry_files
         (entry_id, path, content, content_hash, byte_size, updated_at)
       select entries.id, $2, $3, $4, $5, now()
         from public.plugin_marketplace_entries entries
         join public.plugin_marketplace_sources sources on sources.id = entries.source_id
        where entries.id = $1 and sources.user_id = $6
       on conflict (entry_id, path) do update
         set content = excluded.content,
             content_hash = excluded.content_hash,
             byte_size = excluded.byte_size,
             updated_at = now()`,
      [
        entryId,
        file.path,
        file.content,
        createHash(HASH_ALGORITHM).update(file.content, 'utf8').digest('hex'),
        bytes,
        userId,
      ],
    );
  }
  const paths = files.map((file) => file.path);
  if (paths.length > 0) {
    await tx.execute(
      `delete from public.plugin_marketplace_entry_files
        where entry_id = $1 and path <> all($2::text[])
          and entry_id in (
            select entries.id
              from public.plugin_marketplace_entries entries
              join public.plugin_marketplace_sources sources on sources.id = entries.source_id
             where sources.user_id = $3
          )`,
      [entryId, paths, userId],
    );
  } else {
    await tx.execute(
      `delete from public.plugin_marketplace_entry_files
        where entry_id = $1
          and entry_id in (
            select entries.id
              from public.plugin_marketplace_entries entries
              join public.plugin_marketplace_sources sources on sources.id = entries.source_id
             where sources.user_id = $2
          )`,
      [entryId, userId],
    );
  }
}

async function upsertInstallation(
  tx: DatabaseAdapter,
  userId: string,
  entryId: string,
  plugin: OwnedPluginInput,
): Promise<string> {
  const rows = await tx.query<{ id: string }>(
    `insert into public.plugin_marketplace_installations
       (user_id, entry_id, installed_version, enabled, enabled_skills, installed_at, updated_at)
     values ($1, $2, $3, true, $4::jsonb, now(), now())
     on conflict (user_id, entry_id) do update
       set installed_version = excluded.installed_version,
           enabled = true,
           enabled_skills = excluded.enabled_skills,
           updated_at = now()
     returning id`,
    [userId, entryId, plugin.version, JSON.stringify(plugin.skills.map((skill) => skill.name))],
  );
  const row = rows[0];
  if (!row) throw new Error('Could not install the plugin.');
  return row.id;
}

export async function storeOwnedPluginSource(
  db: DatabaseAdapter,
  userId: string,
  input: StoreOwnedPluginsInput,
): Promise<StoredOwnedPlugin[]> {
  const hashes = input.plugins.map(ownedPluginContentHash);
  const sourceHash = createHash(HASH_ALGORITHM)
    .update(hashes.join(HASH_FIELD_SEPARATOR))
    .digest('hex');

  await assertOwnedPluginsScanned(db, input.plugins, hashes, new Set(input.acknowledgedScans));

  const stored = await db.transaction(async (tx) => {
    await input.installAlongside?.(tx);
    const sourceId = await upsertOwnedSource(tx, userId, input, sourceHash);
    const results: Array<{ entryId: string; installationId: string; plugin: OwnedPluginInput }> =
      [];
    for (const [index, plugin] of input.plugins.entries()) {
      const entryId = await upsertOwnedEntry(tx, userId, sourceId, plugin, hashes[index]!);
      await replaceEntryFiles(tx, userId, entryId, plugin.skills);
      const installationId = await upsertInstallation(tx, userId, entryId, plugin);
      results.push({ entryId, installationId, plugin });
    }
    const keys = input.plugins.map((plugin) => plugin.key);
    await tx.execute(
      `delete from public.plugin_marketplace_entries
        where source_id = $1 and plugin_key <> all($2::text[])
          and exists (
            select 1 from public.plugin_marketplace_sources sources
             where sources.id = source_id and sources.user_id = $3
          )`,
      [sourceId, keys, userId],
    );
    return results;
  });

  const plugins: StoredOwnedPlugin[] = [];
  for (const { entryId, installationId, plugin } of stored) {
    const installation = await getMarketplaceInstallation(db, userId, installationId);
    if (!installation) continue;
    plugins.push({
      entryId,
      pluginKey: plugin.key,
      name: plugin.name,
      skills: plugin.skills.map((skill) => skill.name),
      installation,
    });
  }
  return plugins;
}

export async function listOwnedEntryFiles(
  db: DatabaseAdapter,
  userId: string,
  entryIds: readonly string[],
): Promise<Map<string, OwnedEntryFile[]>> {
  const byEntry = new Map<string, OwnedEntryFile[]>();
  if (entryIds.length === 0) return byEntry;
  const rows = await db.query<EntryFileRow>(
    `select files.entry_id, files.path, files.content
       from public.plugin_marketplace_entry_files files
       join public.plugin_marketplace_entries entries on entries.id = files.entry_id
       join public.plugin_marketplace_sources sources on sources.id = entries.source_id
      where files.entry_id = any($1::uuid[]) and sources.user_id = $2
        and (files.path = $3 or files.path like $4)
      order by files.path asc`,
    [entryIds, userId, CLAUDE_SKILL_FILE_NAME, `%/${CLAUDE_SKILL_FILE_NAME}`],
  );
  for (const row of rows) {
    const existing = byEntry.get(row.entry_id) ?? [];
    existing.push({ path: row.path, content: row.content });
    byEntry.set(row.entry_id, existing);
  }
  return byEntry;
}

export interface OwnedCompanionFile {
  path: string;
  size: number;
}

export async function listOwnedSkillCompanions(
  db: DatabaseAdapter,
  userId: string,
  entryId: string,
  skillDirectory: string,
  limit: number,
): Promise<OwnedCompanionFile[]> {
  const prefix = `${skillDirectory}/`;
  const rows = await db.query<{ path: string; byte_size: number | string }>(
    `select files.path, files.byte_size
       from public.plugin_marketplace_entry_files files
       join public.plugin_marketplace_entries entries on entries.id = files.entry_id
       join public.plugin_marketplace_sources sources on sources.id = entries.source_id
      where files.entry_id = $1 and sources.user_id = $2
        and starts_with(files.path, $3) and files.path <> $4
      order by files.path asc
      limit $5`,
    [entryId, userId, prefix, `${prefix}${CLAUDE_SKILL_FILE_NAME}`, limit],
  );
  return rows.map((row) => ({ path: row.path.slice(prefix.length), size: Number(row.byte_size) }));
}

export async function readOwnedEntryFile(
  db: DatabaseAdapter,
  userId: string,
  entryId: string,
  path: string,
): Promise<string | null> {
  const rows = await db.query<{ content: string }>(
    `select files.content
       from public.plugin_marketplace_entry_files files
       join public.plugin_marketplace_entries entries on entries.id = files.entry_id
       join public.plugin_marketplace_sources sources on sources.id = entries.source_id
      where files.entry_id = $1 and sources.user_id = $2 and files.path = $3`,
    [entryId, userId, path],
  );
  return rows[0]?.content ?? null;
}

const SOURCE_KIND_AUTHORED = 'authored';

interface AuthoredEntryRow {
  entry_id: string;
  source_id: string;
  plugin_key: string;
  name: string;
  description: string;
  version: string;
  dependencies: unknown;
  enabled_skills: unknown;
}

export interface AuthoredPluginSkillDraft {
  name: string;
  description: string;
  body: string;
  path: string;
}

export interface AuthoredPluginDraft {
  name: string;
  description: string;
  skills: AuthoredPluginSkillDraft[];
}

async function findAuthoredEntry(
  db: DatabaseAdapter,
  userId: string,
  entryId: string,
): Promise<AuthoredEntryRow | null> {
  const rows = await db.query<AuthoredEntryRow>(
    `select entries.id as entry_id, entries.source_id, entries.plugin_key, entries.name,
            entries.description, entries.version, entries.dependencies,
            installation.enabled_skills
       from public.plugin_marketplace_entries entries
       join public.plugin_marketplace_sources sources on sources.id = entries.source_id
       left join public.plugin_marketplace_installations installation
              on installation.entry_id = entries.id and installation.user_id = $2
      where entries.id = $1 and sources.user_id = $2 and sources.kind = $3`,
    [entryId, userId, SOURCE_KIND_AUTHORED],
  );
  return rows[0] ?? null;
}

async function listEntryFileContents(
  db: DatabaseAdapter,
  userId: string,
  entryId: string,
): Promise<OwnedEntryFile[]> {
  const rows = await db.query<EntryFileRow>(
    `select files.entry_id, files.path, files.content
       from public.plugin_marketplace_entry_files files
       join public.plugin_marketplace_entries entries on entries.id = files.entry_id
       join public.plugin_marketplace_sources sources on sources.id = entries.source_id
      where files.entry_id = $1 and sources.user_id = $2
      order by files.path asc`,
    [entryId, userId],
  );
  return rows.map((row) => ({ path: row.path, content: row.content }));
}

function toStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function isSkillEntryPath(path: string): boolean {
  return path === CLAUDE_SKILL_FILE_NAME || path.endsWith(`/${CLAUDE_SKILL_FILE_NAME}`);
}

function skillFolder(skillPath: string): string {
  return skillPath.slice(0, skillPath.length - CLAUDE_SKILL_FILE_NAME.length);
}

export async function readAuthoredPlugin(
  db: DatabaseAdapter,
  userId: string,
  entryId: string,
): Promise<AuthoredPluginDraft | null> {
  const entry = await findAuthoredEntry(db, userId, entryId);
  if (!entry) return null;
  const files = await listOwnedEntryFiles(db, userId, [entryId]);
  const skills: AuthoredPluginSkillDraft[] = [];
  for (const file of files.get(entryId) ?? []) {
    const parsed = parseSkillDraftFromMarkdown(file.content);
    if (!parsed.ok) continue;
    skills.push({ ...parsed.draft, path: file.path });
  }
  return { name: entry.name, description: entry.description, skills };
}

export interface AuthoredPluginEdit {
  name: string;
  description: string;
  skills: ReadonlyArray<{ name: string; description: string; body: string; path?: string }>;
}

export async function replaceAuthoredPlugin(
  db: DatabaseAdapter,
  userId: string,
  entryId: string,
  edit: AuthoredPluginEdit,
  skillPathFor: (skillName: string) => string,
): Promise<StoredOwnedPlugin | null> {
  const entry = await findAuthoredEntry(db, userId, entryId);
  if (!entry) return null;
  const current = await listEntryFileContents(db, userId, entryId);
  const currentSkillPaths = new Set(current.map((file) => file.path).filter(isSkillEntryPath));
  const skills: OwnedPluginSkill[] = edit.skills.map((skill) => {
    const path =
      skill.path && currentSkillPaths.has(skill.path) ? skill.path : skillPathFor(skill.name);
    const folder = skillFolder(path);
    return {
      name: skill.name,
      path,
      content: buildSkillMarkdown(skill),
      files: folder
        ? current.filter((file) => file.path.startsWith(folder) && !isSkillEntryPath(file.path))
        : [],
    };
  });
  const plugin: OwnedPluginInput = {
    key: entry.plugin_key,
    name: edit.name,
    description: edit.description,
    version: entry.version,
    skills,
    dependencies: parsePluginDependencies(entry.dependencies) ?? [],
  };
  const hash = ownedPluginContentHash(plugin);
  await assertOwnedPluginsScanned(db, [plugin], [hash], new Set());

  const previouslyEnabled = new Set(toStringArray(entry.enabled_skills));
  const previousNames = new Set(
    current
      .filter((file) => isSkillEntryPath(file.path))
      .map((file) => parseSkillDraftFromMarkdown(file.content))
      .flatMap((parsed) => (parsed.ok ? [parsed.draft.name] : [])),
  );
  const enabledSkills = skills
    .map((skill) => skill.name)
    .filter((name) => previouslyEnabled.has(name) || !previousNames.has(name));

  const installationId = await db.transaction(async (tx) => {
    await upsertOwnedEntry(tx, userId, entry.source_id, plugin, hash);
    await replaceEntryFiles(tx, userId, entryId, skills);
    await tx.execute(
      `update public.plugin_marketplace_sources
          set content_hash = $3, last_synced_at = now(), updated_at = now()
        where id = $1 and user_id = $2`,
      [entry.source_id, userId, hash],
    );
    const rows = await tx.query<{ id: string }>(
      `update public.plugin_marketplace_installations
          set enabled_skills = $3::jsonb, updated_at = now()
        where entry_id = $1 and user_id = $2
        returning id`,
      [entryId, userId, JSON.stringify(enabledSkills)],
    );
    return rows[0]?.id ?? (await upsertInstallation(tx, userId, entryId, plugin));
  });
  const installation = await getMarketplaceInstallation(db, userId, installationId);
  if (!installation) return null;
  return {
    entryId,
    pluginKey: plugin.key,
    name: plugin.name,
    skills: skills.map((skill) => skill.name),
    installation,
  };
}

export async function findOwnedPluginEntryByKey(
  db: DatabaseAdapter,
  userId: string,
  kind: StoreOwnedPluginsInput['kind'],
  pluginKey: string,
): Promise<string | null> {
  const rows = await db.query<{ id: string }>(
    `select entries.id
       from public.plugin_marketplace_entries entries
       join public.plugin_marketplace_sources sources on sources.id = entries.source_id
      where sources.user_id = $1 and sources.kind = $2 and entries.plugin_key = $3
      order by entries.created_at asc
      limit 1`,
    [userId, kind, pluginKey],
  );
  return rows[0]?.id ?? null;
}

export interface OwnedPluginForDeletion {
  entryId: string;
  sourceId: string;
  pluginKey: string;
  name: string;
  installationId: string | null;
}

/** A plugin this account uploaded or wrote. A repository's plugin is not the account's to delete. */
export async function findDeletableOwnedPlugin(
  db: DatabaseAdapter,
  userId: string,
  entryId: string,
): Promise<OwnedPluginForDeletion | null> {
  const [row] = await db.query<{
    source_id: string;
    plugin_key: string;
    name: string;
    installation_id: string | null;
  }>(
    `select entries.source_id, entries.plugin_key, entries.name,
            installation.id as installation_id
       from public.plugin_marketplace_entries entries
       join public.plugin_marketplace_sources sources on sources.id = entries.source_id
       left join public.plugin_marketplace_installations installation
              on installation.entry_id = entries.id and installation.user_id = $2
      where entries.id = $1 and sources.user_id = $2 and sources.kind <> 'repository'`,
    [entryId, userId],
  );
  if (!row) return null;
  return {
    entryId,
    sourceId: row.source_id,
    pluginKey: row.plugin_key,
    name: row.name,
    installationId: row.installation_id,
  };
}

/**
 * Removes the plugin for good: its files and installation cascade from the entry. A version in the
 * community directory is withdrawn first, since deleting the entry only unlinks its submission.
 */
export async function deleteOwnedPlugin(
  db: DatabaseAdapter,
  userId: string,
  plugin: OwnedPluginForDeletion,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.execute(
      `update public.plugin_submissions
          set status = 'withdrawn'
        where user_id = $1 and source_entry_id = $2 and status in ('pending', 'approved')`,
      [userId, plugin.entryId],
    );
    const removed = await tx.query<{ id: string }>(
      `delete from public.plugin_marketplace_entries
        where id = $1
          and source_id in (
            select id from public.plugin_marketplace_sources where user_id = $2
          )
        returning id`,
      [plugin.entryId, userId],
    );
    if (removed.length === 0) return false;
    await tx.execute(
      `delete from public.plugin_marketplace_sources sources
        where sources.id = $1 and sources.user_id = $2
          and not exists (
            select 1 from public.plugin_marketplace_entries entries
             where entries.source_id = sources.id
          )`,
      [plugin.sourceId, userId],
    );
    return true;
  });
}
