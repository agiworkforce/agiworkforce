import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  readSkillMetadata,
  readSkillVersion,
  type Skill,
  type SkillWithFileAccess,
} from '@agiworkforce/skills';

import { logger } from '@/lib/logger';
import type { MarketplaceEntrySkillPin } from '@/lib/services/plugin-marketplace-installation-service';
import {
  listMemberOrganizationPlugins,
  listOrganizationPluginSkillFiles,
} from '@/lib/services/organization-plugin-service';
import {
  listCommunitySkillFiles,
  listInstalledCommunityPlugins,
} from '@/lib/services/plugin-submission-service';
import {
  listOwnedEntryFiles,
  type OwnedEntryFile,
} from '@/lib/services/plugin-owned-source-service';
import {
  resolvePluginUse,
  type PluginUse,
  type PluginUseInput,
} from '@/lib/services/workspace-plugin-access';
import { shaFromInstalledVersion } from './entries';
import { ownSourceSkillLocation, pinOwnSourceSkills, skillsContentHash } from './own-source-pin';
import { findPluginDirectoryRecord } from './memory-cache';
import type { DirectoryFetch } from './official-marketplace';
import { fetchPluginSkillFiles, parseSkillFile, pluginContentPaths } from './skill-files';
import {
  communitySkillFileAccess,
  organizationSkillFileAccess,
  ownedSkillFileAccess,
  repositorySkillFileAccess,
} from './skill-companions';
import {
  installedSkillsCacheParams,
  readInstalledSkills,
  writeInstalledSkills,
} from './snapshot-cache';
import type { InstalledDirectorySkill, PluginSourceLocation } from './types';
import { workspacePluginFrontmatter } from './workspace-skill';

const SKILL_SOURCE_EXTRA = 'extra';
const SKILL_FILE_PATH_PREFIX = 'plugins';
const FRONTMATTER_PLUGIN_KEY = 'plugin';

interface InstalledEntryRow {
  installation_id: string;
  entry_id: string;
  plugin_key: string;
  installed_version: string;
  enabled_skills: unknown;
  declared_skills: unknown;
  repository_url: string | null;
  ref: string | null;
  content_hash: string | null;
  source_commit_sha: string | null;
  skills_content_hash: string | null;
}

function toStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

export function toSkill(
  pluginKey: string,
  skill: InstalledDirectorySkill,
  workspacePluginName?: string,
): Skill {
  const frontmatter = {
    ...skill.frontmatter,
    [FRONTMATTER_PLUGIN_KEY]: pluginKey,
    ...workspacePluginFrontmatter(workspacePluginName),
  };
  const version = readSkillVersion(frontmatter);
  return {
    name: skill.name,
    description: skill.description,
    body: skill.body,
    contentHash: skill.contentHash,
    filePath: `${SKILL_FILE_PATH_PREFIX}/${pluginKey}/${skill.path}`,
    source: SKILL_SOURCE_EXTRA,
    metadata: readSkillMetadata(frontmatter),
    frontmatter,
    ...(version === undefined ? {} : { version }),
  };
}

async function directoryAliases(row: InstalledEntryRow): Promise<string[]> {
  if (!shaFromInstalledVersion(row.installed_version)) return [row.plugin_key];
  const record = await findPluginDirectoryRecord(row.plugin_key);
  return record?.id === row.plugin_key ? [row.plugin_key, record.slug] : [row.plugin_key];
}

async function listInstalledEntries(
  db: DatabaseAdapter,
  use: PluginUse,
): Promise<InstalledEntryRow[]> {
  const rows = await db.query<InstalledEntryRow>(
    `select installation.id as installation_id, entries.id as entry_id, entries.plugin_key,
              installation.installed_version,
              installation.enabled_skills, entries.declared_skills, entries.content_hash,
              installation.source_commit_sha, installation.skills_content_hash,
              sources.repository_url, sources.ref
         from public.plugin_marketplace_installations installation
         join public.plugin_marketplace_entries entries on entries.id = installation.entry_id
         join public.plugin_marketplace_sources sources on sources.id = entries.source_id
        where installation.user_id = $1
          and installation.enabled = true
          and sources.user_id = $1
        order by installation.installed_at asc`,
    [use.userId],
  );
  const permitted = await Promise.all(
    rows.map(async (row) => use.permits(await directoryAliases(row))),
  );
  return rows.filter((_, index) => permitted[index]);
}

interface OrganizationSkill {
  organizationId: string;
  pluginId: string;
  pluginKey: string;
  pluginName: string;
  skill: InstalledDirectorySkill;
}

async function listOrganizationSkills(
  db: DatabaseAdapter,
  use: PluginUse,
): Promise<OrganizationSkill[]> {
  const { organizationId, userId } = use;
  if (!organizationId) return [];
  const plugins = (await listMemberOrganizationPlugins(db, userId, organizationId)).filter(
    (plugin) => plugin.enabled,
  );
  const files = await listOrganizationPluginSkillFiles(
    db,
    organizationId,
    plugins.map((plugin) => plugin.id),
  );
  return files.flatMap((file) => {
    const plugin = plugins.find((candidate) => candidate.id === file.pluginId);
    const skill = plugin ? parseSkillFile(file.path, file.content) : null;
    if (!plugin || !skill) return [];
    if (plugin.enabledSkills && !plugin.enabledSkills.includes(skill.name)) return [];
    return [
      {
        organizationId,
        pluginId: plugin.id,
        pluginKey: plugin.pluginKey,
        pluginName: plugin.name,
        skill,
      },
    ];
  });
}

interface CommunitySkill {
  submissionId: string;
  pluginKey: string;
  skill: InstalledDirectorySkill;
}

async function listCommunitySkills(db: DatabaseAdapter, use: PluginUse): Promise<CommunitySkill[]> {
  const plugins = (await listInstalledCommunityPlugins(db, use.userId)).filter((plugin) =>
    use.permits([plugin.pluginKey]),
  );
  const files = await listCommunitySkillFiles(
    db,
    plugins.map((plugin) => plugin.id),
  );
  return files.flatMap((file) => {
    const plugin = plugins.find((candidate) => candidate.id === file.submissionId);
    const skill = plugin ? parseSkillFile(file.path, file.content) : null;
    if (!plugin || !skill) return [];
    if (plugin.enabledSkills && !plugin.enabledSkills.includes(skill.name)) return [];
    return [{ submissionId: plugin.id, pluginKey: plugin.pluginKey, skill }];
  });
}

/**
 * Pins an install made before pinning existed, the first time its skills are
 * read: resolve, fetch, scan and hash, then store the pin only if no other
 * read stored one first, and use whichever pin the row holds afterwards.
 */
async function pinLegacyInstall(
  db: DatabaseAdapter,
  userId: string,
  row: InstalledEntryRow,
  repositoryUrl: string,
  fetchImpl: DirectoryFetch | undefined,
): Promise<MarketplaceEntrySkillPin | null> {
  try {
    const outcome = await pinOwnSourceSkills(
      {
        pluginKey: row.plugin_key,
        repositoryUrl,
        ref: row.ref,
        declaredSkills: toStringArray(row.declared_skills),
      },
      fetchImpl,
    );
    if (outcome.status !== 'pinned') {
      if (outcome.status === 'refused') {
        logger.warn(
          { repository: repositoryUrl, pluginKey: row.plugin_key, reason: outcome.message },
          '[plugin-skills] an unpinned install could not be pinned; nothing new is served',
        );
      }
      return null;
    }
    await db.execute(
      `update public.plugin_marketplace_installations
          set source_commit_sha = $3, skills_content_hash = $4, updated_at = now()
        where id = $1 and user_id = $2 and source_commit_sha is null`,
      [row.installation_id, userId, outcome.pin.commitSha, outcome.pin.skillsContentHash],
    );
    const [stored] = await db.query<{
      source_commit_sha: string | null;
      skills_content_hash: string | null;
    }>(
      `select source_commit_sha, skills_content_hash
         from public.plugin_marketplace_installations
        where id = $1 and user_id = $2`,
      [row.installation_id, userId],
    );
    return stored?.source_commit_sha && stored.skills_content_hash
      ? { commitSha: stored.source_commit_sha, skillsContentHash: stored.skills_content_hash }
      : null;
  } catch (error) {
    logger.warn(
      { error, repository: repositoryUrl, pluginKey: row.plugin_key },
      '[plugin-skills] an unpinned install could not be pinned; nothing new is served',
    );
    return null;
  }
}

/**
 * Skills are read only at the commit they were scanned at, and only bytes that
 * hash to that scan are served. An install that has no pin yet is pinned on
 * this read; until that succeeds only text already scanned and cached is served.
 */
async function ownSourcePlan(
  db: DatabaseAdapter,
  userId: string,
  row: InstalledEntryRow,
  repositoryUrl: string,
  fetchImpl: DirectoryFetch | undefined,
  options: InstalledSkillsReadOptions,
): Promise<SkillFetchPlan | null> {
  const target = await ownSourceSkillLocation({
    pluginKey: row.plugin_key,
    repositoryUrl,
    ref: row.ref,
    declaredSkills: toStringArray(row.declared_skills),
  });
  if (!target) return null;
  const pin =
    row.source_commit_sha && row.skills_content_hash
      ? { commitSha: row.source_commit_sha, skillsContentHash: row.skills_content_hash }
      : options.cachedOnly
        ? null
        : await pinLegacyInstall(db, userId, row, repositoryUrl, fetchImpl);
  if (pin) {
    return {
      revision: pin.skillsContentHash,
      location: { ...target.location, sha: pin.commitSha },
      skillPaths: target.skillPaths,
      expectedContentHash: pin.skillsContentHash,
    };
  }
  if (!row.content_hash) return null;
  return {
    revision: row.content_hash,
    location: target.location,
    skillPaths: target.skillPaths,
    cachedOnly: true,
  };
}

async function directorySourcePlan(
  row: InstalledEntryRow,
  sha: string,
): Promise<SkillFetchPlan | null> {
  const record = await findPluginDirectoryRecord(row.plugin_key);
  const location = record?.sourceLocation;
  if (!record || !location) return null;
  return {
    revision: sha,
    location: { ...location, sha },
    skillPaths: pluginContentPaths(record.runtime.components),
  };
}

interface SkillFetchPlan {
  revision: string;
  location: PluginSourceLocation;
  skillPaths: readonly string[];
  expectedContentHash?: string;
  /** Serve only text already scanned and cached; fetch nothing from a moving branch. */
  cachedOnly?: boolean;
}

interface PlannedSkills {
  plan: SkillFetchPlan;
  skills: readonly InstalledDirectorySkill[];
}

export interface InstalledSkillsReadOptions {
  cachedOnly?: boolean;
}

async function plannedSkillsForRow(
  db: DatabaseAdapter,
  userId: string,
  row: InstalledEntryRow,
  repositoryUrl: string,
  fetchImpl: DirectoryFetch | undefined,
  options: InstalledSkillsReadOptions = {},
): Promise<PlannedSkills | null> {
  const sha = shaFromInstalledVersion(row.installed_version);
  const plan = sha
    ? await directorySourcePlan(row, sha)
    : await ownSourcePlan(db, userId, row, repositoryUrl, fetchImpl, options);
  if (!plan) return null;
  const params = installedSkillsCacheParams(
    repositoryUrl,
    row.plugin_key,
    plan.revision,
    plan.location.sha ?? plan.location.ref,
  );
  let cached = await readInstalledSkills(params);
  if (!cached && (options.cachedOnly || plan.cachedOnly)) return null;
  if (!cached) {
    const fetched = await fetchPluginSkillFiles(plan.location, plan.skillPaths, fetchImpl);
    if (fetched.refused.length > 0) {
      logger.warn(
        {
          repository: repositoryUrl,
          pluginKey: row.plugin_key,
          refused: fetched.refused.map(({ name, path }) => ({ name, path })),
        },
        '[plugin-skills] the content scanner refused installed skill text; it is not served',
      );
    }
    if (
      plan.expectedContentHash !== undefined &&
      skillsContentHash(fetched.skills) !== plan.expectedContentHash
    ) {
      logger.warn(
        { repository: repositoryUrl, pluginKey: row.plugin_key, commit: plan.location.sha },
        '[plugin-skills] skill text at the pinned commit differs from what was scanned; not served',
      );
      return { plan, skills: [] };
    }
    if (fetched.skills.length > 0) await writeInstalledSkills(params, fetched.skills);
    cached = fetched.skills;
  }
  const enabled = new Set(toStringArray(row.enabled_skills));
  return { plan, skills: cached.filter((skill) => enabled.has(skill.name)) };
}

async function skillsForRow(
  db: DatabaseAdapter,
  userId: string,
  row: InstalledEntryRow,
  repositoryUrl: string,
  fetchImpl: DirectoryFetch | undefined,
  options: InstalledSkillsReadOptions,
): Promise<Skill[]> {
  const planned = await plannedSkillsForRow(db, userId, row, repositoryUrl, fetchImpl, options);
  return planned ? planned.skills.map((skill) => toSkill(row.plugin_key, skill)) : [];
}

function storedDirectorySkills(
  row: InstalledEntryRow,
  files: readonly OwnedEntryFile[],
): InstalledDirectorySkill[] {
  const enabled = new Set(toStringArray(row.enabled_skills));
  const skills: InstalledDirectorySkill[] = [];
  for (const file of files) {
    const parsed = parseSkillFile(file.path, file.content);
    if (!parsed || !enabled.has(parsed.name)) continue;
    skills.push(parsed);
  }
  return skills;
}

function storedSkills(row: InstalledEntryRow, files: readonly OwnedEntryFile[]): Skill[] {
  return storedDirectorySkills(row, files).map((skill) => toSkill(row.plugin_key, skill));
}

/**
 * Every plugin skill the selected workspace lets this member use. Plugins the
 * workspace policy blocks or leaves off its allowlist are left out here, where
 * they are used, whichever workspace they were installed from.
 */
export async function listInstalledDirectorySkills(
  db: DatabaseAdapter,
  access: PluginUseInput,
  fetchImpl?: DirectoryFetch,
  options: InstalledSkillsReadOptions = {},
): Promise<Skill[]> {
  const use = await resolvePluginUse(db, access);
  if (!use.pluginsAllowed) return [];
  const [organizationSkills, communitySkills, rows] = await Promise.all([
    listOrganizationSkills(db, use),
    listCommunitySkills(db, use),
    listInstalledEntries(db, use),
  ]);
  const stored = await listOwnedEntryFiles(
    db,
    use.userId,
    rows.filter((row) => row.repository_url === null).map((row) => row.entry_id),
  );
  const seen = new Set<string>();
  const skills: Skill[] = [];
  for (const { pluginKey, pluginName, skill } of organizationSkills) {
    if (seen.has(skill.name)) continue;
    seen.add(skill.name);
    skills.push(toSkill(pluginKey, skill, pluginName));
  }
  for (const row of rows) {
    const repositoryUrl = row.repository_url;
    const rowSkills =
      repositoryUrl === null
        ? storedSkills(row, stored.get(row.entry_id) ?? [])
        : await skillsForRow(db, use.userId, row, repositoryUrl, fetchImpl, options);
    for (const skill of rowSkills) {
      if (seen.has(skill.name)) continue;
      seen.add(skill.name);
      skills.push(skill);
    }
  }
  for (const { pluginKey, skill } of communitySkills) {
    if (seen.has(skill.name)) continue;
    seen.add(skill.name);
    skills.push(toSkill(pluginKey, skill));
  }
  return skills;
}

export async function findInstalledDirectorySkillWithFiles(
  db: DatabaseAdapter,
  access: PluginUseInput,
  name: string,
  fetchImpl?: DirectoryFetch,
): Promise<SkillWithFileAccess | null> {
  const use = await resolvePluginUse(db, access);
  if (!use.pluginsAllowed) return null;
  const { userId } = use;
  const organizationSkill = (await listOrganizationSkills(db, use)).find(
    (candidate) => candidate.skill.name === name,
  );
  if (organizationSkill) {
    return {
      skill: toSkill(
        organizationSkill.pluginKey,
        organizationSkill.skill,
        organizationSkill.pluginName,
      ),
      access: organizationSkillFileAccess(
        db,
        organizationSkill.organizationId,
        organizationSkill.pluginId,
        organizationSkill.skill.path,
      ),
    };
  }
  const rows = await listInstalledEntries(db, use);
  const stored = await listOwnedEntryFiles(
    db,
    userId,
    rows.filter((row) => row.repository_url === null).map((row) => row.entry_id),
  );
  for (const row of rows) {
    const repositoryUrl = row.repository_url;
    if (repositoryUrl === null) {
      const found = storedDirectorySkills(row, stored.get(row.entry_id) ?? []).find(
        (skill) => skill.name === name,
      );
      if (found) {
        return {
          skill: toSkill(row.plugin_key, found),
          access: ownedSkillFileAccess(db, userId, row.entry_id, found.path),
        };
      }
      continue;
    }
    const planned = await plannedSkillsForRow(db, userId, row, repositoryUrl, fetchImpl);
    const found = planned?.skills.find((skill) => skill.name === name);
    if (planned && found) {
      return {
        skill: toSkill(row.plugin_key, found),
        access: repositorySkillFileAccess(
          planned.plan.location,
          planned.plan.revision,
          found.path,
          fetchImpl,
        ),
      };
    }
  }
  const communitySkill = (await listCommunitySkills(db, use)).find(
    (candidate) => candidate.skill.name === name,
  );
  if (communitySkill) {
    return {
      skill: toSkill(communitySkill.pluginKey, communitySkill.skill),
      access: communitySkillFileAccess(db, communitySkill.submissionId, communitySkill.skill.path),
    };
  }
  return null;
}

export async function findInstalledDirectorySkill(
  db: DatabaseAdapter,
  access: PluginUseInput,
  name: string,
  fetchImpl?: DirectoryFetch,
): Promise<Skill | null> {
  const skills = await listInstalledDirectorySkills(db, access, fetchImpl);
  return skills.find((skill) => skill.name === name) ?? null;
}

export type InstalledPluginMatch = { entryId: string } | { pluginKey: string };

function matchesInstalledPlugin(row: InstalledEntryRow, match: InstalledPluginMatch): boolean {
  return 'entryId' in match ? row.entry_id === match.entryId : row.plugin_key === match.pluginKey;
}

export async function listInstalledPluginSkillsWithFiles(
  db: DatabaseAdapter,
  access: PluginUseInput,
  match: InstalledPluginMatch,
  fetchImpl?: DirectoryFetch,
): Promise<SkillWithFileAccess[]> {
  const use = await resolvePluginUse(db, access);
  if (!use.pluginsAllowed) return [];
  const { userId } = use;
  const row = (await listInstalledEntries(db, use)).find((candidate) =>
    matchesInstalledPlugin(candidate, match),
  );
  if (!row) return [];
  const repositoryUrl = row.repository_url;
  if (repositoryUrl === null) {
    const stored = await listOwnedEntryFiles(db, userId, [row.entry_id]);
    return storedDirectorySkills(row, stored.get(row.entry_id) ?? []).map((skill) => ({
      skill: toSkill(row.plugin_key, skill),
      access: ownedSkillFileAccess(db, userId, row.entry_id, skill.path),
    }));
  }
  const planned = await plannedSkillsForRow(db, userId, row, repositoryUrl, fetchImpl);
  if (!planned) return [];
  return planned.skills.map((skill) => ({
    skill: toSkill(row.plugin_key, skill),
    access: repositorySkillFileAccess(
      planned.plan.location,
      planned.plan.revision,
      skill.path,
      fetchImpl,
    ),
  }));
}
