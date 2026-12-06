#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

import ts from 'typescript';

import { calleeName, gateCoverage, parseSource } from './lib/eval-safety-floor.mjs';

export const GATE_MODULE = 'apps/web/lib/services/managed-memory-context-service.ts';

/**
 * The shared admission that reads both policies and runs the eligibility gate.
 * `writeConsolidatedMemory` in the gate module runs it before its own write, so
 * a caller of that writes nothing here and needs no gate of its own.
 */
const GATE = 'memoryWriteAdmission';

const SQL_VERB = /\b(select|insert|update|delete|with)\b/i;

const INSERT = /\binsert\s+into\s+(?:public\.)?user_memories\b/i;

/** An update that puts new text in front of the user, as opposed to one that removes it. */
const BLANKS_CONTENT = /\bcontent\s*=\s*''/gi;
const WRITES_CONTENT = /\bset\b[\s\S]{0,300}?\bcontent\s*=/i;

const UPDATE = /\bupdate\s+(?:public\.)?user_memories\b/i;

export function extractSqlLiterals(source) {
  const literals = [];
  let index = 0;
  while (index < source.length) {
    const start = source.indexOf('`', index);
    if (start === -1) break;
    let cursor = start + 1;
    while (cursor < source.length) {
      if (source[cursor] === '\\') {
        cursor += 2;
        continue;
      }
      if (source[cursor] === '`') break;
      cursor += 1;
    }
    if (cursor >= source.length) break;
    literals.push(source.slice(start + 1, cursor));
    index = cursor + 1;
  }
  return literals;
}

export function createsMemoryText(statement) {
  if (!SQL_VERB.test(statement)) return false;
  if (INSERT.test(statement)) return true;
  return UPDATE.test(statement) && WRITES_CONTENT.test(statement.replace(BLANKS_CONTENT, ''));
}

function sqlText(node) {
  if (ts.isNoSubstitutionTemplateLiteral(node) || ts.isStringLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) return node.getText().slice(1, -1);
  return null;
}

/**
 * The writes of memory text in one module, each with whether an awaited
 * admission decision stops it on refusal: by leaving before the write, or by
 * deciding which items join the collection the write takes. A gate in a
 * comment or a string is not a call, and a decision nothing reads stops nothing.
 */
export function memoryWrites(source, fileName = 'module.ts') {
  const isWrite = (node) => {
    const text = sqlText(node);
    return text !== null && createsMemoryText(text);
  };
  return gateCoverage(parseSource(source, fileName), {
    gates: [GATE],
    refusal: 'verdict',
    perItem: true,
    isWrite,
  }).sites;
}

export function auditSource(relativePath, source) {
  if (relativePath === GATE_MODULE) return [];
  const open = memoryWrites(source, relativePath).filter((site) => !site.covered);
  if (open.length === 0) return [];
  return [
    `${relativePath}: ${open.length} statement(s) create memory text without reaching the shared gate through a decision that stops them\n    ${open
      .map((site) => `${site.unit}:${site.line}`)
      .join(', ')}`,
  ];
}

function listFiles(directory) {
  const out = [];
  const walk = (current) => {
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '__tests__') continue;
        walk(full);
        continue;
      }
      if (!/\.[cm]?tsx?$/.test(entry.name)) continue;
      if (/\.(test|spec)\.[cm]?tsx?$/.test(entry.name)) continue;
      out.push(full);
    }
  };
  walk(directory);
  return out;
}

/**
 * A module may write the SQL itself, as the import store does, as long as
 * every call to its writing function from the route that drives it is stopped
 * by an admission decision there.
 */
function drivenByAGatedCaller(repoRoot, relativePath, writers) {
  const importSpecifier = relativePath.replace(/^apps\/web\//, '@/').replace(/\.[cm]?tsx?$/, '');
  const wanted = new Set(writers);
  let calls = 0;
  for (const file of listFiles(path.join(repoRoot, 'apps/web'))) {
    const source = fs.readFileSync(file, 'utf8');
    if (!source.includes(importSpecifier)) continue;
    const callerPath = path.relative(repoRoot, file);
    const { sites } = gateCoverage(parseSource(source, callerPath), {
      gates: [GATE],
      refusal: 'verdict',
      perItem: true,
      isWrite: (node) => ts.isCallExpression(node) && wanted.has(calleeName(node) ?? ''),
    });
    calls += sites.length;
    if (sites.some((site) => !site.covered)) return false;
  }
  return calls > 0;
}

export function auditRepository(repoRoot) {
  const failures = [];
  let writers = 0;
  for (const file of listFiles(path.join(repoRoot, 'apps/web'))) {
    const relativePath = path.relative(repoRoot, file);
    const source = fs.readFileSync(file, 'utf8');
    if (!source.includes('user_memories')) continue;
    const problems = auditSource(relativePath, source);
    const sites = memoryWrites(source, relativePath);
    if (sites.length > 0) writers += 1;
    if (problems.length === 0) continue;
    const open = [...new Set(sites.filter((site) => !site.covered).map((site) => site.unit))];
    if (drivenByAGatedCaller(repoRoot, relativePath, open)) continue;
    failures.push(...problems);
  }
  return { writers, failures };
}

function main() {
  const repoRoot = process.cwd();
  if (!fs.existsSync(path.join(repoRoot, GATE_MODULE))) {
    console.error(`check-memory-write-gate: ${GATE_MODULE} is missing`);
    process.exit(1);
  }
  const { writers, failures } = auditRepository(repoRoot);
  if (writers === 0) {
    console.error('check-memory-write-gate: no memory write found; the walk would be empty');
    process.exit(1);
  }
  if (failures.length > 0) {
    console.error(`check-memory-write-gate:\n  ${failures.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`check-memory-write-gate: ${writers} memory write path(s), all through the one gate`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
