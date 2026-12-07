import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { cargoTargetDir, cliBuildArgs } from '../bundleBinaries.mjs';

const ROOT = '/work/agiworkforce';

describe('cargoTargetDir', () => {
  it('copies from the repository target folder when cargo is not redirected', () => {
    expect(cargoTargetDir({}, ROOT)).toBe(path.join(ROOT, 'target'));
    expect(cargoTargetDir({ CARGO_TARGET_DIR: '  ' }, ROOT)).toBe(path.join(ROOT, 'target'));
  });

  it('copies from the folder cargo actually built into, so a stale binary is never bundled', () => {
    expect(cargoTargetDir({ CARGO_TARGET_DIR: '/cache/target-release' }, ROOT)).toBe(
      '/cache/target-release',
    );
  });

  it('resolves a relative target folder from the repository root, where cargo runs', () => {
    expect(cargoTargetDir({ CARGO_TARGET_DIR: 'build/cargo' }, ROOT)).toBe(
      path.join(ROOT, 'build', 'cargo'),
    );
  });
});

describe('cliBuildArgs', () => {
  it('tells cargo the folder the bundler copies from, so cargo config cannot move the binary', () => {
    const targetDir = cargoTargetDir({ CARGO_TARGET_DIR: '/cache/target-release' }, ROOT);
    const args = cliBuildArgs('aarch64-apple-darwin', targetDir);
    expect(args.slice(args.indexOf('--target-dir'), args.indexOf('--target-dir') + 2)).toEqual([
      '--target-dir',
      '/cache/target-release',
    ]);
    expect(args.slice(args.indexOf('--target'), args.indexOf('--target') + 2)).toEqual([
      '--target',
      'aarch64-apple-darwin',
    ]);
  });
});
