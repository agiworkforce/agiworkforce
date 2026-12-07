import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  PERMISSIONS_NO_DECISION_ASKS,
  PRIMARY_OWNER_ROLE_READS,
  RLS_ENFORCED_ROUTES,
  SELF_SERVICE_ROUTES,
  readCanonicalPermissions,
} from './check-org-permissions.mjs';
import { makeTempDir } from './lib/test-temp-dir.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const script = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'check-org-permissions.mjs',
);

const PERMISSIONS_CONTRACT = `
export const ADMIN_PERMISSION_AREAS = ['members', 'roles'] as const;
export const FEATURE_ORGANIZATION_PERMISSIONS = ['feature.content.view'] as const;
export const LEGACY_ORGANIZATION_PERMISSION_ALIASES: Readonly<Record<string, string>> =
  Object.freeze({
  'content.read': 'feature.content.view',
  'members.manage': 'admin.members.manage',
  'roles.manage': 'admin.roles.manage',
});
`;

const PERMISSION_SERVICE = `
import { getNeonDb } from '@/lib/server/neon-db';
export async function resolveOrganizationPermissions(organizationId, userId) {
  return new Set(await getNeonDb().query('select 1', [organizationId, userId]));
}
export async function requireMemberPermission(organizationId, userId, permission, message) {
  const held = await resolveOrganizationPermissions(organizationId, userId);
  if (!held.has(permission)) throw new Error(message);
  return held;
}
`;

const NEON_DB = `export function getNeonDb() { return { query: async () => [] }; }\n`;

function writeFile(root, relative, contents) {
  const target = path.join(root, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, contents);
}

function fixture() {
  const root = makeTempDir('org-permissions-');
  writeFile(root, 'packages/contracts/types/src/enterprise/permissions.ts', PERMISSIONS_CONTRACT);
  writeFile(root, 'apps/web/lib/services/organization-permission-service.ts', PERMISSION_SERVICE);
  writeFile(root, 'apps/web/lib/server/neon-db.ts', NEON_DB);
  writeFile(
    root,
    'apps/web/app/api/settings/organization/retention/route.ts',
    `
import { requireMemberPermission } from '@/lib/services/organization-permission-service';
async function handle(request) {
  await requireMemberPermission('org', 'user', 'policy.manage', 'no');
  await requireMemberPermission('org', 'user', 'members.manage', 'no');
  await requireMemberPermission('org', 'user', 'roles.manage', 'no');
  await requireMemberPermission('org', 'user', 'admin.roles.view', 'no');
  await requireMemberPermission('org', 'user', 'admin.members.view', 'no');
}
export const PUT = handle;
`,
  );
  // Every declared exemption gets a file, so a stale declaration is the only
  // reason the stale check can fire in the fixture.
  for (const relative of SELF_SERVICE_ROUTES.keys()) {
    writeFile(root, path.join('apps/web', relative), 'export const POST = async () => null;\n');
  }
  for (const [relative, table] of RLS_ENFORCED_ROUTES) {
    writeFile(
      root,
      path.join('apps/web', relative),
      `
import { getUserScopedDb } from '@/lib/server/rls-db';
async function handle(request) {
  const { db } = await getUserScopedDb(request);
  await db.query('delete from public.${table}');
}
export const DELETE = handle;
`,
    );
    writeFile(
      root,
      `apps/web/db/neon/0001_${table}.sql`,
      `create policy ${table}_owner_delete\n  on public.${table} for delete to app_rls\n  using (public.app_org_resource_is_manageable(organization_id));\n`,
    );
  }
  writeFile(root, 'apps/web/lib/server/rls-db.ts', 'export async function getUserScopedDb() {}\n');
  for (const relative of PRIMARY_OWNER_ROLE_READS.keys()) {
    writeFile(root, relative, "export const isOwner = (m) => m.role === 'owner';\n");
  }
  return root;
}

function run(root) {
  try {
    return {
      status: 0,
      output: execFileSync(process.execPath, [script, '--root', root], { encoding: 'utf8' }),
    };
  } catch (error) {
    return { status: error.status ?? 1, output: `${error.stdout ?? ''}${error.stderr ?? ''}` };
  }
}

test('the repository uses canonical permission and Primary Owner gates', () => {
  const { status, output } = run(REPO_ROOT);
  assert.equal(status, 0, output);
});

test('passes on a tree where every mutating route asks the grid', () => {
  const root = fixture();
  const { status, output } = run(root);
  assert.equal(status, 0, output);
  assert.match(output, /3 organization-scoped mutating route\(s\) each ask the permission grid/);
  assert.match(output, /3 self-service route\(s\) declared/);
});

test('fails on a mutating route that checks nothing', () => {
  const root = fixture();
  writeFile(
    root,
    'apps/web/app/api/settings/organization/spend-limit/route.ts',
    'export const PUT = async () => null;\n',
  );
  const { status, output } = run(root);
  assert.equal(status, 1);
  assert.match(output, /reach no permission check/);
  assert.match(output, /spend-limit/);
});

test('fails on a route that resolves permissions and never acts on them', () => {
  const root = fixture();
  writeFile(
    root,
    'apps/web/app/api/settings/organization/spend-limit/route.ts',
    `
import { resolveOrganizationPermissions } from '@/lib/services/organization-permission-service';
async function handle() {
  await resolveOrganizationPermissions('org', 'user');
}
export const PUT = handle;
`,
  );
  const { status, output } = run(root);
  assert.equal(status, 1);
  assert.match(output, /never act on them/);
});

test('accepts a route that tests the set it resolved', () => {
  const root = fixture();
  writeFile(
    root,
    'apps/web/app/api/settings/organization/spend-limit/route.ts',
    `
import { resolveOrganizationPermissions } from '@/lib/services/organization-permission-service';
async function handle() {
  const held = await resolveOrganizationPermissions('org', 'user');
  if (!held.has('policy.manage')) throw new Error('no');
}
export const PUT = handle;
`,
  );
  const { status, output } = run(root);
  assert.equal(status, 0, output);
});

test('fails on a permission id the registry does not define', () => {
  const root = fixture();
  writeFile(
    root,
    'apps/web/app/api/settings/organization/spend-limit/route.ts',
    `
import { requireMemberPermission } from '@/lib/services/organization-permission-service';
async function handle() {
  await requireMemberPermission('org', 'user', 'admin.invented.manage', 'no');
}
export const PUT = handle;
`,
  );
  const { status, output } = run(root);
  assert.equal(status, 1);
  assert.match(output, /admin\.invented\.manage/);
});

test('fails when a route decides by comparing a role name', () => {
  const root = fixture();
  writeFile(
    root,
    'apps/web/app/api/settings/organization/spend-limit/route.ts',
    `
import { requireMemberPermission } from '@/lib/services/organization-permission-service';
async function handle(membership) {
  await requireMemberPermission('org', 'user', 'policy.manage', 'no');
  if (membership.role === 'admin') return null;
}
export const PUT = handle;
`,
  );
  const { status, output } = run(root);
  assert.equal(status, 1);
  assert.match(output, /decide by comparing a role name/);
});

test('fails when a declared row-policy route loses its policy', () => {
  const root = fixture();
  for (const table of RLS_ENFORCED_ROUTES.values()) {
    fs.rmSync(path.join(root, `apps/web/db/neon/0001_${table}.sql`));
  }
  const { status, output } = run(root);
  assert.equal(status, 1);
  assert.match(output, /no write policy that asks the grid/);
});

test('fails when a declared exemption names a route that is gone', () => {
  const root = fixture();
  const [first] = [...SELF_SERVICE_ROUTES.keys()];
  fs.rmSync(path.join(root, 'apps/web', first));
  const { status, output } = run(root);
  assert.equal(status, 1);
  assert.match(output, /name no mutating route any more/);
});

test('fails when a declared Primary Owner read stops comparing a role', () => {
  const root = fixture();
  const [first] = [...PRIMARY_OWNER_ROLE_READS.keys()];
  writeFile(root, first, 'export const isOwner = () => false;\n');
  const { status, output } = run(root);
  assert.equal(status, 1);
  assert.match(output, /no longer compare a role/);
});

test('fails on a permission the role editor offers that no decision asks', () => {
  const root = fixture();
  const route = 'apps/web/app/api/settings/organization/retention/route.ts';
  writeFile(
    root,
    route,
    fs.readFileSync(path.join(root, route), 'utf8').replace(/'roles\.manage'/, "'policy.manage'"),
  );
  const { status, output } = run(root);
  assert.equal(status, 1);
  assert.match(output, /no server decision asks/);
  assert.match(output, /admin\.roles\.manage/);
});

test('a legacy key counts as asking for the permission it is an alias of', () => {
  const root = fixture();
  const { status, output } = run(root);
  assert.equal(status, 0, output);
  assert.doesNotMatch(output, /admin\.members\.manage/);
});

test('a declaration goes stale as soon as a decision does ask for it', () => {
  const root = fixture();
  const route = 'apps/web/app/api/settings/organization/retention/route.ts';
  writeFile(
    root,
    route,
    `${fs.readFileSync(path.join(root, route), 'utf8')}
export const PATCH = async () => {
  await requireMemberPermission('org', 'user', 'admin.owners.view', 'no');
};
`,
  );
  const { status, output } = run(root);
  assert.equal(status, 1);
  assert.match(output, /declared as consulted by nothing now are/);
  assert.match(output, /admin\.owners\.view/);
});

test('the canonical list is re-derived from the contract, not held here', () => {
  const { canonical, alias } = readCanonicalPermissions(
    path.join(REPO_ROOT, 'packages/contracts/types/src/enterprise/permissions.ts'),
  );
  assert.equal(canonical.length, 30);
  assert.equal(alias.get('workspace.delete'), 'admin.lifecycle.manage');
  for (const permission of PERMISSIONS_NO_DECISION_ASKS.keys()) {
    assert.ok(canonical.includes(permission), `${permission} is not a canonical id`);
  }
});

test('every declaration says what governs the act instead', () => {
  for (const [permission, reason] of PERMISSIONS_NO_DECISION_ASKS) {
    assert.ok(reason.length > 60, `${permission}: the reason has to be stated in full`);
  }
});

test('asking an area for its level consults both halves of that area', () => {
  const root = fixture();
  const route = 'apps/web/app/api/settings/organization/retention/route.ts';
  writeFile(
    root,
    route,
    fs
      .readFileSync(path.join(root, route), 'utf8')
      .replace(
        /await requireMemberPermission\('org', 'user', 'admin\.roles\.view', 'no'\);/,
        "const level = adminPermissionLevel(new Set(), 'roles');",
      ),
  );
  const { status, output } = run(root);
  assert.equal(status, 0, output);
});

const SPEND_LIMIT = 'apps/web/app/api/settings/organization/spend-limit/route.ts';
const RETENTION = 'apps/web/app/api/settings/organization/retention/route.ts';

// AUDIT-SECURITY-KEY-INERT-CALLER-CREDIT-01: a terminal named without being run
// is not a permission check.
test('fails on a handler that only names the permission terminal', () => {
  const root = fixture();
  writeFile(
    root,
    SPEND_LIMIT,
    `
import { requireMemberPermission } from '@/lib/services/organization-permission-service';
async function handle() {
  void requireMemberPermission;
  const label = { check: 'requireMemberPermission' };
  return label;
}
export const PUT = handle;
`,
  );
  const { status, output } = run(root);
  assert.equal(status, 1, output);
  assert.match(output, /reach no permission check/);
  assert.match(output, /spend-limit/);
});

test('a handler wrapped by a higher-order function still reaches its check', () => {
  const root = fixture();
  writeFile(
    root,
    SPEND_LIMIT,
    `
import { requireMemberPermission } from '@/lib/services/organization-permission-service';
import { withErrorHandler } from '@/lib/error-handler';
async function handle() {
  await requireMemberPermission('org', 'user', 'policy.manage', 'no');
}
export const PUT = withErrorHandler(handle);
`,
  );
  const { status, output } = run(root);
  assert.equal(status, 0, output);
});

// AUDIT-ENTERPRISE-ROUTE-TEXT-CREDIT-01: acting on the resolved set means a call
// the handler runs, not a string or a helper nothing calls.
for (const [label, extra] of [
  ['an unused string', 'const note = "held.has(\'members.manage\')";'],
  [
    'a helper nothing calls',
    "function neverCalled(held) {\n  return held.has('members.manage');\n}",
  ],
]) {
  test(`a resolver-only handler is not acting on the set through ${label}`, () => {
    const root = fixture();
    writeFile(
      root,
      SPEND_LIMIT,
      `
import { resolveOrganizationPermissions } from '@/lib/services/organization-permission-service';
${extra}
async function handle() {
  await resolveOrganizationPermissions('org', 'user');
}
export const PUT = handle;
`,
    );
    const { status, output } = run(root);
    assert.equal(status, 1, output);
    assert.match(output, /never act on them/);
  });
}

for (const [label, replacement] of [
  ['void string data', "void 'roles.manage';"],
  ['an unused constant', "const unused = ['roles.manage'];"],
  ['a type annotation', "let pending: 'roles.manage' | null = null;"],
]) {
  test(`a permission named only in ${label} is not consulted`, () => {
    const root = fixture();
    writeFile(
      root,
      RETENTION,
      fs
        .readFileSync(path.join(root, RETENTION), 'utf8')
        .replace(
          "await requireMemberPermission('org', 'user', 'roles.manage', 'no');",
          replacement,
        ),
    );
    const { status, output } = run(root);
    assert.equal(status, 1, output);
    assert.match(output, /no server decision asks/);
    assert.match(output, /admin\.roles\.manage/);
  });
}

test('a permission held in a constant the decision reads is consulted', () => {
  const root = fixture();
  writeFile(
    root,
    RETENTION,
    fs
      .readFileSync(path.join(root, RETENTION), 'utf8')
      .replace(
        "await requireMemberPermission('org', 'user', 'roles.manage', 'no');",
        "const REQUIRED = 'roles.manage';\n  await requireMemberPermission('org', 'user', REQUIRED, 'no');",
      ),
  );
  const { status, output } = run(root);
  assert.equal(status, 0, output);
});

test('an area named only in a string is not an area-level call', () => {
  const root = fixture();
  writeFile(
    root,
    RETENTION,
    fs
      .readFileSync(path.join(root, RETENTION), 'utf8')
      .replace(
        /await requireMemberPermission\('org', 'user', 'admin\.roles\.view', 'no'\);/,
        'const note = "adminPermissionLevel(held, \'roles\')";',
      ),
  );
  const { status, output } = run(root);
  assert.equal(status, 1, output);
  assert.match(output, /admin\.roles\.view/);
});

// AUDIT-ORG-PERMISSION-RLS-CONNECTION-TEXT-CREDIT-01: the row-policy route has to
// run its write on the scoped connection, not mention it.
for (const [label, body] of [
  [
    'a string naming the scoped connection',
    `
import { getNeonDb } from '@/lib/server/neon-db';
const NOTE = 'getUserScopedDb(request)';
async function handle(request) {
  await getNeonDb().query('delete from public.TABLE');
}
export const DELETE = handle;
`,
  ],
  [
    'a scoped connection opened in a function nothing calls',
    `
import { getUserScopedDb } from '@/lib/server/rls-db';
import { getNeonDb } from '@/lib/server/neon-db';
async function unused(request) {
  return getUserScopedDb(request);
}
async function handle(request) {
  await getNeonDb().query('delete from public.TABLE');
}
export const DELETE = handle;
`,
  ],
  [
    'a write on the raw connection beside the scoped one',
    `
import { getUserScopedDb } from '@/lib/server/rls-db';
import { getNeonDb } from '@/lib/server/neon-db';
async function handle(request) {
  await getUserScopedDb(request);
  await getNeonDb().query('delete from public.TABLE');
}
export const DELETE = handle;
`,
  ],
]) {
  test(`a row-policy route fails with ${label}`, () => {
    const root = fixture();
    const [[relative, table]] = [...RLS_ENFORCED_ROUTES];
    writeFile(root, path.join('apps/web', relative), body.replace('TABLE', table));
    const { status, output } = run(root);
    assert.equal(status, 1, output);
    assert.match(output, /writes on a connection row policies do not govern/);
  });
}

test('a row-policy route that hands the scoped connection to a wrapped handler passes', () => {
  const root = fixture();
  const [[relative, table]] = [...RLS_ENFORCED_ROUTES];
  writeFile(
    root,
    path.join('apps/web', relative),
    `
import { getUserScopedDb } from '@/lib/server/rls-db';
import { withErrorHandler } from '@/lib/error-handler';
import { unshare } from '@/lib/services/unshare';
async function handle(request) {
  const { db } = await getUserScopedDb(request);
  await unshare(db, 'public.${table}');
}
export const DELETE = withErrorHandler(handle);
`,
  );
  const { status, output } = run(root);
  assert.equal(status, 0, output);
});

// AUDIT-DB-SCOPE-TOKEN-AS-PREDICATE-01 (organization row policy): the policy has
// to call the permission helper, not carry its name as data or a comment.
for (const [label, usingClause] of [
  [
    'a comparison of identical string literals',
    "('app_has_org_permission' = 'app_has_org_permission')",
  ],
  ['a SQL line comment', '(true) -- public.app_has_org_permission(organization_id)'],
  ['a quoted identifier', '("app_org_resource_is_manageable" is not null)'],
]) {
  test(`a write policy that names the helper only in ${label} does not ask the grid`, () => {
    const root = fixture();
    for (const table of RLS_ENFORCED_ROUTES.values()) {
      writeFile(
        root,
        `apps/web/db/neon/0001_${table}.sql`,
        `create policy ${table}_owner_delete\n  on public.${table} for delete to app_rls\n  using ${usingClause};\n`,
      );
    }
    const { status, output } = run(root);
    assert.equal(status, 1, output);
    assert.match(output, /no write policy that asks the grid/);
  });
}

// AUDIT-ENTERPRISE-ROUTE-TEXT-CREDIT-01: a handler is a handler however it is exported,
// and naming a check as a value is not running it.
for (const [label, route] of [
  ['a destructured export', 'export const { PUT } = handlers;\n'],
  ['a re-export from another module', "export { PUT } from './impl';\n"],
  [
    'an aliased export list',
    'async function handle() { return null; }\nexport { handle as PUT };\n',
  ],
]) {
  test(`a mutating handler exported as ${label} that checks nothing is measured`, () => {
    const root = fixture();
    writeFile(root, SPEND_LIMIT, route);
    if (label === 'a re-export from another module') {
      writeFile(
        root,
        SPEND_LIMIT.replace('route.ts', 'impl.ts'),
        'export const PUT = async () => null;\n',
      );
    }
    const { status, output } = run(root);
    assert.equal(status, 1, output);
    assert.match(output, /reach no permission check/);
    assert.match(output, /spend-limit/);
  });
}

test('a handler exported as a re-export reaches the check the other module runs', () => {
  const root = fixture();
  writeFile(root, SPEND_LIMIT, "export { PUT } from './impl';\n");
  writeFile(
    root,
    SPEND_LIMIT.replace('route.ts', 'impl.ts'),
    `
import { requireMemberPermission } from '@/lib/services/organization-permission-service';
export async function PUT() {
  await requireMemberPermission('org', 'user', 'policy.manage', 'no');
}
`,
  );
  const { status, output } = run(root);
  assert.equal(status, 0, output);
});

test('a permission check passed to String or logged is not a permission check', () => {
  for (const inert of [
    'String(requireMemberPermission)',
    'console.log(requireMemberPermission)',
    'logger.info(requireMemberPermission)',
    'JSON.stringify({ check: requireMemberPermission })',
  ]) {
    const root = fixture();
    writeFile(
      root,
      SPEND_LIMIT,
      `
import { requireMemberPermission } from '@/lib/services/organization-permission-service';
async function handle() {
  const label = ${inert};
  return label;
}
export const PUT = handle;
`,
    );
    const { status, output } = run(root);
    assert.equal(status, 1, `${inert}\n${output}`);
    assert.match(output, /reach no permission check/);
  }
});

test('a local function that asks the grid, handed only to String, is not a check that ran', () => {
  const root = fixture();
  writeFile(
    root,
    SPEND_LIMIT,
    `
import { requireMemberPermission } from '@/lib/services/organization-permission-service';
async function check() {
  await requireMemberPermission('org', 'user', 'policy.manage', 'no');
}
async function handle() {
  return String(check);
}
export const PUT = handle;
`,
  );
  const { status, output } = run(root);
  assert.equal(status, 1, output);
  assert.match(output, /reach no permission check/);
});

test('a local check handed to a wrapper that runs it still counts', () => {
  const root = fixture();
  writeFile(
    root,
    SPEND_LIMIT,
    `
import { requireMemberPermission } from '@/lib/services/organization-permission-service';
async function handle() {
  await requireMemberPermission('org', 'user', 'policy.manage', 'no');
}
export const PUT = withErrorHandler(handle);
`,
  );
  const { status, output } = run(root);
  assert.equal(status, 0, output);
});

test('a star re-export hands on the handlers its target reaches, and is judged by them', () => {
  const unchecked = fixture();
  writeFile(unchecked, SPEND_LIMIT, "export * from './impl';\n");
  writeFile(
    unchecked,
    SPEND_LIMIT.replace('route.ts', 'impl.ts'),
    'export const PUT = async () => null;\n',
  );
  const refused = run(unchecked);
  assert.equal(refused.status, 1, refused.output);
  assert.match(refused.output, /reach no permission check/);

  const checked = fixture();
  writeFile(checked, SPEND_LIMIT, "export * from './impl';\n");
  writeFile(
    checked,
    SPEND_LIMIT.replace('route.ts', 'impl.ts'),
    `
import { requireMemberPermission } from '@/lib/services/organization-permission-service';
export async function PUT() {
  await requireMemberPermission('org', 'user', 'policy.manage', 'no');
}
`,
  );
  const admitted = run(checked);
  assert.equal(admitted.status, 0, admitted.output);
});
