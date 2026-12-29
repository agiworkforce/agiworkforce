import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  AGI_CODE_ARCHIVE_ENV,
  agiCodeArchive,
  agiCodeNotices,
  expectedAgiCode,
  stageAgiCode,
  verifyAgiCode,
} from '../agiCodeBundle.mjs';

let root: string;
let archives: string;
let staging: string;
let resources: string;

const COMMIT = '1f'.repeat(20);

const LICENSES = {
  schemaVersion: 1,
  entries: [
    {
      name: 'T3 Code',
      license: 'MIT',
      sourceUrl: 'https://github.com/pingdotgg/t3code',
      noticeText: 'Copyright (c) 2026 T3 Tools Inc.\n',
    },
    {
      name: 'undici',
      version: '8.12.4',
      license: 'MIT',
      sourceUrl: 'https://undici.nodejs.org',
      noticeText: 'Copyright (c) Matteo Collina',
    },
  ],
};

function writeArchive(arch: string, program = '#!/bin/sh\nexit 0\n', commit = COMMIT): void {
  const name = `t3-0.1.0-darwin-${arch}`;
  const content = path.join(root, 'made', name);
  rmSync(content, { recursive: true, force: true });
  mkdirSync(path.join(content, 'client'), { recursive: true });
  mkdirSync(path.join(content, 'node_modules', 'undici'), { recursive: true });
  writeFileSync(path.join(content, 't3'), program);
  chmodSync(path.join(content, 't3'), 0o755);
  writeFileSync(path.join(content, 'source.json'), JSON.stringify({ commit }));
  writeFileSync(
    path.join(content, 'client', 'third-party-licenses.json'),
    JSON.stringify(LICENSES),
  );
  writeFileSync(path.join(content, 'node_modules', 'undici', 'index.js'), 'module.exports = {};');
  symlinkSync('index.js', path.join(content, 'node_modules', 'undici', 'link.js'));
  const packed = spawnSync('tar', [
    '-czf',
    path.join(archives, `${name}.tar.gz`),
    '-C',
    path.join(root, 'made'),
    name,
  ]);
  expect(packed.status).toBe(0);
}

const stage = (arch = 'arm64'): boolean =>
  stageAgiCode(arch, staging, { [AGI_CODE_ARCHIVE_ENV]: archives }, COMMIT);

function pack(): void {
  cpSync(path.join(staging, 'agi-code'), path.join(resources, 'agi-code'), {
    recursive: true,
    verbatimSymlinks: true,
  });
}

const verify = (runs = false): boolean =>
  verifyAgiCode({ staging, resources, runs, signed: false });

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'agi-code-bundle-'));
  archives = path.join(root, 'archives');
  staging = path.join(root, 'staging');
  resources = path.join(root, 'resources');
  for (const folder of [archives, staging, resources]) mkdirSync(folder);
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('the AGI Code a build of the app carries', () => {
  it('is left out when the build is given none, and so is one of an earlier build', () => {
    writeArchive('arm64');
    expect(stage()).toBe(true);
    expect(stageAgiCode('arm64', staging, {})).toBe(false);
    expect(existsSync(path.join(staging, 'agi-code'))).toBe(false);
    expect(verify()).toBe(false);
  });

  it('is the archive for the architecture, with the program under the name the app looks for', () => {
    writeArchive('arm64');
    writeArchive('x64');
    expect(agiCodeArchive(archives, 'x64')).toContain('darwin-x64');
    expect(stage()).toBe(true);
    expect(existsSync(path.join(staging, 'agi-code', 'agi-code-server'))).toBe(true);
    expect(existsSync(path.join(staging, 'agi-code', 't3'))).toBe(false);
  });

  it('ends the build when the archive is missing or not the only one', () => {
    writeArchive('x64');
    expect(() => stage()).toThrow('holds 0');
    writeFileSync(path.join(archives, 't3-0.2.0-darwin-x64.tar.gz'), '');
    expect(() => stage('x64')).toThrow('holds 2');
  });

  it.each(['0a'.repeat(20), `${COMMIT}-changed`])(
    'ends the build when the archive is not the AGI Code the app is tested with (%s)',
    (commit) => {
      writeArchive('arm64', undefined, commit);
      expect(() => stage()).toThrow(`holds AGI Code ${commit}`);
      expect(existsSync(path.join(staging, 'agi-code'))).toBe(false);
    },
  );

  it('is named in this repository by a full commit', () => {
    expect(expectedAgiCode()).toMatch(/^[0-9a-f]{40}$/);
  });

  it('brings its notices, the one of T3 Code included', () => {
    writeArchive('arm64');
    stage();
    const text = agiCodeNotices(staging);
    expect(text).toContain('T3 Code\nLicense: MIT\nSource: https://github.com/pingdotgg/t3code');
    expect(text).toContain('Copyright (c) 2026 T3 Tools Inc.');
    expect(text).toContain('undici 8.12.4');
  });
});

describe('the check of the packed AGI Code', () => {
  beforeEach(() => {
    writeArchive('arm64');
    stage();
    pack();
  });

  it('passes a full copy whose program starts', () => {
    expect(verify(true)).toBe(true);
  });

  it('refuses one without its node_modules, which the packer leaves out without a word', () => {
    rmSync(path.join(resources, 'agi-code', 'node_modules'), { recursive: true });
    expect(() => verify()).toThrow('lacks or changed 2 of 5 files');
  });

  it('refuses one with another content of the same size', () => {
    const file = path.join(resources, 'agi-code', 'node_modules', 'undici', 'index.js');
    writeFileSync(file, 'module.exports = [];');
    expect(() => verify()).toThrow('index.js');
  });

  it('refuses one whose program lost the right to run', () => {
    chmodSync(path.join(resources, 'agi-code', 'agi-code-server'), 0o644);
    expect(() => verify()).toThrow('agi-code-server');
  });

  it('refuses one whose program does not start', () => {
    writeArchive('arm64', '#!/bin/sh\necho "Cannot find module undici" >&2\nexit 1\n');
    stage();
    rmSync(path.join(resources, 'agi-code'), { recursive: true });
    pack();
    expect(() => verify(true)).toThrow('Cannot find module undici');
  });

  it('refuses an AGI Code that this build did not stage', () => {
    stageAgiCode('arm64', staging, {});
    expect(() => verify()).toThrow('was not staged');
  });
});
