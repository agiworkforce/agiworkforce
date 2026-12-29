import { readFileSync } from 'node:fs';

import pg from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  REMOTE_DATABASE_OVERRIDE_VALUE,
  assertDatabaseIsolation,
  remoteDatabaseHost,
} from '../src/database-isolation.js';

const REMOTE = 'postgresql://user:pass@db.example.com/relay';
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
      expect.objectContaining({ message: expect.not.stringContaining('user:pass') }),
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

describe('docker-compose.yml', () => {
  it('declares the deployment its remote database needs', () => {
    const compose = readFileSync(new URL('../docker-compose.yml', import.meta.url), 'utf8');
    const block = /^ {4}environment:\n((?: {6}.*\n)+)/m.exec(compose)?.[1] ?? '';
    const env = Object.fromEntries(
      [...block.matchAll(/^ {6}([A-Z_]+): '?([^'\n]*)'?$/gm)].map(([, name, value]) => [
        name,
        value,
      ]),
    );
    expect(env).toHaveProperty('NEON_DATABASE_URL');
    expect(() => assertDatabaseIsolation(REMOTE, env)).not.toThrow();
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

describe('the host the driver will use', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const REMOTE_ADDRESSES = [
    ['a host in the query', 'postgresql://u:p@127.0.0.1/db?host=db.example.com'],
    ['the last of two hosts', 'postgresql://u:p@127.0.0.1/db?host=localhost&host=db.example.com'],
    ['only a host in the query', 'postgresql://u:p@/db?host=db.example.com'],
    ['a name that starts like a loopback address', 'postgresql://u:p@127.example.com/db'],
    ['an encoded name', 'postgresql://u:p@db%2Eexample%2Ecom/db'],
  ] as const;
  const LOCAL_ADDRESSES = [
    ['a local host in the query', 'postgresql://u:p@localhost/db?host=127.0.0.1'],
    ['a socket folder', 'postgresql://u:p@/db?host=/var/run/postgresql'],
    ['an encoded socket folder', 'postgresql://%2Fvar%2Frun%2Fpostgresql/db'],
    ['a socket path', '/var/run/postgresql db'],
  ] as const;

  it.each(REMOTE_ADDRESSES)('refuses %s', (_name, address) => {
    const host = new pg.Client({ connectionString: address }).host;
    expect(host).toMatch(/example\.com$/);
    expect(remoteDatabaseHost(address, {})).toBe(host);
    expect(() => assertDatabaseIsolation(address, {})).toThrow(/example\.com/);
  });

  it.each(LOCAL_ADDRESSES)('allows %s', (_name, address) => {
    expect(new pg.Client({ connectionString: address }).host).toMatch(/^(127\.0\.0\.1|\/var)/);
    expect(() => assertDatabaseIsolation(address, {})).not.toThrow();
  });

  it('reads PGHOST when the address names no host', () => {
    vi.stubEnv('PGHOST', 'db.example.com');
    const address = 'postgresql:///db';
    expect(new pg.Client({ connectionString: address }).host).toBe('db.example.com');
    expect(remoteDatabaseHost(address)).toBe('db.example.com');
    expect(remoteDatabaseHost(address, {})).toBeNull();
  });

  it('refuses a remote host in front although this driver takes the local one', () => {
    expect(remoteDatabaseHost('postgresql://u:p@db.example.com/db?host=127.0.0.1', {})).toBe(
      'db.example.com',
    );
  });

  it('refuses an address nothing can read', () => {
    expect(() => assertDatabaseIsolation('postgresql://u:p@[bad/db', {})).toThrow(/cannot be read/);
  });
});
