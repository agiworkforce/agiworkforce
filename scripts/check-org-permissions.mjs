#!/usr/bin/env node
/**
 * Every organization-scoped mutating route decides server side, by asking for a
 * permission the contract names.
 *
 * The permission grid is only worth what the routes ask of it, so this
 * enumerates the route tree rather than a hand-written list: every POST, PUT,
 * PATCH and DELETE under the two workspace consoles, each handler resolved
 * through its own identifier graph to a call that consults
 * organization_member_permissions. A handler that reaches none of them is
 * deciding by something other than the grid, or by nothing at all. Terminals
 * are keyed by owning module, so a same-named local helper never counts. The
 * self-service routes act on the caller's own membership and are declared with
 * their reason, as is every place a Primary Owner is read off the membership
 * row, which is where the contract says that one fact lives.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

import { createResolver, stripComments } from './lib/module-graph.mjs';
import { maskSqlText } from './lib/project-context-boundary.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rootIndex = process.argv.indexOf('--root');
const scanRoot = rootIndex >= 0 ? path.resolve(process.argv[rootIndex + 1]) : repoRoot;

const WEB = path.join(scanRoot, 'apps/web');
const PERMISSIONS_CONTRACT = path.join(
  scanRoot,
  'packages/contracts/types/src/enterprise/permissions.ts',
);

const CONSOLE_ROOTS = ['app/api/settings/organization', 'app/api/settings/team'];
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const PERMISSION_SERVICE = 'apps/web/lib/services/organization-permission-service.ts';

/** Refuses on its own, so reaching one is the whole decision. */
export const ASSERTING_TERMINALS = [
  [PERMISSION_SERVICE, 'requireMemberPermission'],
  [PERMISSION_SERVICE, 'requireOrganizationPermission'],
  [PERMISSION_SERVICE, 'requirePermission'],
  [
    'apps/web/app/api/settings/organization/workspace-access.ts',
    'requireWorkspaceConsolePermission',
  ],
  ['apps/web/lib/services/org-sharing-service.ts', 'requireSharingManager'],
  ['apps/web/lib/services/org-sharing-service.ts', 'requireProjectSharingRight'],
  ['apps/web/lib/services/organization-membership-service.ts', 'requireOrganizationOwner'],
];

/** Hands back the grid's answer; the handler still has to act on it. */
export const RESOLVING_TERMINALS = [
  [PERMISSION_SERVICE, 'resolveOrganizationPermissions'],
  [PERMISSION_SERVICE, 'resolveOrganizationAccess'],
  [PERMISSION_SERVICE, 'resolveActiveOrganizationAccess'],
  ['apps/web/app/api/settings/organization/workspace-access.ts', 'resolveWorkspaceConsoleAccess'],
  ['apps/web/lib/resources/resource-acl.ts', 'canPerformOnOrganization'],
];

/** How a handler acts on a resolved permission set: a call it runs, never text. */
const DECIDING_CALLS = new Set([
  'missingOrganizationPermissions',
  'hasOrganizationPermission',
  'canPerformOnOrganization',
]);
const PERMISSION_ID = /^[a-z][a-z.]*\.[a-z]+$/;

/**
 * Routes whose write is gated by a per-command row policy rather than by a
 * call. The named table must carry a policy that asks the grid, and the route
 * must take the row-level-security connection, or the entry is a fiction.
 */
export const RLS_ENFORCED_ROUTES = new Map([
  [
    'app/api/settings/organization/shared/artifacts/[artifactId]/route.ts',
    'organization_shared_artifacts',
  ],
  [
    'app/api/settings/organization/shared/conversations/[sharedSessionId]/route.ts',
    'organization_shared_sessions',
  ],
]);

const MIGRATIONS = path.join(WEB, 'db/neon');
const SCOPED_CONNECTION_MODULE = 'apps/web/lib/server/rls-db.ts';
const UNSCOPED_CONNECTIONS = new Set(['getNeonDb', 'getNeonChatDb', 'getStripeWebhookDb']);
const PERMISSION_SQL_HELPERS = [
  'app_has_org_permission',
  'app_org_resource_is_manageable',
  'app_row_is_visible',
];

/** Routes that act on the caller's own membership, so no grant applies. */
export const SELF_SERVICE_ROUTES = new Map([
  [
    'app/api/settings/organization/active/route.ts',
    'the workspace switch writes the caller’s own selection and proves membership first',
  ],
  [
    'app/api/settings/organization/leave/route.ts',
    'leaving removes the caller’s own membership and nobody else’s',
  ],
  [
    'app/api/settings/team/invitations/accept/route.ts',
    'accepting is bound to the invited address and confers only the invited role',
  ],
]);

/**
 * The Primary Owner is answered by the membership row rather than by a grant,
 * so these comparisons are the contract, not a shortcut around it. The set may
 * only shrink: an entry whose file no longer compares is an error.
 */
export const PRIMARY_OWNER_ROLE_READS = new Map([
  [
    'apps/web/lib/services/organization-permission-service.ts',
    'builds the AuthorizationSubject the decision function reads',
  ],
  [
    'apps/web/lib/services/organization-membership-service.ts',
    'owns the gates for lifecycle acts and usage-credit fast-mode activation only the Primary Owner may perform',
  ],
  [
    'apps/web/lib/services/organization-member-admin-service.ts',
    'the owner invariant asks whether the target is the owner, not whether the actor may act',
  ],
  [
    'apps/web/lib/services/workspace-posture-service.ts',
    'counts how many owners a workspace has, and decides nothing',
  ],
]);

const ROLE_COMPARISON = /\brole\s*(?:===|!==)\s*'(?:owner|admin|member|viewer)'/;
const PERMISSION_LITERAL = /'([a-z][a-z]*(?:\.[a-z]+)+)'/g;

const resolveSpecifier = createResolver({ '@/*': WEB });

function relative(file) {
  return path.relative(scanRoot, file).replace(/\\/gu, '/');
}

function readPermissionRegistry() {
  const source = fs.readFileSync(PERMISSIONS_CONTRACT, 'utf8');
  const areas = /export const ADMIN_PERMISSION_AREAS = \[([\s\S]*?)\] as const;/.exec(source);
  const features = /export const FEATURE_ORGANIZATION_PERMISSIONS = \[([\s\S]*?)\] as const;/.exec(
    source,
  );
  const aliases =
    /export const LEGACY_ORGANIZATION_PERMISSION_ALIASES[\s\S]*?Object\.freeze\(\{([\s\S]*?)\n\}\);/.exec(
      source,
    );
  if (!areas || !features || !aliases) {
    throw new Error(
      'check:org-permissions cannot read the permission registry; its shape in ' +
        'enterprise/permissions.ts changed and this reader has to follow it.',
    );
  }
  const registry = new Set();
  for (const [, key] of features[1].matchAll(/'([^']+)'/g)) registry.add(key);
  for (const [, area] of areas[1].matchAll(/'([^']+)'/g)) {
    registry.add(`admin.${area}.view`);
    registry.add(`admin.${area}.manage`);
  }
  for (const [, legacy] of aliases[1].matchAll(/'([^']+)':/g)) registry.add(legacy);
  return registry;
}

/** The 30 ids a custom role is built out of, and the legacy key each answers to. */
export function readCanonicalPermissions(contractPath = PERMISSIONS_CONTRACT) {
  const source = fs.readFileSync(contractPath, 'utf8');
  const areas = /export const ADMIN_PERMISSION_AREAS = \[([\s\S]*?)\] as const;/.exec(source);
  const features = /export const FEATURE_ORGANIZATION_PERMISSIONS = \[([\s\S]*?)\] as const;/.exec(
    source,
  );
  const aliases =
    /export const LEGACY_ORGANIZATION_PERMISSION_ALIASES[\s\S]*?Object\.freeze\(\{([\s\S]*?)\n\}\);/.exec(
      source,
    );
  if (!areas || !features || !aliases) {
    throw new Error(
      'check:org-permissions cannot read the permission registry; its shape in ' +
        'enterprise/permissions.ts changed and this reader has to follow it.',
    );
  }
  const canonical = [...features[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
  for (const [, area] of areas[1].matchAll(/'([^']+)'/g)) {
    canonical.push(`admin.${area}.view`, `admin.${area}.manage`);
  }
  const alias = new Map();
  for (const match of aliases[1].matchAll(/'([^']+)':\s*'([^']+)'/g)) {
    alias.set(match[1], match[2]);
  }
  return { canonical, alias };
}

/**
 * Permissions the console offers and no server decision consults, each naming
 * what governs that act instead. A custom role built out of one of these grants
 * nothing, so the set may only shrink: either a decision asks for it, or the
 * editor stops offering it.
 */
export const PERMISSIONS_NO_DECISION_ASKS = new Map([
  [
    'feature.content.view',
    'reading workspace content is bounded by the active-workspace scope, which binds every read to the organization the member resolved; no route asks the grid for it',
  ],
  [
    'admin.owners.view',
    'who owns a workspace is read off the membership row wherever it is needed, never through the grid',
  ],
  [
    'admin.owners.manage',
    'apps/web/lib/services/organization-membership-service.ts refuses a non-owner directly, so changing another owner is the Primary Owner’s alone',
  ],
  [
    'admin.directory.view',
    'directory sync and its log are served by the SCIM and admin surfaces, which gate on the platform admin check rather than on a workspace permission',
  ],
  [
    'admin.directory.manage',
    'directory sync is configured through the admin surfaces, which gate on the platform admin check rather than on a workspace permission',
  ],
  [
    'admin.audit.manage',
    'apps/web/app/api/settings/organization/audit/destination/route.ts asks policy.manage, and the export asks audit.read',
  ],
  [
    'admin.billing.manage',
    'apps/web/app/api/settings/organization/spend-limit/route.ts asks policy.manage; seats and plan are changed through the billing surfaces',
  ],
  [
    'admin.workspace.view',
    'workspace settings are read by any member through the organization route; only the write half asks workspace.settings',
  ],
  [
    'admin.ownership.view',
    'who the Primary Owner is comes off the membership row, not from the grid',
  ],
  [
    'admin.ownership.manage',
    'apps/web/app/api/settings/organization/transfer-ownership/route.ts decides through the resource ACL inside its advisory-lock transaction',
  ],
  [
    'admin.lifecycle.view',
    'the deletion state is returned to any member who may read the organization',
  ],
  [
    'admin.lifecycle.manage',
    'apps/web/app/api/settings/organization/route.ts and deletion/cancel/route.ts both require the Primary Owner, so deletion cannot be delegated through a role',
  ],
  [
    'admin.contracts.view',
    'apps/web/app/api/settings/organization/billing-contract/route.ts asks billing.read for the read and billing.contracts.manage for the write',
  ],
]);

const modules = new Map();

function unwrap(node) {
  let current = node;
  while (
    current &&
    (ts.isParenthesizedExpression(current) ||
      ts.isAwaitExpression(current) ||
      ts.isAsExpression(current) ||
      ts.isNonNullExpression(current) ||
      ts.isSatisfiesExpression(current))
  ) {
    current = current.expression;
  }
  return current;
}

/**
 * The identifiers a node runs or hands to something that runs them: a callee,
 * or a call argument (a handler passed to a wrapper), directly or as a value in
 * an object literal argument. `void name`, a string and a name only read as
 * data are not edges, because nothing about them executes the function.
 */
// Callees that print, convert or measure a function without ever calling it.
const NON_INVOKING_CALLEES = new Set(['String', 'Number', 'Boolean', 'BigInt', 'Symbol']);
const NON_INVOKING_OWNERS = new Set(['console', 'JSON', 'Number', 'Math', 'logger', 'log']);

function isNonInvoking(callee) {
  if (!callee) return false;
  if (ts.isIdentifier(callee)) return NON_INVOKING_CALLEES.has(callee.text);
  return (
    ts.isPropertyAccessExpression(callee) &&
    ts.isIdentifier(callee.expression) &&
    NON_INVOKING_OWNERS.has(callee.expression.text)
  );
}

function referencedIdentifiers(node) {
  const names = new Set();
  const called = new Set();
  const addValue = (value, asCallee = false) => {
    const inner = unwrap(value);
    if (!inner) return;
    if (ts.isIdentifier(inner)) {
      names.add(inner.text);
      if (asCallee) called.add(inner.text);
    } else if (ts.isObjectLiteralExpression(inner)) {
      for (const property of inner.properties) {
        if (ts.isShorthandPropertyAssignment(property)) names.add(property.name.text);
        else if (ts.isPropertyAssignment(property)) addValue(property.initializer);
      }
    }
  };
  const visit = (child) => {
    if (ts.isCallExpression(child) || ts.isNewExpression(child)) {
      addValue(child.expression, true);
      if (!isNonInvoking(unwrap(child.expression))) {
        for (const argument of child.arguments ?? []) addValue(argument);
      }
    }
    ts.forEachChild(child, visit);
  };
  visit(node);
  // A name only ever handed to a call is a value that call may never run:
  // `String(requireMemberPermission)` prints the function and asks nothing.
  names.argumentOnly = new Set([...names].filter((name) => !called.has(name)));
  return names;
}

/** The names a module exports, with the local binding or module each one is. */
function exportedBindings(tree) {
  const exported = [];
  const hasExport = (statement) =>
    ts.canHaveModifiers(statement) &&
    (ts.getModifiers(statement) ?? []).some(
      (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
    );
  const bound = (name, out = []) => {
    if (ts.isIdentifier(name)) out.push(name.text);
    else
      for (const element of name.elements)
        if (ts.isBindingElement(element)) bound(element.name, out);
    return out;
  };
  for (const statement of tree.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name && hasExport(statement)) {
      exported.push({ name: statement.name.text, local: statement.name.text });
    } else if (ts.isVariableStatement(statement) && hasExport(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        for (const name of bound(declaration.name)) {
          exported.push({ name, local: name, initializer: declaration.initializer });
        }
      }
    } else if (
      ts.isExportDeclaration(statement) &&
      !statement.isTypeOnly &&
      statement.moduleSpecifier &&
      !statement.exportClause
    ) {
      // `export * from './impl'` hands on whatever handlers that module exports,
      // so each mutating method is judged by what the target reaches.
      for (const name of MUTATING_METHODS) {
        exported.push({ name, local: name, reexport: true });
      }
    } else if (
      ts.isExportDeclaration(statement) &&
      !statement.isTypeOnly &&
      statement.exportClause &&
      ts.isNamedExports(statement.exportClause)
    ) {
      for (const element of statement.exportClause.elements) {
        if (element.isTypeOnly) continue;
        exported.push({
          name: element.name.text,
          local: (element.propertyName ?? element.name).text,
          reexport: Boolean(statement.moduleSpecifier),
        });
      }
    }
  }
  return exported;
}

function analyzeModule(file) {
  const cached = modules.get(file);
  if (cached) return cached;
  const tree = ts.createSourceFile(
    file,
    fs.readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const module = {
    file,
    imports: new Map(),
    symbols: new Map(),
    nodes: new Map(),
    argumentOnly: new Map(),
    starExports: [],
  };
  modules.set(file, module);

  const aliases = [];
  for (const statement of tree.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      const clause = statement.importClause;
      if (!clause || clause.isTypeOnly) continue;
      const specifier = statement.moduleSpecifier.text;
      const target = resolveSpecifier(specifier, file);
      if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
        for (const element of clause.namedBindings.elements) {
          if (element.isTypeOnly) continue;
          module.imports.set(element.name.text, {
            target,
            imported: (element.propertyName ?? element.name).text,
          });
        }
      }
      continue;
    }
    if (ts.isExportDeclaration(statement) && !statement.isTypeOnly) {
      const specifier =
        statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)
          ? statement.moduleSpecifier.text
          : null;
      const target = specifier ? resolveSpecifier(specifier, file) : null;
      if (statement.exportClause && ts.isNamedExports(statement.exportClause)) {
        for (const element of statement.exportClause.elements) {
          if (element.isTypeOnly) continue;
          if (!target) {
            // `export { handle as POST }`: the exported name is that function.
            const local = (element.propertyName ?? element.name).text;
            if (local !== element.name.text) aliases.push([element.name.text, local]);
            continue;
          }
          module.imports.set(element.name.text, {
            target,
            imported: (element.propertyName ?? element.name).text,
          });
        }
      } else if (target) {
        module.starExports.push(target);
      }
      continue;
    }
    if (ts.isFunctionDeclaration(statement) && statement.name) {
      const names = referencedIdentifiers(statement);
      module.symbols.set(statement.name.text, names);
      module.argumentOnly.set(statement.name.text, names.argumentOnly);
      module.nodes.set(statement.name.text, statement);
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name)) {
          // `export const { POST } = handlers`: each bound name is what the
          // initializer hands back, so it reaches what the initializer reaches.
          const source = declaration.initializer;
          const shared = source ? referencedIdentifiers(source) : new Set();
          if (source && ts.isIdentifier(unwrap(source))) shared.add(unwrap(source).text);
          const collect = (pattern) => {
            for (const element of pattern.elements) {
              if (!ts.isBindingElement(element)) continue;
              if (ts.isIdentifier(element.name)) {
                module.symbols.set(element.name.text, shared);
                module.argumentOnly.set(element.name.text, shared.argumentOnly ?? new Set());
                if (source) module.nodes.set(element.name.text, source);
              } else collect(element.name);
            }
          };
          collect(declaration.name);
          continue;
        }
        const names = declaration.initializer
          ? referencedIdentifiers(declaration.initializer)
          : new Set();
        // forEachChild walks past a bare identifier, and `export const PUT = handle`
        // is exactly that edge.
        if (declaration.initializer && ts.isIdentifier(declaration.initializer)) {
          names.add(declaration.initializer.text);
        }
        module.symbols.set(declaration.name.text, names);
        module.argumentOnly.set(declaration.name.text, names.argumentOnly ?? new Set());
        if (declaration.initializer)
          module.nodes.set(declaration.name.text, declaration.initializer);
      }
    }
  }
  for (const [name, local] of aliases) {
    module.symbols.set(name, new Set([local]));
    module.argumentOnly.set(name, new Set());
    if (module.nodes.has(local)) module.nodes.set(name, module.nodes.get(local));
  }
  return module;
}

function terminalOf(file, symbol) {
  const owner = relative(file);
  for (const [module, name] of ASSERTING_TERMINALS) {
    if (owner === module && name === symbol) return 'asserting';
  }
  for (const [module, name] of RESOLVING_TERMINALS) {
    if (owner === module && name === symbol) return 'resolving';
  }
  return null;
}

/** Whether a name in this module is one of the permission checks themselves. */
function namesTerminal(module, name) {
  const imported = module.imports.get(name);
  if (imported?.target) return terminalOf(imported.target, imported.imported) !== null;
  return terminalOf(module.file, name) !== null;
}

const reachCache = new Map();

function reachFrom(file, symbol, stack) {
  const terminal = terminalOf(file, symbol);
  if (terminal) return new Set([terminal]);
  const key = `${file}::${symbol}`;
  if (reachCache.has(key)) return reachCache.get(key);
  if (stack.has(key)) return new Set();
  stack.add(key);

  const module = analyzeModule(file);
  const found = new Set();
  const imported = module.imports.get(symbol);
  if (imported?.target && imported.target.startsWith(WEB)) {
    for (const kind of reachFrom(imported.target, imported.imported, stack)) found.add(kind);
  } else if (module.symbols.has(symbol)) {
    const argumentOnly = module.argumentOnly.get(symbol) ?? new Set();
    for (const reference of module.symbols.get(symbol)) {
      if (reference === symbol) continue;
      if (!module.imports.has(reference) && !module.symbols.has(reference)) continue;
      if (argumentOnly.has(reference) && namesTerminal(module, reference)) continue;
      for (const kind of reachFrom(file, reference, stack)) found.add(kind);
    }
  } else {
    for (const target of module.starExports) {
      if (!target.startsWith(WEB)) continue;
      for (const kind of reachFrom(target, symbol, stack)) found.add(kind);
    }
  }

  stack.delete(key);
  reachCache.set(key, found);
  return found;
}

/** The module's own functions a set of handlers runs, the handlers included. */
function localReach(module, roots) {
  const reached = new Set();
  const queue = roots.filter((name) => module.nodes.has(name));
  while (queue.length > 0) {
    const name = queue.pop();
    if (reached.has(name)) continue;
    reached.add(name);
    for (const next of module.symbols.get(name) ?? []) {
      if (module.nodes.has(next) && !module.imports.has(next)) queue.push(next);
    }
  }
  return [...reached].map((name) => module.nodes.get(name));
}

function someCall(nodes, predicate) {
  let found = false;
  const visit = (node) => {
    if (found) return;
    if (ts.isCallExpression(node) && predicate(node)) {
      found = true;
      return;
    }
    ts.forEachChild(node, visit);
  };
  for (const node of nodes) visit(node);
  return found;
}

/** True when a handler runs a test of the permission set it resolved. */
function decidesOnSet(nodes) {
  return someCall(nodes, (call) => {
    const callee = unwrap(call.expression);
    if (ts.isIdentifier(callee)) return DECIDING_CALLS.has(callee.text);
    if (ts.isPropertyAccessExpression(callee) && callee.name.text === 'has') {
      const [first] = call.arguments;
      return Boolean(first && ts.isStringLiteralLike(first) && PERMISSION_ID.test(first.text));
    }
    return false;
  });
}

/**
 * Why a row-policy route's write is not on the connection the policies govern,
 * or null: the handlers have to open the scoped connection imported from its
 * owner, and run nothing on a connection that bypasses row security.
 */
function scopedConnectionFailure(module, handlers) {
  const nodes = localReach(module, handlers);
  const calls = (predicate) =>
    someCall(nodes, (call) => {
      const callee = unwrap(call.expression);
      return ts.isIdentifier(callee) && predicate(module.imports.get(callee.text));
    });
  const scoped = calls(
    (binding) =>
      binding?.imported === 'getUserScopedDb' &&
      binding.target !== null &&
      relative(binding.target) === SCOPED_CONNECTION_MODULE,
  );
  if (!scoped) return 'writes on a connection row policies do not govern';
  if (calls((binding) => binding !== undefined && UNSCOPED_CONNECTIONS.has(binding.imported))) {
    return 'writes on a connection row policies do not govern (it also opens a BYPASSRLS one)';
  }
  return null;
}

function listRouteFiles(directory, files = []) {
  let entries;
  try {
    entries = fs.readdirSync(directory, { withFileTypes: true });
  } catch {
    return files;
  }
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== '__tests__') listRouteFiles(full, files);
    } else if (entry.name === 'route.ts') {
      files.push(full);
    }
  }
  return files;
}

function mutatingHandlers(source) {
  const tree = ts.createSourceFile(
    'route.tsx',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  return [
    ...new Set(
      exportedBindings(tree)
        .map((entry) => entry.name)
        .filter((name) => MUTATING_METHODS.has(name)),
    ),
  ];
}

function permissionsAsked(source) {
  const asked = new Set();
  PERMISSION_LITERAL.lastIndex = 0;
  for (const [, literal] of source.matchAll(PERMISSION_LITERAL)) asked.add(literal);
  return asked;
}

function isDataWrapper(node) {
  return (
    ts.isArrayLiteralExpression(node) ||
    ts.isObjectLiteralExpression(node) ||
    ts.isPropertyAssignment(node) ||
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isConditionalExpression(node) ||
    ts.isBinaryExpression(node) ||
    ts.isSpreadElement(node)
  );
}

/**
 * Permission ids a file hands to a call, directly or through a constant that
 * something reads, plus both halves of every area asked for its level. A
 * comment, `void 'id'`, an unused constant and a type annotation consult
 * nothing.
 */
export function executablePermissionLiterals(source) {
  const tree = ts.createSourceFile(
    'route.tsx',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const referenced = new Map();
  const countReferences = (node) => {
    if (ts.isIdentifier(node)) {
      const parent = node.parent;
      const declares =
        (ts.isVariableDeclaration(parent) && parent.name === node) ||
        (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
        (ts.isPropertyAssignment(parent) && parent.name === node);
      if (!declares) referenced.set(node.text, (referenced.get(node.text) ?? 0) + 1);
    }
    ts.forEachChild(node, countReferences);
  };
  countReferences(tree);

  const found = new Set();
  const position = (literal) => {
    let node = literal;
    while (node.parent) {
      const parent = node.parent;
      if (
        (ts.isCallExpression(parent) || ts.isNewExpression(parent)) &&
        (parent.arguments ?? []).includes(node)
      ) {
        return true;
      }
      if (ts.isVariableDeclaration(parent) && parent.initializer === node) {
        return ts.isIdentifier(parent.name) && (referenced.get(parent.name.text) ?? 0) > 0;
      }
      if (!isDataWrapper(parent)) return false;
      node = parent;
    }
    return false;
  };
  const visit = (node) => {
    if (ts.isStringLiteralLike(node) && PERMISSION_ID.test(node.text) && position(node)) {
      found.add(node.text);
    }
    if (ts.isCallExpression(node)) {
      const callee = unwrap(node.expression);
      const last = node.arguments[node.arguments.length - 1];
      if (
        ts.isIdentifier(callee) &&
        callee.text === 'adminPermissionLevel' &&
        last &&
        ts.isStringLiteralLike(last) &&
        /^[a-z]+$/.test(last.text)
      ) {
        found.add(`admin.${last.text}.view`);
        found.add(`admin.${last.text}.manage`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

/** Canonical ids some server file names, with a legacy key counting as its canonical. */
export function consultedPermissions(roots, alias) {
  const consulted = new Set();
  const walk = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== '__tests__' && entry.name !== 'node_modules') walk(full);
        continue;
      }
      if (!/\.tsx?$/.test(entry.name) || entry.name.includes('.test.')) continue;
      for (const literal of executablePermissionLiterals(fs.readFileSync(full, 'utf8'))) {
        consulted.add(alias.get(literal) ?? literal);
      }
    }
  };
  for (const root of roots) walk(root);
  return consulted;
}

/**
 * True when some migration defines a write policy on the table whose body asks
 * the permission grid. Read from the SQL, so deleting the policy fails here.
 */
function tableHasPermissionWritePolicy(table) {
  let names;
  try {
    names = fs.readdirSync(MIGRATIONS).filter((name) => name.endsWith('.sql'));
  } catch {
    return false;
  }
  const policy = new RegExp(
    `create policy[\\s\\S]{0,200}?on public\\.${table} for (?:delete|update|insert|all)[\\s\\S]*?;`,
    'gi',
  );
  const helperCall = new RegExp(
    `\\b(?:public\\.)?(?:${PERMISSION_SQL_HELPERS.join('|')})\\s*\\(`,
    'i',
  );
  for (const name of names.sort()) {
    const source = maskSqlText(fs.readFileSync(path.join(MIGRATIONS, name), 'utf8'));
    for (const match of source.matchAll(policy)) {
      if (helperCall.test(match[0])) return true;
    }
  }
  return false;
}

function main() {
  const registry = readPermissionRegistry();
  const unpoliced = [];
  const seenRlsEnforced = new Set();
  const uncovered = [];
  const unacted = [];
  const unknownPermissions = new Map();
  const seenSelfService = new Set();
  let mutatingRoutes = 0;

  for (const root of CONSOLE_ROOTS) {
    for (const file of listRouteFiles(path.join(WEB, root)).sort()) {
      const routeRelative = path.relative(WEB, file).replace(/\\/gu, '/');
      const source = stripComments(fs.readFileSync(file, 'utf8'));
      const handlers = mutatingHandlers(source);
      if (handlers.length === 0) continue;

      if (SELF_SERVICE_ROUTES.has(routeRelative)) {
        seenSelfService.add(routeRelative);
        continue;
      }

      mutatingRoutes += 1;

      const table = RLS_ENFORCED_ROUTES.get(routeRelative);
      if (table) {
        seenRlsEnforced.add(routeRelative);
        const connectionFailure = scopedConnectionFailure(analyzeModule(file), handlers);
        if (connectionFailure) {
          unpoliced.push(`${routeRelative}: ${connectionFailure}`);
        } else if (!tableHasPermissionWritePolicy(table)) {
          unpoliced.push(`${routeRelative}: ${table} has no write policy that asks the grid`);
        }
        continue;
      }

      const kinds = new Set();
      for (const handler of handlers) {
        for (const kind of reachFrom(file, handler, new Set())) kinds.add(kind);
      }
      if (kinds.size === 0) {
        uncovered.push(`${routeRelative} [${handlers.join(', ')}]`);
        continue;
      }
      if (!kinds.has('asserting') && !decidesOnSet(localReach(analyzeModule(file), handlers))) {
        unacted.push(`${routeRelative} [${handlers.join(', ')}]`);
        continue;
      }

      for (const asked of permissionsAsked(source)) {
        if (registry.has(asked)) continue;
        if (!/^(feature|admin)\./.test(asked)) continue;
        const where = unknownPermissions.get(asked) ?? new Set();
        where.add(routeRelative);
        unknownPermissions.set(asked, where);
      }
    }
  }

  const staleDeclarations = [
    ...[...SELF_SERVICE_ROUTES.keys()].filter((entry) => !seenSelfService.has(entry)),
    ...[...RLS_ENFORCED_ROUTES.keys()].filter((entry) => !seenRlsEnforced.has(entry)),
  ];

  const undeclaredRoleReads = [];
  const seenRoleReads = new Set();
  const roleReadRoots = [
    ...CONSOLE_ROOTS.map((root) => path.join(WEB, root)),
    path.join(WEB, 'lib/services'),
  ];
  for (const directory of roleReadRoots) {
    const walk = (dir) => {
      let entries;
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== '__tests__') walk(full);
          continue;
        }
        if (!entry.name.endsWith('.ts') || entry.name.includes('.test.')) continue;
        if (!ROLE_COMPARISON.test(stripComments(fs.readFileSync(full, 'utf8')))) continue;
        const fileRelative = relative(full);
        if (PRIMARY_OWNER_ROLE_READS.has(fileRelative)) seenRoleReads.add(fileRelative);
        else undeclaredRoleReads.push(fileRelative);
      }
    };
    walk(directory);
  }
  const staleRoleReads = [...PRIMARY_OWNER_ROLE_READS.keys()].filter(
    (entry) => !seenRoleReads.has(entry),
  );

  const { canonical, alias } = readCanonicalPermissions();
  const consulted = consultedPermissions([path.join(WEB, 'app'), path.join(WEB, 'lib')], alias);
  const unconsulted = canonical.filter(
    (permission) => !consulted.has(permission) && !PERMISSIONS_NO_DECISION_ASKS.has(permission),
  );
  const staleUnconsulted = [...PERMISSIONS_NO_DECISION_ASKS.keys()].filter((permission) =>
    consulted.has(permission),
  );

  const failures = [];
  if (uncovered.length > 0) {
    failures.push(
      `${uncovered.length} organization-scoped mutating route(s) reach no permission check.\n` +
        '  Ask the grid through the shared authorization service before the write.\n' +
        uncovered.map((entry) => `  ${entry}`).join('\n'),
    );
  }
  if (unacted.length > 0) {
    failures.push(
      `${unacted.length} route(s) resolve the caller's permissions and never act on them.\n` +
        '  Resolving is not deciding: assert, or test the set the resolver returned.\n' +
        unacted.map((entry) => `  ${entry}`).join('\n'),
    );
  }
  if (unpoliced.length > 0) {
    failures.push(
      `${unpoliced.length} route(s) declared as row-policy enforced are not.\n` +
        unpoliced.map((entry) => `  ${entry}`).join('\n'),
    );
  }
  if (staleDeclarations.length > 0) {
    failures.push(
      `${staleDeclarations.length} declared route(s) name no mutating route any more.\n` +
        staleDeclarations.map((entry) => `  ${entry}`).join('\n'),
    );
  }
  if (unknownPermissions.size > 0) {
    failures.push(
      `${unknownPermissions.size} permission id(s) asked for that the registry does not define.\n` +
        '  Every id comes from enterprise/permissions.ts, never a literal coined at a call site.\n' +
        [...unknownPermissions]
          .map(([key, where]) => `  ${key}  (${[...where].sort().join(', ')})`)
          .join('\n'),
    );
  }
  if (undeclaredRoleReads.length > 0) {
    failures.push(
      `${undeclaredRoleReads.length} file(s) decide by comparing a role name.\n` +
        '  A permission answers "may they"; a role name answers only "who are they".\n' +
        undeclaredRoleReads.map((entry) => `  ${entry}`).join('\n'),
    );
  }
  if (staleRoleReads.length > 0) {
    failures.push(
      `${staleRoleReads.length} PRIMARY_OWNER_ROLE_READS entr(y/ies) no longer compare a role.\n` +
        '  The set may only shrink; delete them.\n' +
        staleRoleReads.map((entry) => `  ${entry}`).join('\n'),
    );
  }
  if (unconsulted.length > 0) {
    failures.push(
      `${unconsulted.length} permission(s) the role editor offers that no server decision asks.\n` +
        '  A custom role built out of one of these grants nothing and refuses nothing.\n' +
        '  Ask for it where the act happens, or declare what governs that act instead.\n' +
        unconsulted.map((entry) => `  ${entry}`).join('\n'),
    );
  }
  if (staleUnconsulted.length > 0) {
    failures.push(
      `${staleUnconsulted.length} permission(s) declared as consulted by nothing now are.\n` +
        '  The set may only shrink; delete the entry.\n' +
        staleUnconsulted.map((entry) => `  ${entry}`).join('\n'),
    );
  }

  if (failures.length > 0) {
    console.error(`check:org-permissions failed.\n\n${failures.join('\n\n')}\n`);
    process.exit(1);
  }

  console.log(
    `check:org-permissions, ${mutatingRoutes} organization-scoped mutating route(s) each ask the ` +
      `permission grid, ${seenSelfService.size} self-service route(s) declared, ${registry.size} ` +
      `permission ids in the registry, ${seenRlsEnforced.size} row-policy enforced, ` +
      `${seenRoleReads.size} declared Primary Owner role read(s), ` +
      `${canonical.length - PERMISSIONS_NO_DECISION_ASKS.size} of ${canonical.length} canonical ` +
      `permissions consulted by a server decision.`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
