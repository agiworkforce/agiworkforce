#!/usr/bin/env node
/**
 * The Workflow SDK rejects `start()` of a function that lacks the 'use workflow'
 * directive, and the caller here degrades to the request-scoped path, so a
 * missing directive reads as a durable transport that never works. This fails
 * on any function handed to `start()` and on any `*Workflow` function exported
 * from apps/web/lib/workflows that does not open with the directive.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB_ROOT = 'apps/web';
const WORKFLOWS_DIR = 'apps/web/lib/workflows';
// Each comment is matched one way only: a line comment runs to its newline and a block comment
// to its first close, so a commented-out directive is not a directive and matching stays linear.
const DIRECTIVE =
  /\)\s*(?::[^{;]+)?\{\s*(?:(?:\/\/[^\n]*\n|\/\*[^*]*\*+(?:[^/*][^*]*\*+)*\/)\s*)*(['"])use workflow\1/;

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === '.open-next') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name))
      out.push(full);
  }
  return out;
}

function functionHeader(source, name) {
  const match = new RegExp(`(?:export\\s+)?(?:async\\s+)?function\\s+${name}\\s*[<(]`).exec(source);
  if (match === null) return null;
  const rest = source.slice(match.index);
  const end = rest.search(/\n\}/);
  return end === -1 ? rest : rest.slice(0, end);
}

function hasDirective(source, name) {
  const body = functionHeader(source, name);
  return body !== null && DIRECTIVE.test(body);
}

function resolveImport(root, fromFile, specifier) {
  let base;
  if (specifier.startsWith('@/')) base = path.join(root, WEB_ROOT, specifier.slice(2));
  else if (specifier.startsWith('.')) base = path.resolve(path.dirname(fromFile), specifier);
  else return null;
  for (const candidate of [`${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

export function checkDurableDirectives(root = REPO_ROOT) {
  const failures = [];
  const rel = (file) => path.relative(root, file).split(path.sep).join('/');

  for (const file of walk(path.join(root, WORKFLOWS_DIR))) {
    if (file.includes(`${path.sep}steps${path.sep}`) || path.basename(file).startsWith('start-'))
      continue;
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(/export\s+async\s+function\s+(\w+Workflow)\s*[<(]/g)) {
      if (!hasDirective(source, match[1])) {
        failures.push(`${rel(file)}: ${match[1]} is an exported workflow without 'use workflow'`);
      }
    }
  }

  for (const file of walk(path.join(root, WEB_ROOT))) {
    const source = fs.readFileSync(file, 'utf8');
    if (!/from\s+['"]workflow\/api['"]/.test(source)) continue;
    for (const match of source.matchAll(/\bstart\(\s*(\w+)\s*[,)]/g)) {
      const name = match[1];
      let target = hasDirective(source, name) ? file : null;
      let found = functionHeader(source, name) !== null;
      if (!found) {
        const importPattern = new RegExp(
          `import\\s*\\{[^}]*\\b${name}\\b[^}]*\\}\\s*from\\s*['"]([^'"]+)['"]`,
        );
        const specifier = importPattern.exec(source)?.[1];
        const resolved = specifier ? resolveImport(root, file, specifier) : null;
        if (resolved === null) {
          failures.push(`${rel(file)}: start(${name}) cannot be resolved to a function definition`);
          continue;
        }
        const definition = fs.readFileSync(resolved, 'utf8');
        found = functionHeader(definition, name) !== null;
        target = hasDirective(definition, name) ? resolved : null;
        if (!found) {
          failures.push(`${rel(file)}: start(${name}) is not defined in ${rel(resolved)}`);
          continue;
        }
      }
      if (target === null) {
        failures.push(`${rel(file)}: start(${name}) passes a function without 'use workflow'`);
      }
    }
  }
  return failures;
}

function main() {
  const failures = checkDurableDirectives(process.cwd());
  if (failures.length > 0) {
    console.error('Durable workflow directives missing:\n');
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exit(1);
  }
  console.log(
    'check-durable-directives: every started or exported workflow carries its directive.',
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
