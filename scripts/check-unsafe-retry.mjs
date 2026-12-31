#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import {
  codeOnly,
  parseSource,
  propertyNameText,
  topLevelDeclarations,
  typescript,
  unwrapExpression,
  walkNodes,
} from './lib/comment-scan.mjs';
import { sourceLiterals } from './lib/source-sql-literals.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rootIndex = process.argv.indexOf('--root');
const scanRoot = rootIndex >= 0 ? path.resolve(process.argv[rootIndex + 1]) : repoRoot;

const SCAN_DIRS = ['apps/web/lib', 'apps/web/app/api'];
const CLAIM_PATH = 'apps/web/lib/services/cloud-agent-execution-service.ts';
const OPERATIONS_TABLE = 'public.cloud_agent_execution_operations';

// Anything that runs one external side effect of a Work run. Each has to state
// whether repeating it is safe, because the answer decides what happens when
// the process dies before the outcome is recorded.
const EXECUTORS = ['executeCloudAgentOperation', 'claimCloudAgentExecutionOperation'];

const CLAIM_FUNCTION = 'claimCloudAgentExecutionOperation';

// What the claim function must keep doing: bound the replays, and park an
// unsafe operation whose outcome nobody saw instead of running it again. Each
// is read from the claim function's own body, as code: a name it reads, or a
// literal it compares or writes.
const CLAIM_PATH_INVARIANTS = [
  { identifier: /^MAX_OPERATION_REPLAY_ATTEMPTS$/, why: 'the replay attempt bound' },
  { identifier: /^OPERATION_REPLAY_LIMIT/, why: 'the replay limit refusal' },
  { literal: /^unsafe$/, why: 'the unsafe retry-safety branch' },
  { literal: /^outcome_unknown$|'outcome_unknown'/, why: 'the outcome-unknown parking state' },
];

function sourceFiles() {
  const out = [];
  const step = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name.startsWith('__')) continue;
        step(full);
        continue;
      }
      if (!entry.name.endsWith('.ts') || entry.name.includes('.test.')) continue;
      out.push(path.relative(scanRoot, full).split(path.sep).join('/'));
    }
  };
  for (const dir of SCAN_DIRS) step(path.join(scanRoot, dir));
  return out.sort();
}

function calleeName(call) {
  const ts = typescript();
  const callee = call.expression;
  if (ts.isIdentifier(callee)) return callee.text;
  if (ts.isPropertyAccessExpression(callee)) return callee.name.text;
  return null;
}

/** A direct `retrySafety` property of an object literal the call passes. */
function statesRetrySafety(call) {
  const ts = typescript();
  return call.arguments.some((argument) => {
    const value = unwrapExpression(argument);
    return (
      ts.isObjectLiteralExpression(value) &&
      value.properties.some(
        (property) =>
          (ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property)) &&
          propertyNameText(property.name) === 'retrySafety',
      )
    );
  });
}

/** Names the claim function reads and literals it writes, from its body alone. */
function claimFunctionEvidence(sourceFile) {
  const ts = typescript();
  const declaration = topLevelDeclarations(sourceFile).get(CLAIM_FUNCTION);
  if (!declaration || declaration.kind !== 'function' || !declaration.body) return null;
  const identifiers = new Set();
  const literals = new Set();
  walkNodes(declaration.body, (node) => {
    if (ts.isIdentifier(node)) identifiers.add(node.text);
    else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      literals.add(node.text);
    } else if (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      literals.add(node.text);
    }
  });
  return { identifiers, literals };
}

const findings = [];
let calls = 0;
let claimPathSeen = false;

for (const file of sourceFiles()) {
  const source = fs.readFileSync(path.join(scanRoot, file), 'utf8');
  const relevant =
    file === CLAIM_PATH ||
    source.includes(OPERATIONS_TABLE) ||
    EXECUTORS.some((name) => source.includes(name));
  if (!relevant) continue;
  const sourceFile = parseSource(source, file);
  const ts = typescript();

  walkNodes(sourceFile, (node) => {
    if (!ts.isCallExpression(node)) return;
    const name = calleeName(node);
    if (!EXECUTORS.includes(name)) return;
    calls += 1;
    if (statesRetrySafety(node)) return;
    findings.push(`${file}: ${name} runs an external step without stating its retry safety`);
  });

  if (file === CLAIM_PATH) {
    claimPathSeen = true;
    const evidence = claimFunctionEvidence(sourceFile);
    if (evidence === null) {
      findings.push(
        `${file}: declares no ${CLAIM_FUNCTION} function, so nothing bounds a replay or parks an unknown outcome`,
      );
      continue;
    }
    for (const invariant of CLAIM_PATH_INVARIANTS) {
      const held = invariant.identifier
        ? [...evidence.identifiers].some((name) => invariant.identifier.test(name))
        : [...evidence.literals].some((text) => invariant.literal.test(text));
      if (held) continue;
      findings.push(`${file}: lost ${invariant.why}, so an unknown outcome can be replayed`);
    }
    continue;
  }

  // Only the claim path may put an operation back into flight. Anywhere else,
  // a write of 'running' is a second worker starting a step nobody leased.
  const code = codeOnly(sourceFile);
  if (!code.includes(OPERATIONS_TABLE)) continue;
  for (const { text: sql } of sourceLiterals(code, file)) {
    if (!sql.includes(OPERATIONS_TABLE)) continue;
    if (!/\bstatus\s*=\s*'running'/.test(sql)) continue;
    if (
      /\bwhere\b[\s\S]*status\s*=\s*'running'/i.test(sql) &&
      !/set[\s\S]*status\s*=\s*'running'/i.test(sql)
    ) {
      continue;
    }
    findings.push(`${file}: re-arms an operation outside the claim path`);
  }
}

if (!claimPathSeen) {
  console.error(`check-unsafe-retry: ${CLAIM_PATH} is missing; the claim path moved`);
  process.exit(1);
}

if (calls === 0) {
  console.error(
    'check-unsafe-retry: found no Work operation executions; the executor list is stale',
  );
  process.exit(1);
}

if (findings.length > 0) {
  console.error('Work steps that could repeat an external side effect:');
  for (const finding of findings) console.error(`  ${finding}`);
  process.exit(1);
}

console.log(
  `check-unsafe-retry: ${calls} Work operation executions all declare retry safety, and the replay bound holds`,
);
