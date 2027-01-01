#!/usr/bin/env node

// Reads how much of the month's database compute is used and where the month ends at the present
// rate. Read-only: it runs `neon projects get` and `neon operations list` with the signed-in CLI,
// which asks Neon's management service and never wakes the database.
// usage: node scripts/ops/database-compute-pace.mjs <project-id> [--allowance <CU-hours>]

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export const FREE_ALLOWANCE_CU_HOURS = 100;
/** Above this share of the allowance at month end, find what wakes the database. */
export const ACT_SHARE = 0.8;

/** The most one listing returns; without it the CLI lists only the latest few. */
const OPERATIONS_READ = '1000';
const SECONDS_PER_HOUR = 3_600;
const MS_PER_HOUR = 3_600_000;
const MS_PER_MINUTE = 60_000;
/** A listing of a few minutes says nothing about an hour. */
const MIN_OBSERVED_HOURS = 2;

const START_ACTIONS = new Set(['start_compute', 'start_reserved_compute']);

/** Each stretch a compute was awake, oldest first. One still running ends at `nowMs`. */
export function awakeStretches(operations, nowMs) {
  const openSince = new Map();
  const stretches = [];
  const ordered = operations
    .filter((operation) => operation.status === 'finished')
    .map((operation) => ({ ...operation, atMs: Date.parse(operation.created_at) }))
    .sort((left, right) => left.atMs - right.atMs);
  for (const { action, endpoint_id: endpoint, atMs } of ordered) {
    if (START_ACTIONS.has(action)) {
      if (!openSince.has(endpoint)) openSince.set(endpoint, atMs);
    } else if (action === 'suspend_compute' && openSince.has(endpoint)) {
      stretches.push({ startMs: openSince.get(endpoint), endMs: atMs, running: false });
      openSince.delete(endpoint);
    }
  }
  for (const startMs of openSince.values()) {
    stretches.push({ startMs, endMs: nowMs, running: true });
  }
  return stretches.sort((left, right) => left.startMs - right.startMs);
}

export function computePace({ project, operations, nowMs, allowance = FREE_ALLOWANCE_CU_HOURS }) {
  const periodStartMs = Date.parse(project.consumption_period_start);
  const periodEndMs = Date.parse(project.consumption_period_end);
  if (!Number.isFinite(periodStartMs) || !Number.isFinite(periodEndMs)) {
    throw new Error('The project names no consumption period, so no pace can be computed.');
  }
  if (!Number.isFinite(project.compute_time_seconds)) {
    throw new Error('The project names no compute time, so no pace can be computed.');
  }
  const usedCuHours = project.compute_time_seconds / SECONDS_PER_HOUR;
  const elapsedHours = Math.max(0, nowMs - periodStartMs) / MS_PER_HOUR;
  const remainingHours = Math.max(0, periodEndMs - nowMs) / MS_PER_HOUR;

  const stretches = awakeStretches(operations, nowMs);
  const observedHours = stretches.length > 0 ? (nowMs - stretches[0].startMs) / MS_PER_HOUR : 0;
  const awakeHours = stretches.reduce(
    (sum, { startMs, endMs }) => sum + (endMs - startMs) / MS_PER_HOUR,
    0,
  );
  const observed = observedHours >= MIN_OBSERVED_HOURS;
  const awakeMinutesPerHour = observed ? (awakeHours / observedHours) * 60 : null;
  // The size the compute really ran at, from the period's own two counters.
  const averageCu =
    project.active_time_seconds > 0
      ? project.compute_time_seconds / project.active_time_seconds
      : null;

  const monthAverage =
    elapsedHours > 0 ? usedCuHours + (usedCuHours / elapsedHours) * remainingHours : null;
  const recentRate =
    awakeMinutesPerHour !== null && averageCu !== null
      ? usedCuHours + (awakeMinutesPerHour / 60) * averageCu * remainingHours
      : null;
  const projected = recentRate ?? monthAverage;
  const verdict =
    projected === null
      ? 'unknown'
      : projected > allowance
        ? 'runs-out'
        : projected > allowance * ACT_SHARE
          ? 'act'
          : 'ok';
  return {
    usedCuHours,
    allowance,
    monthAverage,
    recentRate,
    observedHours,
    awakeMinutesPerHour,
    averageCu,
    verdict,
    stretches,
  };
}

const ADVICE = {
  ok: 'The month fits.',
  act: 'Too close to the allowance: find what wakes the database (docs/runbooks/pre-launch-cost-posture.md).',
  'runs-out':
    'The allowance ends before the month does, and the site stops with it: act today (docs/runbooks/pre-launch-cost-posture.md).',
  unknown: 'Too little is recorded to judge. Run it again in a few hours.',
};

const fixed = (value) => (value === null ? 'unknown' : value.toFixed(1));

export function describePace(pace) {
  return [
    `Used this period: ${fixed(pace.usedCuHours)} of ${pace.allowance} CU-hours`,
    `Month end at the average since the period began: ${fixed(pace.monthAverage)} CU-hours`,
    `Month end at the recent rate: ${fixed(pace.recentRate)} CU-hours`,
    `Awake: ${fixed(pace.awakeMinutesPerHour)} minutes of each hour, over the last ${fixed(pace.observedHours)} hours`,
    'Latest times awake (UTC):',
    ...pace.stretches
      .slice(-12)
      .map(
        ({ startMs, endMs, running }) =>
          `  ${new Date(startMs).toISOString().slice(0, 19)} for ${fixed((endMs - startMs) / MS_PER_MINUTE)} min${running ? ', still awake' : ''}`,
      ),
    ADVICE[pace.verdict],
  ].join('\n');
}

export function readArguments(argv) {
  const usage =
    'usage: node scripts/ops/database-compute-pace.mjs <project-id> [--allowance <CU-hours>]';
  const [projectId, flag, value, ...rest] = argv;
  if (!projectId || projectId.startsWith('-') || rest.length > 0) throw new Error(usage);
  if (flag === undefined) return { projectId, allowance: FREE_ALLOWANCE_CU_HOURS };
  const allowance = Number(value);
  if (flag !== '--allowance' || !(allowance > 0)) throw new Error(usage);
  return { projectId, allowance };
}

function neon(args) {
  const out = execFileSync('neon', [...args, '--output', 'json'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(out);
}

function main() {
  const { projectId, allowance } = readArguments(process.argv.slice(2));
  const answer = neon(['projects', 'get', projectId]);
  const pace = computePace({
    project: answer.project ?? answer,
    operations: neon(['operations', 'list', '--project-id', projectId, '--limit', OPERATIONS_READ]),
    nowMs: Date.now(),
    allowance,
  });
  console.log(describePace(pace));
  if (pace.verdict === 'act' || pace.verdict === 'runs-out') process.exitCode = 1;
}

if (path.resolve(process.argv[1] ?? '') === path.resolve(fileURLToPath(import.meta.url))) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(2);
  }
}
