#!/usr/bin/env node

// Runs on the Mac. Turns the settings downloaded from the hosting platform into the two files the
// machine reads, and a database address into the variables pg_dump reads. Prints names, never values.
//
//   settings.mjs web <.env file>     the app's settings, for `agi-host secret web`
//   settings.mjs build <.env file>   the public ones the build bakes in
//   settings.mjs line <name>         one of them, its value on standard input; nothing removes it
//   settings.mjs database            a postgres address on standard input, as PG* lines

import { readFileSync } from 'node:fs';
import console from 'node:console';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

import { migrationConnectionString } from '../../scripts/neon-migrate.mjs';
import { pgConnectionParams } from '../../scripts/lib/pg-dump-restore.mjs';

/** What describes the old platform, or what this machine decides for itself. */
const LEFT_BEHIND =
  /^(VERCEL($|_(?!(AI_)?GATEWAY_))|TURBO_|NX_|KV_|UPSTASH_|REDIS_|POSTGRES_|PG[A-Z]+$|NEON_|(AGI_)?DATABASE_|AGI_KV_|AGI_DEPLOY|AGI_RELEASE_SHA$|AGI_BOT_|AGI_DB_LOW_POWER$|AGI_RATE_LIMIT_CLIENT_IP_SOURCE$|NEXT_TELEMETRY_|NEXT_PUBLIC_VERCEL_|NEXT_PUBLIC_AGI_BOT_|WORKFLOW_|NODE_|PORT$|HOSTNAME$)/;
const PUBLIC = /^NEXT_PUBLIC_/;
/** Whether the product may take money: carried over in words, never left to a default. */
const CHECKOUT = 'STRIPE_CHECKOUT_ENABLED';

/** A compose file and a shell must both read the value back unchanged. */
const readsBack = (name, value) =>
  /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !/[\r\n']|\\$/.test(value);

export function readSettings(source) {
  const values = {};
  const report = { leftBehind: [], empty: [], unusable: [] };
  for (const [name, value] of Object.entries(parseEnv(source))) {
    if (LEFT_BEHIND.test(name)) report.leftBehind.push(name);
    else if (value === '') report.empty.push(name);
    else if (!readsBack(name, value)) report.unusable.push(name);
    else values[name] = value;
  }
  return { values, report };
}

export const renderSettings = (values) =>
  Object.entries(values)
    .map(([name, value]) => `${name}='${value}'\n`)
    .join('');

export function databaseVariables(address) {
  const params = pgConnectionParams(
    migrationConnectionString({ AGI_DATABASE_URL: address.trim() }, 'apply'),
  );
  const values = {
    PGHOST: params.host,
    PGPORT: params.port,
    PGUSER: params.user,
    PGPASSWORD: params.password,
    PGDATABASE: params.database,
    PGSSLMODE: params.sslmode ?? 'require',
  };
  for (const [name, value] of Object.entries(values))
    if (!value || /[\r\n']/.test(value))
      throw new Error(`The database address has no usable ${name}`);
  return renderSettings(values);
}

/** One changed setting in the same form; an empty value stands for removing it. */
export function settingLine(name, value) {
  if (LEFT_BEHIND.test(name)) throw new Error(`${name} is one this machine decides for itself`);
  if (name === CHECKOUT && !['true', 'false'].includes(value))
    throw new Error(`${CHECKOUT} says whether people may pay: true or false`);
  if (value !== '' && !readsBack(name, value))
    throw new Error(
      `${name} holds a line break, a quote or a last backslash, which cannot be carried`,
    );
  return renderSettings({ [name]: value });
}

function main() {
  const [command, file] = process.argv.slice(2);
  if (command === 'line' && file) {
    process.stdout.write(settingLine(file, readFileSync(0, 'utf8')));
    return;
  }
  if (command === 'database') {
    process.stdout.write(databaseVariables(readFileSync(0, 'utf8')));
    return;
  }
  if (!['web', 'build'].includes(command) || !file)
    throw new Error('usage: settings.mjs web|build <file>');
  const { values, report } = readSettings(readFileSync(file, 'utf8'));
  if (command === 'build') {
    process.stdout.write(
      renderSettings(
        Object.fromEntries(Object.entries(values).filter(([name]) => PUBLIC.test(name))),
      ),
    );
    return;
  }
  if (!values[CHECKOUT]?.trim())
    throw new Error(
      `${CHECKOUT} is missing or empty. Write ${CHECKOUT}=false in that file, or true if people may already pay, and run this again`,
    );
  if (report.leftBehind.length) console.error(`Left behind: ${report.leftBehind.join(', ')}`);
  if (report.empty.length)
    console.error(`Empty, type these in by hand if the app needs them: ${report.empty.join(', ')}`);
  if (report.unusable.length) {
    throw new Error(
      `These hold a line break, a quote or a last backslash, which cannot be carried: ${report.unusable.join(', ')}`,
    );
  }
  process.stdout.write(renderSettings(values));
  console.error(`${Object.keys(values).length} settings taken over.`);
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`Stopped: ${error.message}`);
    process.exitCode = 1;
  }
}
