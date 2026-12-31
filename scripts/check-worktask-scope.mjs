#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { sqlConstrainsColumn, sqlUnscopedRelations } from './lib/project-context-boundary.mjs';
import { sourceLiterals } from './lib/source-sql-literals.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rootIndex = process.argv.indexOf('--root');
const scanRoot = rootIndex >= 0 ? path.resolve(process.argv[rootIndex + 1]) : repoRoot;

const SCAN_DIRS = ['apps/web/lib', 'apps/web/app/api'];

// Every table that holds one account's Work task and what it did. A row here
// answers "whose run is this", so no statement may read or write one without
// saying whose.
const WORK_TABLES = [
  'cloud_agent_runs',
  'cloud_agent_steps',
  'cloud_agent_events',
  'cloud_agent_artifacts',
  'cloud_agent_execution_operations',
  'cloud_agent_approvals',
  'cloud_agent_budgets',
  'councils',
  'council_agents',
  'council_tasks',
  'council_messages',
  'council_artifacts',
];

const SCOPE_COLUMNS = ['user_id', 'workspace_id', 'organization_id', 'owner_user_id'];
const STATEMENT = /\b(select|insert|update|delete)\b/i;

// The reaper sweeps runs no caller is waiting on, so it has no owner to scope
// by. In exchange every statement it issues must be bounded by staleness and a
// row limit: a sweep that can select any run is a cross-account write.
const SWEEP_MODULES = new Set(['apps/web/lib/services/cloud-agent-run-reaper.ts']);
const SWEEP_BOUNDS = [/\blimit\b/i, /\bupdated_at\s*<|\bcreated_at\s*</i];

// Stopping a deleted agent must reach every member's runs of it, in every
// workspace: leaving one live is the worse failure, because nothing is left to
// hold that run to the agent's approval level (approved 2026-12-01). The
// exemption is held to statements that name the agent and cap the rows.
const AGENT_STOP_MODULES = new Map([
  [
    'apps/web/lib/agents/agent-stop.ts',
    "stopping a deleted agent reaches every member's runs of it in every workspace",
  ],
]);
const AGENT_STOP_BOUNDS = [/\bagent_id\s*=\s*\$\d+/i, /\blimit\b/i];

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
      if (!entry.name.endsWith('.ts') && !entry.name.endsWith('.tsx')) continue;
      if (entry.name.includes('.test.') || entry.name.endsWith('.d.ts')) continue;
      out.push(path.relative(scanRoot, full).split(path.sep).join('/'));
    }
  };
  for (const dir of SCAN_DIRS) step(path.join(scanRoot, dir));
  return out.sort();
}

function statements(source, file) {
  const found = [];
  for (const { text: sql } of sourceLiterals(source, file)) {
    if (!WORK_TABLES.some((table) => sql.includes(`public.${table}`))) continue;
    if (!STATEMENT.test(sql)) continue;
    found.push(sql);
  }
  return found;
}

/**
 * Each Work relation a statement reads or writes has to be bound to an owner:
 * by a comparison in its own query (subqueries included), by the column list
 * of its own insert, or by a condition of a query that encloses it. A sibling
 * CTE that names the owner does not scope this relation, and neither does a
 * scope column in a select or returning list or a SQL comment.
 */
function unscopedRelations(sql) {
  return sqlUnscopedRelations(sql, WORK_TABLES, (text) => sqlConstrainsColumn(text, SCOPE_COLUMNS));
}

function isScoped(sql) {
  return unscopedRelations(sql).length === 0;
}

const findings = [];
let scanned = 0;

for (const file of sourceFiles()) {
  const source = fs.readFileSync(path.join(scanRoot, file), 'utf8');
  for (const sql of statements(source, file)) {
    scanned += 1;
    if (isScoped(sql)) continue;
    const excerpt = sql.replace(/\s+/g, ' ').trim().slice(0, 140);
    if (AGENT_STOP_MODULES.has(file)) {
      if (AGENT_STOP_BOUNDS.every((bound) => bound.test(sql))) continue;
      findings.push(`${file}: an agent stop must name the agent and cap the rows: ${excerpt}`);
      continue;
    }
    if (SWEEP_MODULES.has(file)) {
      if (SWEEP_BOUNDS.every((bound) => bound.test(sql))) continue;
      findings.push(`${file}: unbounded sweep, needs a staleness bound and a limit: ${excerpt}`);
      continue;
    }
    findings.push(`${file}: [${[...new Set(unscopedRelations(sql))].join(', ')}] ${excerpt}`);
  }
}

if (scanned === 0) {
  console.error('check-worktask-scope: found no Work task statements; the table list is stale');
  process.exit(1);
}

if (findings.length > 0) {
  console.error('Work task statements that do not say whose run they touch:');
  for (const finding of findings) console.error(`  ${finding}`);
  console.error('Add user_id, workspace_id or organization_id to the where clause or the insert.');
  process.exit(1);
}

console.log(`check-worktask-scope: ${scanned} Work task statements all scope to an owner`);
