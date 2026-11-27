import type { SkillFileInventoryEntry, SkillWithFileAccess } from '@agiworkforce/skills';

import { logger } from '@/lib/logger';
import { containsSecrets } from '@/lib/security/secrets-audit';
import { SANDBOX_WORKSPACE_ROOT } from './attachment-staging';
import {
  hasSkillPreflight,
  skillPreflightCell,
  skillPreflightNote,
  type SkillPreflightRunner,
} from './skill-preflight';
import type { E2BExecutor } from './types';

export const SKILL_SANDBOX_DIRECTORY = '.skills';
export const MAX_STAGED_SKILL_FILES = 100;
export const MAX_STAGED_SKILL_BYTES = 4 * 1024 * 1024;

const SCRIPT_FILE = /(?:^|\/)scripts\/|\.(?:py|js|mjs|cjs|ts|sh|bash|rb|pl|r)$/i;
const UNSAFE_NAME_CHARACTERS = /[^A-Za-z0-9._-]+/g;
const SECRET_FILE_NAME =
  /(?:^|\/)(?:\.env(?:\..*)?|.*\.(?:pem|key|p12|pfx|jks|keystore|kdbx)|id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?|credentials(?:\.[a-z]+)?|secrets?(?:\.[a-z]+)?|\.npmrc|\.pypirc|\.netrc)$/i;
const READ_ONLY_COMMAND_TIMEOUT_MS = 15_000;

export interface SandboxSeedFile {
  path: string;
  content: string;
  encoding?: 'utf8' | 'base64';
  readOnlyRoot?: string;
}

export type SandboxSeedQueue = (files: readonly SandboxSeedFile[]) => Promise<void>;

export interface SkillFolderStagingOptions {
  codeExecutionOffered: boolean;
  pageRenderingOffered?: boolean;
  queue: SandboxSeedQueue | undefined;
  mayEnterSandbox: boolean;
  runPreflight?: SkillPreflightRunner;
}

type CollectedSkillFolder =
  | { ok: true; directory: string; files: SandboxSeedFile[]; heldBack: string[] }
  | { ok: false; directory: string; reason: 'too_many_files' | 'too_large' };

const SKILL_SCRIPTS_NEED_EXECUTION_NOTE =
  '<skill_sandbox unavailable="true">This skill bundles scripts, but code execution is off for this chat, so they cannot run here. Follow its instructions without running them, and tell the user that turning on code execution lets the skill run its scripts.</skill_sandbox>';

function skillBundlesScripts(files: readonly SkillFileInventoryEntry[]): boolean {
  return files.some((file) => SCRIPT_FILE.test(file.path));
}

export function skillSandboxDirectory(skillName: string): string {
  const safe = skillName.replace(UNSAFE_NAME_CHARACTERS, '-').replace(/^[.-]+/, '') || 'skill';
  return `${SANDBOX_WORKSPACE_ROOT}/${SKILL_SANDBOX_DIRECTORY}/${safe}`;
}

export function safeSkillRelativePath(path: string): boolean {
  if (!path || path.startsWith('/') || path.includes('\0') || path.includes('\\')) return false;
  return path
    .split('/')
    .every((segment) => segment !== '' && segment !== '..' && !segment.startsWith('.'));
}

function quoteShell(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

async function readStagedContent(
  { skill, access }: SkillWithFileAccess,
  path: string,
): Promise<{ content: string; encoding: 'utf8' | 'base64'; text: string | null } | null> {
  if (access.readFileBytes) {
    const outcome = await access.readFileBytes(skill, path);
    if (!outcome.ok) return null;
    const bytes = Buffer.from(outcome.bytes);
    const text = bytes.includes(0) ? null : bytes.toString('utf8');
    return { content: bytes.toString('base64'), encoding: 'base64', text };
  }
  const outcome = await access.readFile(skill, path);
  if (!outcome.ok) return null;
  return { content: outcome.content, encoding: 'utf8', text: outcome.content };
}

export async function collectSkillFolder(
  loaded: SkillWithFileAccess,
  listed: readonly SkillFileInventoryEntry[],
): Promise<CollectedSkillFolder> {
  const directory = skillSandboxDirectory(loaded.skill.name);
  if (listed.length > MAX_STAGED_SKILL_FILES) {
    return { ok: false, directory, reason: 'too_many_files' };
  }
  if (listed.reduce((total, entry) => total + entry.size, 0) > MAX_STAGED_SKILL_BYTES) {
    return { ok: false, directory, reason: 'too_large' };
  }
  const files: SandboxSeedFile[] = [];
  const heldBack: string[] = [];
  let bytes = 0;
  for (const entry of listed) {
    if (!safeSkillRelativePath(entry.path) || SECRET_FILE_NAME.test(entry.path)) {
      heldBack.push(entry.path);
      continue;
    }
    const staged = await readStagedContent(loaded, entry.path);
    if (!staged || (staged.text !== null && containsSecrets(staged.text))) {
      heldBack.push(entry.path);
      continue;
    }
    bytes +=
      staged.encoding === 'base64'
        ? Buffer.byteLength(staged.content, 'base64')
        : Buffer.byteLength(staged.content, 'utf8');
    if (bytes > MAX_STAGED_SKILL_BYTES) return { ok: false, directory, reason: 'too_large' };
    files.push({
      path: `${directory}/${entry.path}`,
      content: staged.content,
      encoding: staged.encoding,
      readOnlyRoot: directory,
    });
  }
  return { ok: true, directory, files, heldBack };
}

const SANDBOX_PATH_OFFERED_NOTE =
  " This turn offers both execute_code and render_pages: take the skill's sandbox path.";

function stagedFolderNote(
  directory: string,
  heldBack: readonly string[],
  pageRenderingOffered: boolean,
): string {
  const offered = pageRenderingOffered ? SANDBOX_PATH_OFFERED_NOTE : '';
  const held =
    heldBack.length > 0
      ? ` These files were not copied because they are not safe to copy or could not be read: ${heldBack.join(', ')}.`
      : '';
  return `<skill_sandbox path="${directory}">This skill's folder is copied read-only into the code sandbox at ${directory} before your next code run in this turn. Run its scripts from there with execute_code (for example python3 ${directory}/scripts/<name>.py), and write your own output files in the working directory, never inside the skill folder. In a later turn, load the skill again before running its scripts.${offered}${held}</skill_sandbox>`;
}

function refusedFolderNote(reason: 'too_many_files' | 'too_large'): string {
  const limit =
    reason === 'too_many_files'
      ? `more than ${MAX_STAGED_SKILL_FILES} files`
      : `more than ${MAX_STAGED_SKILL_BYTES / (1024 * 1024)} MB`;
  return `<skill_sandbox unavailable="true">This skill's folder holds ${limit}, so it was not copied into the code sandbox. Follow its instructions without its bundled files.</skill_sandbox>`;
}

export async function stageSkillFolder(
  loaded: SkillWithFileAccess,
  options: SkillFolderStagingOptions,
): Promise<string | null> {
  const listed = await loaded.access.listFiles(loaded.skill);
  if (!options.mayEnterSandbox || !skillBundlesScripts(listed)) return null;
  if (!options.codeExecutionOffered) return SKILL_SCRIPTS_NEED_EXECUTION_NOTE;
  if (!options.queue) return null;
  const collected = await collectSkillFolder(loaded, listed);
  if (!collected.ok) {
    logger.warn(
      { skill: loaded.skill.name, reason: collected.reason },
      '[e2b] skill folder not copied into the sandbox',
    );
    return refusedFolderNote(collected.reason);
  }
  await options.queue(collected.files);
  const note = stagedFolderNote(
    collected.directory,
    collected.heldBack,
    options.pageRenderingOffered === true,
  );
  if (
    options.pageRenderingOffered !== true ||
    !options.runPreflight ||
    !hasSkillPreflight(loaded, listed)
  ) {
    return note;
  }
  const outcome = await options.runPreflight(skillPreflightCell(collected.directory));
  return `${note}\n${skillPreflightNote(loaded.skill.name, outcome)}`;
}

export async function writeSandboxSeedFiles(
  executor: E2BExecutor,
  files: readonly SandboxSeedFile[],
  logContext: Record<string, unknown> = {},
): Promise<void> {
  const readOnlyRoots = [...new Set(files.flatMap((file) => file.readOnlyRoot ?? []))];
  await setSkillFolderMode(executor, readOnlyRoots, 'replace', logContext);
  const failed: string[] = [];
  for (const file of files) {
    try {
      const result = await executor.writeFile({
        path: file.path,
        content: file.content,
        encoding: file.encoding ?? 'utf8',
      });
      if (!result.ok) failed.push(file.path);
    } catch {
      failed.push(file.path);
    }
  }
  await setSkillFolderMode(executor, readOnlyRoots, 'read-only', logContext);
  if (failed.length > 0) {
    logger.warn(
      { ...logContext, failed, written: files.length - failed.length },
      '[e2b] some skill files could not be copied into the sandbox',
    );
  }
}

async function setSkillFolderMode(
  executor: E2BExecutor,
  roots: readonly string[],
  mode: 'replace' | 'read-only',
  logContext: Record<string, unknown>,
): Promise<void> {
  if (roots.length === 0) return;
  if (!executor.runCommand) {
    logger.warn(logContext, '[e2b] sandbox cannot change file modes; skill folder stays writable');
    return;
  }
  const quoted = roots.map(quoteShell).join(' ');
  const command =
    mode === 'replace'
      ? `for d in ${quoted}; do [ -d "$d" ] && chmod -R u+w "$d" && rm -rf "$d"; done; true`
      : `find ${quoted} -type d -exec chmod 555 {} + && find ${quoted} -type f -exec chmod 444 {} +`;
  try {
    const result = await executor.runCommand({ command, timeoutMs: READ_ONLY_COMMAND_TIMEOUT_MS });
    if (result.exitCode !== 0) {
      logger.warn({ ...logContext, mode }, '[e2b] skill folder mode change failed');
    }
  } catch (error) {
    logger.warn({ ...logContext, mode, error }, '[e2b] skill folder mode change failed');
  }
}
