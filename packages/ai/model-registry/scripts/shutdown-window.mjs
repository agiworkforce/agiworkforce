/* global console */
/**
 * Lists the catalog models a user can still reach whose provider has published a
 * shutdown inside the owner's removal window (decision D-2026-12-09-01, two
 * calendar months), including models already past it.
 *
 * It reads the compiled registry, so dates carried by synced marketplace rows
 * count as well as curated `deprecation_date` values. A row only appears if its
 * date is on the row: a shutdown announced on a provider page and never copied
 * into the catalog is invisible here.
 *
 * Runs on the weekly model-probe schedule, never on pull requests, because its
 * answer changes with the calendar rather than with the change under review.
 * Exits 1 when any row is listed.
 *
 * @module model-registry/shutdown-window
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REGISTRY_FILE = path.join(PACKAGE_ROOT, 'generated', 'registry.json');
export const DEFAULT_WINDOW_MONTHS = 2;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The last day inside the window: `today` plus `months` calendar months, clamped to month end. */
export function windowEnd(today, months = DEFAULT_WINDOW_MONTHS) {
  if (!ISO_DAY.test(today)) throw new Error(`--today must be YYYY-MM-DD, got ${today}`);
  const [year, month, day] = today.split('-').map(Number);
  const targetMonthIndex = month - 1 + months;
  const lastDay = new Date(Date.UTC(year, targetMonthIndex + 1, 0)).getUTCDate();
  const end = new Date(Date.UTC(year, targetMonthIndex, Math.min(day, lastDay)));
  return end.toISOString().slice(0, 10);
}

function shutdownDate(model) {
  const date = model.lifecycle?.deprecationDate;
  return typeof date === 'string' && ISO_DAY.test(date) ? date : null;
}

function reachable(model) {
  return model.lifecycle?.availability === 'live' && model.lifecycle?.deprecated !== true;
}

/** Rows a user can still reach whose published shutdown falls on or before the window's end. */
export function rowsInWindow(registry, today, months = DEFAULT_WINDOW_MONTHS) {
  const end = windowEnd(today, months);
  return Object.entries(registry.models ?? {})
    .map(([modelKey, model]) => ({ modelKey, model, date: shutdownDate(model) }))
    .filter(({ model, date }) => date !== null && date <= end && reachable(model))
    .map(({ modelKey, model, date }) => ({
      modelKey,
      provider: model.identity?.provider ?? null,
      shutdown: date,
      alreadyShutDown: date < today,
    }))
    .sort(
      (left, right) =>
        left.shutdown.localeCompare(right.shutdown) || left.modelKey.localeCompare(right.modelKey),
    );
}

function argValue(args, flag) {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
}

function main(args) {
  const today = argValue(args, '--today') ?? new Date().toISOString().slice(0, 10);
  const monthsArg = argValue(args, '--months');
  const months = monthsArg === undefined ? DEFAULT_WINDOW_MONTHS : Number(monthsArg);
  if (!Number.isInteger(months) || months < 0)
    throw new Error(`--months must be a whole number, got ${monthsArg}`);
  const registry = JSON.parse(fs.readFileSync(REGISTRY_FILE, 'utf8'));
  const rows = rowsInWindow(registry, today, months);
  const end = windowEnd(today, months);
  if (rows.length === 0) {
    console.log(
      `[shutdown-window] no reachable model has a published shutdown on or before ${end}`,
    );
    return 0;
  }
  console.error(
    `[shutdown-window] ${rows.length} reachable model(s) have a published shutdown on or before ${end}; D-2026-12-09-01 retires them now through catalog/retired-models.json:`,
  );
  for (const row of rows) {
    console.error(
      `  ${row.modelKey} (${row.provider}) ${row.alreadyShutDown ? 'shut down' : 'shuts down'} ${row.shutdown}`,
    );
  }
  return 1;
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) process.exitCode = main(process.argv.slice(2));
