import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { canonicalOrganizationPermission } from '@agiworkforce/types';

import { WORKSPACE_ROUTE_ACCESS } from '../route-access';

/**
 * A workspace API key (`agiadm_`) reaches a route in one of two ways: the
 * handler calls `resolveWorkspaceApiCaller`, which consults the access table, or
 * it calls `resolveComplianceCaller` directly with a permission of its own. The
 * published bundle is hand-kept, and a route left out of it is invisible to every
 * integrator, so this reads the handlers and the table and fails when either
 * names a route the bundle does not describe, or the bundle advertises workspace
 * key auth where no handler accepts a key.
 *
 * Source text is scanned rather than imported because the callers are
 * `server-only` modules, so the scan reads only the forms below and throws on any
 * other way of naming a key helper, instead of passing over it:
 *
 * - a route file under `app` names a key helper only through a static import and
 *   a call this scan reads (`resolveComplianceCaller(request, '<permission>', ...)`
 *   or `resolveWorkspaceApiCaller(request, ROUTE, '<METHOD>')` inside the handler
 *   its method exports);
 * - a key route exports each method as `export const M = withErrorHandler(fn)`,
 *   `export function M` or `export { fn as M }`, and never `export *`, a
 *   destructured export, `HEAD`, or a helper imported under another name;
 * - nothing outside a key route imports or re-exports one, and no module outside
 *   the key-caller seam imports a seam module.
 */

const WEB_ROOT = path.resolve(__dirname, '../../../..');
const APP_DIR = path.join(WEB_ROOT, 'app');
const API_DIR = path.join(APP_DIR, 'api');
const SPEC_PATH = path.join(WEB_ROOT, 'public/openapi.json');

const KEY_CALLER_HELPERS =
  /\b(resolveComplianceCaller|resolveWorkspaceApiCaller|presentsWorkspaceApiKey|requireCsrfUnlessWorkspaceApiKey|verifyAdminApiKey|isAdminApiKeyToken)\b/u;
const ALIASED_HELPER =
  /\b(?:resolveComplianceCaller|resolveWorkspaceApiCaller|presentsWorkspaceApiKey|requireCsrfUnlessWorkspaceApiKey|verifyAdminApiKey|isAdminApiKeyToken)\s+as\s+\w+/u;
const COMPLIANCE_PERMISSION = /\bresolveComplianceCaller\(\s*request,\s*'([^']+)'/gu;
const COMPLIANCE_MENTION = /\bresolveComplianceCaller\b/gu;
const WORKSPACE_MENTION = /\bresolveWorkspaceApiCaller\b/gu;
const WORKSPACE_CALL =
  /\bresolveWorkspaceApiCaller\(\s*request,\s*(\w+|'[^']*'),\s*'([A-Z]+)'\s*,?\s*\)/gu;
const CSRF_HELPER_MENTION = /\b(?:presentsWorkspaceApiKey|requireCsrfUnlessWorkspaceApiKey)\b/gu;
const CSRF_HELPER_CALL = /\b(?:presentsWorkspaceApiKey|requireCsrfUnlessWorkspaceApiKey)\(/gu;
const RAW_KEY_VERIFIER = /\b(?:verifyAdminApiKey|isAdminApiKeyToken)\b/u;
const ROUTE_FILE = /^route\.(?:ts|tsx|js|jsx|mjs|cjs|mts|cts)$/u;
const SOURCE_FILE = /\.(?:ts|tsx|js|jsx|mjs|cjs|mts|cts)$/u;
const TEST_FILE = /\.(?:test|spec)\./u;
/** Declaration files hold no runtime code, so a route cannot hide in one (`next-env.d.ts` is generated and may dangle). */
const DECLARATION_FILE = /\.d\.(?:ts|mts|cts)$/u;
const HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']);
const DECLARED_EXPORT =
  /export\s+(?:const|async\s+function|function)\s+(GET|POST|PUT|PATCH|DELETE|HEAD)\b/gu;
const EXPORT_CLAUSE = /export\s*\{([^}]*)\}/gu;
const UNREADABLE_EXPORT = /export\s*\*|export\s+(?:const|let|var)\s*[{[]/u;
const METHOD_ASSIGNMENT = /\b(GET|POST|PUT|PATCH|DELETE|HEAD)\s*=(?![=>])/gu;
const MODULE_SPECIFIER =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|^[ \t]*import\s+)(['"])([^'"\n]+)\1/gmu;
const IMPORT_STATEMENT = /^import\b[^;]*?['"][^'"\n]*['"];?/gmu;
const RESOLVABLE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts'];

/** Directories at the web root that hold tests, not shipped code. */
const TEST_ROOT_DIRS = new Set(['__tests__', 'test', 'tests', 'e2e']);

/**
 * The only modules outside a route file and a test that may name a key helper
 * or import one of these. A route that reaches a key through any other module
 * would escape the scan of `route.ts`, so a new wrapper has to be added here on
 * purpose, and the scan above taught to read it.
 */
const KEY_CALLER_SEAM = [
  'lib/server/admin-api-keys.ts',
  'lib/server/compliance-caller.ts',
  'lib/server/service-principals/caller.ts',
];

/**
 * Every value a seam module exports. A route imports a helper by name, so a new
 * export that wraps a key resolver (say a `resolveAuditReader`) would give a route
 * a key path this scan never sees: the route names none of the six helpers. A new
 * export has to be added here on purpose, after checking whether it can accept a
 * workspace key and, if so, teaching the scan to read it.
 */
const KEY_CALLER_SEAM_EXPORTS: Record<string, string[]> = {
  'lib/server/admin-api-keys.ts': [
    'ADMIN_API_KEY_PREFIX',
    'createAdminApiKey',
    'generateAdminApiKey',
    'grantableKeyScopes',
    'hashAdminApiKey',
    'isAdminApiKeyToken',
    'listAdminApiKeys',
    'revokeAdminApiKey',
    'verifyAdminApiKey',
  ],
  'lib/server/compliance-caller.ts': ['resolveComplianceCaller'],
  'lib/server/service-principals/caller.ts': [
    'assertInteractiveCaller',
    'auditSourceOf',
    'auditSurfaceOf',
    'presentsWorkspaceApiKey',
    'requireCsrfUnlessWorkspaceApiKey',
    'resolveWorkspaceApiCaller',
  ],
};

interface Operation extends Record<string, unknown> {
  security?: Array<Record<string, unknown>>;
}

interface SourceFile {
  full: string;
  /** Path under the web root, with `/` separators. */
  rel: string;
  text: string;
  /** A route handler file under `app`, wherever under it. */
  isRoute: boolean;
}

const spec = JSON.parse(readFileSync(SPEC_PATH, 'utf8')) as {
  paths: Record<string, Record<string, Operation>>;
};

function walkSources(dir: string, atRoot: boolean): SourceFile[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const skipped =
        entry.name === 'node_modules' ||
        entry.name === '.next' ||
        entry.name === '.turbo' ||
        entry.name === '__tests__' ||
        (atRoot && TEST_ROOT_DIRS.has(entry.name));
      return skipped ? [] : walkSources(full, false);
    }
    if (
      !SOURCE_FILE.test(entry.name) ||
      TEST_FILE.test(entry.name) ||
      DECLARATION_FILE.test(entry.name)
    ) {
      return [];
    }
    const rel = path.relative(WEB_ROOT, full).split(path.sep).join('/');
    return [
      {
        full,
        rel,
        text: readFileSync(full, 'utf8'),
        isRoute: ROUTE_FILE.test(entry.name) && rel.startsWith('app/'),
      },
    ];
  });
}

const sources = walkSources(WEB_ROOT, true);

function count(source: string, pattern: RegExp): number {
  return [...source.matchAll(pattern)].length;
}

function specPathOf(routeFile: string): string {
  return `/${path
    .relative(API_DIR, path.dirname(routeFile))
    .split(path.sep)
    .map((segment) => segment.replace(/^\[(.+)\]$/u, '{$1}'))
    .join('/')}`;
}

/** The route string a handler passes to the access table: `/api/...` with `[param]` segments. */
function tableRouteOf(routeFile: string): string {
  return `/api/${path.relative(API_DIR, path.dirname(routeFile)).split(path.sep).join('/')}`;
}

function tablePathOf(route: string): string {
  return route.replace(/^\/api/u, '').replace(/\[([^\]]+)\]/gu, '{$1}');
}

/** Absolute file a relative or `@`-aliased specifier names, or null for a package. */
function resolveSpecifier(fromFile: string, specifier: string): string | null {
  let base: string;
  const alias = /^@(features|shared)?\/(.*)$/u.exec(specifier);
  if (specifier.startsWith('.')) {
    base = path.resolve(path.dirname(fromFile), specifier);
  } else if (alias) {
    base = path.join(WEB_ROOT, alias[1] ?? '', alias[2] ?? '');
  } else {
    return null;
  }
  const stem = base.replace(/\.(?:js|jsx|mjs|cjs)$/u, '');
  const candidates = [
    base,
    ...RESOLVABLE_EXTENSIONS.map((ext) => `${base}${ext}`),
    ...RESOLVABLE_EXTENSIONS.map((ext) => `${stem}${ext}`),
    ...RESOLVABLE_EXTENSIONS.map((ext) => path.join(base, `index${ext}`)),
  ];
  const found = candidates.find(
    (candidate) => existsSync(candidate) && statSync(candidate).isFile(),
  );
  if (!found) {
    throw new Error(
      `${path.relative(WEB_ROOT, fromFile)} imports '${specifier}', which this scan cannot resolve; a key route may hide behind it`,
    );
  }
  return found;
}

function stripImports(source: string): string {
  return source.replace(IMPORT_STATEMENT, '');
}

/**
 * HTTP methods a route module exports, in the three readable export forms.
 * `OPTIONS` is a preflight answer and never reaches a key resolver.
 */
function exportedMethods(source: string): string[] {
  const methods = new Set<string>();
  for (const match of source.matchAll(DECLARED_EXPORT)) methods.add(match[1] ?? '');
  for (const clause of source.matchAll(EXPORT_CLAUSE)) {
    for (const specifier of (clause[1] ?? '').split(',')) {
      const exported =
        specifier
          .trim()
          .split(/\s+as\s+/u)
          .pop()
          ?.trim() ?? '';
      if (HTTP_METHODS.has(exported)) methods.add(exported);
    }
  }
  return [...methods];
}

/** The text of the function an exported method runs, or a throw naming the form it could not bind. */
function handlerBody(source: string, method: string, where: string): string {
  const named = (name: string): string | null =>
    new RegExp(`^(?:export\\s+)?(?:async\\s+)?function\\s+${name}\\b[\\s\\S]*?^\\}`, 'mu').exec(
      source,
    )?.[0] ?? null;

  const direct = named(method);
  if (direct) return direct;
  const wrapped = new RegExp(
    `export\\s+const\\s+${method}\\s*=\\s*withErrorHandler\\(\\s*(\\w+)`,
    'u',
  ).exec(source)?.[1];
  const aliased = new RegExp(`\\b(\\w+)\\s+as\\s+${method}\\b`, 'u').exec(source)?.[1];
  const local = wrapped ?? aliased;
  const body = local ? named(local) : null;
  if (!body) {
    throw new Error(
      `${where} exports ${method} in a form this test cannot bind to one handler function; write 'export const ${method} = withErrorHandler(handle...)' with a top-level 'function handle...' that calls resolveWorkspaceApiCaller itself`,
    );
  }
  return body;
}

interface KeyReachability {
  /** `METHOD /spec/path` mapped to the canonical scope a workspace key needs. */
  scopes: Map<string, string>;
  /** Operations whose handler answers 401 to any bearer that is not a workspace key. */
  refusesSessionBearer: Set<string>;
}

function handlerOperations(): KeyReachability {
  const scopes = new Map<string, string>();
  const refusesSessionBearer = new Set<string>();
  const confirmed = new Set<string>();
  const table = new Map(
    WORKSPACE_ROUTE_ACCESS.map((entry) => [
      `${entry.method} ${tablePathOf(entry.route)}`,
      { ...entry, key: `${entry.method} ${entry.route}` },
    ]),
  );

  const keyNaming = sources.filter((file) => KEY_CALLER_HELPERS.test(file.text));
  const keyRouteFiles = new Set(keyNaming.filter((file) => file.isRoute).map((file) => file.full));

  for (const file of sources) {
    for (const match of file.text.matchAll(MODULE_SPECIFIER)) {
      const target = resolveSpecifier(file.full, match[2] ?? '');
      if (target && keyRouteFiles.has(target) && target !== file.full) {
        throw new Error(
          `${file.rel} imports or re-exports ${path.relative(WEB_ROOT, target)}, a route that accepts a workspace API key; the key would reach the new path unseen, so call the shared handler from a module outside both routes instead`,
        );
      }
    }
  }

  for (const file of keyNaming.filter((candidate) => candidate.isRoute)) {
    const { text: source, rel } = file;
    if (!file.full.startsWith(`${API_DIR}${path.sep}`)) {
      throw new Error(
        `${rel} names a workspace key helper outside app/api, where this test maps no route to openapi.json; move the route under app/api`,
      );
    }
    const specPath = specPathOf(file.full);
    if (ALIASED_HELPER.test(source)) {
      throw new Error(
        `${specPath} imports a workspace key helper under another name, which this test cannot follow; import it by its own name`,
      );
    }
    if (UNREADABLE_EXPORT.test(source)) {
      throw new Error(
        `${specPath} names a workspace key helper and uses 'export *' or a destructured export, which this test cannot read; export each method as 'export const GET = ...'`,
      );
    }
    const methods = exportedMethods(source);
    if (methods.length === 0) {
      throw new Error(
        `${specPath} names a workspace key helper but exports no HTTP method this test can read; export each method as 'export const GET = ...' or 'export { GET }' so the route can be checked against openapi.json`,
      );
    }
    const strayMethods = [...source.matchAll(METHOD_ASSIGNMENT)]
      .map((match) => match[1] ?? '')
      .filter((method) => !methods.includes(method));
    if (strayMethods.length > 0) {
      throw new Error(
        `${specPath} assigns ${strayMethods.join(', ')} in a form this test cannot read as an export; export each method as 'export const ${strayMethods[0]} = ...'`,
      );
    }

    const body = stripImports(source);
    if (RAW_KEY_VERIFIER.test(body)) {
      throw new Error(
        `${specPath} verifies a workspace key itself; resolve the caller through resolveComplianceCaller or resolveWorkspaceApiCaller so the route can be checked against openapi.json`,
      );
    }
    if (count(body, CSRF_HELPER_MENTION) !== count(body, CSRF_HELPER_CALL)) {
      throw new Error(
        `${specPath} uses a workspace key CSRF helper other than by calling it; call it directly so the route can be read`,
      );
    }

    const complianceMentions = count(body, COMPLIANCE_MENTION);
    const workspaceMentions = count(body, WORKSPACE_MENTION);
    if (complianceMentions > 0 && workspaceMentions > 0) {
      throw new Error(
        `${specPath} calls both resolveComplianceCaller and resolveWorkspaceApiCaller; this test cannot tell which method uses which, so use one of them`,
      );
    }
    if (complianceMentions === 0 && workspaceMentions === 0) {
      throw new Error(
        `${specPath} names a workspace key helper but calls neither resolveComplianceCaller nor resolveWorkspaceApiCaller, so this test cannot tell how it authenticates a key`,
      );
    }

    if (complianceMentions > 0) {
      // A direct caller passes its own permission and is not governed by the table
      // for the methods it exports, so each of them is reachable by a key at that
      // permission, whatever the table says about the path. Every mention must be
      // a call with a literal this scan can read, or a method added later could
      // take a key unseen.
      const literals = [...body.matchAll(COMPLIANCE_PERMISSION)].map((m) => m[1] ?? '');
      if (complianceMentions !== literals.length) {
        throw new Error(
          `${specPath} names resolveComplianceCaller ${complianceMentions} time(s) but calls it with a readable permission literal ${literals.length} time(s); pass resolveComplianceCaller(request, '<permission>', ...) so the route can be checked against openapi.json`,
        );
      }
      const permissions = new Set(literals);
      if (permissions.size > 1) {
        throw new Error(
          `${specPath} calls resolveComplianceCaller with more than one permission (${[...permissions].join(', ')}); this test cannot tell which method needs which, so route it through WORKSPACE_ROUTE_ACCESS`,
        );
      }
      const [permission] = permissions;
      for (const method of methods) {
        const operation = `${method} ${specPath}`;
        const tabled = table.get(operation);
        if (tabled && tabled.permission !== permission) {
          throw new Error(
            `${operation} asks for '${permission}' in its handler but '${tabled.permission}' in WORKSPACE_ROUTE_ACCESS`,
          );
        }
        confirmed.add(operation);
        scopes.set(
          operation,
          canonicalOrganizationPermission(permission ?? '') ?? permission ?? '',
        );
        refusesSessionBearer.add(operation);
      }
      continue;
    }

    // Table-governed: each exported method has to call the resolver once, in its
    // own handler, naming this file's route and its own method. Anything looser
    // lets one method borrow another's permission, which is how a key gets in.
    const expectedRoute = tableRouteOf(file.full);
    const routeConstants = new Map(
      [...body.matchAll(/\bconst\s+(\w+)\s*=\s*'([^']*)'/gu)].map((m) => [m[1] ?? '', m[2] ?? '']),
    );
    if (workspaceMentions !== methods.length) {
      throw new Error(
        `${specPath} names resolveWorkspaceApiCaller ${workspaceMentions} time(s) for ${methods.length} exported method(s) (${methods.join(', ')}); each method's handler must call it exactly once so the route can be checked against openapi.json`,
      );
    }
    for (const method of methods) {
      const operation = `${method} ${specPath}`;
      const handler = handlerBody(source, method, specPath);
      const calls = [...handler.matchAll(WORKSPACE_CALL)];
      const [call] = calls;
      if (count(handler, WORKSPACE_MENTION) !== 1 || calls.length !== 1 || !call) {
        throw new Error(
          `${operation} must call resolveWorkspaceApiCaller(request, ROUTE, '${method}') exactly once in its own handler`,
        );
      }
      const routeArgument = call[1] ?? '';
      const route = routeArgument.startsWith("'")
        ? routeArgument.slice(1, -1)
        : routeConstants.get(routeArgument);
      if (route !== expectedRoute) {
        throw new Error(
          `${operation} passes the route '${route ?? routeArgument}' to resolveWorkspaceApiCaller but lives at '${expectedRoute}'`,
        );
      }
      if (call[2] !== method) {
        throw new Error(
          `${operation} passes the method '${call[2]}' to resolveWorkspaceApiCaller, so a key is granted that method's permission instead`,
        );
      }
      const tabled = table.get(operation);
      if (!tabled) {
        throw new Error(
          `${operation} calls resolveWorkspaceApiCaller but WORKSPACE_ROUTE_ACCESS has no entry for it`,
        );
      }
      confirmed.add(operation);
      if (tabled.servicePrincipals === 'allowed') {
        scopes.set(
          operation,
          canonicalOrganizationPermission(tabled.permission) ?? tabled.permission,
        );
      }
    }
  }

  const unconfirmed = [...table]
    .filter(([operation]) => !confirmed.has(operation))
    .map(([operation]) => operation);
  if (unconfirmed.length > 0) {
    throw new Error(
      `WORKSPACE_ROUTE_ACCESS lists ${unconfirmed.join(', ')}, but no handler resolves a workspace caller for it`,
    );
  }
  return { scopes, refusesSessionBearer };
}

/** Modules that are not route handlers yet name a key helper or import a seam module. */
function keyCallerModules(): string[] {
  const seamFiles = new Set(KEY_CALLER_SEAM.map((rel) => path.join(WEB_ROOT, rel)));
  return sources
    .filter((file) => !file.isRoute)
    .filter(
      (file) =>
        KEY_CALLER_HELPERS.test(file.text) ||
        [...file.text.matchAll(MODULE_SPECIFIER)].some((match) => {
          const target = resolveSpecifier(file.full, match[2] ?? '');
          return target !== null && seamFiles.has(target);
        }),
    )
    .map((file) => file.rel)
    .sort();
}

/** Value exports of a seam module, or a throw for an export form this scan cannot list. */
function seamExports(rel: string): string[] {
  const text = readFileSync(path.join(WEB_ROOT, rel), 'utf8');
  if (/^export\s*(?:\*|\{|default\b)|\bmodule\.exports\b/mu.test(text)) {
    throw new Error(
      `${rel} uses 'export *', 'export { ... }', a default export or module.exports, which this scan cannot list; declare each export by name`,
    );
  }
  return [
    ...text.matchAll(
      /^export\s+(?:declare\s+)?(?:async\s+)?(?:function\*?|const|let|var|class|enum)\s+(\w+)/gmu,
    ),
  ]
    .map((match) => match[1] ?? '')
    .sort();
}

function acceptsWorkspaceKey(operation: Operation): boolean {
  return (operation.security ?? []).some((requirement) => 'WorkspaceApiKeyAuth' in requirement);
}

const documented = new Map<string, Operation>();
for (const [specPath, methods] of Object.entries(spec.paths)) {
  for (const [method, operation] of Object.entries(methods)) {
    documented.set(`${method.toUpperCase()} ${specPath}`, operation);
  }
}

describe('published OpenAPI bundle, workspace API key routes', () => {
  const { scopes: reachable, refusesSessionBearer } = handlerOperations();

  it('finds the routes a workspace key reaches, so an empty scan cannot pass vacuously', () => {
    expect(reachable.size).toBeGreaterThanOrEqual(10);
    expect(reachable.has('GET /settings/organization/audit')).toBe(true);
    expect(reachable.has('GET /settings/organization/legal-holds/{holdId}/preservation')).toBe(
      true,
    );
  });

  it('reaches a workspace key only through the modules this scan reads', () => {
    expect(keyCallerModules()).toEqual(KEY_CALLER_SEAM);
  });

  it('lists every value the key-caller modules export, so a new wrapper is reviewed', () => {
    expect(KEY_CALLER_SEAM_EXPORTS).toEqual(
      Object.fromEntries(KEY_CALLER_SEAM.map((rel) => [rel, expect.any(Array)])),
    );
    for (const rel of KEY_CALLER_SEAM) {
      expect({ rel, exports: seamExports(rel) }).toEqual({
        rel,
        exports: [...(KEY_CALLER_SEAM_EXPORTS[rel] ?? [])].sort(),
      });
    }
  });

  it('describes every operation a workspace key can call, with the scope the handler needs', () => {
    const problems: string[] = [];
    for (const [operation, scope] of reachable) {
      const entry = documented.get(operation);
      if (!entry) {
        problems.push(
          `${operation} accepts a workspace API key but openapi.json does not describe it`,
        );
      } else if (!acceptsWorkspaceKey(entry)) {
        problems.push(`${operation} is described but does not declare WorkspaceApiKeyAuth`);
      } else if (entry['x-agi-workspace-scope'] !== scope) {
        problems.push(
          `${operation} names a different workspace scope than its handler requires (${scope})`,
        );
      }
    }
    expect(problems).toEqual([]);
  });

  it('advertises workspace key auth only where a handler accepts a key', () => {
    const problems = [...documented]
      .filter(([operation, entry]) => acceptsWorkspaceKey(entry) && !reachable.has(operation))
      .map(
        ([operation]) =>
          `${operation} declares WorkspaceApiKeyAuth but no handler lets a workspace key reach it`,
      );
    expect(problems).toEqual([]);
  });

  it('names an API key scope only on operations that accept an API key', () => {
    const problems = [...documented]
      .filter(
        ([, entry]) =>
          'x-agi-api-key-scope' in entry &&
          !(entry.security ?? []).some((requirement) => 'ApiKeyAuth' in requirement),
      )
      .map(
        ([operation]) =>
          `${operation} names an API key scope but does not declare ApiKeyAuth, so the docs promise access a key does not get`,
      );
    expect(problems).toEqual([]);
    expect(documented.get('POST /voice/live/sessions')?.['x-agi-api-key-scope']).toBeUndefined();
    expect(
      documented.get('POST /voice/live/sessions/{sessionId}/close')?.['x-agi-api-key-scope'],
    ).toBeUndefined();
  });

  it('does not offer a session bearer token where the handler refuses one', () => {
    const problems = [...refusesSessionBearer]
      .filter((operation) =>
        (documented.get(operation)?.security ?? []).some((req) => 'BearerAuth' in req),
      )
      .map(
        (operation) =>
          `${operation} lists BearerAuth but resolveComplianceCaller answers 401 to a bearer that is not a workspace key`,
      );
    expect(problems).toEqual([]);
  });
});
