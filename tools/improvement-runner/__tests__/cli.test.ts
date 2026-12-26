import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

import { closeWorlds, createWorld, GITHUB_TOKEN, REPOSITORY, RUNNER_TOKEN, task } from './world.ts';
import type { World } from './world.ts';

const MAIN = fileURLToPath(new URL('../src/main.ts', import.meta.url));

afterEach(closeWorlds);

/** The program as an operator starts it: Node alone, no compiler, settings from the environment. */
function start(world: World, command: string, changes: Record<string, string> = {}) {
  const bin = join(world.folder, 'bin');
  mkdirSync(bin, { recursive: true });
  const answer = {
    subtype: 'success',
    total_cost_usd: 0.004,
    structured_output: {
      outcome: 'cause_found',
      rootCause: 'It reads the first item only.',
      evidence: ['src/total.js:2'],
      proposedChange: null,
      files: ['src/total.js'],
      testPlan: null,
      confidence: 0.8,
    },
  };
  writeFileSync(
    join(bin, 'claude'),
    `#!/bin/sh
case "$1" in
  --version) echo "0.0.0 (stand-in)" ;;
  auth) echo '{"loggedIn": true}' ;;
  *) cat >/dev/null; echo '${JSON.stringify(answer)}' ;;
esac
`,
  );
  chmodSync(join(bin, 'claude'), 0o755);
  const child = spawn(process.execPath, [MAIN, command], {
    env: {
      PATH: `${bin}:${process.env['PATH'] ?? ''}`,
      HOME: process.env['HOME'] ?? '',
      TMPDIR: world.folder,
      IMPROVEMENT_API_URL: world.server.url,
      IMPROVEMENT_RUNNER_TOKEN: RUNNER_TOKEN,
      IMPROVEMENT_RUNNER_ID: 'cli-runner',
      IMPROVEMENT_REPOSITORY: world.clone,
      IMPROVEMENT_GITHUB_REPOSITORY: REPOSITORY,
      IMPROVEMENT_GITHUB_TOKEN: GITHUB_TOKEN,
      IMPROVEMENT_ENGINE: 'claude',
      IMPROVEMENT_ALLOW_UNSANDBOXED: '1',
      GITHUB_API_URL: world.github.url,
      GITHUB_SERVER_URL: `file://${join(world.folder, 'github')}`,
      ...changes,
    },
  });
  let output = '';
  child.stdout.on('data', (text) => (output += String(text)));
  child.stderr.on('data', (text) => (output += String(text)));
  const ended = new Promise<number | null>((resolve) => child.on('close', resolve));
  return { child, ended, output: () => output };
}

describe('the program', () => {
  it('finds nothing missing on a machine that is set up', async () => {
    const world = await createWorld();
    const doctor = start(world, 'doctor');
    expect(await doctor.ended, doctor.output()).toBe(0);
    expect(doctor.output()).toContain('ok      Server');
    expect(doctor.output()).not.toContain(RUNNER_TOKEN);
  });

  it('names what is missing and what is wrong', async () => {
    const world = await createWorld();
    const bare = start(world, 'doctor', { IMPROVEMENT_RUNNER_TOKEN: '', IMPROVEMENT_ENGINE: 'x' });
    expect(await bare.ended).toBe(1);
    expect(bare.output()).toContain('IMPROVEMENT_RUNNER_TOKEN is not set');
    expect(bare.output()).toContain('IMPROVEMENT_ENGINE must be claude');

    for (const command of ['doctor', 'once']) {
      const refused = start(world, command, { IMPROVEMENT_ENGINE: 'agi' });
      expect(await refused.ended).toBe(1);
      expect(refused.output()).toContain('settings, hooks and instructions of this machine');
    }

    world.server.watch.repository = 'acme/other';
    const elsewhere = start(world, 'doctor');
    expect(await elsewhere.ended).toBe(1);
    expect(elsewhere.output()).toContain('follows acme/other and this runner works on acme/shop');
    world.server.watch.repository = null;
    const unset = start(world, 'doctor');
    expect(await unset.ended).toBe(1);
    expect(unset.output()).toContain('the web app has no IMPROVEMENT_GITHUB_REPOSITORY');

    const wrong = start(world, 'doctor', {
      IMPROVEMENT_RUNNER_TOKEN: 'not-the-token-the-server-has',
    });
    expect(await wrong.ended).toBe(1);
    expect(wrong.output()).toMatch(/missing Server: .*IMPROVEMENT_RUNNER_TOKEN/);
  });

  it('does one task and exits, and logs no word of the problem', async () => {
    const world = await createWorld();
    world.server.tasks.push(task({ kind: 'investigate' }), task({ kind: 'investigate' }));
    const once = start(world, 'once');
    expect(await once.ended, once.output()).toBe(0);
    expect(world.server.rejected).toEqual([]);
    expect(world.server.results).toMatchObject([{ outcome: 'investigated', spentMicrousd: 4_000 }]);
    expect(world.server.tasks).toHaveLength(1);
    expect(once.output()).not.toContain('basket');
    expect(once.output()).not.toContain('first item');
  });

  it('keeps going until it is told to stop, then ends cleanly', async () => {
    const world = await createWorld();
    world.server.tasks.push(task({ kind: 'investigate' }));
    const running = start(world, 'run');
    while (world.server.results.length === 0 || world.server.history.length === 0) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    running.child.kill('SIGTERM');
    expect(await running.ended, running.output()).toBe(0);
  });

  it('refuses a command it does not know', async () => {
    const world = await createWorld();
    const unknown = start(world, 'deploy-everything');
    expect(await unknown.ended).toBe(2);
    expect(unknown.output()).toContain('usage:');
  });
});
