import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import console from 'node:console';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { Arch } from 'electron-builder';
import { AGI_CODE_ARCHIVE_ENV, agiCodeNotices, stageAgiCode } from './agiCodeBundle.mjs';
import { NOTICES_FILE_NAME } from './openSourceNotices.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(__dirname, '..', '..', '..');

const ELECTRON_MINIMUM_MACOS = '13.0';

const TARGETS = {
  darwin: {
    arm64: { rust: 'aarch64-apple-darwin', swift: `arm64-apple-macos${ELECTRON_MINIMUM_MACOS}` },
    x64: { rust: 'x86_64-apple-darwin', swift: `x86_64-apple-macos${ELECTRON_MINIMUM_MACOS}` },
  },
};

function run(command, args) {
  const result = spawnSync(command, args, { cwd: repoRoot, stdio: 'inherit' });
  if (result.error || result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed`, { cause: result.error });
  }
}

/**
 * Where the CLI build goes: a `CARGO_TARGET_DIR` set for the release (a shared
 * cache on a build machine), resolved from the repository root where cargo
 * runs, else the repository's own `target`. The build passes it to cargo as
 * `--target-dir`, so cargo config cannot send the binary anywhere else.
 */
export function cargoTargetDir(env = process.env, root = repoRoot) {
  const configured = env.CARGO_TARGET_DIR?.trim();
  return configured ? path.resolve(root, configured) : path.join(root, 'target');
}

export function cliBuildArgs(target, targetDir) {
  return [
    'build',
    '--release',
    '--locked',
    '-p',
    'agiworkforce-cli',
    '--bin',
    'agi',
    '--target',
    target,
    '--target-dir',
    targetDir,
  ];
}

function bundleCli(target, staging) {
  run('rustup', ['toolchain', 'install']);
  run('rustup', ['target', 'add', target]);
  const targetDir = cargoTargetDir();
  run('cargo', cliBuildArgs(target, targetDir));
  const staged = path.join(staging, 'agi');
  copyFileSync(path.join(targetDir, target, 'release', 'agi'), staged);
  chmodSync(staged, 0o755);
}

const SWIFT_HELPERS = ['agi-input', 'agi-quick-write'];

function bundleSwiftHelpers(target, staging) {
  for (const name of SWIFT_HELPERS) {
    run('swiftc', [
      '-O',
      '-target',
      target,
      path.join(__dirname, 'native', 'macos', `${name}.swift`),
      '-o',
      path.join(staging, name),
    ]);
  }
}

/** One file for the whole app, since that is the one its menu opens. */
function bundleNotices(staging, carriesAgiCode) {
  const own = readFileSync(path.join(__dirname, 'dist', NOTICES_FILE_NAME), 'utf8').trimEnd();
  const parts = carriesAgiCode ? [own, agiCodeNotices(staging)] : [`${own}\n`];
  writeFileSync(path.join(staging, NOTICES_FILE_NAME), parts.join('\n\n\n'), 'utf8');
}

export default async function bundleBinaries(context) {
  const arch = Arch[context.arch];
  const target = TARGETS[context.electronPlatformName]?.[arch];
  if (!target) {
    throw new Error(`No bundled binaries are defined for ${context.electronPlatformName} ${arch}.`);
  }
  const staging = path.join(__dirname, 'dist', 'bin', arch);
  mkdirSync(staging, { recursive: true });
  bundleCli(target.rust, staging);
  bundleSwiftHelpers(target.swift, staging);
  const carriesAgiCode = stageAgiCode(arch, staging);
  if (!carriesAgiCode) {
    console.log(`  this build carries no AGI Code, because ${AGI_CODE_ARCHIVE_ENV} is not set`);
  }
  bundleNotices(staging, carriesAgiCode);
}
