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
 * A row named in catalog/shutdown-window-exceptions.json is kept on purpose,
 * tracked by its known-flaws row, until the deadline that row sets: it is printed
 * but does not fail before then. The check fails on a row nobody declared, on a
 * declaration past its deadline, and on a declaration that has gone stale (its
 * model left the catalog, is unreachable, undated or not yet in the window, or
 * its register row is gone), so a green run means nothing is overdue.
 *
 * Runs on the weekly model-probe schedule, never on pull requests, because its
 * answer changes with the calendar rather than with the change under review.
 *
 * @module model-registry/shutdown-window
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = path.resolve(PACKAGE_ROOT, '..', '..', '..');
const REGISTRY_FILE = path.join(PACKAGE_ROOT, 'generated', 'registry.json');
const EXCEPTIONS_FILE = path.join(PACKAGE_ROOT, 'catalog', 'shutdown-window-exceptions.json');
const REGISTER_FILE = path.join(REPO_ROOT, 'audit', 'registers', 'known-flaws.md');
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

/** The declared exceptions: model key to `{ flaw, deadline }`. */
export function readExceptions(file = EXCEPTIONS_FILE) {
  return JSON.parse(fs.readFileSync(file, 'utf8')).exceptions ?? {};
}

function declarationProblem(declaration) {
  if (typeof declaration?.flaw !== 'string' || declaration.flaw.length === 0)
    return 'names no known-flaws row';
  if (typeof declaration.deadline !== 'string' || !ISO_DAY.test(declaration.deadline))
    return 'has no deadline (YYYY-MM-DD)';
  return null;
}

/**
 * Splits the window's rows into those a declaration still covers and those it
 * does not, and lists the declarations that no longer hold. A declaration
 * covers its row until the deadline its register row sets; from that day the
 * row counts as undeclared again. `registerText`, when given, is the
 * known-flaws register: a declaration whose row it no longer contains is stale.
 */
export function checkWindow({
  registry,
  exceptions,
  today,
  months = DEFAULT_WINDOW_MONTHS,
  registerText,
}) {
  const end = windowEnd(today, months);
  const rows = rowsInWindow(registry, today, months);
  const covers = (modelKey) => {
    const declaration = exceptions[modelKey];
    return declarationProblem(declaration) === null && today < declaration.deadline;
  };
  const declared = rows
    .filter((row) => covers(row.modelKey))
    .map((row) => ({ ...row, ...exceptions[row.modelKey] }));
  const undeclared = rows
    .filter((row) => !covers(row.modelKey))
    .map((row) =>
      row.modelKey in exceptions && declarationProblem(exceptions[row.modelKey]) === null
        ? { ...row, expired: exceptions[row.modelKey] }
        : row,
    );
  const stale = [];
  for (const [modelKey, declaration] of Object.entries(exceptions)) {
    const model = registry.models?.[modelKey];
    const date = model ? shutdownDate(model) : null;
    let why = declarationProblem(declaration);
    if (why) why = `declaration ${why}`;
    else if (!model) why = 'is no longer in the catalog';
    else if (!reachable(model)) why = 'is no longer reachable';
    else if (date === null) why = 'has no published shutdown date';
    else if (date > end) why = `is declared before it enters the window (it shuts down ${date})`;
    else if (registerText !== undefined && !registerText.includes(`| ${declaration.flaw} `))
      why = `names ${declaration.flaw}, which the known-flaws register no longer has`;
    if (why) stale.push({ modelKey, flaw: declaration?.flaw ?? null, why });
  }
  return { end, declared, undeclared, stale };
}

function argValue(args, flag) {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
}

function describeRow(row) {
  return `${row.modelKey} (${row.provider}) ${row.alreadyShutDown ? 'shut down' : 'shuts down'} ${row.shutdown}`;
}

function main(args) {
  const today = argValue(args, '--today') ?? new Date().toISOString().slice(0, 10);
  const monthsArg = argValue(args, '--months');
  const months = monthsArg === undefined ? DEFAULT_WINDOW_MONTHS : Number(monthsArg);
  if (!Number.isInteger(months) || months < 0)
    throw new Error(`--months must be a whole number, got ${monthsArg}`);
  const { end, declared, undeclared, stale } = checkWindow({
    registry: JSON.parse(fs.readFileSync(REGISTRY_FILE, 'utf8')),
    exceptions: readExceptions(),
    today,
    months,
    registerText: fs.readFileSync(REGISTER_FILE, 'utf8'),
  });
  for (const row of declared) {
    console.log(
      `[shutdown-window] kept on purpose under ${row.flaw} until ${row.deadline}: ${describeRow(row)}`,
    );
  }
  if (undeclared.length === 0 && stale.length === 0) {
    console.log(`[shutdown-window] no undeclared reachable model shuts down on or before ${end}`);
    return 0;
  }
  if (undeclared.length > 0) {
    console.error(
      `[shutdown-window] ${undeclared.length} reachable model(s) have a published shutdown on or before ${end}; D-2026-12-09-01 retires them now through catalog/retired-models.json:`,
    );
    for (const row of undeclared) {
      const lapsed = row.expired
        ? `; its declaration under ${row.expired.flaw} ran out on ${row.expired.deadline}`
        : '';
      console.error(`  ${describeRow(row)}${lapsed}`);
    }
  }
  if (stale.length > 0) {
    console.error(
      `[shutdown-window] ${stale.length} declaration(s) in catalog/shutdown-window-exceptions.json no longer hold; remove them:`,
    );
    for (const entry of stale) console.error(`  ${entry.modelKey} ${entry.why}`);
  }
  return 1;
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) process.exitCode = main(process.argv.slice(2));
