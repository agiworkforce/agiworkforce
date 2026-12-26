import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { MICROUSD_PER_USD } from '@agiworkforce/types';
import { describe, expect, it } from 'vitest';

import {
  CAPABILITIES,
  CAPABILITY_DEFINITIONS,
  HTTP_METHODS,
  ORG_ADMIN,
  PLATFORM_ADMIN_ONLY,
  ROLE_CAPABILITIES,
  ROUTE_CAPABILITIES,
  STAFF_ROLES,
  adminRouteKey,
  isCapability,
  operatorActionKey,
  operatorViewKey,
  requirementFor,
  roleHasCapability,
  type Capability,
  type HttpMethod,
  type StaffRole,
} from './staff-capabilities';
import {
  STAFF_LIMIT_DEFINITIONS,
  staffLimitFor,
  staffMoneyTotalFor,
} from './staff-limit-definitions';

function appRoot(): string {
  const direct = process.cwd();
  if (existsSync(join(direct, 'db/neon'))) return direct;
  const nested = join(direct, 'apps/web');
  if (existsSync(join(nested, 'db/neon'))) return nested;
  throw new Error(`Could not locate apps/web from ${direct}`);
}

const APP_ROOT = appRoot();
const ADMIN_ROOT = join(APP_ROOT, 'app/api/admin');
const OPERATOR_ROUTE_FILE = join(APP_ROOT, 'app/api/operator/route.ts');

function routeFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) routeFiles(path, out);
    else if (entry === 'route.ts') out.push(path);
  }
  return out;
}

const METHOD_EXPORT = new RegExp(
  `export\\s+(?:async\\s+function|const)\\s+(${HTTP_METHODS.join('|')})\\b`,
  'g',
);

function methodsOf(source: string): HttpMethod[] {
  return [...source.matchAll(METHOD_EXPORT)].map((match) => match[1] as HttpMethod);
}

function adminRouteKeys(): { files: number; keys: string[] } {
  const files = routeFiles(ADMIN_ROOT);
  const keys = files.flatMap((file) => {
    const route = relative(join(APP_ROOT, 'app/api'), file)
      .split(sep)
      .join('/')
      .replace(/\/route\.ts$/, '');
    return methodsOf(readFileSync(file, 'utf8')).map((method) => adminRouteKey(method, route));
  });
  return { files: files.length, keys: keys.sort() };
}

function constantsIn(source: string): Map<string, string> {
  return new Map(
    [...source.matchAll(/^const\s+([A-Z][A-Z0-9_]*)\s*=\s*'([^']+)';/gm)].map((match) => [
      match[1] as string,
      match[2] as string,
    ]),
  );
}

function operatorSurface(): { views: string[]; actions: string[] } {
  const source = readFileSync(OPERATOR_ROUTE_FILE, 'utf8');
  const constants = constantsIn(source);
  const views = new Set<string>();
  for (const match of source.matchAll(/view\s*===\s*'([^']+)'/g)) views.add(match[1] as string);
  const fallback = /searchParams\.get\('view'\)\s*\?\?\s*'([^']+)'/.exec(source);
  if (fallback) views.add(fallback[1] as string);
  const actions = new Set<string>();
  for (const match of source.matchAll(/action\s*[!=]==\s*(?:'([^']+)'|([A-Z][A-Z0-9_]*))/g)) {
    const resolved = match[1] ?? constants.get(match[2] as string);
    if (!resolved) throw new Error(`The operator action ${match[2]} could not be resolved`);
    actions.add(resolved);
  }
  return { views: [...views].sort(), actions: [...actions].sort() };
}

describe('the route capability registry covers every admin route', () => {
  const { files, keys } = adminRouteKeys();
  const registered = Object.keys(ROUTE_CAPABILITIES)
    .filter((key) => key.includes(' /api/admin/'))
    .sort();

  it('finds the whole admin route tree rather than an empty directory', () => {
    expect(files).toBe(68);
    expect(keys.length).toBeGreaterThanOrEqual(files);
  });

  it('maps every exported method of every admin route', () => {
    expect(
      keys.filter((key) => !Object.hasOwn(ROUTE_CAPABILITIES, key)),
      'map these in ROUTE_CAPABILITIES (a capability, platform_admin_only or org_admin)',
    ).toEqual([]);
  });

  it('carries no entry for a route or method that no longer exists', () => {
    expect(registered.filter((key) => !keys.includes(key))).toEqual([]);
  });
});

describe('the route capability registry covers every operator view and action', () => {
  const surface = operatorSurface();

  it('finds every view and action the operator route serves', () => {
    // Pinned, so an extractor that stops matching fails here rather than passing
    // an empty comparison. A new view or action is added to both lists.
    expect(surface.views).toEqual([
      'account',
      'costs',
      'feedback',
      'feedback-screenshot',
      'kpis',
      'overview',
      'users',
    ]);
    expect(surface.actions).toEqual([
      'feedback-status',
      'feedback-ticket',
      'grant-banked-reset',
      'grant-credits',
      'preview-reset-all',
      'refresh-connector-directory',
      'refresh-plugin-directory',
      'reset-all-usage',
      'reset-usage',
      'use-banked-reset',
    ]);
  });

  it('maps every view and action', () => {
    const missing = [
      ...surface.views.map(operatorViewKey),
      ...surface.actions.map(operatorActionKey),
    ].filter((key) => !Object.hasOwn(ROUTE_CAPABILITIES, key));
    expect(missing).toEqual([]);
  });

  it('carries no entry for a view or action that no longer exists', () => {
    const live = new Set([
      ...surface.views.map(operatorViewKey),
      ...surface.actions.map(operatorActionKey),
    ]);
    const stale = Object.keys(ROUTE_CAPABILITIES).filter(
      (key) => key.includes('/api/operator') && !live.has(key),
    );
    expect(stale).toEqual([]);
  });

  it('keeps no entry outside the admin, operator and support staff routes', () => {
    expect(
      Object.keys(ROUTE_CAPABILITIES).filter(
        (key) =>
          !key.includes(' /api/admin/') &&
          !key.includes(' /api/operator') &&
          !key.includes(' /api/support/staff/'),
      ),
    ).toEqual([]);
  });
});

const SUPPORT_STAFF_ROOT = join(APP_ROOT, 'app/api/support/staff');

function supportStaffRoutes(): { key: string; file: string; method: HttpMethod }[] {
  return routeFiles(SUPPORT_STAFF_ROOT).flatMap((file) => {
    const path = relative(join(APP_ROOT, 'app'), file).split(sep).slice(0, -1).join('/');
    return methodsOf(readFileSync(file, 'utf8')).map((method) => ({
      key: `${method} /${path}`,
      file,
      method,
    }));
  });
}

/** The capability a support desk route's guard names: `requireStaffCapability` or the desk wrapper. */
function guardedCapabilities(source: string): string[] {
  const direct = [...source.matchAll(/requireStaffCapability\(request, '([a-z_.]+)'\)/g)].map(
    (match) => match[1]!,
  );
  const desk = [...source.matchAll(/requireDeskActor\(request(?:, \{([^}]*)\})?\)/g)].map(
    (match) => /capability: '([a-z_.]+)'/.exec(match[1] ?? '')?.[1] ?? 'tickets.manage',
  );
  return [...direct, ...desk];
}

describe('the route capability registry covers every support staff route', () => {
  const routes = supportStaffRoutes();
  const keys = routes.map((route) => route.key);
  const registered = Object.keys(ROUTE_CAPABILITIES).filter((key) =>
    key.includes(' /api/support/staff/'),
  );

  it('finds the support staff route tree', () => {
    expect(keys).toContain('GET /api/support/staff/tickets');
  });

  it('maps every exported method of every support staff route', () => {
    expect(keys.filter((key) => !Object.hasOwn(ROUTE_CAPABILITIES, key))).toEqual([]);
  });

  it('carries no entry for a support staff route or method that does not exist', () => {
    expect(registered.filter((key) => !keys.includes(key))).toEqual([]);
  });

  it('has every support staff route guard with exactly the capability it is mapped to', () => {
    for (const route of routes) {
      const source = readFileSync(route.file, 'utf8');
      const mapped = ROUTE_CAPABILITIES[route.key];
      if (mapped === PLATFORM_ADMIN_ONLY) {
        expect(source, route.key).toContain('requirePlatformAdmin(request)');
        expect(guardedCapabilities(source), route.key).toEqual([]);
        continue;
      }
      expect(guardedCapabilities(source), route.key).toContain(mapped);
      expect(source, route.key).not.toContain('requirePlatformAdmin(');
    }
  });
});

describe('the registry values', () => {
  it('names only capabilities that exist, or one of the two markers', () => {
    const unknown = Object.entries(ROUTE_CAPABILITIES).filter(
      ([, value]) => value !== PLATFORM_ADMIN_ONLY && value !== ORG_ADMIN && !isCapability(value),
    );
    expect(unknown).toEqual([]);
  });

  it('keeps the organisation-admin marker to the routes that gate on an organisation role', () => {
    const orgRoutes = Object.entries(ROUTE_CAPABILITIES)
      .filter(([, value]) => value === ORG_ADMIN)
      .map(([key]) => key.split(' ')[1]);
    expect(
      orgRoutes.every((route) => /^\/api\/admin\/(sso|directory-sync)/.test(route ?? '')),
    ).toBe(true);
  });

  it('has each route call the guard its registry entries name, and no other', () => {
    const CAPABILITY_CALL = /\brequireStaffCapability\(\s*[^,()]+,\s*'([^']+)'\s*\)/g;
    for (const file of routeFiles(ADMIN_ROOT)) {
      const route = relative(join(APP_ROOT, 'app/api'), file).split(sep).join('/');
      const source = readFileSync(file, 'utf8');
      const requirements = methodsOf(source).map((method) =>
        requirementFor(adminRouteKey(method, route.replace(/\/route\.ts$/, ''))),
      );

      const wantsPlatformAdmin = requirements.includes(PLATFORM_ADMIN_ONLY);
      expect(/\brequirePlatformAdmin\(/.test(source), `${route} platform admin guard`).toBe(
        wantsPlatformAdmin,
      );

      const named = [...source.matchAll(CAPABILITY_CALL)].map((match) => match[1]).sort();
      const mapped = [...new Set(requirements.filter(isCapability))].sort();
      expect([...new Set(named)], `${route} capabilities`).toEqual(mapped);

      // An organisation-admin route decides on the organisation role alone.
      if (requirements.includes(ORG_ADMIN)) {
        expect(named, route).toEqual([]);
        expect(wantsPlatformAdmin, route).toBe(false);
      }
    }
  });

  it('resolves anything unmapped to the CEO only', () => {
    expect(requirementFor('GET /api/admin/not-a-route')).toBe(PLATFORM_ADMIN_ONLY);
    expect(requirementFor('POST /api/operator#not-an-action')).toBe(PLATFORM_ADMIN_ONLY);
    expect(requirementFor('toString')).toBe(PLATFORM_ADMIN_ONLY);
  });

  it('never gives a staff role a route that writes under a read capability', () => {
    expect(requirementFor(adminRouteKey('GET', 'admin/feature-flags'))).toBe('flags.read');
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'] as const) {
      const key = adminRouteKey(method, 'admin/feature-flags/[key]');
      if (Object.hasOwn(ROUTE_CAPABILITIES, key)) {
        expect(requirementFor(key), key).toBe('flags.manage');
      }
    }
  });
});

describe('role capabilities', () => {
  const grid: Record<StaffRole, { has: Capability[]; lacks: Capability[] }> = {
    support: {
      has: [
        'overview.view',
        'overview.support',
        'account.lookup_billing',
        'account.lookup_full',
        'usage.reset_one',
        'credits.grant',
        'feedback.read',
        'feedback.triage',
        'tickets.manage',
        'improvement.read',
        'improvement.triage',
      ],
      lacks: [
        'improvement.engineer',
        'improvement.approve',
        'improvement.approve_high',
        'improvement.configure',
        'usage.reset_all',
        'billing.refund',
        'economics.read',
        'economics.provider_cost',
        'plans.manage',
        'levers.manage',
        'flags.read',
        'flags.manage',
        'model_routing.decide',
        'test_account.manage',
        'staff.grant_roles',
        'audit.read_full',
        'ads.view',
        'ads.manage',
        'settings.manage_platform',
      ],
    },
    finance: {
      has: [
        'overview.view',
        'overview.money',
        'account.lookup_billing',
        'credits.grant',
        'billing.refund_read',
        'billing.refund',
        'economics.read',
        'economics.provider_cost',
        'plans.read',
        'upgrade_codes.manage',
        'settings.view',
      ],
      lacks: [
        'improvement.read',
        'improvement.triage',
        'plans.manage',
        'account.lookup_full',
        'usage.reset_one',
        'usage.reset_all',
        'feedback.read',
        'tickets.manage',
        'levers.manage',
        'flags.manage',
        'test_account.manage',
        'staff.grant_roles',
        'ads.view',
        'ads.manage',
        'settings.manage_platform',
      ],
    },
    operations: {
      has: [
        'overview.view',
        'overview.health',
        'health.read',
        'levers.manage',
        'improvement.read',
        'settings.view',
      ],
      lacks: [
        'improvement.triage',
        'improvement.engineer',
        'improvement.approve',
        'improvement.approve_high',
        'improvement.configure',
        'account.lookup_billing',
        'account.lookup_full',
        'usage.reset_one',
        'credits.grant',
        'billing.refund',
        'economics.read',
        'economics.provider_cost',
        'plans.manage',
        'flags.read',
        'flags.manage',
        'feedback.read',
        'test_account.manage',
        'ads.view',
        'ads.manage',
        'settings.manage_platform',
      ],
    },
    engineering: {
      has: [
        'overview.view',
        'overview.health',
        'overview.routing',
        'health.read',
        'model_routing.read',
        'model_routing.propose',
        'economics.provider_cost',
        'levers.manage',
        'flags.read',
        'flags.manage',
        'test_account.manage',
        'improvement.read',
        'improvement.triage',
        'improvement.engineer',
        'improvement.approve',
        'settings.view',
      ],
      lacks: [
        'improvement.approve_high',
        'improvement.configure',
        'economics.read',
        'account.lookup_billing',
        'account.lookup_full',
        'usage.reset_one',
        'credits.grant',
        'billing.refund',
        'plans.manage',
        'model_routing.decide',
        'feedback.read',
        'staff.grant_roles',
        'ads.view',
        'ads.manage',
        'settings.manage_platform',
      ],
    },
    analyst: {
      has: [
        'overview.view',
        'overview.all',
        'economics.read',
        'economics.provider_cost',
        'flags.read',
        'ads.view',
      ],
      lacks: [
        'improvement.read',
        'flags.manage',
        'levers.manage',
        'account.lookup_billing',
        'account.lookup_full',
        'usage.reset_one',
        'credits.grant',
        'billing.refund',
        'plans.manage',
        'test_account.manage',
        'feedback.read',
        'staff.grant_roles',
        'ads.manage',
        'settings.manage_platform',
      ],
    },
  };

  it.each(STAFF_ROLES)('gives %s exactly the capabilities of its column in the matrix', (role) => {
    expect([...ROLE_CAPABILITIES[role]].sort()).toEqual([...grid[role].has].sort());
    for (const name of grid[role].has) expect(roleHasCapability(role, name)).toBe(true);
    for (const name of grid[role].lacks) expect(roleHasCapability(role, name)).toBe(false);
  });

  it('leaves the CEO-only capabilities to no staff role', () => {
    for (const name of [
      'usage.reset_all',
      'model_routing.decide',
      'model_routing.apply',
      'staff.grant_roles',
      'audit.read_full',
      'ads.manage',
      'improvement.approve_high',
      'improvement.configure',
    ] as const) {
      expect(CAPABILITY_DEFINITIONS[name].roles, name).toEqual([]);
    }
  });

  it('reserves ads.view for the CEO and the analyst and ads.manage for the CEO', () => {
    expect(CAPABILITY_DEFINITIONS['ads.view'].roles).toEqual(['analyst']);
    expect(CAPABILITY_DEFINITIONS['ads.manage'].roles).toEqual([]);
  });

  it('describes every capability and lists no unknown role', () => {
    for (const name of CAPABILITIES) {
      const definition = CAPABILITY_DEFINITIONS[name];
      expect(definition.description.length, name).toBeGreaterThan(0);
      for (const role of definition.roles) expect(STAFF_ROLES).toContain(role);
    }
  });
});

describe('the migration and the code agree', () => {
  const migration = readFileSync(join(APP_ROOT, 'db/neon/0470_staff_roles.sql'), 'utf8');

  it('allows exactly the staff roles the code knows', () => {
    const match = /role text not null\s+check \(role in \(([^)]+)\)\)/.exec(migration);
    const sqlRoles = [...(match?.[1] ?? '').matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(sqlRoles).toEqual([...STAFF_ROLES]);
  });

  it('declares the limits the founder set as column defaults, in micro-dollars', () => {
    const expected: Record<string, number> = {
      support_grant_max_microusd: 50 * MICROUSD_PER_USD,
      support_money_total_microusd_per_day: 100 * MICROUSD_PER_USD,
      support_usage_resets_per_day: 20,
      finance_grant_max_microusd: 500 * MICROUSD_PER_USD,
      finance_refund_max_microusd: 100 * MICROUSD_PER_USD,
      finance_money_total_microusd_per_day: 1000 * MICROUSD_PER_USD,
      finance_plan_changes_per_day: 20,
      test_account_override_days: 30,
    };
    for (const { key } of STAFF_LIMIT_DEFINITIONS) {
      const match = new RegExp(`${key}\\s+\\w+ not null default (\\d+)`).exec(migration);
      expect(Number(match?.[1]), key).toBe(expected[key]);
    }
    expect(STAFF_LIMIT_DEFINITIONS).toHaveLength(Object.keys(expected).length);
  });

  it('gives a limit only to a role that holds the capability it limits', () => {
    const capabilityFor = {
      credit_grant: 'credits.grant',
      usage_reset: 'usage.reset_one',
      refund: 'billing.refund',
      plan_change: 'upgrade_codes.manage',
      test_account_override: 'test_account.manage',
    } as const;
    for (const definition of STAFF_LIMIT_DEFINITIONS) {
      // A daily money total bounds the role's money actions, so it follows them.
      if (definition.action === 'money_total') {
        expect(
          roleHasCapability(definition.role, 'credits.grant') ||
            roleHasCapability(definition.role, 'billing.refund'),
        ).toBe(true);
        continue;
      }
      expect(roleHasCapability(definition.role, capabilityFor[definition.action])).toBe(true);
    }
    for (const role of STAFF_ROLES) {
      const moneyActions = (['credit_grant', 'refund'] as const).filter((action) =>
        roleHasCapability(role, capabilityFor[action]),
      );
      expect(staffMoneyTotalFor(role) !== null, `${role} daily money total`).toBe(
        moneyActions.length > 0,
      );
    }
    for (const role of STAFF_ROLES) {
      for (const action of Object.keys(capabilityFor) as Array<keyof typeof capabilityFor>) {
        if (roleHasCapability(role, capabilityFor[action])) {
          expect(staffLimitFor(role, action), `${role} ${action}`).not.toBeNull();
        }
      }
    }
  });
});
