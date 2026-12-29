import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  REMOTE_DATABASE_OVERRIDE_VALUE,
  assertDatabaseIsolation,
} from '../src/database-isolation.js';

const REMOTE = 'postgresql://user:secret-password@db.example.com/relay';
const LOCAL = [
  'postgresql://test:test@localhost:54321/test',
  'postgresql://test:test@127.0.0.1:54321/test',
  'postgresql://test:test@[::1]:54321/test',
];

describe('the pairing database a runtime may open', () => {
  it.each([
    ['nothing declared', {}],
    ['a development run', { NODE_ENV: 'development' }],
    ['a compiled build started by hand', { NODE_ENV: 'production' }],
    ['a deployment name that owns no data', { AGI_DEPLOY_ENV: 'development' }],
    ['service values handed to a local run', { RAILWAY_SERVICE_ID: 's', RAILWAY_PROJECT_ID: 'p' }],
    ['the app name flyctl reads', { FLY_APP_NAME: 'relay' }],
    ['an override that says nothing', { AGI_ALLOW_REMOTE_DATABASE: 'true' }],
  ])('refuses a shared one with %s', (_case, env) => {
    expect(() => assertDatabaseIsolation(REMOTE, env)).toThrow(/db\.example\.com/);
  });

  it('names the host and never the credentials', () => {
    expect(() => assertDatabaseIsolation(REMOTE, {})).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('secret-password') }),
    );
  });

  it.each([
    ['a Fly machine', { FLY_MACHINE_ID: 'm' }],
    ['a Railway deployment', { RAILWAY_DEPLOYMENT_ID: 'd' }],
    ['a self-hosted production', { AGI_DEPLOY_ENV: 'production' }],
    ['a self-hosted preview', { AGI_DEPLOY_ENV: 'preview' }],
    ['the written override', { AGI_ALLOW_REMOTE_DATABASE: REMOTE_DATABASE_OVERRIDE_VALUE }],
  ])('allows it on %s', (_case, env) => {
    expect(() => assertDatabaseIsolation(REMOTE, env)).not.toThrow();
  });

  it.each(LOCAL)('allows %s anywhere', (url) => {
    expect(() => assertDatabaseIsolation(url, {})).not.toThrow();
  });
});

describe('db.ts', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('refuses to open a shared database from a developer machine', async () => {
    for (const name of [
      'AGI_DEPLOY_ENV',
      'AGI_ALLOW_REMOTE_DATABASE',
      'FLY_MACHINE_ID',
      'FLY_ALLOC_ID',
      'RAILWAY_DEPLOYMENT_ID',
      'RAILWAY_REPLICA_ID',
    ]) {
      vi.stubEnv(name, '');
    }
    vi.stubEnv('NEON_DATABASE_URL', REMOTE);
    vi.resetModules();
    await expect(vi.importActual('../src/db.js')).rejects.toThrow(/db\.example\.com/);
  });
});
