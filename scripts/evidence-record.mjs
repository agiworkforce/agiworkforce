#!/usr/bin/env node
import console from 'node:console';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { loadGraph, loadLedgerCells } from './evidence-affected.mjs';
import { ensureAgentContextIndexes } from './lib/agent-context-graph.mjs';
import {
  RECORDS,
  contextFingerprint,
  currentEnvironment,
  dependencyClosure,
  fingerprint,
  recordProblems,
  seedsFor,
} from './lib/verification-records.mjs';

const USAGE = `usage: pnpm evidence:record --id <ledger id | test:path> --surface <surface>
  --method <runtime|automated|static|provider-api> --outcome <pass|fail|partial|blocked|inconclusive>
  --evidence <path or URL> --by <who> [--model <catalog key>] [--provider <id>] [--plan <id>]
  [--prompt <name@version>] [--browser <name version>] [--app <build>] [--config key=value ...]
  [--tests a,b] [--deps a,b] [--recheck-days <n>] [--limitations <text>]
  [--tested-checkout <path of the worktree whose build was exercised>]`;

function git(args, root) {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function parse(argv) {
  const options = { config: {} };
  for (let index = 0; index < argv.length; index += 2) {
    const [flag, value] = [argv[index], argv[index + 1]];
    if (!flag?.startsWith('--') || value === undefined) throw new Error(USAGE);
    const name = flag.slice(2);
    if (name === 'config') {
      const [key, ...rest] = value.split('=');
      options.config[key] = rest.join('=');
    } else options[name] = value;
  }
  return options;
}

function main() {
  let options;
  try {
    options = parse(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exit(2);
  }
  const root = git(['rev-parse', '--show-toplevel'], process.cwd());
  // The build that was exercised may live in another worktree of this repository (for example the
  // checkout a local server was built from); its commit and files are what the record rests on,
  // and the record is still written to this checkout's ledger.
  const tested = options['tested-checkout']
    ? git(['rev-parse', '--show-toplevel'], path.resolve(options['tested-checkout']))
    : root;
  const ledgerCells = new Map(
    loadLedgerCells(tested).map((cell) => [`${cell.id}/${cell.surface}`, cell.evidence]),
  );
  const configuration = {
    ...(options.model ? { model: options.model } : {}),
    ...(options.provider ? { provider: options.provider } : {}),
    ...(options.plan ? { plan: options.plan } : {}),
    ...(options.prompt ? { prompt: options.prompt } : {}),
    ...options.config,
  };
  const record = {
    id: options.id,
    surface: options.surface,
    tested_on: new Date().toISOString().slice(0, 10),
    build_tested: git(['rev-parse', 'HEAD'], tested),
    worktree_clean: git(['status', '--porcelain'], tested) === '',
    method: options.method,
    outcome: options.outcome,
    ...(Object.keys(configuration).length ? { configuration } : {}),
    ...(options.deps ? { dependencies: options.deps.split(',').map((item) => item.trim()) } : {}),
    evidence: options.evidence,
    ...(options.tests
      ? { regression_tests: options.tests.split(',').map((item) => item.trim()) }
      : {}),
    ...(options.limitations ? { limitations: options.limitations } : {}),
    ...(options['recheck-days'] ? { recheck_after_days: Number(options['recheck-days']) } : {}),
    environment: currentEnvironment({
      ...(options.browser ? { browser: options.browser } : {}),
      ...(options.app ? { app: options.app } : {}),
    }),
    recorded_by: options.by,
  };
  if (!record.id) {
    console.error(USAGE);
    process.exit(2);
  }
  ensureAgentContextIndexes(tested);
  const closure = dependencyClosure(loadGraph(tested), seedsFor(record, ledgerCells));
  record.inputs = fingerprint(tested, closure);
  record.context = contextFingerprint(tested, record, closure);
  const problems = recordProblems(record, {
    ledgerIds: new Set(
      fs
        .readFileSync(path.join(tested, 'audit/ledger/ecosystem-capability-ledger.jsonl'), 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line).id),
    ),
    fileExists: (file) => fs.existsSync(path.join(tested, file)),
    commitExists: () => true,
  });
  if (problems.length > 0) {
    console.error(`Not recorded: ${problems.join('; ')}`);
    process.exit(1);
  }
  fs.appendFileSync(path.join(root, RECORDS), `${JSON.stringify(record)}\n`);
  console.log(
    `Recorded ${record.id} on ${record.surface}: ${record.outcome}, inputs ${record.inputs.files} files ` +
      `${record.inputs.sha256.slice(0, 12)}${record.worktree_clean ? '' : ' (uncommitted changes included)'}.`,
  );
}

main();
