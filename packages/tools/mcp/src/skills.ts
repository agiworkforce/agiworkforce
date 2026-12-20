import type { Client, RequestOptions } from '@modelcontextprotocol/client';

// Skills over MCP (extension `io.modelcontextprotocol/skills`, beta,
// specification revision 2026-07-28). A server that declares the extension
// serves skills/list and skills/get; every file of a skill is a resource read
// with resources/read, and each file the server lists carries a sha256 digest
// and a size the host verifies before it uses the bytes.

export const MCP_SKILLS_EXTENSION_ID = 'io.modelcontextprotocol/skills';

/** The most skills one server contributes to a catalog. */
export const MCP_SKILLS_CATALOG_LIMIT = 64;
/** The most skills/list pages read for one catalog. */
const MCP_SKILLS_PAGE_LIMIT = 4;
const SKILL_TEXT_MAX_CHARS = 1_024;
const SKILL_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SKILL_NAME_MAX_LENGTH = 64;
const DIGEST_PATTERN = /^sha256:[0-9a-f]{64}$/;

export interface McpSkillResource {
  uri: string;
  digest: string;
  size: number;
}

export interface McpSkill {
  /** URI of the skill's SKILL.md. */
  uri: string;
  name: string;
  description: string;
  /** The frontmatter as the server sent it; never read as a grant of anything. */
  frontmatter: Record<string, unknown>;
  /** Every file with its digest, or `dynamic` when the server cannot pin them. */
  resources: readonly McpSkillResource[] | 'dynamic';
}

export interface McpSkillOperations {
  get(uri: string, options?: { signal?: AbortSignal }): Promise<McpSkill>;
}

export function serverSupportsSkills(capabilities: Record<string, unknown>): boolean {
  const extensions = capabilities['extensions'];
  if (!extensions || typeof extensions !== 'object' || Array.isArray(extensions)) return false;
  const declared = (extensions as Record<string, unknown>)[MCP_SKILLS_EXTENSION_ID];
  // The extension rides on resources: a server declaring it must declare both.
  return (
    !!declared &&
    typeof declared === 'object' &&
    Object.prototype.hasOwnProperty.call(capabilities, 'resources')
  );
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * The most files one skill entry may list. An entry over it is left out: each
 * listed file is a choice the model can make among the server's own entries,
 * and the host keeps that choice small.
 */
export const MCP_SKILL_MAX_RESOURCES = 32;

function readResources(value: unknown): readonly McpSkillResource[] | 'dynamic' | null {
  if (value === 'dynamic') return 'dynamic';
  if (!Array.isArray(value) || value.length > MCP_SKILL_MAX_RESOURCES) return null;
  const resources: McpSkillResource[] = [];
  for (const item of value) {
    const entry = record(item);
    if (!entry) return null;
    const { uri, digest, size } = entry;
    if (
      typeof uri !== 'string' ||
      typeof digest !== 'string' ||
      !DIGEST_PATTERN.test(digest) ||
      typeof size !== 'number' ||
      !Number.isSafeInteger(size) ||
      size < 0
    ) {
      return null;
    }
    resources.push({ uri, digest, size });
  }
  return resources;
}

/**
 * One Skill entry, or null when it breaks the specification: no SKILL.md URI,
 * a missing name or description, a name the Agent Skills format refuses, a URI
 * whose skill path does not end in that name, or a malformed resource list.
 */
export function parseMcpSkill(value: unknown): McpSkill | null {
  const entry = record(value);
  if (!entry || typeof entry['uri'] !== 'string') return null;
  const frontmatter = record(entry['frontmatter']);
  if (!frontmatter) return null;
  const name = frontmatter['name'];
  const description = frontmatter['description'];
  if (
    typeof name !== 'string' ||
    name.length > SKILL_NAME_MAX_LENGTH ||
    !SKILL_NAME_PATTERN.test(name)
  ) {
    return null;
  }
  if (typeof description !== 'string' || description.trim().length === 0) return null;
  const uri = entry['uri'];
  const segments = uri.split('/');
  if (segments.at(-1) !== 'SKILL.md' || segments.at(-2) !== name) return null;
  const resources = readResources(entry['resources']);
  if (resources === null) return null;
  return {
    uri,
    name,
    description: description.slice(0, SKILL_TEXT_MAX_CHARS),
    frontmatter,
    resources,
  };
}

// The SDK validates a custom method's result with any Standard Schema; these
// check only the envelope and leave each entry to parseMcpSkill.
function envelopeSchema<T>(check: (value: unknown) => T | null) {
  return {
    '~standard': {
      version: 1 as const,
      vendor: 'agiworkforce',
      types: undefined as unknown as { input: unknown; output: T },
      validate: (value: unknown) => {
        const parsed = check(value);
        return parsed === null
          ? { issues: [{ message: 'The server sent a malformed skills result.' }] }
          : { value: parsed };
      },
    },
  };
}

const ListSkillsEnvelope = envelopeSchema((value) => {
  const result = record(value);
  if (!result || !Array.isArray(result['skills'])) return null;
  return {
    skills: result['skills'] as unknown[],
    ...(typeof result['nextCursor'] === 'string' ? { nextCursor: result['nextCursor'] } : {}),
  };
});

const GetSkillEnvelope = envelopeSchema((value) => {
  const result = record(value);
  if (!result) return null;
  // The draft names neither shape outright: take the entry under `skill`, or
  // the result itself when it is the entry.
  return parseMcpSkill(result['skill'] ?? result);
});

/** Every skill the server lists, up to the catalog limit; malformed entries are left out. */
export async function listMcpSkills(
  client: Client,
  options?: RequestOptions,
): Promise<{ skills: McpSkill[]; truncated: boolean; rejected: number }> {
  const skills: McpSkill[] = [];
  let rejected = 0;
  let cursor: string | undefined;
  for (let page = 0; page < MCP_SKILLS_PAGE_LIMIT; page += 1) {
    const result = await client.request(
      { method: 'skills/list', params: cursor ? { cursor } : {} },
      ListSkillsEnvelope,
      options,
    );
    for (const item of result.skills) {
      const skill = parseMcpSkill(item);
      if (!skill) {
        rejected += 1;
        continue;
      }
      if (skills.length >= MCP_SKILLS_CATALOG_LIMIT) return { skills, truncated: true, rejected };
      skills.push(skill);
    }
    cursor = result.nextCursor;
    if (!cursor) return { skills, truncated: false, rejected };
  }
  return { skills, truncated: cursor !== undefined, rejected };
}

/** The server's current entry for one skill; a listing may be partial, so this is authoritative. */
export async function getMcpSkill(
  client: Client,
  uri: string,
  options?: RequestOptions,
): Promise<McpSkill> {
  return client.request({ method: 'skills/get', params: { uri } }, GetSkillEnvelope, options);
}

/** `sha256:<hex>` of the bytes, the digest form the extension uses. */
export async function mcpSkillDigest(bytes: Uint8Array): Promise<string> {
  const view = new Uint8Array(bytes.byteLength);
  view.set(bytes);
  const hash = await crypto.subtle.digest('SHA-256', view);
  return `sha256:${Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

/** Whether these bytes are the file the held entry names; unverified bytes are never used. */
export async function verifyMcpSkillFile(
  resource: McpSkillResource,
  bytes: Uint8Array,
): Promise<boolean> {
  return bytes.byteLength === resource.size && (await mcpSkillDigest(bytes)) === resource.digest;
}
