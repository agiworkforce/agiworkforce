import 'server-only';

import { createHash } from 'node:crypto';

import type { MarketplaceEntrySkillPin } from '@/lib/services/plugin-marketplace-installation-service';
import type { MarketplaceSourceEntry } from '@/lib/services/plugin-marketplace-service';
import { CLAUDE_PLUGIN_SKILLS_DIRECTORY, GITHUB_TOKEN_ENV_VAR } from './constants';
import { fetchCommitSha } from './inspection';
import { findPluginDirectoryRecord } from './memory-cache';
import type { DirectoryFetch } from './official-marketplace';
import { fetchPluginSkillFiles, pluginContentPaths } from './skill-files';
import { installedSkillsCacheParams, writeInstalledSkills } from './snapshot-cache';
import type { InstalledDirectorySkill, PluginSourceLocation } from './types';

export interface OwnSourceSkillTarget {
  pluginKey: string;
  repositoryUrl: string;
  ref: string | null;
  declaredSkills: readonly string[];
}

export interface OwnSourceSkillLocation {
  location: PluginSourceLocation;
  skillPaths: readonly string[];
}

export type OwnSourcePinOutcome =
  | { status: 'pinned'; pin: MarketplaceEntrySkillPin }
  | { status: 'none' }
  | { status: 'refused'; message: string };

const NO_PIN: OwnSourcePinOutcome = { status: 'none' };

function sameRepository(left: string | null | undefined, right: string): boolean {
  return typeof left === 'string' && left.toLowerCase() === right.toLowerCase();
}

/** Where an install from an account's own marketplace reads its skills from. */
export async function ownSourceSkillLocation(
  target: OwnSourceSkillTarget,
): Promise<OwnSourceSkillLocation | null> {
  const record = await findPluginDirectoryRecord(target.pluginKey);
  if (
    record?.sourceLocation &&
    sameRepository(record.marketplace?.repositoryUrl, target.repositoryUrl)
  ) {
    return {
      location: record.sourceLocation,
      skillPaths: pluginContentPaths(record.runtime.components),
    };
  }
  if (target.declaredSkills.length === 0) return null;
  return {
    location: { repositoryUrl: target.repositoryUrl, ref: target.ref, sha: null, path: null },
    skillPaths: target.declaredSkills.map(
      (name) => `${CLAUDE_PLUGIN_SKILLS_DIRECTORY}/${name}/SKILL.md`,
    ),
  };
}

/** Covers every scanned skill file by path and the hash of its exact bytes. */
export function skillsContentHash(skills: readonly InstalledDirectorySkill[]): string {
  const lines = skills.map((skill) => `${skill.path}\n${skill.contentHash}`).sort();
  return createHash('sha256').update(lines.join('\n')).digest('hex');
}

/**
 * Resolves the branch to a commit, fetches and scans the skills at that
 * commit, and returns the pin the installation keeps. Later reads fetch only at
 * the pinned commit and refuse bytes that do not hash to what was scanned here.
 */
export async function pinOwnSourceSkills(
  target: OwnSourceSkillTarget,
  fetchImpl: DirectoryFetch = fetch,
): Promise<OwnSourcePinOutcome> {
  const planned = await ownSourceSkillLocation(target);
  if (!planned) return NO_PIN;
  const commitSha = await fetchCommitSha(
    planned.location,
    fetchImpl,
    process.env[GITHUB_TOKEN_ENV_VAR],
  );
  if (!commitSha) {
    return {
      status: 'refused',
      message: `The repository for ${target.pluginKey} could not be read right now, so it was not installed. Try again.`,
    };
  }
  const { skills, refused } = await fetchPluginSkillFiles(
    { ...planned.location, sha: commitSha },
    planned.skillPaths,
    fetchImpl,
  );
  if (refused.length > 0) return { status: 'refused', message: refused[0]!.reason };
  if (skills.length === 0) {
    return {
      status: 'refused',
      message: `None of the skills of ${target.pluginKey} could be fetched from its repository right now, so it was not installed.`,
    };
  }
  const pin = { commitSha, skillsContentHash: skillsContentHash(skills) };
  await writeInstalledSkills(
    installedSkillsCacheParams(
      target.repositoryUrl,
      target.pluginKey,
      pin.skillsContentHash,
      commitSha,
    ),
    skills,
  );
  return { status: 'pinned', pin };
}

/** A repository-backed entry is pinned; an uploaded or authored entry keeps its stored files. */
export async function pinMarketplaceEntry(
  found: MarketplaceSourceEntry,
  fetchImpl: DirectoryFetch = fetch,
): Promise<OwnSourcePinOutcome> {
  if (!found.repositoryUrl) return NO_PIN;
  return pinOwnSourceSkills(
    {
      pluginKey: found.entry.pluginKey,
      repositoryUrl: found.repositoryUrl,
      ref: found.ref,
      declaredSkills: found.entry.declaredSkills,
    },
    fetchImpl,
  );
}
