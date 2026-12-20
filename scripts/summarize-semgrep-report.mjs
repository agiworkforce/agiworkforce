#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SLOWEST_TARGETS = 15;
const ERROR_GROUPS = 20;
const KILLED_NAMES = 10;
// Equal to REPORT_LIMIT_BYTES in scripts/run-semgrep.py, which refuses a larger
// report before this script or the gate reads it.
export const REPORT_LIMIT_BYTES = 384 * 1024 * 1024;
const NEAR_LIMIT_SHARE = 0.9;
const KERNEL_LOG_LIMIT_BYTES = 16 * 1024 * 1024;
const GIBIBYTE = 1024 ** 3;

const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const finite = (value) => typeof value === 'number' && Number.isFinite(value);

// Everything printed here reaches a public job log and comes from a report the
// scanner wrote about files a pull request controls. A label or path keeps only
// characters that cannot start a workflow command or break the line.
function printable(value, limit) {
  if (typeof value !== 'string' || value.length === 0) return '(unnamed)';
  return value.slice(0, limit).replace(/[^A-Za-z0-9._/@+()[\] -]/g, '?');
}

function errorType(type) {
  if (typeof type === 'string') return type;
  if (Array.isArray(type)) return type.find((part) => typeof part === 'string');
  if (record(type)) return Object.keys(type)[0];
  return undefined;
}

function sum(values) {
  return Array.isArray(values)
    ? values.reduce((total, value) => total + (finite(value) ? value : 0), 0)
    : 0;
}

function targetSeconds(target) {
  if (finite(target.run_time)) return target.run_time;
  return sum(target.run_times) + sum(target.match_times) + sum(target.parse_times);
}

function ranked(counts, limit) {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit);
}

function tally(values) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}

export function summarizeSemgrepReport(bytes, limit = REPORT_LIMIT_BYTES) {
  const share = bytes.length / limit;
  const lines = [
    `Report size: ${bytes.length} bytes, ${share.toFixed(2)} of the ${limit}-byte limit.`,
  ];
  if (share > 1) return [...lines, 'Report is over the size limit and was not read.'];
  if (share >= NEAR_LIMIT_SHARE)
    lines.push(
      '::warning::The Semgrep report is within a tenth of its size limit; the scan fails when it passes it (CI-SEMGREP-REPORT-SIZE-GROWS-01).',
    );
  let report;
  try {
    report = JSON.parse(bytes.toString('utf8'));
  } catch {
    return [...lines, 'Report is not JSON.'];
  }
  if (!record(report)) return [...lines, 'Report is not a JSON object.'];

  lines.push(`Engine version in the report: ${printable(report.version, 20)}.`);
  lines.push(
    Array.isArray(report.results) ? `Results: ${report.results.length}.` : 'Results: no list.',
  );
  if (record(report.paths) && Array.isArray(report.paths.scanned))
    lines.push(`Paths scanned: ${report.paths.scanned.length}.`);

  if (!Array.isArray(report.errors)) {
    lines.push('Errors: no list.');
  } else {
    const errors = report.errors.filter(record);
    lines.push(`Errors: ${report.errors.length}.`);
    const groups = tally(
      errors.map(
        (error) => `${printable(error.level, 20)} / ${printable(errorType(error.type), 60)}`,
      ),
    );
    for (const [group, count] of ranked(groups, ERROR_GROUPS)) lines.push(`  ${count} x ${group}`);
    if (groups.size > ERROR_GROUPS) lines.push(`  and ${groups.size - ERROR_GROUPS} more kind(s)`);
    const paths = tally(
      errors.filter((error) => typeof error.path === 'string').map((error) => error.path),
    );
    if (paths.size > 0) lines.push(`Paths with errors: ${paths.size}. Most errors:`);
    for (const [name, count] of ranked(paths, SLOWEST_TARGETS))
      lines.push(`  ${count} x ${printable(name, 200)}`);
    const rules = tally(
      errors.filter((error) => typeof error.rule_id === 'string').map((error) => error.rule_id),
    );
    if (rules.size > 0) lines.push(`Rules with errors: ${rules.size}. Most errors:`);
    for (const [name, count] of ranked(rules, SLOWEST_TARGETS))
      lines.push(`  ${count} x ${printable(name, 200)}`);
  }

  const time = record(report.time) ? report.time : null;
  if (!time || !Array.isArray(time.targets)) {
    lines.push('Timing: the report carries no per-target times.');
    return lines;
  }
  const targets = time.targets.filter(record).map((target) => ({
    path: target.path,
    bytes: target.num_bytes,
    seconds: targetSeconds(target),
  }));
  const total = targets.reduce((seconds, target) => seconds + target.seconds, 0);
  lines.push(`Timed targets: ${targets.length}, ${total.toFixed(1)} s in total.`);
  if (finite(time.max_memory_bytes))
    lines.push(`Scanner peak memory: ${(time.max_memory_bytes / GIBIBYTE).toFixed(2)} GiB.`);
  if (Array.isArray(time.fixpoint_timeouts))
    lines.push(`Fixpoint timeouts: ${time.fixpoint_timeouts.length}.`);
  lines.push(`Slowest ${Math.min(SLOWEST_TARGETS, targets.length)} target(s):`);
  for (const target of targets.sort((a, b) => b.seconds - a.seconds).slice(0, SLOWEST_TARGETS))
    lines.push(
      `  ${target.seconds.toFixed(1)} s  ${printable(target.path, 200)}` +
        (finite(target.bytes) ? ` (${target.bytes} bytes)` : ''),
    );
  return lines;
}

export function runnerLine() {
  const gibibytes = (bytes) => (bytes / GIBIBYTE).toFixed(1);
  return `Runner: ${os.availableParallelism()} core(s), ${gibibytes(os.totalmem())} GiB memory, ${gibibytes(os.freemem())} GiB free now.`;
}

export function memoryLine(meminfo) {
  const kibibytes = (key) => {
    const match = new RegExp(`^${key}:\\s+(\\d+) kB$`, 'm').exec(meminfo);
    return match ? Number(match[1]) : null;
  };
  const values = ['MemAvailable', 'MemTotal', 'SwapFree', 'SwapTotal'].map(kibibytes);
  if (values.includes(null)) return 'Memory detail: not available on this system.';
  const [available, total, swapFree, swapTotal] = values.map((value) =>
    (value / 1024 ** 2).toFixed(1),
  );
  return `Memory now: ${available} GiB available of ${total} GiB, swap ${swapFree} GiB free of ${swapTotal} GiB.`;
}

// The kernel log names every process on the runner. Only the names of the
// processes it killed for memory are printed, sanitized, with a count.
export function kernelMemoryKills(log) {
  const names = [];
  for (const match of log.matchAll(/[Oo]ut of memory: Killed process \d+ \(([^)\n]{0,64})\)/g))
    names.push(match[1]);
  const lines = [`Kernel memory kills since boot: ${names.length}.`];
  for (const [name, count] of ranked(tally(names), KILLED_NAMES))
    lines.push(`  ${count} x ${printable(name, 40)}`);
  return lines;
}

// What the wrapper sampled while the scanner ran. This is the line that says
// whether memory was the pressure: the totals above are read after it ended.
export function scanMemoryLine(text) {
  let sampled;
  try {
    sampled = JSON.parse(text);
  } catch {
    return 'Memory during the scan: not recorded.';
  }
  const whole = (value) => Number.isSafeInteger(value) && value >= 0;
  if (!record(sampled) || !whole(sampled.samples)) return 'Memory during the scan: not recorded.';
  const gibibytes = (kibibytes) => (kibibytes / 1024 ** 2).toFixed(1);
  const peak = whole(sampled.largestChildPeakKib)
    ? ` Largest scanner process: ${gibibytes(sampled.largestChildPeakKib)} GiB.`
    : '';
  if (
    sampled.samples === 0 ||
    !whole(sampled.lowestAvailableKib) ||
    !whole(sampled.highestSwapUsedKib)
  )
    return `Memory during the scan: no samples.${peak}`;
  return `Memory during the scan: lowest available ${gibibytes(sampled.lowestAvailableKib)} GiB, highest swap in use ${gibibytes(sampled.highestSwapUsedKib)} GiB, ${sampled.samples} sample(s).${peak}`;
}

function systemLines(kernelLog, scanMemory) {
  const lines = [runnerLine()];
  try {
    lines.push(memoryLine(fs.readFileSync('/proc/meminfo', 'utf8')));
  } catch {
    // Only Linux has it; the runner line above already gives the totals.
  }
  if (scanMemory !== undefined) {
    let text = '';
    try {
      if (fs.statSync(scanMemory).size <= 4096) text = fs.readFileSync(scanMemory, 'utf8');
    } catch {
      // Reported as not recorded.
    }
    lines.push(scanMemoryLine(text));
  }
  if (kernelLog === undefined) return lines;
  try {
    const size = fs.statSync(kernelLog).size;
    if (size === 0 || size > KERNEL_LOG_LIMIT_BYTES) throw new Error('unusable');
    lines.push(...kernelMemoryKills(fs.readFileSync(kernelLog, 'utf8')));
  } catch {
    lines.push('Kernel log: not readable.');
  }
  return lines;
}

function main() {
  for (const line of systemLines(process.argv[3], process.argv[4])) console.log(line);
  const file = process.argv[2];
  if (!file || !fs.existsSync(file)) {
    console.log('The scanner left no report.');
    return;
  }
  try {
    for (const line of summarizeSemgrepReport(fs.readFileSync(file))) console.log(line);
  } catch {
    console.log('The report could not be read.');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
