import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  ORG_ADMIN,
  PLATFORM_ADMIN_ONLY,
  adminRouteKey,
  requirementFor,
} from '@/features/admin/lib/staff-capabilities';
import { exportedMethods, handlerBody } from '../../../../../scripts/lib/admin-route-guards.mjs';

/**
 * The guard each handler calls and the capability the registry maps that method to
 * must not drift apart. It is compared per HTTP method, on the body the method runs
 * with its local helpers folded in: a method mapped to a capability calls
 * `requireStaffCapability` with exactly that capability, a method that is the CEO's
 * alone calls `requirePlatformAdmin`, and an organisation route calls neither. A
 * read-only route and a write on the same file are checked separately, so a write
 * cannot ride on the read's weaker capability.
 */

const ADMIN_DIR = __dirname;
const STAFF_CALL = /\brequireStaffCapability\(\s*[^,()]+,\s*'([a-z_.]+)'\s*\)/g;

function routeFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const full = path.join(directory, name);
    if (name === '__tests__' || name === 'node_modules') return [];
    if (statSync(full).isDirectory()) return routeFiles(full);
    return name === 'route.ts' ? [full] : [];
  });
}

const files = routeFiles(ADMIN_DIR);
const relativeOf = (file: string) => path.relative(ADMIN_DIR, file).split(path.sep).join('/');

describe('admin route guards match the capability registry, method by method', () => {
  it('finds the whole admin tree, the new staff routes included', () => {
    const found = files.map(relativeOf);
    expect(found.length).toBeGreaterThan(40);
    for (const route of [
      'staff-roles/route.ts',
      'staff-roles/limits/route.ts',
      'test-accounts/route.ts',
    ]) {
      expect(found).toContain(route);
    }
  });

  it.each(files.map((file) => [relativeOf(file), file] as const))('%s', (relative, file) => {
    const source = readFileSync(file, 'utf8');
    const route = `admin/${path.dirname(relative).split('/').join('/')}`;
    const methods = exportedMethods(source) as Array<'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'>;
    expect(methods.length, `${route} exports no handler`).toBeGreaterThan(0);

    for (const method of methods) {
      const body = handlerBody(source, method) as string | null;
      expect(body, `${method} ${route} has a body the guard check can read`).not.toBeNull();
      const requirement = requirementFor(adminRouteKey(method, route));
      const staffCalls = [...new Set([...(body ?? '').matchAll(STAFF_CALL)].map((m) => m[1]))];
      const callsPlatformAdmin = /\brequirePlatformAdmin\(/.test(body ?? '');
      const label = `${method} ${route}`;

      if (requirement === ORG_ADMIN) {
        expect(staffCalls, `${label} is an organisation route`).toEqual([]);
        expect(callsPlatformAdmin, `${label} is an organisation route`).toBe(false);
      } else if (requirement === PLATFORM_ADMIN_ONLY) {
        expect(staffCalls, `${label} is the CEO's alone`).toEqual([]);
        expect(callsPlatformAdmin, `${label} must keep requirePlatformAdmin`).toBe(true);
      } else {
        expect(callsPlatformAdmin, `${label} must not gate on the CEO alone`).toBe(false);
        expect(staffCalls, `${label} names the capability the registry maps it to`).toEqual([
          requirement,
        ]);
      }
    }
  });
});
