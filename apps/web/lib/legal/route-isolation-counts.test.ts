import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  PHASE_DEVELOPMENT_SERVER,
  PHASE_PRODUCTION_BUILD,
  PHASE_PRODUCTION_SERVER,
} from 'next/constants';
import { afterEach, describe, expect, it } from 'vitest';
import { measureRouteIsolation, writeRouteIsolationCounts } from './route-isolation-counts';

const temporaryRoots: string[] = [];

const SOURCES: Readonly<Record<string, string>> = {
  'lib/server/neon-db.ts': 'export function getNeonDb() {}',
  'lib/server/claimed-user-scope-db.ts': 'export function createClaimedUserScopedDb() {}',
  'lib/server/rls-db.ts': `
    import { getNeonDb } from '@/lib/server/neon-db';
    export function getUserScopedDb() { return getNeonDb(); }
  `,
  'lib/agents/service.ts': `
    import { getNeonDb } from '@/lib/server/neon-db';
    export const serviceDb = () => getNeonDb();
    export function label() { return 'service'; }
  `,
  'lib/agents/index.ts': "export * from './service';",
  'app/api/scoped/route.ts': `
    import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
    export async function GET() { return createClaimedUserScopedDb(); }
  `,
  'app/api/mixed/route.ts': `
    import { getUserScopedDb } from '@/lib/server/rls-db';
    export async function GET() { return getUserScopedDb(); }
  `,
  'app/api/owner/route.ts': `
    import { getNeonDb } from '@/lib/server/neon-db';
    export async function GET() { return getNeonDb(); }
  `,
  'app/api/owner-through-helper/route.ts': `
    import { serviceDb } from '@/lib/agents';
    function open() { return serviceDb(); }
    export const GET = async () => open();
  `,
  'app/api/owner-loaded-late/route.ts': `
    export async function GET() {
      const { serviceDb } = await import('../../../lib/agents/service');
      return serviceDb();
    }
  `,
  'app/api/public/route.ts': `
    import type { serviceDb } from '@/lib/agents';
    import { label } from '@/lib/agents';
    export type Service = typeof serviceDb;
    export async function GET() { return Response.json({ getNeonDb: label() }); }
  `,
  'app/api/__tests__/route.ts': `
    import { getNeonDb } from '@/lib/server/neon-db';
    export const GET = getNeonDb;
  `,
};

function fixtureRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'agi-route-isolation-'));
  temporaryRoots.push(root);
  mkdirSync(join(root, 'lib', 'legal'), { recursive: true });
  for (const [path, source] of Object.entries(SOURCES)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), source);
  }
  return root;
}

afterEach(() => {
  for (const root of temporaryRoots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe('build-time route isolation counts', () => {
  it('follows helpers, re-exports and lazy imports to the connection a route can reach', () => {
    expect(measureRouteIsolation(fixtureRoot())).toEqual({
      callerBound: 2,
      callerBoundAndOwner: 1,
      ownerOnly: 3,
      noDatabase: 1,
      databaseBacked: 5,
    });
  });

  it.each([PHASE_PRODUCTION_BUILD, PHASE_DEVELOPMENT_SERVER])(
    'emits measured counts in %s',
    (phase) => {
      const root = fixtureRoot();
      writeRouteIsolationCounts(phase, root);
      const contents = readFileSync(
        join(root, 'lib', 'legal', 'route-isolation.generated.json'),
        'utf8',
      );
      expect(JSON.parse(contents)).toEqual(measureRouteIsolation(root));
    },
  );

  it('keeps the frozen artifact when production startup has no route source tree', () => {
    const root = fixtureRoot();
    writeRouteIsolationCounts(PHASE_PRODUCTION_BUILD, root);
    const output = join(root, 'lib', 'legal', 'route-isolation.generated.json');
    const before = readFileSync(output, 'utf8');
    rmSync(join(root, 'app'), { recursive: true });

    expect(() => writeRouteIsolationCounts(PHASE_PRODUCTION_SERVER, root)).not.toThrow();
    expect(readFileSync(output, 'utf8')).toBe(before);
  });

  it('fails generation rather than inventing counts without route sources', () => {
    const root = fixtureRoot();
    rmSync(join(root, 'app'), { recursive: true });

    expect(() => writeRouteIsolationCounts(PHASE_PRODUCTION_BUILD, root)).toThrow();
  });
});
