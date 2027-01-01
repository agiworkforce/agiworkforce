// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';

import type { NextConfig } from 'next';
import { PHASE_PRODUCTION_BUILD } from 'next/constants';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { deploymentMark } from '../deployment-mark.mjs';

const COMMIT = 'a'.repeat(40);
const WEB = path.resolve(__dirname, '../..');
// The config pulls in every plugin that wraps it. On a cold module graph, measured for
// coverage on a shared machine, one load took over 15 seconds, and one test loads it twice.
const CONFIG_LOAD_TIMEOUT_MS = 120_000;

type ConfigExport =
  NextConfig | ((phase: string, context: object) => NextConfig | Promise<NextConfig>);

async function deploymentIdOf(): Promise<string | undefined> {
  vi.resetModules();
  const exported = ((await import('../../next.config')) as { default: ConfigExport }).default;
  const config =
    typeof exported === 'function'
      ? await exported(PHASE_PRODUCTION_BUILD, { defaultConfig: {} })
      : exported;
  return config.deploymentId;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the id that tells an open tab its deployment was replaced', () => {
  it('differs between two builds of one commit and fits what Vercel accepts', () => {
    const env = { AGI_RELEASE_SHA: COMMIT };
    const first = deploymentMark(env, Date.UTC(2027, 0, 11));
    const second = deploymentMark(env, Date.UTC(2027, 0, 11) + 60_000);

    expect(first).not.toBe(second);
    expect(first).toMatch(/^(?!dpl_)[A-Za-z0-9_-]{1,32}$/);
    expect(first.startsWith(COMMIT.slice(0, 12))).toBe(true);
  });

  it(
    'reaches Next as its deployment id',
    async () => {
      vi.stubEnv('NEXT_DEPLOYMENT_ID', '');
      vi.stubEnv('AGI_BUILD_MARK', 'abc-123');
      await expect(deploymentIdOf()).resolves.toBe('abc-123');
    },
    CONFIG_LOAD_TIMEOUT_MS,
  );

  it(
    "stays out of the way of a platform's own id and of a local build",
    async () => {
      vi.stubEnv('AGI_BUILD_MARK', 'abc-123');
      vi.stubEnv('NEXT_DEPLOYMENT_ID', 'dpl_platform');
      await expect(deploymentIdOf()).resolves.toBeUndefined();

      vi.stubEnv('NEXT_DEPLOYMENT_ID', '');
      vi.stubEnv('AGI_BUILD_MARK', '');
      await expect(deploymentIdOf()).resolves.toBeUndefined();
    },
    CONFIG_LOAD_TIMEOUT_MS,
  );

  it.each(['scripts/build-with-chat.sh', 'Dockerfile'])('is made by %s', (file) => {
    expect(readFileSync(path.join(WEB, file), 'utf8')).toMatch(
      /AGI_BUILD_MARK="\$\(node apps\/web\/scripts\/deployment-mark\.mjs\)"/,
    );
  });
});
