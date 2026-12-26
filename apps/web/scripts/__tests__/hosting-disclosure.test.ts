import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { hostingDisclosureProblem, OWN_SERVER_CLAUSE } from '../check-hosting-disclosure.mjs';

const WEB_ROOT = resolve(import.meta.dirname, '../..');
const OWN_SERVER_PAGE = `<Clause ${OWN_SERVER_CLAUSE} labelledBy="x">`;
const VERCEL_PAGE = '<Clause id="current" labelledBy="x">';

describe('hosting disclosure check', () => {
  it('refuses a production build on Vercel while the legal pages say we run our own server', () => {
    expect(
      hostingDisclosureProblem({ VERCEL: '1', VERCEL_ENV: 'production' }, OWN_SERVER_PAGE),
    ).toContain('/subprocessors');
  });

  it('refuses when Vercel does not say which environment it builds for', () => {
    expect(hostingDisclosureProblem({ VERCEL: '1' }, OWN_SERVER_PAGE)).not.toBeNull();
  });

  it('allows a preview, our own server, and pages that name Vercel as the host', () => {
    expect(
      hostingDisclosureProblem({ VERCEL: '1', VERCEL_ENV: 'preview' }, OWN_SERVER_PAGE),
    ).toBeNull();
    expect(hostingDisclosureProblem({}, OWN_SERVER_PAGE)).toBeNull();
    expect(
      hostingDisclosureProblem({ VERCEL: '1', VERCEL_ENV: 'production' }, VERCEL_PAGE),
    ).toBeNull();
  });

  it('reads the wording the site publishes today', () => {
    const page = readFileSync(resolve(WEB_ROOT, 'app/subprocessors/page.tsx'), 'utf8');
    const publishesOwnServer = page.includes('What runs on our own server');
    expect(page.includes(OWN_SERVER_CLAUSE)).toBe(publishesOwnServer);

    const run = spawnSync(
      process.execPath,
      [resolve(WEB_ROOT, 'scripts/check-hosting-disclosure.mjs')],
      {
        env: { ...process.env, VERCEL: '1', VERCEL_ENV: 'production' },
        encoding: 'utf8',
      },
    );
    expect(run.status).toBe(publishesOwnServer ? 1 : 0);
  });

  it('runs before the build the Vercel project starts', () => {
    const script = readFileSync(resolve(WEB_ROOT, 'scripts/build-with-chat.sh'), 'utf8');
    const check = script.indexOf('node apps/web/scripts/check-hosting-disclosure.mjs');
    expect(check).toBeGreaterThan(-1);
    expect(check).toBeLessThan(script.indexOf('build:next-only'));
  });
});
