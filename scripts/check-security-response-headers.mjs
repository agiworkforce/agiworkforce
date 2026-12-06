#!/usr/bin/env node
/**
 * Three headers decide whether a browser will run someone else's script, hand
 * someone else's site a credentialed response, or trust a certificate nobody
 * checked. Each is enumerated from where it is actually written.
 *
 * Every Content-Security-Policy the product emits is found by reading the
 * header writes out of the tree, not by reading the one the proxy happens to
 * build, because a route that sets its own is exactly the one that would widen
 * it. A policy that turns script execution loose has to say, in the same
 * policy, that it loads nothing by default: that is a sandboxed document, and
 * it is the only shape in which the allowance is safe.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rootIndex = process.argv.indexOf('--root');
const scanRoot = rootIndex >= 0 ? path.resolve(process.argv[rootIndex + 1]) : repoRoot;

const SCAN_ROOTS = ['apps/web/app', 'apps/web/lib', 'apps/web/features', 'apps/web/shared'];
const EXTRA_FILES = ['apps/web/proxy.ts'];
const SKIPPED_DIRS = new Set(['node_modules', '.next', 'dist', 'build', 'coverage', '__tests__']);

const CSP_HEADER = /Content-Security-Policy/i;
/**
 * A module writes the header when it names it as a header, a key or a `set`
 * argument or a meta element's http-equiv, not when a sentence mentions it.
 */
const HEADER_NAME = /^Content-Security-Policy$/i;
const META_HEADER = /http-equiv=\\?["']?Content-Security-Policy/i;
const SCRIPT_SRC = /script-src([^;`'"]*(?:'[^']*'[^;`'"]*)*)/i;
const SANDBOXED = /default-src\s+'none'/i;
const HOST_BOUNDED_DIRECTIVE =
  /(?<![\w-])(default-src|script-src|connect-src|frame-src|child-src|worker-src|object-src)\b([^;`"]*)/gi;
const EVERY_HOST_SOURCE =
  /^(?:(?:https?|wss?):|(?:(?:https?|wss?):\/\/)?\*(?::(?:\d+|\*))?(?:\/\S*)?)$/i;

const CORS_ORIGIN = /['"]Access-Control-Allow-Origin['"]\s*:\s*(['"`])([^'"`]*)\1/g;
const CORS_CREDENTIALS = /Access-Control-Allow-Credentials/;
const SESSION_READ =
  /\b(?:requireUser|requireAccount|assertAccountActive|auth\(\)|currentUser\(|getSession\(|resolveApiActor)/;

const TLS_OFF = [
  /rejectUnauthorized\s*:\s*false/,
  /NODE_TLS_REJECT_UNAUTHORIZED['"\]]*\s*=\s*['"]0['"]/,
  /checkServerIdentity\s*:\s*\(\)\s*=>\s*(?:undefined|null)/,
];

function sourceFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIPPED_DIRS.has(entry.name)) continue;
      sourceFiles(full, out);
      continue;
    }
    if (!/\.(?:ts|tsx)$/.test(entry.name)) continue;
    if (/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(entry.name)) continue;
    out.push(full);
  }
  return out;
}

/** The tokens a script-src directive admits, bounded by the directive's own semicolon. */
export function scriptSourceOf(policy) {
  const match = SCRIPT_SRC.exec(policy);
  return match ? match[1] : null;
}

export function everyHostSources(policy) {
  const found = [];
  const text = policy.replace(/\\[nrt]/g, ' ').replace(/\$\{[^}]*\}/g, ' ');
  for (const [, directive, sources] of text.matchAll(HOST_BOUNDED_DIRECTIVE)) {
    for (const source of sources.trim().split(/\s+/)) {
      if (EVERY_HOST_SOURCE.test(source)) found.push({ directive, source });
    }
  }
  return found;
}

function isLiteral(node) {
  return (
    ts.isStringLiteral(node) ||
    ts.isNoSubstitutionTemplateLiteral(node) ||
    ts.isTemplateExpression(node)
  );
}

/** The literal as written between its quotes, interpolations and escapes included. */
function literalBody(node, sourceFile) {
  return node.getText(sourceFile).slice(1, -1);
}

function endsTheExpression(node) {
  return (
    ts.isSourceFile(node) ||
    ts.isBlock(node) ||
    ts.isVariableStatement(node) ||
    ts.isExpressionStatement(node) ||
    ts.isReturnStatement(node) ||
    ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node) ||
    ts.isPropertyAssignment(node) ||
    ts.isJsxAttribute(node)
  );
}

/**
 * The policy a literal belongs to: the array it is one element of, the way a
 * policy is assembled one directive per element and joined, or else the literal
 * on its own. Two literals elsewhere in the module are two policies.
 */
function policyOf(node) {
  for (
    let current = node.parent;
    current && !endsTheExpression(current);
    current = current.parent
  ) {
    if (ts.isArrayLiteralExpression(current)) return current;
  }
  return node;
}

/**
 * Every policy a module writes in code, each as the directive-carrying literals
 * it is assembled from, and whether the module emits the header at all. Only parsed literals count: a policy quoted in a comment
 * is no policy, and a default-src 'none' in some other literal does not sandbox
 * this one.
 */
export function policies(source, fileName = 'module.tsx') {
  const kind = fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind);
  const units = new Map();
  let namesHeader = false;
  const visit = (node) => {
    if (isLiteral(node)) {
      const body = literalBody(node, sourceFile);
      if (HEADER_NAME.test(body) || META_HEADER.test(body)) namesHeader = true;
      if (/-src|frame-ancestors/.test(body)) {
        const unit = policyOf(node);
        if (!units.has(unit)) units.set(unit, []);
        units.get(unit).push(body);
      }
      if (!ts.isTemplateExpression(node)) return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return { namesHeader, policies: [...units.values()] };
}

/** Every directive-carrying literal in a module, in the order written. */
export function policyLiterals(source, fileName = 'module.tsx') {
  return policies(source, fileName).policies.flat();
}

function main() {
  const files = [
    ...SCAN_ROOTS.flatMap((root) => sourceFiles(path.join(scanRoot, root))),
    ...EXTRA_FILES.map((file) => path.join(scanRoot, file)).filter((file) => fs.existsSync(file)),
  ];
  if (files.length === 0) {
    console.error(
      'check-security-response-headers: no source file was found, which cannot be right.',
    );
    process.exit(1);
  }

  const failures = [];
  let scriptSources = 0;
  let wildcards = 0;
  let cspFiles = 0;

  for (const file of files) {
    const rel = path.relative(scanRoot, file).split(path.sep).join('/');
    const source = fs.readFileSync(file, 'utf8');

    const emitted = CSP_HEADER.test(source) ? policies(source, rel) : null;
    if (emitted?.namesHeader) {
      cspFiles += 1;
      for (const literals of emitted.policies) {
        const sandboxed = literals.some((literal) => SANDBOXED.test(literal));
        for (const policy of literals) {
          for (const { directive, source } of everyHostSources(policy)) {
            failures.push(
              `${rel} emits a Content-Security-Policy whose ${directive} admits every host with ${source}. ` +
                `That directive decides where injected markup can load code, connect or frame content ` +
                `from, so name the hosts instead.`,
            );
          }
          const directive = scriptSourceOf(policy);
          if (directive === null) continue;
          scriptSources += 1;
          const unsafe = [...directive.matchAll(/'(unsafe-inline|unsafe-eval)'/g)].map(
            (match) => match[1],
          );
          if (unsafe.length === 0 || sandboxed) continue;
          failures.push(
            `${rel} emits a Content-Security-Policy whose script-src admits ${unsafe.join(' and ')}. ` +
              `An injected script then runs with the page's own origin and session. Drop it, guard it ` +
              `on NODE_ENV, or make the document a sandbox by giving the same policy default-src 'none'.`,
          );
        }
      }
    }

    CORS_ORIGIN.lastIndex = 0;
    let cors;
    while ((cors = CORS_ORIGIN.exec(source)) !== null) {
      if (cors[2] !== '*') continue;
      wildcards += 1;
      if (CORS_CREDENTIALS.test(source)) {
        failures.push(
          `${rel} answers every origin with Access-Control-Allow-Origin: * and also sets ` +
            `Access-Control-Allow-Credentials, so any site can read a response carrying this ` +
            `user's session.`,
        );
        continue;
      }
      if (SESSION_READ.test(source)) {
        failures.push(
          `${rel} answers every origin with Access-Control-Allow-Origin: * on a route that reads ` +
            `the caller's session. A wildcard belongs only on a document that is the same for ` +
            `everyone.`,
        );
      }
    }

    for (const pattern of TLS_OFF) {
      if (!pattern.test(source)) continue;
      failures.push(
        `${rel} turns off TLS certificate verification, so anything on the path can present its ` +
          `own certificate and read what this process sends.`,
      );
    }
  }

  if (scriptSources === 0) {
    console.error(
      'check-security-response-headers: no Content-Security-Policy was found, which cannot be right.',
    );
    process.exit(1);
  }

  if (failures.length === 0) {
    console.log(
      `check-security-response-headers: ${cspFiles} modules set a policy, ${scriptSources} script-src ` +
        `directives, ${wildcards} wildcard CORS origin(s), none credentialed, TLS verified everywhere.`,
    );
    process.exit(0);
  }

  console.error('Response headers that hand control to someone else:\n');
  for (const failure of failures) console.error(`  - ${failure}`);
  console.error(`\n${failures.length} finding(s).`);
  process.exit(1);
}

if (path.resolve(process.argv[1] ?? '') === path.resolve(fileURLToPath(import.meta.url))) {
  main();
}
