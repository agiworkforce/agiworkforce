#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import console from 'node:console';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

// AGI Code's source stays private (docs/decisions/2026-12-24-agi-code-redesign-and-own-plans.md).
// This repository holds only the shell's side of it, in apps/desktop/electron/agiCode. The source
// could arrive as files, as an archive or packaged program, or as a link to its repository; each of
// the three fails here.
const SOURCE_MARKERS = ['@t3tools/', 'oxlint-plugin-t3code'];
const SOURCE_PATHS = [
  /(?:^|\/)oxlint-plugin-t3code\//,
  /(?:^|\/)(?:agi-code|t3code|t3-code)\/(?:apps|packages|package\.json|pnpm-workspace\.yaml)(?:\/|$)/,
  /(?:^|\/)agi-code-server(?:\.exe)?$/,
];
const ARCHIVE_NAME =
  /\.(?:zip|tar|tgz|tbz2?|txz|gz|bz2|xz|zst|br|7z|rar|bundle|asar|dmg|pkg|msi|exe|deb|rpm|appimage)$/i;
/** Formats that are a zip inside and hold documents or a build tool, not a source tree. */
const ZIP_BASED = /\.(?:docx|xlsx|pptx|odt|epub|jar|vsix)$/i;
const ARCHIVE_STARTS = [
  [0x50, 0x4b, 0x03, 0x04],
  [0x1f, 0x8b],
  [0xfd, 0x37, 0x7a, 0x58, 0x5a],
  [0x28, 0xb5, 0x2f, 0xfd],
  [0x37, 0x7a, 0xbc, 0xaf],
  [0x42, 0x5a, 0x68],
  [...'# v2 git bundle'].map((letter) => letter.charCodeAt(0)),
  [...'# v3 git bundle'].map((letter) => letter.charCodeAt(0)),
];
const LONGEST_START = Math.max(...ARCHIVE_STARTS.map((start) => start.length));
const OWN_FILES = new Set([
  'scripts/check-agi-code-private.mjs',
  'scripts/check-agi-code-private.test.mjs',
]);

export function isArchive(file, start) {
  if (ARCHIVE_NAME.test(file)) return true;
  if (ZIP_BASED.test(file)) return false;
  return ARCHIVE_STARTS.some((bytes) => bytes.every((byte, index) => start[index] === byte));
}

export function isSourcePath(file) {
  return SOURCE_PATHS.some((pattern) => pattern.test(file));
}

function git(root, args) {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  } catch (error) {
    // `git grep` answers 1 when nothing matches.
    if (args[0] === 'grep' && error.status === 1) return '';
    throw error;
  }
}

const lines = (text) => text.split('\0').filter(Boolean);

function startOf(file) {
  const start = new Uint8Array(LONGEST_START);
  let handle;
  try {
    handle = fs.openSync(file, 'r');
    fs.readSync(handle, start, 0, LONGEST_START, 0);
  } catch {
    return start;
  } finally {
    if (handle !== undefined) fs.closeSync(handle);
  }
  return start;
}

/** Every file Git tracks or would add, with the reason it may not be here. */
export function findPrivateSource(root) {
  const files = [...new Set(lines(git(root, ['ls-files', '-co', '--exclude-standard', '-z'])))];
  const findings = [];
  for (const file of files) {
    if (OWN_FILES.has(file)) continue;
    if (isSourcePath(file)) findings.push({ file, reason: "is part of AGI Code's source" });
    else if (isArchive(file, startOf(path.join(root, file))))
      findings.push({ file, reason: 'is an archive or a packaged program' });
  }
  const marked = lines(
    git(root, [
      'grep',
      '--untracked',
      '-l',
      '-z',
      '-I',
      '-F',
      ...SOURCE_MARKERS.flatMap((marker) => ['-e', marker]),
    ]),
  );
  for (const file of marked)
    if (!OWN_FILES.has(file))
      findings.push({ file, reason: "names a package of AGI Code's source" });
  for (const entry of lines(git(root, ['ls-files', '-s', '-z'])))
    if (entry.startsWith('160000 '))
      findings.push({ file: entry.split('\t')[1], reason: 'is a link to another repository' });
  return { files: files.length, findings };
}

function main() {
  const { files, findings } = findPrivateSource(process.cwd());
  if (files === 0) throw new Error('Git listed no files, so nothing was checked.');
  if (findings.length === 0) {
    console.log(`AGI Code privacy check passed: ${files} files, none of its source among them.`);
    return;
  }
  console.error("AGI Code privacy check failed: AGI Code's source stays out of this repository.");
  for (const { file, reason } of findings.slice(0, 50)) console.error(`- ${file} ${reason}`);
  if (findings.length > 50) console.error(`- ...and ${findings.length - 50} more.`);
  console.error(
    'Remove it from Git. The packaged program goes into the installer on the build machine only.',
  );
  process.exit(1);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
