#!/usr/bin/env node
/**
 * A membership that ends takes the credentials it authorized with it, on every
 * path that ends one. check-membership-revocation proves the offboarding
 * service revokes each credential class; this proves every statement that
 * deletes a membership reaches that service, in the function that deletes it
 * or in every function that calls that one.
 *
 * Sites are enumerated from the source: every production module under
 * apps/web that deletes from organization_members. A site that nothing
 * revokes after fails, and the baseline of known ones may only shrink.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

import { stripComments } from './lib/module-graph.mjs';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SCAN_ROOT = 'apps/web';
export const BASELINE_FILE = 'scripts/config/membership-exit-revocation-baseline.json';

const SKIP_DIRS = new Set(['node_modules', '.next', '__tests__', '__mocks__', 'e2e', 'dist']);
const SOURCE = /\.tsx?$/;
const NOT_PRODUCTION = /\.(?:test|spec)\.tsx?$|\.d\.ts$/;
const MEMBERSHIP_DELETE = /delete\s+from\s+(?:public\.)?organization_members\b/gi;
/** Each revoker, by the module that owns it; a same-named function elsewhere is not it. */
export const REVOKERS = new Map([
  ['deprovisionMember', 'apps/web/lib/services/deprovision-service.ts'],
  ['revokeCredentialsAfterScimRemoval', 'apps/web/lib/server/scim/scim-provisioning-service.ts'],
]);
const FUNCTION_DECLARATION = /(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*[(<]/g;
const CONST_DECLARATION = /(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=/g;
const SHORTEST_REASON = 40;

function productionFiles(scanRoot) {
  const out = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (SKIP_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (SOURCE.test(entry.name) && !NOT_PRODUCTION.test(entry.name)) out.push(full);
    }
  };
  walk(path.join(scanRoot, SCAN_ROOT));
  return out.sort();
}

function bodyOpen(source, start) {
  let parens = 0;
  let angles = 0;
  let seenParams = false;
  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    if (ch === '(') {
      parens++;
      seenParams = true;
    } else if (ch === ')') parens--;
    else if (parens === 0 && seenParams) {
      if (ch === '<') angles++;
      else if (ch === '>') angles = Math.max(0, angles - 1);
      else if (ch === '{' && angles === 0) return i;
      else if (ch === ';' && angles === 0) return -1;
    }
  }
  return -1;
}

function blockEnd(source, open) {
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) return i + 1;
  }
  return source.length;
}

/** Every named function in a module, with the span of its body. */
export function functionSpans(source) {
  const spans = [];
  for (const match of source.matchAll(FUNCTION_DECLARATION)) {
    const open = bodyOpen(source, match.index);
    if (open < 0) continue;
    spans.push({ name: match[1], start: open, end: blockEnd(source, open) });
  }
  return spans;
}

function enclosingFunction(spans, offset) {
  let best = null;
  for (const span of spans) {
    if (span.start <= offset && offset < span.end) {
      if (!best || span.end - span.start < best.end - best.start) best = span;
    }
  }
  return best;
}

function enclosingConstant(source, offset) {
  let found = null;
  for (const match of source.matchAll(CONST_DECLARATION)) {
    if (match.index > offset) break;
    found = match[1];
  }
  return found;
}

function referencing(spans, source, name) {
  const pattern = new RegExp(`\\b${name}\\b`);
  return spans.filter((span) => pattern.test(source.slice(span.start, span.end)));
}

function resolvesTo(specifier, fromFile, targetFile) {
  const base = specifier.startsWith('@/')
    ? path.posix.join(SCAN_ROOT, specifier.slice(2))
    : specifier.startsWith('.')
      ? path.posix.join(path.posix.dirname(fromFile), specifier)
      : null;
  if (!base) return false;
  return ['.ts', '.tsx', '/index.ts', '/index.tsx'].some((ext) => `${base}${ext}` === targetFile);
}

function importsFrom(module, name, targetFile) {
  if (module.file === targetFile) return true;
  for (const match of module.source.matchAll(/import\s*\{([^}]*)\}\s*from\s*'([^']+)'/g)) {
    const names = match[1].split(',').map((entry) => entry.replace(/\s+as\s+.*/, '').trim());
    if (names.includes(name) && resolvesTo(match[2], module.file, targetFile)) return true;
  }
  const dynamic = new RegExp(
    `\\{[^}]*\\b${name}\\b[^}]*\\}\\s*=\\s*await\\s+import\\('([^']+)'\\)`,
    'g',
  );
  for (const match of module.source.matchAll(dynamic)) {
    if (resolvesTo(match[1], module.file, targetFile)) return true;
  }
  return false;
}

function callersOf(name, siteFile, modules) {
  const call = new RegExp(`\\b${name}\\s*\\(`, 'g');
  const callers = [];
  for (const module of modules) {
    if (!importsFrom(module, name, siteFile)) continue;
    for (const match of module.source.matchAll(call)) {
      const caller = enclosingFunction(module.spans, match.index);
      if (!caller || caller.name === name) continue;
      callers.push({ file: module.file, span: caller, module, at: match.index });
    }
  }
  return callers;
}

function parsed(module) {
  module.tree ??= ts.createSourceFile(
    module.file,
    module.source,
    ts.ScriptTarget.Latest,
    true,
    module.file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  return module.tree;
}

function unwrap(node) {
  let current = node;
  while (current && (ts.isParenthesizedExpression(current) || ts.isNonNullExpression(current))) {
    current = current.expression;
  }
  return current;
}

function dynamicImportOf(node) {
  let current = node;
  while (current && (ts.isAwaitExpression(current) || ts.isParenthesizedExpression(current))) {
    current = current.expression;
  }
  return current &&
    ts.isCallExpression(current) &&
    current.expression.kind === ts.SyntaxKind.ImportKeyword &&
    current.arguments[0] &&
    ts.isStringLiteralLike(current.arguments[0])
    ? current.arguments[0].text
    : null;
}

/**
 * The local names under which this module holds a revoker: imported, statically
 * or dynamically and under any alias, from the module that owns it, or declared
 * in that owning module itself.
 */
function revokerBindings(module) {
  module.revokers ??= (() => {
    const bound = new Set();
    for (const [name, owner] of REVOKERS) {
      if (module.file === owner) bound.add(name);
    }
    const visit = (node) => {
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
        const named = node.importClause?.namedBindings;
        if (named && ts.isNamedImports(named) && !node.importClause.isTypeOnly) {
          for (const element of named.elements) {
            const owner = REVOKERS.get((element.propertyName ?? element.name).text);
            if (owner && resolvesTo(node.moduleSpecifier.text, module.file, owner)) {
              bound.add(element.name.text);
            }
          }
        }
      } else if (ts.isVariableDeclaration(node) && node.initializer) {
        const specifier = dynamicImportOf(node.initializer);
        if (specifier !== null && ts.isObjectBindingPattern(node.name)) {
          for (const element of node.name.elements) {
            const asked = element.propertyName ?? element.name;
            const owner = ts.isIdentifier(asked) ? REVOKERS.get(asked.text) : null;
            if (
              owner &&
              ts.isIdentifier(element.name) &&
              resolvesTo(specifier, module.file, owner)
            ) {
              bound.add(element.name.text);
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(parsed(module));
    return bound;
  })();
  return module.revokers;
}

/** True when an earlier statement in an enclosing block always leaves first. */
function unreachable(node, stop) {
  let child = node;
  let parent = node.parent;
  while (parent && parent !== stop) {
    if (ts.isBlock(parent) || ts.isSourceFile(parent) || ts.isCaseClause(parent)) {
      for (const statement of parent.statements) {
        if (statement === child) break;
        if (ts.isReturnStatement(statement) || ts.isThrowStatement(statement)) return true;
      }
    }
    child = parent;
    parent = parent.parent;
  }
  return false;
}

/**
 * True when the function at `span` awaits one of the owners' revokers on a
 * reachable statement after offset `after`, where the membership ends. A
 * revoker named in a string, run before the delete, dropped after a return, or
 * fired without being awaited does not complete the exit.
 */
function revokesInBlock(module, block, after) {
  const bound = revokerBindings(module);
  if (bound.size === 0) return false;
  let found = false;
  const visit = (node) => {
    if (found) return;
    if (ts.isCallExpression(node) && node.getStart() >= after) {
      const callee = unwrap(node.expression);
      let outer = node.parent;
      while (outer && ts.isParenthesizedExpression(outer)) outer = outer.parent;
      if (
        callee &&
        ts.isIdentifier(callee) &&
        bound.has(callee.text) &&
        outer &&
        ts.isAwaitExpression(outer) &&
        !unreachable(node, block.parent)
      ) {
        found = true;
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(block);
  return found;
}

function revokes(module, span, after = span.start) {
  let block = null;
  const findBlock = (node) => {
    if (block || node.end < span.start || node.pos > span.end) return;
    if (ts.isBlock(node) && node.getStart() === span.start) {
      block = node;
      return;
    }
    ts.forEachChild(node, findBlock);
  };
  findBlock(parsed(module));
  return block !== null && revokesInBlock(module, block, after);
}

/**
 * True when the innermost function around `offset` in a module awaits an
 * owner's revoker on a reachable statement after it. Shared with
 * check-membership-isolation, so both guards credit the same revocation.
 */
export function awaitsRevocationAfter(file, source, offset) {
  const module = { file, source };
  let fn = null;
  const find = (node) => {
    if (offset < node.getStart() || offset >= node.end) return;
    if (ts.isFunctionLike(node) && node.body && ts.isBlock(node.body)) fn = node;
    ts.forEachChild(node, find);
  };
  find(parsed(module));
  return fn !== null && revokesInBlock(module, fn.body, offset);
}

/**
 * Each function that deletes a membership, and whether the credentials that
 * membership authorized are revoked after it.
 */
export function membershipExitSites(scanRoot = REPO_ROOT) {
  const modules = productionFiles(scanRoot).map((file) => {
    const source = stripComments(fs.readFileSync(file, 'utf8'));
    return {
      file: path.relative(scanRoot, file).split(path.sep).join('/'),
      source,
      spans: functionSpans(source),
    };
  });

  const sites = new Map();
  for (const module of modules) {
    for (const match of module.source.matchAll(MEMBERSHIP_DELETE)) {
      const owner = enclosingFunction(module.spans, match.index);
      const constant = owner ? null : enclosingConstant(module.source, match.index);
      const owners = owner ? [owner] : referencing(module.spans, module.source, constant ?? '\\0');
      // Where the membership ends inside each owner: the delete itself, or the
      // first place the owner runs the constant that holds it.
      const endsAt = (span) => {
        if (owner) return match.index;
        const use = new RegExp(`\\b${constant}\\b`).exec(module.source.slice(span.start, span.end));
        return use ? span.start + use.index : span.start;
      };
      if (owners.length === 0) {
        sites.set(`${module.file}::<module>`, {
          unrevokedCallers: ['nothing uses this statement'],
        });
      }
      for (const span of owners) {
        const key = `${module.file}::${span.name}`;
        if (sites.has(key)) continue;
        if (revokes(module, span, endsAt(span))) {
          sites.set(key, { unrevokedCallers: [] });
          continue;
        }
        const callers = callersOf(span.name, module.file, modules);
        const unrevokedCallers =
          callers.length === 0
            ? ['no caller revokes, because nothing calls it']
            : callers
                .filter((caller) => !revokes(caller.module, caller.span, caller.at))
                .map((caller) => `${caller.file}::${caller.span.name}`);
        sites.set(key, { unrevokedCallers: [...new Set(unrevokedCallers)].sort() });
      }
    }
  }
  return sites;
}

/**
 * For check-membership-isolation: whether the delete at `offset` in `file` is a
 * site this guard proves revoked on every path, or whose remaining paths the
 * baseline accepts. Both guards then credit one analysis of the same delete.
 */
export function revokedExitSite(scanRoot = REPO_ROOT) {
  const sites = membershipExitSites(scanRoot);
  const baselinePath = path.join(scanRoot, BASELINE_FILE);
  const accepted = fs.existsSync(baselinePath)
    ? (JSON.parse(fs.readFileSync(baselinePath, 'utf8')).unrevoked ?? {})
    : {};
  return (file, source, offset) => {
    const spans = functionSpans(source);
    const owner = enclosingFunction(spans, offset);
    const owners = owner
      ? [owner]
      : referencing(spans, source, enclosingConstant(source, offset) ?? '\\0');
    return (
      owners.length > 0 &&
      owners.every((span) => {
        const site = sites.get(`${file}::${span.name}`);
        return Boolean(
          site &&
          site.unrevokedCallers.every((caller) => `${file}::${span.name} <- ${caller}` in accepted),
        );
      })
    );
  };
}

export const ENTRY_KINDS = ['defect', 'cannot-end'];

// An unrevoked path is a defect naming where the revocation belongs, or a caller
// that only reaches the granting branch, with the reason it cannot reach the delete.
export function unrevokedPaths(sites) {
  const paths = [];
  for (const [site, entry] of sites) {
    for (const caller of entry.unrevokedCallers) paths.push(`${site} <- ${caller}`);
  }
  return paths.sort();
}

export function checkMembershipExitRevocation(scanRoot = REPO_ROOT) {
  const failures = [];
  const sites = membershipExitSites(scanRoot);
  const baselinePath = path.join(scanRoot, BASELINE_FILE);
  const baseline = fs.existsSync(baselinePath)
    ? JSON.parse(fs.readFileSync(baselinePath, 'utf8'))
    : { unrevoked: {} };
  const accepted = baseline.unrevoked ?? {};
  const paths = unrevokedPaths(sites);

  if (sites.size === 0) {
    failures.push(`${SCAN_ROOT}: no statement deletes a membership, so this sweep proves nothing.`);
  }

  for (const [key, entry] of Object.entries(accepted)) {
    if (!ENTRY_KINDS.includes(entry?.kind)) {
      failures.push(`${BASELINE_FILE}: ${key} must say whether it is a defect or cannot-end.`);
    }
    if (typeof entry?.reason !== 'string' || entry.reason.trim().length < SHORTEST_REASON) {
      failures.push(
        `${BASELINE_FILE}: ${key} needs a reason of at least ${SHORTEST_REASON} characters.`,
      );
    }
    if (entry?.kind === 'defect' && (typeof entry?.fixIn !== 'string' || !entry.fixIn.trim())) {
      failures.push(`${BASELINE_FILE}: ${key} must name the file where the revocation belongs.`);
    }
    if (!paths.includes(key)) {
      failures.push(
        `${BASELINE_FILE}: ${key} now revokes or is gone; remove it, the list only shrinks.`,
      );
    }
  }

  for (const unrevoked of paths) {
    if (unrevoked in accepted) continue;
    failures.push(
      `${unrevoked}: a membership is deleted and nothing on this path revokes the credentials ` +
        'it authorized. Call deprovisionMember after the delete.',
    );
  }

  const revoked = [...sites.values()].filter((site) => site.unrevokedCallers.length === 0).length;
  return {
    failures,
    report: { sites: sites.size, revoked, baselined: Object.keys(accepted).length },
  };
}

function main() {
  const rootIndex = process.argv.indexOf('--root');
  const scanRoot = rootIndex >= 0 ? path.resolve(process.argv[rootIndex + 1]) : REPO_ROOT;
  const { failures, report } = checkMembershipExitRevocation(scanRoot);
  if (failures.length > 0) {
    console.error('check-membership-exit-revocation: FAIL');
    for (const failure of failures) console.error(`  ${failure}`);
    process.exit(1);
  }
  console.log(
    `check-membership-exit-revocation: OK (${report.sites} membership exit(s), ` +
      `${report.revoked} revoking, ${report.baselined} baselined)`,
  );
}

if (path.resolve(process.argv[1] ?? '') === path.resolve(fileURLToPath(import.meta.url))) main();
