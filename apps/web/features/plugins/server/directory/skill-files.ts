import { hashSkillContent, parseFrontmatter } from '@agiworkforce/skills';
import { describePluginScan, scanPluginPackage } from '@agiworkforce/client-runtime/plugins';
import { PLUGIN_MARKETPLACE_MAX_MANIFEST_BYTES } from '@agiworkforce/cloud-contracts';
import {
  GITHUB_API_USER_AGENT,
  PLUGIN_DIRECTORY_FETCH_TIMEOUT_MS,
  PLUGIN_DIRECTORY_MAX_SKILLS_PER_INSTALL,
  PLUGIN_DIRECTORY_SKILL_FETCH_CONCURRENCY,
} from './constants';
import { commandNameFromPath } from '@/features/plugins/command-name';
import { rawFileUrl } from './inspection';
import type { DirectoryFetch } from './official-marketplace';
import type {
  InstalledDirectorySkill,
  PluginRuntimeComponents,
  PluginSourceLocation,
} from './types';

const SKILL_FILE_SUFFIX = '/SKILL.md';

export function pluginContentPaths(components: PluginRuntimeComponents): string[] {
  return [...components.skillPaths, ...(components.commandPaths ?? [])];
}

function skillNameFromPath(path: string): string {
  if (!path.endsWith(SKILL_FILE_SUFFIX)) {
    const command = commandNameFromPath(path);
    if (command) return command;
  }
  const withoutFile = path.endsWith(SKILL_FILE_SUFFIX)
    ? path.slice(0, -SKILL_FILE_SUFFIX.length)
    : path;
  const segments = withoutFile.split('/');
  return segments[segments.length - 1] ?? path;
}

function frontmatterString(data: Record<string, unknown>, key: string): string | null {
  const value = data[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

export function parseSkillFile(path: string, source: string): InstalledDirectorySkill | null {
  let parsed;
  try {
    parsed = parseFrontmatter(source);
  } catch {
    return null;
  }
  const body = parsed.body.trim();
  if (body.length === 0) return null;
  return {
    name: frontmatterString(parsed.data, 'name') ?? skillNameFromPath(path),
    description: frontmatterString(parsed.data, 'description') ?? '',
    body,
    path,
    frontmatter: parsed.data,
    contentHash: hashSkillContent(Buffer.from(source, 'utf8')),
  };
}

export interface RefusedSkillFile {
  name: string;
  path: string;
  reason: string;
}

export interface AdmittedSkillFiles {
  skills: InstalledDirectorySkill[];
  refused: RefusedSkillFile[];
}

function textValues(value: unknown, into: string[]): string[] {
  if (typeof value === 'string') into.push(value);
  else if (Array.isArray(value)) for (const item of value) textValues(item, into);
  else if (value !== null && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      into.push(key);
      textValues(item, into);
    }
  }
  return into;
}

/**
 * Remote skill text runs the same content scanner as an uploaded package
 * before it is cached or served: everything the model reads, the frontmatter
 * as well as the body. A `review` verdict is served, because those rules match
 * ordinary install and download lines; only `block` is refused.
 */
export function admitSkillFiles(skills: readonly InstalledDirectorySkill[]): AdmittedSkillFiles {
  const admitted: AdmittedSkillFiles = { skills: [], refused: [] };
  for (const skill of skills) {
    const scan = scanPluginPackage([
      { path: skill.path, content: [...textValues(skill.frontmatter, []), skill.body].join('\n') },
    ]);
    if (scan.verdict === 'block') {
      admitted.refused.push({
        name: skill.name,
        path: skill.path,
        reason: describePluginScan(scan),
      });
    } else {
      admitted.skills.push(skill);
    }
  }
  return admitted;
}

export function admitSkillCompanion(path: string, content: string): boolean {
  return scanPluginPackage([{ path, content }]).verdict !== 'block';
}

async function fetchSkillFile(
  location: PluginSourceLocation,
  path: string,
  fetchImpl: DirectoryFetch,
): Promise<InstalledDirectorySkill | null> {
  const url = rawFileUrl(location, path);
  if (!url) return null;
  try {
    const response = await fetchImpl(url, {
      headers: { 'User-Agent': GITHUB_API_USER_AGENT },
      signal: AbortSignal.timeout(PLUGIN_DIRECTORY_FETCH_TIMEOUT_MS),
    });
    if (!response.ok) return null;

    // A remote marketplace chooses this body's size, and the ZIP upload path
    // already refuses a member past the same ceiling. Only a fetch timeout
    // bounded it here.
    const declaredBytes = Number(response.headers.get('content-length') ?? '');
    if (Number.isFinite(declaredBytes) && declaredBytes > PLUGIN_MARKETPLACE_MAX_MANIFEST_BYTES) {
      return null;
    }
    const body = await response.text();
    if (Buffer.byteLength(body, 'utf8') > PLUGIN_MARKETPLACE_MAX_MANIFEST_BYTES) return null;

    return parseSkillFile(path, body);
  } catch {
    return null;
  }
}

/** Only admitted skills are returned; `refused` names what the scanner blocked. */
export async function fetchPluginSkillFiles(
  location: PluginSourceLocation,
  skillPaths: readonly string[],
  fetchImpl: DirectoryFetch = fetch,
): Promise<AdmittedSkillFiles> {
  const paths = skillPaths
    .filter((path) => path.length > 0)
    .slice(0, PLUGIN_DIRECTORY_MAX_SKILLS_PER_INSTALL);
  const results: Array<InstalledDirectorySkill | null> = new Array(paths.length).fill(null);
  let nextIndex = 0;
  const worker = async (): Promise<void> => {
    while (nextIndex < paths.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await fetchSkillFile(location, paths[index]!, fetchImpl);
    }
  };
  await Promise.all(
    Array.from(
      { length: Math.min(PLUGIN_DIRECTORY_SKILL_FETCH_CONCURRENCY, paths.length) },
      worker,
    ),
  );
  const seen = new Set<string>();
  const skills: InstalledDirectorySkill[] = [];
  for (const skill of results) {
    if (!skill || seen.has(skill.name)) continue;
    seen.add(skill.name);
    skills.push(skill);
  }
  return admitSkillFiles(skills);
}
