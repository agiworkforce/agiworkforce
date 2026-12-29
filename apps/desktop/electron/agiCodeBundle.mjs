import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  readlinkSync,
  renameSync,
  rmSync,
} from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

/**
 * AGI Code is built in its own private project, so its server reaches a build of this app as an
 * archive in a folder outside the repository. A build that is given none carries no AGI Code, and
 * then the app does not offer it.
 */
export const AGI_CODE_ARCHIVE_ENV = 'AGI_CODE_ARCHIVE_DIR';
export const AGI_CODE_FOLDER = 'agi-code';
const PROGRAM = 'agi-code-server';
/** The name the archive gives the program, after the project AGI Code is built from. */
const ARCHIVED_PROGRAM = 't3';
const NOTICES = 'client/third-party-licenses.json';
/** Names the commit an archive was built from. */
const SOURCE = 'source.json';
const EXPECTED = path.join(path.dirname(fileURLToPath(import.meta.url)), 'agiCodeSource.json');
const RULE = '-'.repeat(80);

const MACH_O_STARTS = new Set(['feedface', 'feedfacf', 'cefaedfe', 'cffaedfe', 'cafebabe']);

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...options });
  if (result.error || result.status !== 0) {
    throw new Error(
      `${path.basename(command)} ${args.join(' ')} failed: ${result.stderr?.trim() || result.error?.message || `exit ${result.status}`}`,
      { cause: result.error },
    );
  }
  return result.stdout;
}

export function agiCodeArchive(folder, arch) {
  const name = new RegExp(`^${ARCHIVED_PROGRAM}-.+-darwin-${arch}\\.tar\\.gz$`);
  const found = readdirSync(folder).filter((file) => name.test(file));
  if (found.length !== 1) {
    throw new Error(
      `${AGI_CODE_ARCHIVE_ENV} must hold one AGI Code archive for darwin ${arch}, and ${folder} holds ${found.length}.`,
    );
  }
  return path.join(folder, found[0]);
}

const commitIn = (file) => JSON.parse(readFileSync(file, 'utf8')).commit;

export const expectedAgiCode = () => commitIn(EXPECTED);

/** Unpacks the server for one architecture into the staging folder. False when the build is given none. */
export function stageAgiCode(arch, staging, env = process.env, expected = expectedAgiCode()) {
  const staged = path.join(staging, AGI_CODE_FOLDER);
  const unpacked = path.join(staging, `${AGI_CODE_FOLDER}-unpacked`);
  for (const earlier of [staged, unpacked]) rmSync(earlier, { recursive: true, force: true });
  const folder = env[AGI_CODE_ARCHIVE_ENV]?.trim();
  if (!folder) return false;
  const archive = agiCodeArchive(folder, arch);
  mkdirSync(unpacked, { recursive: true });
  run('tar', ['-xzf', archive, '-C', unpacked]);
  const [content, ...others] = readdirSync(unpacked);
  if (!content || others.length > 0) throw new Error(`${archive} is not one folder.`);
  const named = path.join(unpacked, content, SOURCE);
  const commit = existsSync(named) ? commitIn(named) : 'no commit';
  if (commit !== expected) {
    throw new Error(
      `${archive} holds AGI Code ${commit}, and this app is tested with ${expected} (agiCodeSource.json).`,
    );
  }
  renameSync(path.join(unpacked, content), staged);
  rmSync(unpacked, { recursive: true });
  renameSync(path.join(staged, ARCHIVED_PROGRAM), path.join(staged, PROGRAM));
  return true;
}

/** What AGI Code is built from, as text for the file this app shows under its open-source notices. */
export function agiCodeNotices(staging) {
  const file = path.join(staging, AGI_CODE_FOLDER, NOTICES);
  const { entries } = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(entries) || entries.length === 0) throw new Error(`${file} lists nothing.`);
  const sections = entries.map(({ name, version, license, sourceUrl, noticeText }) =>
    [
      RULE,
      `${[name, version].filter(Boolean).join(' ')}\nLicense: ${license}\nSource: ${sourceUrl}`,
      String(noticeText).trim(),
    ].join('\n\n'),
  );
  return [
    'AGI Code open-source notices',
    'The AGI Code window of this app includes the open-source work below. Each keeps its own copyright and license.',
    ...sections,
  ]
    .join('\n\n')
    .concat('\n');
}

function filesIn(root, folder = '') {
  return readdirSync(path.join(root, folder), { withFileTypes: true }).flatMap((entry) => {
    const name = path.join(folder, entry.name);
    return entry.isDirectory() ? filesIn(root, name) : [name];
  });
}

function describe(file) {
  const stats = lstatSync(file);
  if (stats.isSymbolicLink()) return `link to ${readlinkSync(file)}`;
  const content = createHash('sha256').update(readFileSync(file)).digest('hex');
  return `${content}${stats.mode & 0o111 ? ', runs' : ''}`;
}

function isMachO(file) {
  if (!lstatSync(file).isFile()) return false;
  const start = Buffer.alloc(4);
  const handle = openSync(file, 'r');
  try {
    readSync(handle, start, 0, 4, 0);
  } finally {
    closeSync(handle);
  }
  return MACH_O_STARTS.has(start.toString('hex'));
}

/**
 * Compares the packed server with the staged one, because the packer leaves files out without a
 * word, and a server that lacks one ends only when a person opens it.
 */
export function verifyAgiCode({ staging, resources, runs, signed }) {
  const staged = path.join(staging, AGI_CODE_FOLDER);
  const packed = path.join(resources, AGI_CODE_FOLDER);
  if (!existsSync(staged)) {
    if (existsSync(packed)) throw new Error('The app carries an AGI Code that was not staged.');
    return false;
  }
  const files = filesIn(staged);
  const wrong = files.filter((file) => {
    const copy = path.join(packed, file);
    return (
      lstatSync(copy, { throwIfNoEntry: false }) === undefined ||
      describe(copy) !== describe(path.join(staged, file))
    );
  });
  if (wrong.length > 0) {
    throw new Error(
      `The packed AGI Code lacks or changed ${wrong.length} of ${files.length} files, first ${wrong[0]}.`,
    );
  }
  if (signed) {
    for (const file of files.map((name) => path.join(packed, name)).filter(isMachO)) {
      run('/usr/bin/codesign', ['--verify', '--strict', file]);
    }
  }
  if (runs) run(path.join(packed, PROGRAM), ['--help'], { timeout: 60_000 });
  return true;
}
