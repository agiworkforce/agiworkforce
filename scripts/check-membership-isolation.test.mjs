import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  CROSS_WORKSPACE_STATEMENTS,
  MEMBERSHIP_TABLES,
  REVOCATION_AT_CALLER,
} from './check-membership-isolation.mjs';
import { makeTempDir } from './lib/test-temp-dir.mjs';

const script = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'check-membership-isolation.mjs',
);
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function writeFile(root, relative, contents) {
  const target = path.join(root, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, contents);
}

function fixture() {
  const root = makeTempDir('membership-isolation-');
  for (const table of MEMBERSHIP_TABLES) {
    writeFile(
      root,
      `apps/web/db/neon/0001_${table}.sql`,
      `create table if not exists public.${table} (\n  id uuid primary key,\n  organization_id uuid not null,\n  user_id text not null\n);\n`,
    );
  }
  writeFile(
    root,
    'apps/web/lib/services/team-service.ts',
    'export async function listMembers(db, organizationId) {\n  return db.query(`select user_id from public.organization_members where organization_id = $1`, [organizationId]);\n}\n',
  );
  // The declared cross-workspace statements have to be present, or every run
  // would report them stale and no other case could be seen.
  writeFile(
    root,
    'apps/web/lib/services/organization-invitation-service.ts',
    [
      'export async function sweep(db) {',
      "  await db.execute(`update public.organization_invitations set status = 'expired' where status = 'pending' and expires_at <= now()`);",
      '}',
      'export async function accept(db, hash) {',
      "  const [row] = await db.query(`select id from public.organization_invitations where token_hash = $1 and status = 'pending'`, [hash]);",
      "  await db.execute(`update public.organization_invitations set status = 'accepted' where id = $1`, [row.id]);",
      '}',
      'export async function decline(db, id) {',
      "  await db.execute(`update public.organization_invitations set status = 'declined' where id = $1`, [id]);",
      '}',
      '',
    ].join('\n'),
  );
  const crossWorkspaceReads = {
    'apps/web/lib/server/account-erasure.ts': [
      'export const held = `select exists (',
      '         select 1',
      '           from public.legal_holds hold',
      '          where hold.released_at is null',
      '            and (',
      "              (hold.scope = 'member' and hold.subject_user_id = $1)",
      '              or (',
      "                hold.scope = 'custodian'",
      '                and exists (',
      '                  select 1',
      '                    from public.legal_hold_custodians custodian',
      '                   where custodian.hold_id = hold.id',
      '                     and custodian.user_id = $1',
      '                )',
      '              )',
      '              or (',
      "                hold.scope = 'organization'",
      '                and hold.organization_id in (',
      '                  select organization_id',
      '                    from public.organization_members',
      '                   where user_id = $1',
      '                )',
      '              )',
      '            )',
      '       ) as held`;',
      '',
    ].join('\n'),
    'apps/web/lib/server/data-export-archive.ts':
      "export const memberships = `select organization_id\n from organization_members\n where user_id = $1\n and status = 'active'\n order by joined_at asc, organization_id asc`;\n",
    'apps/web/lib/services/governing-organizations.ts':
      'export const governing = `select m.organization_id, 1 as priority\n from public.organization_members m\n where m.user_id = $1`;\n',
    'apps/web/app/api/admin/directory-sync/directory-sync-access.ts':
      "export const admins = `select organization_id, role\n from organization_members\n where user_id = $1 and role in ('owner', 'admin') and status = 'active'\n order by joined_at asc`;\n",
    'apps/web/app/api/settings/organization/route.ts':
      "export const owned = `select organization_id from public.organization_members\n where user_id = $1 and role = 'owner'\n order by joined_at asc\n limit 1`;\n",
    'apps/web/lib/server/sso/sso-access.ts':
      "export const administered = `select organization_id, role from organization_members where user_id = $1 and status = 'active'`;\n",
    'apps/web/app/api/admin/sso/route.ts':
      "export const listed = `select organization_id from organization_members where user_id = $1 and role in ('owner', 'admin') and status = 'active'`;\n",
    'apps/web/app/api/user/export/route.ts':
      'export const exported = `select organization_id, role, provisioning_source, provisioned_at, joined_at\n from organization_members where user_id = $1`;\n',
  };
  for (const [file, contents] of Object.entries(crossWorkspaceReads))
    writeFile(root, file, contents);
  for (const entry of CROSS_WORKSPACE_STATEMENTS) {
    if (fs.existsSync(path.join(root, entry.file))) continue;
    writeFile(root, entry.file, 'export const nothing = null;\n');
  }
  writeFile(
    root,
    'apps/web/lib/services/entitlement-resolution.ts',
    "export async function holdsWorkspaceMembership(db, userId) { return db.query('select 1 as member from public.organization_members where user_id = $1 limit 1', [userId]); }\n",
  );
  return root;
}

test('the repository scopes membership reads or declares their exact purpose', () => {
  const { status, output } = run(REPO_ROOT);
  assert.equal(status, 0, output);
});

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

test('passes when every membership statement names its workspace', () => {
  const root = fixture();
  const { status, output } = run(root);
  assert.equal(status, 0, output);
  assert.match(
    output,
    new RegExp(`14 statement\\(s\\) over ${MEMBERSHIP_TABLES.length} membership table\\(s\\)`),
  );
});

test('the self-membership declaration does not excuse another read in its module', () => {
  const root = fixture();
  fs.appendFileSync(
    path.join(root, 'apps/web/lib/services/entitlement-resolution.ts'),
    "export async function otherMembers(db) { return db.query('select user_id from public.organization_members limit 1'); }\n",
  );
  const { status, output } = run(root);
  assert.equal(status, 1);
  assert.match(output, /name no workspace/);
});

test('a self-membership declaration is stale when its user predicate disappears', () => {
  const root = fixture();
  writeFile(
    root,
    'apps/web/lib/services/entitlement-resolution.ts',
    "export async function holdsWorkspaceMembership(db) { return db.query('select 1 as member from public.organization_members limit 1'); }\n",
  );
  const { status, output } = run(root);
  assert.equal(status, 1);
  assert.match(output, /name no workspace/);
  assert.match(output, /match nothing any more/);
});

test('fails on a membership statement with no workspace predicate', () => {
  const root = fixture();
  writeFile(
    root,
    'apps/web/lib/services/leaky-service.ts',
    "export async function all(db) {\n  return db.query(`select user_id from public.organization_members where role = 'owner'`);\n}\n",
  );
  const { status, output } = run(root);
  assert.equal(status, 1);
  assert.match(output, /name no workspace/);
  assert.match(output, /leaky-service/);
});

test('fails on a role-grant statement with no workspace predicate', () => {
  const root = fixture();
  writeFile(
    root,
    'apps/web/app/api/leaky/route.ts',
    "export async function POST(db) {\n  return db.query(`delete from public.organization_member_roles where user_id = $1`, ['u']);\n}\n",
  );
  const { status, output } = run(root);
  assert.equal(status, 1);
  assert.match(output, /organization_member_roles/);
});

test('accepts a statement the row policies scope by current_app_org_id', () => {
  const root = fixture();
  writeFile(
    root,
    'apps/web/lib/services/scoped-service.ts',
    'export async function all(db) {\n  return db.query(`select user_id from public.organization_invitations where current_app_org_id() is not null`);\n}\n',
  );
  const { status, output } = run(root);
  assert.equal(status, 0, output);
});

test('fails when a membership table loses its organization_id column', () => {
  const root = fixture();
  writeFile(
    root,
    'apps/web/db/neon/0001_organization_invitations.sql',
    'create table if not exists public.organization_invitations (\n  id uuid primary key,\n  email text not null\n);\n',
  );
  const { status, output } = run(root);
  assert.equal(status, 1);
  assert.match(output, /no organization_id in the schema/);
  assert.match(output, /organization_invitations/);
});

test('fails when a membership is ended without revoking what it authorized', () => {
  const root = fixture();
  writeFile(
    root,
    'apps/web/lib/services/offboarding.ts',
    'export async function remove(db, organizationId, userId) {\n  await db.execute(`delete from public.organization_members where organization_id = $1 and user_id = $2`, [organizationId, userId]);\n}\n',
  );
  const { status, output } = run(root);
  assert.equal(status, 1);
  assert.match(output, /without revoking what it authorized/);
});

test('accepts an ending whose own module revokes', () => {
  const root = fixture();
  writeFile(
    root,
    'apps/web/lib/services/offboarding.ts',
    'import { deprovisionMember } from "@/lib/services/deprovision-service";\nexport async function remove(db, organizationId, userId) {\n  await db.execute(`delete from public.organization_members where organization_id = $1 and user_id = $2`, [organizationId, userId]);\n  await deprovisionMember(db, null, { userId, organizationId });\n}\n',
  );
  const { status, output } = run(root);
  assert.equal(status, 0, output);
});

test('fails when the caller that owes a revocation stops doing it', () => {
  const root = fixture();
  const [entry] = REVOCATION_AT_CALLER;
  writeFile(
    root,
    entry.file,
    `export async function ${entry.symbol}(db, organizationId, userId) {\n  await db.execute(\`delete from public.organization_members where organization_id = $1 and user_id = $2\`, [organizationId, userId]);\n}\n`,
  );
  writeFile(root, entry.caller, `export const DELETE = async () => ${entry.symbol};\n`);
  const { status, output } = run(root);
  assert.equal(status, 1);
  assert.match(output, /no longer both calls/);
});

test('fails when a cross-workspace declaration matches nothing', () => {
  const root = fixture();
  const [first] = CROSS_WORKSPACE_STATEMENTS;
  writeFile(root, first.file, 'export const nothing = null;\n');
  const { status, output } = run(root);
  assert.equal(status, 1);
  assert.match(output, /match nothing any more/);
});

// AUDIT-MEMBERSHIP-ISOLATION-REVOKER-TEXT-CREDIT-01: the revocation has to run,
// awaited, after the ending statement, not merely be named in the module.
const END_MEMBERSHIP =
  'await db.execute(`delete from public.organization_members where organization_id = $1 and user_id = $2`, [organizationId, userId]);';
const DEPROVISION = "import { deprovisionMember } from '@/lib/services/deprovision-service';";

for (const [label, module] of [
  [
    'an unused import',
    `${DEPROVISION}\nexport async function remove(db, organizationId, userId) {\n  ${END_MEMBERSHIP}\n}\n`,
  ],
  [
    'a function nothing calls',
    `${DEPROVISION}\nexport async function remove(db, organizationId, userId) {\n  ${END_MEMBERSHIP}\n}\nasync function never(db, organizationId, userId) {\n  await deprovisionMember(db, null, { userId, organizationId });\n}\n`,
  ],
  [
    'a string',
    `export async function remove(db, organizationId, userId) {\n  ${END_MEMBERSHIP}\n  return 'deprovisionMember(db)';\n}\n`,
  ],
  [
    'a call before the ending',
    `${DEPROVISION}\nexport async function remove(db, organizationId, userId) {\n  await deprovisionMember(db, null, { userId, organizationId });\n  ${END_MEMBERSHIP}\n}\n`,
  ],
]) {
  test(`fails when the module only revokes through ${label}`, () => {
    const root = fixture();
    writeFile(root, 'apps/web/lib/services/offboarding.ts', module);
    const { status, output } = run(root);
    assert.equal(status, 1, output);
    assert.match(output, /without revoking what it authorized/);
    assert.match(output, /offboarding\.ts/);
  });
}

for (const [label, caller] of [
  [
    'names the ending only in a string',
    (entry) =>
      `${DEPROVISION}\nexport async function DELETE() {\n  const note = '${entry.symbol}(db)';\n  await deprovisionMember(db, null, { userId, organizationId });\n}\n`,
  ],
  [
    'revokes before it ends the membership',
    (entry) =>
      `import { ${entry.symbol} } from '@/${entry.file.replace(/^apps\/web\//, '').replace(/\.ts$/, '')}';\n${DEPROVISION}\nexport async function DELETE() {\n  await deprovisionMember(db, null, { userId, organizationId });\n  await ${entry.symbol}(db, organizationId, userId);\n}\n`,
  ],
  [
    'keeps the revocation in a function nothing calls',
    (entry) =>
      `import { ${entry.symbol} } from '@/${entry.file.replace(/^apps\/web\//, '').replace(/\.ts$/, '')}';\n${DEPROVISION}\nexport async function DELETE() {\n  await ${entry.symbol}(db, organizationId, userId);\n}\nasync function never() {\n  await deprovisionMember(db, null, { userId, organizationId });\n}\n`,
  ],
]) {
  test(`fails when the caller that owes a revocation ${label}`, () => {
    const root = fixture();
    const [entry] = REVOCATION_AT_CALLER;
    writeFile(
      root,
      entry.file,
      `export async function ${entry.symbol}(db, organizationId, userId) {\n  ${END_MEMBERSHIP}\n}\n`,
    );
    writeFile(root, entry.caller, caller(entry));
    const { status, output } = run(root);
    assert.equal(status, 1, output);
    assert.match(output, /no longer both calls/);
  });
}

test('accepts a caller that ends the membership and then revokes', () => {
  const root = fixture();
  for (const entry of REVOCATION_AT_CALLER) {
    writeFile(
      root,
      entry.file,
      `export async function ${entry.symbol}(db, organizationId, userId) {\n  ${END_MEMBERSHIP}\n}\n`,
    );
  }
  for (const entry of REVOCATION_AT_CALLER) {
    writeFile(
      root,
      entry.caller,
      `import { ${entry.symbol} as end } from '@/${entry.file.replace(/^apps\/web\//, '').replace(/\.ts$/, '')}';\n${DEPROVISION}\nexport async function DELETE() {\n  await end(db, organizationId, userId);\n  await deprovisionMember(db, null, { userId, organizationId });\n}\n`,
    );
  }
  const { status, output } = run(root);
  assert.equal(status, 0, output);
});

// AUDIT-DB-SCOPE-TOKEN-AS-PREDICATE-01 (membership): the workspace has to be a
// condition the statement evaluates, not a projected column or a comment.
for (const [label, sql] of [
  [
    'a projection',
    "select user_id, organization_id from public.organization_members where role = 'owner'",
  ],
  [
    'a SQL comment',
    "select user_id from public.organization_members /* organization_id */ where role = 'owner'",
  ],
  [
    'a quoted value',
    "select user_id from public.organization_members where role = 'organization_id'",
  ],
  [
    'a tautology',
    'select user_id from public.organization_members where organization_id = organization_id',
  ],
]) {
  test(`fails on a membership statement whose workspace is only ${label}`, () => {
    const root = fixture();
    writeFile(
      root,
      'apps/web/lib/services/leaky-service.ts',
      `export async function all(db) {\n  return db.query(\`${sql}\`);\n}\n`,
    );
    const { status, output } = run(root);
    assert.equal(status, 1, output);
    assert.match(output, /name no workspace/);
    assert.match(output, /leaky-service/);
  });
}
