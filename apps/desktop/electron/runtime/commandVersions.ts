import { randomUUID } from 'node:crypto';
import { constants, promises as fs, type BigIntStats } from 'node:fs';
import path from 'node:path';
import { parseCommandLine } from '@agiworkforce/local-runtime-contract';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { previousVersionName, type PreviousVersionKeeper } from './filesystemService';

const MAX_FILES = 300;
const MAX_BYTES = 256 * 1_048_576;
const COMPARE_LIMIT = 1_048_576;
const FORGOTTEN_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
const NOTE = 'files.json';
const COPIES = 'files';
/** Git and the package manager bring these back, and they are too large to copy for each command. */
const LEFT_OUT = new Set(['.git', 'node_modules']);
const BETWEEN_NAMES = /[\s;|&<>()"'`=,]+/;
const PATTERN = /[*?[{]/;

/** What the question about a command says of the files it may change. */
export interface NamedFiles {
  /** The files the command names, and those in the folders it names. */
  files: string[];
  /** Some of what it names is not among them, because it is too large or left out. */
  partly: boolean;
}

interface KeptFile {
  absolute: string;
  relative: string;
  /** The name in the command that led to it. */
  named: string;
  dev: string;
  ino: string;
  size: string;
  mtimeNs: string;
}

interface KeptNote {
  names: string[];
  files: KeptFile[];
}

export interface NamedByCommand extends NamedFiles {
  root: string;
  names: string[];
  namedBy: Map<string, string>;
}

export const NOTHING_NAMED: NamedFiles = { files: [], partly: false };

let store: string | null = null;
let trash: PreviousVersionKeeper | null = null;

export async function configureCommandVersions(
  options: { folder: string; trash: PreviousVersionKeeper } | null,
): Promise<void> {
  trash = options?.trash ?? null;
  store = null;
  if (options === null) return;
  // Read before a command can add to it: what is there now is of an app that ended too soon.
  const leftBehind = await fs.readdir(options.folder).catch(() => []);
  store = options.folder;
  for (const left of leftBehind) {
    const folder = path.join(options.folder, left);
    await settleCommandVersions(folder);
    const stat = await fs.lstat(folder).catch(() => null);
    if (stat && Date.now() - stat.mtimeMs > FORGOTTEN_AFTER_MS) await remove(folder);
  }
}

function remove(folder: string): Promise<void> {
  return fs.rm(folder, { recursive: true, force: true }).catch(() => undefined);
}

function isInside(child: string, parent: string): boolean {
  const relative = path.relative(parent, child);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

async function canRead(file: string): Promise<boolean> {
  return fs.access(file, constants.R_OK).then(
    () => true,
    () => false,
  );
}

/** A pattern names what it matches, which is somewhere below the folder it starts in. */
function withoutPattern(word: string): string {
  const pattern = word.search(PATTERN);
  return pattern === -1 ? word : word.slice(0, word.lastIndexOf('/', pattern) + 1) || '.';
}

/** Every regular file below a folder, or null as soon as there are more than may be kept. */
async function filesBelow(
  folder: string,
  room: { files: number; bytes: number },
): Promise<{ files: string[]; bytes: number; leftOut: boolean } | null> {
  const files: string[] = [];
  let bytes = 0;
  let leftOut = false;
  const waiting = [folder];
  for (let next = waiting.pop(); next !== undefined; next = waiting.pop()) {
    let entries;
    try {
      entries = await fs.readdir(next, { withFileTypes: true });
    } catch {
      leftOut = true;
      continue;
    }
    for (const entry of entries) {
      const absolute = path.join(next, entry.name);
      if (entry.isDirectory()) {
        if (LEFT_OUT.has(entry.name)) leftOut = true;
        else waiting.push(absolute);
        if (waiting.length > room.files) return null;
        continue;
      }
      if (!entry.isFile()) continue;
      const stat = await fs.lstat(absolute).catch(() => null);
      if (!stat) continue;
      if (!(await canRead(absolute))) {
        leftOut = true;
        continue;
      }
      files.push(absolute);
      bytes += stat.size;
      if (files.length > room.files || bytes > room.bytes) return null;
    }
  }
  return { files, bytes, leftOut };
}

/**
 * The files of the approved folder a command names in its arguments, a script handed to a shell
 * included. A program may change others, and nothing here can know which before it runs.
 */
export async function filesNamedByCommand(
  args: readonly string[],
  cwd: string,
  rootPath: string,
): Promise<NamedByCommand | null> {
  if (store === null || trash === null) return null;
  const root = await fs.realpath(rootPath);
  const words = new Set(
    args.flatMap((arg) => [arg, ...(parseCommandLine(arg) ?? []), ...arg.split(BETWEEN_NAMES)]),
  );
  words.delete('');
  const names = [...words]
    .filter((word) => !word.includes('\0'))
    .map((word) => path.resolve(cwd, withoutPattern(word)))
    .filter((name) => isInside(name, rootPath) || isInside(name, root));
  const namedBy = new Map<string, string>();
  const folders: string[] = [];
  let partly = false;
  const room = { files: MAX_FILES, bytes: MAX_BYTES };
  for (const name of new Set(names)) {
    const real = await fs.realpath(name).catch(() => null);
    if (real === null || !isInside(real, root) || namedBy.has(real)) continue;
    const stat = await fs.lstat(real).catch(() => null);
    if (stat?.isDirectory()) folders.push(real);
    if (!stat?.isFile()) continue;
    if (room.files === 0 || stat.size > room.bytes || !(await canRead(real))) {
      partly = true;
      continue;
    }
    namedBy.set(real, real);
    room.files -= 1;
    room.bytes -= stat.size;
  }
  for (const folder of new Set(folders)) {
    const below = LEFT_OUT.has(path.basename(folder)) ? null : await filesBelow(folder, room);
    if (below === null || below.leftOut) partly = true;
    if (below === null) continue;
    for (const file of below.files) {
      if (!namedBy.has(file)) namedBy.set(file, folder);
    }
    room.files -= below.files.length;
    room.bytes -= below.bytes;
  }
  return { root, names, namedBy, files: [...namedBy.keys()], partly };
}

/** Copies what a command names just before it starts. The answer is where, for `settleCommandVersions`. */
export async function keepBeforeCommand(named: NamedByCommand | null): Promise<string | null> {
  if (store === null || named === null || named.files.length === 0) return null;
  const folder = path.join(store, randomUUID());
  const note: KeptNote = { names: named.names, files: [] };
  try {
    await fs.mkdir(path.join(folder, COPIES), { recursive: true, mode: 0o700 });
    for (const absolute of named.files) {
      const stat = await fs.lstat(absolute, { bigint: true }).catch(() => null);
      if (!stat?.isFile()) continue;
      const relative = path.relative(named.root, absolute);
      const copy = path.join(folder, COPIES, relative);
      await fs.mkdir(path.dirname(copy), { recursive: true });
      await fs.copyFile(absolute, copy, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
      note.files.push({
        absolute,
        relative,
        named: named.namedBy.get(absolute) ?? absolute,
        dev: String(stat.dev),
        ino: String(stat.ino),
        size: String(stat.size),
        mtimeNs: String(stat.mtimeNs),
      });
    }
    await fs.writeFile(path.join(folder, NOTE), JSON.stringify(note), { mode: 0o600 });
    return folder;
  } catch (error) {
    await remove(folder);
    throw error;
  }
}

function isSameFile(kept: KeptFile, now: BigIntStats | null): boolean {
  return now !== null && String(now.dev) === kept.dev && String(now.ino) === kept.ino;
}

function statOf(file: string): Promise<BigIntStats | null> {
  return fs.lstat(file, { bigint: true }).catch(() => null);
}

/** A file that only got another name is still there, so there is no earlier version of it. */
async function wasMoved(kept: KeptFile, names: readonly string[]): Promise<boolean> {
  const below = path.relative(kept.named, kept.absolute);
  for (const name of names) {
    for (const target of [
      path.join(name, below),
      path.join(name, path.basename(kept.named), below),
    ]) {
      if (isSameFile(kept, await statOf(target))) return true;
    }
  }
  return false;
}

async function isUnchanged(
  kept: KeptFile,
  copy: string,
  names: readonly string[],
): Promise<boolean> {
  const now = await statOf(kept.absolute);
  if (now === null || !now.isFile()) return wasMoved(kept, names);
  if (String(now.size) !== kept.size) return false;
  if (isSameFile(kept, now) && String(now.mtimeNs) === kept.mtimeNs) return true;
  if (now.size > BigInt(COMPARE_LIMIT)) return false;
  const [before, after] = await Promise.all([fs.readFile(copy), fs.readFile(kept.absolute)]);
  return before.equals(after);
}

/**
 * Hands the earlier versions of what a command changed or removed to the system's Trash, several as
 * one folder, and forgets the rest. What the Trash does not take stays for the next start of the app.
 */
export async function settleCommandVersions(folder: string | null): Promise<void> {
  if (folder === null) return;
  const copies = path.join(folder, COPIES);
  try {
    for (const entry of await fs.readdir(folder)) {
      if (entry !== NOTE && entry !== COPIES) await trash?.(path.join(folder, entry));
    }
    const note = JSON.parse(await fs.readFile(path.join(folder, NOTE), 'utf8')) as KeptNote;
    const standing: string[] = [];
    for (const name of note.names) if ((await statOf(name)) !== null) standing.push(name);
    const changed: KeptFile[] = [];
    for (const kept of note.files) {
      const copy = path.join(copies, kept.relative);
      if ((await statOf(copy)) === null) continue;
      if (await isUnchanged(kept, copy, standing)) await fs.rm(copy, { force: true });
      else changed.push(kept);
    }
    if (changed.length > 0) {
      if (trash === null) return;
      const now = new Date();
      const only = changed.length === 1 ? changed[0] : undefined;
      const from = only ? path.join(copies, only.relative) : copies;
      const to = path.join(
        folder,
        previousVersionName(only?.absolute ?? 'Earlier versions', now, 'command'),
      );
      await fs.rename(from, to);
      try {
        await trash(to);
      } catch {
        await fs.rename(to, from);
        return;
      }
    }
  } catch {
    const noted = await statOf(path.join(folder, NOTE));
    if (noted !== null) return;
  }
  await remove(folder);
}

export const EARLIER_VERSIONS_RULE =
  'If they change or remove a file, the earlier version goes to the Trash only when the command names it.';

/** One sentence for the question about a command, true of the command it asks about. */
export function earlierVersionsSentence({ files, partly }: NamedFiles): string {
  if (files.length === 0) {
    return `${PRODUCT_NAMES.desktop} keeps no earlier version of a file this command changes or removes.`;
  }
  const kept =
    'If it changes or removes something it names in this folder, the earlier version goes';
  return `${kept} to the Trash${partly ? ', except .git, node_modules and what is too large to copy' : ''}. No earlier version is kept of anything else it changes.`;
}
