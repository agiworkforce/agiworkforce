#!/usr/bin/env node
/**
 * Every statement over a membership table names the workspace it means.
 *
 * Membership, invitations, role grants and group mappings are the tables that
 * decide who may do what, so a statement over one of them that carries no
 * organization predicate reads or writes across tenants. This enumerates them
 * from the SQL in the source rather than from a list of places to look: every
 * template and quoted statement in apps/web that touches one of the tables the
 * migrations define with an `organization_id` column, each checked for that
 * column in its own text. Statements that are correct without it are declared
 * one at a time with the reason, and a declaration that stops matching fails.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

import { awaitsRevocationAfter, revokedExitSite } from './check-membership-exit-revocation.mjs';
import { stripComments } from './lib/module-graph.mjs';
import { sqlLiterals } from './lib/source-sql-literals.mjs';
import {
  sqlConstrainsColumn,
  sqlPredicateCalls,
  sqlUnscopedRelations,
} from './lib/project-context-boundary.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rootIndex = process.argv.indexOf('--root');
const scanRoot = rootIndex >= 0 ? path.resolve(process.argv[rootIndex + 1]) : repoRoot;

const WEB = path.join(scanRoot, 'apps/web');
const MIGRATIONS = path.join(WEB, 'db/neon');
const SCAN_DIRS = ['lib', 'app'];

/**
 * The tables that answer "who is in this workspace and what may they do".
 * Each must carry organization_id in the schema, or this guard is looking at
 * the wrong thing and says so.
 */
export const MEMBERSHIP_TABLES = [
  'organization_members',
  'organization_invitations',
  'organization_member_roles',
  'organization_group_roles',
  'organization_group_managers',
  'organization_group_members',
  'organization_admin_delegations',
  'organization_project_access',
  'scim_group_members',
];

/** A statement names its workspace by evaluating it, never by projecting or quoting it. */
function namesWorkspace(statement) {
  return (
    sqlConstrainsColumn(statement, ['organization_id']) ||
    sqlPredicateCalls(statement, ['current_app_org_id', 'app_has_org_permission'])
  );
}

/** A statement that ends somebody's membership, and the revocation it owes. */
const ENDS_MEMBERSHIP =
  /delete\s+from\s+(?:public\.)?organization_members\b|update\s+(?:public\.)?organization_members[\s\S]*?status\s*=\s*'(?:suspended|deprovisioned)'/i;

/**
 * Where the delete and the revocation sit in different modules, the caller that
 * owes it is named here and checked: it must call the ending function AND
 * revoke. A caller that stops doing either fails.
 */
export const REVOCATION_AT_CALLER = [
  {
    file: 'apps/web/lib/services/organization-membership-service.ts',
    symbol: 'leaveOrganization',
    caller: 'apps/web/app/api/settings/organization/leave/route.ts',
  },
  {
    file: 'apps/web/lib/services/organization-member-admin-service.ts',
    symbol: 'removeMember',
    caller: 'apps/web/app/api/settings/team/[memberId]/route.ts',
  },
  {
    file: 'apps/web/lib/services/organization-member-admin-service.ts',
    symbol: 'removeMember',
    caller: 'apps/web/app/api/settings/organization/members/[userId]/route.ts',
  },
];

/**
 * Statements whose correctness does not depend on a workspace predicate, with
 * the reason each one reads or writes across workspaces. An entry that matches
 * nothing is stale and fails: the code it apologised for has moved on.
 */
export const CROSS_WORKSPACE_STATEMENTS = [
  {
    file: 'apps/web/lib/services/entitlement-resolution.ts',
    match: /^select 1 as member from public\.organization_members where user_id = \$1 limit 1$/,
    reason:
      'the caller-scoped self-membership existence probe decides whether a failed seat lookup must throw; it reads no member data and must consider every workspace the authenticated user belongs to',
  },
  {
    file: 'apps/web/lib/server/sso/sso-access.ts',
    match:
      /^select organization_id, role from organization_members where user_id = \$1 and status = 'active'$/,
    reason:
      'the SSO gate asks whether the signed-in account administers any workspace with enterprise sign-on, so it reads all of that account’s own memberships; authorizeSSORequest passes the authenticated user, and every connection change then proves the role in its own workspace with requireOrgRole',
  },
  {
    file: 'apps/web/app/api/admin/sso/route.ts',
    match:
      /^select organization_id from organization_members where user_id = \$1 and role in \('owner', 'admin'\) and status = 'active'$/,
    reason:
      'the connection list without a named workspace covers the ones the authenticated caller owns or administers, so it reads that account’s own memberships; the connections are then read by those ids only',
  },
  {
    file: 'apps/web/lib/services/organization-invitation-service.ts',
    match: /set status = 'expired'[\s\S]*?where status = 'pending'/,
    reason:
      'the sweep retires every workspace’s lapsed invitations; a workspace predicate would leave the rest pending forever',
  },
  {
    file: 'apps/web/lib/services/organization-invitation-service.ts',
    match: /where token_hash = \$1/,
    reason:
      'an invitation link names no workspace until the token is looked up; the single-use hash is what finds the one it belongs to',
  },
  {
    file: 'apps/web/lib/services/organization-invitation-service.ts',
    match: /set status = 'accepted'/,
    reason:
      'the row was already resolved from a single-use token hash inside this transaction, so its primary key is the scope',
  },
  {
    file: 'apps/web/lib/services/organization-invitation-service.ts',
    match: /set status = 'declined'/,
    reason:
      'the row was already resolved from a single-use token hash inside this transaction, so its primary key is the scope',
  },
  {
    file: 'apps/web/lib/server/account-erasure.ts',
    match:
      /hold\.organization_id in \(\s*select organization_id\s+from public\.organization_members\s+where user_id = \$1/,
    reason:
      'erasure is refused while any legal hold in any workspace the subject belongs to preserves them, so the membership lookup must span every workspace',
  },
  {
    file: 'apps/web/lib/server/data-export-archive.ts',
    match:
      /^select organization_id\s+from organization_members\s+where user_id = \$1\s+and status = 'active'\s+order by joined_at asc, organization_id asc$/,
    reason:
      'an account export carries one section per workspace the person belongs to, so it lists every active membership of that one account',
  },
  {
    file: 'apps/web/lib/services/governing-organizations.ts',
    match:
      /select m\.organization_id, 1 as priority\s+from public\.organization_members m\s+where m\.user_id = \$1/,
    reason:
      'an account-level control binds against every organization the caller belongs to and must not let the request choose the scope',
  },
  {
    file: 'apps/web/app/api/admin/directory-sync/directory-sync-access.ts',
    match:
      /^select organization_id, role\s+from organization_members\s+where user_id = \$1 and role in \('owner', 'admin'\) and status = 'active'\s+order by joined_at asc$/,
    reason:
      'the caller names no workspace until their own owner or admin memberships are read; the requested workspace is then checked against that list',
  },
  {
    file: 'apps/web/app/api/settings/organization/route.ts',
    match: /where user_id = \$1 and role = 'owner'\s+order by joined_at asc\s+limit 1$/,
    reason:
      'a person may own one workspace, so creating another checks every workspace they already own; a workspace predicate would let a second owned workspace through',
  },
  {
    file: 'apps/web/app/api/user/export/route.ts',
    match:
      /^select organization_id, role, provisioning_source, provisioned_at, joined_at\s+from organization_members where user_id = \$1$/,
    reason:
      'the export lists every membership of the exporting account, which is the data subject’s own record across workspaces',
  },
];

function walk(directory, files = []) {
  let entries;
  try {
    entries = fs.readdirSync(directory, { withFileTypes: true });
  } catch {
    return files;
  }
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== '__tests__' && entry.name !== 'node_modules') walk(full, files);
      continue;
    }
    if (!/\.tsx?$/.test(entry.name)) continue;
    if (entry.name.includes('.test.') || entry.name.endsWith('.fixture.ts')) continue;
    files.push(full);
  }
  return files;
}

function resolvesTo(specifier, fromFile, targetFile) {
  const base = specifier.startsWith('@/')
    ? path.posix.join('apps/web', specifier.slice(2))
    : specifier.startsWith('.')
      ? path.posix.join(path.posix.dirname(fromFile), specifier)
      : null;
  return (
    base !== null &&
    ['', '.ts', '.tsx', '/index.ts', '/index.tsx'].some((ext) => `${base}${ext}` === targetFile)
  );
}

/** Where `source` calls `symbol`, bound by an import of the module that owns it. */
function callsOf(file, source, symbol, owner) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const locals = new Set();
  for (const statement of tree.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
      continue;
    }
    if (!resolvesTo(statement.moduleSpecifier.text, file, owner)) continue;
    const named = statement.importClause?.namedBindings;
    if (!named || !ts.isNamedImports(named)) continue;
    for (const element of named.elements) {
      if ((element.propertyName ?? element.name).text === symbol) locals.add(element.name.text);
    }
  }
  const offsets = [];
  const visit = (node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      locals.has(node.expression.text)
    ) {
      offsets.push(node.getStart());
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return offsets;
}

function lineOf(source, statement) {
  const at = source.indexOf(statement);
  return at < 0 ? 0 : source.slice(0, at).split('\n').length;
}

/** Every table the migrations give an organization_id column. */
function schemaScopedTables() {
  const scoped = new Set();
  let names;
  try {
    names = fs.readdirSync(MIGRATIONS).filter((name) => name.endsWith('.sql'));
  } catch {
    return scoped;
  }
  for (const name of names.sort()) {
    const source = stripComments(fs.readFileSync(path.join(MIGRATIONS, name), 'utf8'));
    const tables = /create table (?:if not exists )?public\.([a-z_]+)\s*\(([\s\S]*?)\n\);/gi;
    let match;
    while ((match = tables.exec(source))) {
      if (/\borganization_id\b/i.test(match[2])) scoped.add(match[1].toLowerCase());
    }
    const added =
      /alter table public\.([a-z_]+)[\s\S]{0,400}?add column (?:if not exists )?organization_id/gi;
    while ((match = added.exec(source))) scoped.add(match[1].toLowerCase());
  }
  return scoped;
}

function relative(file) {
  return path.relative(scanRoot, file).replace(/\\/gu, '/');
}

function main() {
  const scoped = schemaScopedTables();
  const failures = [];

  const unscopedTables = MEMBERSHIP_TABLES.filter((table) => !scoped.has(table));
  if (unscopedTables.length > 0) {
    failures.push(
      `${unscopedTables.length} membership table(s) have no organization_id in the schema.\n` +
        '  A table that does not name its workspace cannot be isolated by one.\n' +
        unscopedTables.map((table) => `  ${table}`).join('\n'),
    );
  }

  const exitRevoked = revokedExitSite(scanRoot);
  const tablePattern = new RegExp(`\\b(?:public\\.)?(${MEMBERSHIP_TABLES.join('|')})\\b`);
  const leaks = [];
  const unrevoked = [];
  const usedDeclarations = new Set();
  const usedCallers = new Set();
  let scanned = 0;
  let declared = 0;
  let endings = 0;

  for (const directory of SCAN_DIRS) {
    for (const file of walk(path.join(WEB, directory)).sort()) {
      const fileRelative = relative(file);
      const source = stripComments(fs.readFileSync(file, 'utf8'));
      if (!tablePattern.test(source)) continue;
      for (const { sql: statement } of sqlLiterals(source, fileRelative)) {
        if (!tablePattern.test(statement)) continue;
        scanned += 1;
        if (ENDS_MEMBERSHIP.test(statement)) {
          endings += 1;
          const delegated = REVOCATION_AT_CALLER.filter((entry) => entry.file === fileRelative);
          const endsAt = source.indexOf(statement);
          const revoked =
            awaitsRevocationAfter(fileRelative, source, endsAt) ||
            exitRevoked(fileRelative, source, endsAt);
          if (delegated.length === 0 && !revoked) {
            unrevoked.push(
              `${fileRelative}:${lineOf(source, statement)}  ${statement.replace(/\s+/g, ' ').trim().slice(0, 100)}`,
            );
          }
          for (const entry of delegated) {
            usedCallers.add(entry);
            const callerPath = path.join(scanRoot, entry.caller);
            const caller = fs.existsSync(callerPath)
              ? stripComments(fs.readFileSync(callerPath, 'utf8'))
              : '';
            const revokedAfterCall = callsOf(entry.caller, caller, entry.symbol, entry.file).some(
              (offset) => awaitsRevocationAfter(entry.caller, caller, offset),
            );
            if (!revokedAfterCall) {
              unrevoked.push(
                `${entry.caller} no longer both calls ${entry.symbol} and revokes its credentials`,
              );
            }
          }
        }
        if (sqlUnscopedRelations(statement, MEMBERSHIP_TABLES, namesWorkspace).length === 0) {
          continue;
        }
        const declaration = CROSS_WORKSPACE_STATEMENTS.find(
          (entry) => entry.file === fileRelative && entry.match.test(statement),
        );
        if (declaration) {
          usedDeclarations.add(declaration);
          declared += 1;
          continue;
        }
        leaks.push(
          `${fileRelative}:${lineOf(source, statement)}  ${statement.replace(/\s+/g, ' ').trim().slice(0, 120)}`,
        );
      }
    }
  }

  const stale = CROSS_WORKSPACE_STATEMENTS.filter(
    (entry) => !usedDeclarations.has(entry) && fs.existsSync(path.join(scanRoot, entry.file)),
  );
  for (const entry of REVOCATION_AT_CALLER) {
    if (usedCallers.has(entry) || !fs.existsSync(path.join(scanRoot, entry.file))) continue;
    unrevoked.push(
      `${entry.file} no longer ends a membership; drop its REVOCATION_AT_CALLER entry`,
    );
  }

  if (leaks.length > 0) {
    failures.push(
      `${leaks.length} membership statement(s) name no workspace.\n` +
        '  Constrain by organization_id, or declare the statement with the reason it spans workspaces.\n' +
        leaks.map((entry) => `  ${entry}`).join('\n'),
    );
  }
  if (unrevoked.length > 0) {
    failures.push(
      `${unrevoked.length} statement(s) end a membership without revoking what it authorized.\n` +
        '  Dropping the row stops the next request; sessions, API keys and device tokens are\n' +
        '  already live. Call deprovisionMember in the same module.\n' +
        unrevoked.map((entry) => `  ${entry}`).join('\n'),
    );
  }
  if (stale.length > 0) {
    failures.push(
      `${stale.length} cross-workspace declaration(s) match nothing any more.\n` +
        '  Delete them; the set may only shrink.\n' +
        stale.map((entry) => `  ${entry.file}  ${entry.match}`).join('\n'),
    );
  }

  if (failures.length > 0) {
    console.error(`check:membership-isolation failed.\n\n${failures.join('\n\n')}\n`);
    process.exit(1);
  }

  console.log(
    `check:membership-isolation, ${scanned} statement(s) over ${MEMBERSHIP_TABLES.length} ` +
      `membership table(s) each name their workspace, ${declared} declared as crossing one ` +
      `deliberately, ${endings} membership ending(s) each revoking what they authorized, ` +
      `${scoped.size} workspace-scoped tables in the schema.`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
